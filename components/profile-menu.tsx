"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import { accountProfile } from "@/lib/account-profile";
import { Icon } from "./icons";
import AccountSignOut from "./account-sign-out";

export default function ProfileMenu({
  beforeLeave,
  onError,
  slug,
}: {
  beforeLeave: () => boolean;
  onError: (message: string) => void;
  slug?: string;
}) {
  const { user } = useUser();
  const { openUserProfile } = useClerk();
  const [failedImages, setFailedImages] = useState<{
    userId?: string;
    urls: string[];
  }>({ urls: [] });
  const { name, pictures } = accountProfile(user);
  const picture = pictures.find(
    (url) =>
      failedImages.userId !== user?.id || !failedImages.urls.includes(url),
  );
  function imageFailed(url: string) {
    setFailedImages((previous) => ({
      userId: user?.id,
      urls: [...(previous.userId === user?.id ? previous.urls : []), url],
    }));
  }
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!details.current?.contains(event.target as Node))
        details.current?.removeAttribute("open");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && details.current?.open) {
        details.current.open = false;
        details.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details className="profile-disclosure" ref={details}>
      <summary className="nav-item" title="My Profile">
        {picture ? (
          <img
            className="profile-photo"
            src={picture}
            alt=""
            width={24}
            height={24}
            referrerPolicy="no-referrer"
            onError={() => imageFailed(picture)}
          />
        ) : (
          <Icon name="users" size={23} />
        )}
        <span>My Profile</span>
      </summary>
      <div className="profile-popover">
        <div className="profile-identity">
          {picture ? (
            <img
              src={picture}
              alt=""
              width={48}
              height={48}
              referrerPolicy="no-referrer"
              onError={() => imageFailed(picture)}
            />
          ) : (
            <span className="workspace-avatar">{name[0]}</span>
          )}
          <div>
            <strong>{name}</strong>
            <small>{user?.primaryEmailAddress?.emailAddress}</small>
          </div>
          <button
            type="button"
            className="profile-edit"
            aria-label="Edit profile"
            title="Edit profile and connected sign-in accounts"
            disabled={!user}
            onClick={() => {
              if (!beforeLeave()) return;
              details.current?.removeAttribute("open");
              openUserProfile();
            }}
          >
            <Icon name="edit" size={17} />
          </button>
        </div>
        <Link href="/account" className="profile-menu-link">
          <Icon name="users" />
          Manage Accounts
        </Link>
        <Link href="/account/new" className="profile-menu-link">
          <Icon name="plus" />
          New Account
        </Link>
        <div className="profile-menu-footer">
          <AccountSignOut
            provider="clerk"
            slug={slug}
            beforeSignOut={beforeLeave}
            onError={onError}
          />
        </div>
      </div>
    </details>
  );
}
