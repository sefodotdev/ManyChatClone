import { z } from "zod";
import type { Automation, Channel } from "./types";
import type { MessagingEvent } from "./messaging-events";
import { localDateTime, validTimezone } from "./step-scheduling";

export const triggerTypes = [
  "facebook-ad",
  "facebook-comment",
  "facebook-message",
  "facebook-referral",
  "facebook-qr",
  "facebook-shop",
  "instagram-comment",
  "instagram-story",
  "instagram-message",
  "instagram-ad",
  "instagram-live",
  "instagram-referral",
  "contact-created",
  "custom-field",
  "system-field",
  "tag-applied",
  "tag-removed",
  "sequence-subscribed",
  "sequence-unsubscribed",
  "date-time",
] as const;
export type TriggerType = (typeof triggerTypes)[number];
export const entryTriggerSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/u),
  type: z.enum(triggerTypes),
  name: z.string().trim().max(80).default(""),
  enabled: z.boolean().default(true),
  match: z.enum(["any", "keywords"]).default("any"),
  keywords: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  excludedKeywords: z
    .array(z.string().trim().min(1).max(60))
    .max(30)
    .default([]),
  resourceId: z.string().trim().max(100).default(""),
  ref: z.string().max(150).default(""),
  customRef: z.string().trim().max(150).default(""),
  payloadField: z.string().trim().max(60).default(""),
  qr: z
    .object({
      size: z.number().int().min(100).max(2000).default(200),
      background: z
        .string()
        .regex(/^#[a-fA-F0-9]{6}$/u)
        .default("#ffffff"),
      foreground: z
        .string()
        .regex(/^#[a-fA-F0-9]{6}$/u)
        .default("#000000"),
      logo: z
        .string()
        .max(60000)
        .regex(/^(?:|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/u)
        .default(""),
      removeBackground: z.boolean().default(false),
    })
    .prefault({}),
  field: z.string().max(100).default(""),
  value: z.string().max(1000).default(""),
  compareValue: z.boolean().default(false),
  dateMode: z.enum(["fixed", "field"]).default("fixed"),
  dateTime: z.string().max(40).default(""),
  timezone: z.string().max(100).default("UTC"),
  offsetMinutes: z.number().int().min(-525600).max(525600).default(0),
});
export type EntryTrigger = z.infer<typeof entryTriggerSchema>;
export const triggerRef = (t: EntryTrigger) => t.customRef || t.ref;
export const systemTriggerFields = [
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "last_text_input",
  "locale",
  "timezone",
  "subscription_status",
  "subscribed",
] as const;
export const editableSystemFields = [
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "locale",
  "timezone",
] as const;
export const customFieldKey = /^[a-z][a-z0-9_]{0,59}$/u;
export function newEntryTrigger(type: TriggerType): EntryTrigger {
  return entryTriggerSchema.parse({
    id: type,
    type,
    ref:
      type.endsWith("referral") || type === "facebook-qr"
        ? `mc_${crypto.randomUUID().replaceAll("-", "")}`
        : "",
  });
}
export function entryTriggers(a: Partial<Automation>): EntryTrigger[] {
  if (a.entryTriggers) return a.entryTriggers;
  if (a.commentTriggerConfigured === false) return [];
  return [
    entryTriggerSchema.parse({
      id: "comment",
      type: `${a.platform || "instagram"}-comment`,
    }),
  ];
}
export const commentEntry = (type: TriggerType) =>
  type.endsWith("-comment") || type === "instagram-live";
export const hasCommentEntry = (a: Partial<Automation>) =>
  entryTriggers(a).some((t) => t.enabled && commentEntry(t.type));
export const hasWindowEntry = (a: Partial<Automation>) =>
  entryTriggers(a).some((t) => t.enabled && !commentEntry(t.type));
export function triggerContains(text: string, word: string) {
  const needle = word
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}_])${needle}(?![\\p{L}\\p{N}_])`,
    "u",
  ).test(text.normalize("NFKC").toLocaleLowerCase());
}
export function triggerTextMatches(
  t: Pick<EntryTrigger, "match" | "keywords" | "excludedKeywords">,
  text: string,
) {
  return (
    !t.excludedKeywords.some((word) => triggerContains(text, word)) &&
    (t.match === "any" ||
      t.keywords.some((word) => triggerContains(text, word)))
  );
}
export function triggerIssue(
  a: Partial<Automation>,
  now?: number,
): string | null {
  const triggers = entryTriggers(a);
  if (!triggers.some((t) => t.enabled))
    return "Add a trigger before publishing.";
  if (
    new Set(triggers.map((t) => t.id)).size !== triggers.length ||
    new Set(triggers.map((t) => t.type)).size !== triggers.length
  )
    return "Use one trigger of each event type per automation.";
  for (const t of triggers.filter((t) => t.enabled)) {
    if (
      (t.type.startsWith("facebook-") || t.type.startsWith("instagram-")) &&
      !t.type.startsWith(`${a.platform}-`)
    )
      return "Use triggers for this workspace's channel.";
    if (t.match === "keywords" && !t.keywords.length)
      return "Add at least one trigger keyword.";
    if (
      (t.type.endsWith("-referral") || t.type === "facebook-qr") &&
      !/^[a-zA-Z0-9_=-]{1,150}$/u.test(triggerRef(t))
    )
      return "Add a referral code using letters, numbers, underscores, hyphens or equals signs.";
    if (
      (t.type.endsWith("-referral") || t.type === "facebook-qr") &&
      t.payloadField &&
      !customFieldKey.test(t.payloadField)
    )
      return "Choose a payload field key using lowercase letters, numbers and underscores.";
    if (t.type === "custom-field" && !customFieldKey.test(t.field))
      return "Choose a custom field key using lowercase letters, numbers and underscores.";
    if (
      t.type === "system-field" &&
      !systemTriggerFields.includes(
        t.field as (typeof systemTriggerFields)[number],
      )
    )
      return "Choose a supported system field.";
    if (
      [
        "tag-applied",
        "tag-removed",
        "sequence-subscribed",
        "sequence-unsubscribed",
      ].includes(t.type) &&
      !t.resourceId
    )
      return "Choose a tag or sequence for this trigger.";
    if (t.type === "date-time") {
      if (!validTimezone(t.timezone)) return "Choose a valid trigger timezone.";
      if (t.dateMode === "field") {
        if (!customFieldKey.test(t.field))
          return "Choose a custom date/time field.";
      } else {
        try {
          const due = triggerDate(t, {});
          if (
            due === null ||
            (now !== undefined && (due <= now || due > now + 365 * 86400000))
          )
            return "Choose a trigger date within the next 365 days.";
        } catch (error) {
          return (error as Error).message;
        }
      }
    }
  }
  if (
    !triggers.some((t) => t.enabled && t.type.endsWith("-comment")) &&
    a.publicReply
  )
    return "Public responses require a Post Comments trigger. Live, message and contact events use messaging replies.";
  return null;
}
export function messagingTriggerMatches(
  t: EntryTrigger,
  event: MessagingEvent,
) {
  if (
    !t.enabled ||
    !t.type.startsWith(`${event.platform}-`) ||
    event.optinStatus ||
    event.payload?.startsWith("mc:")
  )
    return false;
  const resource =
    !t.resourceId ||
    [event.adId, event.storyId, event.productId].includes(t.resourceId);
  if (!resource || !triggerTextMatches(t, event.text)) return false;
  if (t.type.endsWith("-message")) return event.kind === "message";
  if (t.type.endsWith("-ad")) return event.kind === "ad";
  if (t.type === "instagram-story") return event.kind === "story";
  if (t.type === "facebook-shop") return event.kind === "shop";
  if (t.type.endsWith("-referral") || t.type === "facebook-qr")
    return event.kind === "referral" && triggerRef(t) === event.ref;
  return false;
}
export function triggerDate(
  t: EntryTrigger,
  fields: Record<string, string | undefined>,
): number | null {
  const value = t.dateMode === "field" ? fields[t.field] : t.dateTime;
  if (!value) return null;
  const due = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/u.test(value)
    ? localDateTime(value, t.timezone)
    : /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/u.test(value)
      ? Date.parse(value)
      : NaN;
  if (!Number.isFinite(due))
    throw new Error(
      "Use a valid date/time with a timezone, or select a local date and time.",
    );
  return due + t.offsetMinutes * 60000;
}
export function referralUrl(
  t: EntryTrigger,
  channel?: Pick<Channel, "platform" | "accountId" | "username">,
) {
  if (!channel || !triggerRef(t)) return "";
  const account =
    channel.platform === "facebook" ? channel.accountId : channel.username;
  if (!account) return "";
  return `${channel.platform === "facebook" ? "https://m.me/" : "https://ig.me/m/"}${encodeURIComponent(account.replace(/^@/u, ""))}?ref=${encodeURIComponent(triggerRef(t))}`;
}
export function triggerSummary(a: Partial<Automation>, t: EntryTrigger) {
  if (!t.enabled) return "Disabled";
  if (commentEntry(t.type))
    return `${a.trigger === "any" ? "Any comment" : a.keywords?.join(", ") || "Add keywords"} · ${a.postId ? "Selected post" : "All posts"}`;
  if (t.type.endsWith("-referral") || t.type === "facebook-qr")
    return triggerRef(t) || "Set referral code";
  if (t.type === "date-time")
    return t.dateMode === "fixed"
      ? `${t.dateTime || "Choose a date"} · ${t.timezone}`
      : t.field || "Choose a custom date/time field";
  if (t.type === "custom-field" || t.type === "system-field")
    return `${t.field || "Choose a field"}${t.compareValue ? ` = ${t.value}` : " · Any change"}`;
  return (
    t.resourceId ||
    (t.match === "keywords"
      ? t.keywords.join(", ") || "Add keywords"
      : "Any matching event")
  );
}
export function triggersOverlap(
  a: Partial<Automation>,
  b: Partial<Automation>,
) {
  return entryTriggers(a).some(
    (x) =>
      x.enabled &&
      entryTriggers(b).some((y) => {
        if (!y.enabled) return false;
        const reference = (t: EntryTrigger) =>
          t.type.endsWith("-referral") || t.type === "facebook-qr";
        if (reference(x) && reference(y))
          return triggerRef(x) === triggerRef(y);
        if (x.type !== y.type) return false;
        if (
          x.type === "date-time" ||
          [
            "contact-created",
            "custom-field",
            "system-field",
            "tag-applied",
            "tag-removed",
            "sequence-subscribed",
            "sequence-unsubscribed",
          ].includes(x.type)
        )
          return false;
        if (x.type.endsWith("-referral") || x.type === "facebook-qr")
          return triggerRef(x) === triggerRef(y);
        if (commentEntry(x.type))
          return !a.postId || !b.postId || a.postId === b.postId;
        if (x.resourceId && y.resourceId && x.resourceId !== y.resourceId)
          return false;
        if (x.match === "keywords" && y.match === "keywords")
          return x.keywords.some((word) =>
            y.keywords.some(
              (other) =>
                triggerContains(word, other) || triggerContains(other, word),
            ),
          );
        return true;
      }),
  );
}

export type ContactChange = {
  workspace: string;
  contactId: string;
  eventId: string;
  stopEpochs?: Record<string, string>;
  origin?: string;
  chain: string[];
  created?: boolean;
  fields?: Record<string, string>;
  customFields?: Record<string, string>;
  tagId?: string;
  tagRemoved?: boolean;
  sequenceId?: string;
  sequenceRemoved?: boolean;
};
export const sequenceSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  enabled: z.boolean().default(true),
  steps: z
    .array(
      z.object({
        automationId: z.string().uuid(),
        delaySeconds: z.number().int().min(0).max(31536000),
      }),
    )
    .min(1)
    .max(30),
});
export type Sequence = z.infer<typeof sequenceSchema> & { id: string };
export function contactTriggerMatches(t: EntryTrigger, event: ContactChange) {
  if (!t.enabled) return false;
  if (t.type === "contact-created") return !!event.created;
  if (t.type === "custom-field" || t.type === "system-field") {
    const changes =
      t.type === "custom-field" ? event.customFields : event.fields;
    return (
      !!changes &&
      Object.hasOwn(changes, t.field) &&
      (!t.compareValue || changes[t.field] === t.value)
    );
  }
  if (t.type === "tag-applied" || t.type === "tag-removed")
    return (
      event.tagId === t.resourceId &&
      event.tagRemoved === (t.type === "tag-removed")
    );
  if (t.type === "sequence-subscribed" || t.type === "sequence-unsubscribed")
    return (
      event.sequenceId === t.resourceId &&
      event.sequenceRemoved === (t.type === "sequence-unsubscribed")
    );
  return false;
}
