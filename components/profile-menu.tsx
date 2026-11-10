"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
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
  const [failedImage, setFailedImage] = useState("");
  const picture =
    user?.imageUrl && user.imageUrl !== failedImage ? user.imageUrl : undefined;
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
  const name =
    user?.fullName || user?.primaryEmailAddress?.emailAddress || "My profile";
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
            onError={() => setFailedImage(picture)}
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
              onError={() => setFailedImage(picture)}
            />
          ) : (
            <span className="workspace-avatar">{name[0]}</span>
          )}
          <div>
            <strong>{name}</strong>
            <small>{user?.primaryEmailAddress?.emailAddress}</small>
          </div>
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
