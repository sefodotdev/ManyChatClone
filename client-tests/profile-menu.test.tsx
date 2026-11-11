// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ProfileMenu from "../components/profile-menu";

const clerk = vi.hoisted(() => ({
  user: {
    id: "user_one",
    fullName: null as string | null,
    username: null,
    primaryEmailAddress: { emailAddress: "person@example.test" },
    hasImage: false,
    imageUrl: "https://images.example.test/default-avatar.png",
    externalAccounts: [] as {
      firstName: string;
      lastName: string;
      imageUrl: string;
      verification: { status: string };
    }[],
  },
  openUserProfile: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: clerk.user }),
  useClerk: () => ({ openUserProfile: clerk.openUserProfile }),
}));
vi.mock("../components/account-sign-out", () => ({
  default: () => null,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
const beforeLeave = vi.fn(() => true);
async function render() {
  await act(async () => {
    root.render(<ProfileMenu beforeLeave={beforeLeave} onError={vi.fn()} />);
  });
}
function linkedAccount(status = "verified") {
  return {
    firstName: "Alex",
    lastName: "Taylor",
    imageUrl: "https://images.example.test/social-photo.jpg",
    verification: { status },
  };
}
function pictures() {
  return [...host.querySelectorAll("img")].map((image) => image.src);
}
beforeEach(() => {
  clerk.user.id = "user_one";
  clerk.user.fullName = null;
  clerk.user.hasImage = false;
  clerk.user.imageUrl = "https://images.example.test/default-avatar.png";
  clerk.user.externalAccounts = [];
  beforeLeave.mockReturnValue(true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

test("email-only users keep their avatar; linking a verified account updates both photos and name", async () => {
  await render();
  expect(pictures()).toEqual([clerk.user.imageUrl, clerk.user.imageUrl]);
  expect(host.querySelector("strong")?.textContent).toBe("person@example.test");
  clerk.user.externalAccounts = [linkedAccount()];
  await render();
  expect(pictures()).toEqual([
    linkedAccount().imageUrl,
    linkedAccount().imageUrl,
  ]);
  expect(host.querySelector("strong")?.textContent).toBe("Alex Taylor");
});

test("uploaded photo and personal name take priority over linked account data", async () => {
  clerk.user.hasImage = true;
  clerk.user.fullName = "My chosen name";
  clerk.user.imageUrl = "https://images.example.test/upload.jpg";
  clerk.user.externalAccounts = [linkedAccount()];
  await render();
  expect(pictures()).toEqual([clerk.user.imageUrl, clerk.user.imageUrl]);
  expect(host.querySelector("strong")?.textContent).toBe("My chosen name");
});

test("unverified social accounts cannot supply profile data", async () => {
  clerk.user.externalAccounts = [linkedAccount("unverified")];
  await render();
  expect(pictures()).toEqual([clerk.user.imageUrl, clerk.user.imageUrl]);
  expect(host.querySelector("strong")?.textContent).toBe("person@example.test");
});

test("expired provider photos fall back and failures stay scoped to the signed-in user", async () => {
  clerk.user.externalAccounts = [linkedAccount()];
  await render();
  await act(async () => {
    host.querySelector("img")!.dispatchEvent(new Event("error"));
  });
  expect(pictures()).toEqual([clerk.user.imageUrl, clerk.user.imageUrl]);
  await act(async () => {
    host.querySelector("img")!.dispatchEvent(new Event("error"));
  });
  expect(pictures()).toEqual([]);
  clerk.user.id = "user_two";
  await render();
  expect(pictures()[0]).toBe(linkedAccount().imageUrl);
});

test("profile editing respects pending edits and opens Clerk settings after closing the menu", async () => {
  await render();
  const details = host.querySelector("details")!;
  const edit = host.querySelector<HTMLButtonElement>(
    '[aria-label="Edit profile"]',
  )!;
  details.open = true;
  beforeLeave.mockReturnValue(false);
  await act(async () => edit.click());
  expect(clerk.openUserProfile).not.toHaveBeenCalled();
  expect(details.open).toBe(true);
  beforeLeave.mockReturnValue(true);
  await act(async () => edit.click());
  expect(clerk.openUserProfile).toHaveBeenCalledOnce();
  expect(details.open).toBe(false);
});
