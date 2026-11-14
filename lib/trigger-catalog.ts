import type { Platform } from "./types";
import type { TriggerType } from "./triggers";

export type TriggerGroup = Platform | "contact";
export type TriggerChoice = {
  id: TriggerType;
  category: string;
  title: string;
  available?: boolean;
};

export const triggerCatalog: Record<TriggerGroup, readonly TriggerChoice[]> = {
  facebook: [
    {
      id: "facebook-ad",
      category: "Facebook Ads",
      title: "User clicks a Facebook Ad",
    },
    {
      id: "facebook-comment",
      category: "Facebook Comments",
      title: "User comments on your Post",
      available: true,
    },
    {
      id: "facebook-message",
      category: "Messenger Message",
      title: "User sends a message",
    },
    {
      id: "facebook-referral",
      category: "Messenger Ref URL",
      title: "User clicks a referral link",
    },
    { id: "facebook-qr", category: "QR Code", title: "User scans a QR code" },
    {
      id: "facebook-shop",
      category: "Facebook Shop Message",
      title: "User messages from your Facebook Shop",
    },
  ],
  instagram: [
    {
      id: "instagram-comment",
      category: "Post or Reel Comments",
      title: "User comments on your Post or Reel",
      available: true,
    },
    {
      id: "instagram-story",
      category: "Story Reply",
      title: "User replies to your Story",
    },
    {
      id: "instagram-message",
      category: "Instagram Message",
      title: "User sends a message",
    },
    {
      id: "instagram-ad",
      category: "Instagram Ads",
      title: "User clicks an Instagram Ad",
    },
    {
      id: "instagram-live",
      category: "Live Comments",
      title: "User comments on your Live",
    },
    {
      id: "instagram-referral",
      category: "Instagram Ref URL",
      title: "User clicks a referral link",
    },
  ],
  contact: [
    {
      id: "contact-created",
      category: "Contact Event",
      title: "New contact created",
    },
    {
      id: "custom-field",
      category: "Contact Event",
      title: "Custom field value is changed",
    },
    {
      id: "system-field",
      category: "Contact Event",
      title: "System field value is changed",
    },
    {
      id: "tag-applied",
      category: "Contact Event",
      title: "Tag is applied to a contact",
    },
    {
      id: "tag-removed",
      category: "Contact Event",
      title: "Tag is removed from a contact",
    },
    {
      id: "sequence-subscribed",
      category: "Contact Event",
      title: "Contact subscribed to a sequence",
    },
    {
      id: "sequence-unsubscribed",
      category: "Contact Event",
      title: "Contact unsubscribed from a sequence",
    },
    { id: "date-time", category: "Contact Event", title: "Date/Time occurred" },
  ],
};

export function commentTriggerChoice(platform: Platform) {
  return triggerCatalog[platform].find(
    (choice) => choice.id === `${platform}-comment`,
  )!;
}
export function triggerChoice(type: TriggerType) {
  return Object.values(triggerCatalog)
    .flat()
    .find((choice) => choice.id === type)!;
}
export function triggerGroup(type: TriggerType): TriggerGroup {
  return type.startsWith("facebook-")
    ? "facebook"
    : type.startsWith("instagram-")
      ? "instagram"
      : "contact";
}

export function triggerName(t: { type: TriggerType; name?: string }) {
  return (
    t.name ||
    `${t.type === "facebook-qr" ? "Facebook QR Code" : triggerChoice(t.type).category === "Contact Event" ? triggerChoice(t.type).title : triggerChoice(t.type).category} #1`
  );
}
