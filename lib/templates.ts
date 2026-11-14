import type { Automation } from "./types";
export const commentDraft: Partial<Automation> = {
  name: "Comment to DM",
  platform: "instagram",
  channelId: "",
  postId: "",
  trigger: "keywords",
  keywords: ["LINK"],
  excludedKeywords: [],
  firstLevelOnly: true,
  triggerEnabled: true,
  replyVariants: [],
  publicReply: "",
  dm: "Hi {{first_name}}, here is the information you requested.",
  firstNameFallback: "there",
  link: "",
  status: "draft",
};
export const templates = [
  {
    id: "link",
    version: 1,
    name: "Share a link",
    goal: "Drive traffic",
    keyword: "LINK",
    requiresLink: true,
    description: "Send a requested link in one initial private text reply.",
    dm: "Hi {{first_name}}, here is the link you requested.",
    publicReply: "",
    prerequisites:
      "A destination URL. Uses this workspace's account; choose the posts that should trigger it before publishing. This recipe starts with a plain-text link. Add buttons in the editor if needed; click tracking is unavailable.",
  },
  {
    id: "guide",
    version: 1,
    name: "Deliver a guide link",
    goal: "Drive traffic",
    keyword: "GUIDE",
    requiresLink: true,
    description:
      "Reply to GUIDE with a link to your guide and an optional public response.",
    dm: "Hi {{first_name}}, here is the guide you requested.",
    publicReply: "Thanks! Please check your message requests for the guide.",
    prerequisites:
      "A hosted guide URL. This sends a link only; it does not collect email addresses or capture marketing consent.",
  },
  {
    id: "any",
    version: 1,
    name: "Respond to comments",
    goal: "Engage your audience",
    keyword: "",
    requiresLink: false,
    description:
      "Respond to matching first-level comments with independent public and private text replies.",
    dm: "Hi {{first_name}}, thanks for your comment.",
    publicReply: "Thanks for your comment. Please check your message requests.",
    prerequisites:
      "Uses this workspace's account. Choose its posts before publication. Exclusions, duplicate suppression and overlap protection still apply.",
  },
] as const;
export function recipeDraft(
  id: string | null | undefined,
): Partial<Automation> {
  const template = templates.find((t) => t.id === id);
  return template
    ? {
        ...commentDraft,
        name: template.name,
        keywords: template.keyword ? [template.keyword] : [],
        trigger: template.keyword ? "keywords" : "any",
        dm: template.dm,
        publicReply: template.publicReply,
        replyVariants: template.publicReply ? [template.publicReply] : [],
      }
    : { ...commentDraft, commentTriggerConfigured: false };
}
