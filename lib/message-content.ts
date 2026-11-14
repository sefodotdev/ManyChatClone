import { z } from "zod";
import type { Automation } from "./types";
import { hasCommentEntry, hasWindowEntry } from "./triggers";
import {
  renderVariables,
  unknownVariables,
  type VariableValues,
} from "./message-variables";
const stableId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/u);
const url = z
  .url()
  .max(2000)
  .refine((v) => /^https:\/\//iu.test(v), "Use a public HTTPS URL.");
export const messageButtonSchema = z
  .object({
    id: stableId,
    title: z.string().trim().min(1).max(20),
    action: z.enum(["node", "url"]),
    url: z.union([z.literal(""), url]).default(""),
  })
  .refine(
    (b) => b.action !== "url" || !!b.url,
    "Enter the button's HTTPS URL.",
  );
const buttons = z.array(messageButtonSchema).max(3).default([]);
const card = z.object({
  id: stableId,
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().max(80).default(""),
  imageUrl: z.union([z.literal(""), url]).default(""),
  buttons,
});
const blockId = { id: stableId };
export const contentBlockSchema = z.discriminatedUnion("type", [
  z.object({
    ...blockId,
    type: z.literal("text"),
    text: z.string().trim().min(1).max(1000),
    buttons,
  }),
  z.object({
    ...blockId,
    type: z.enum(["image", "audio", "video", "file"]),
    url,
    name: z.string().max(100).default(""),
  }),
  z.object({ ...blockId, type: z.literal("dynamic"), url }),
  z.object({
    ...blockId,
    type: z.literal("messenger_list"),
    title: z.string().trim().min(1).max(65),
    imageUrl: url,
    timezone: z
      .string()
      .min(1)
      .max(80)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Choose a valid IANA timezone."),
  }),
  z.object({
    ...blockId,
    type: z.literal("delay"),
    seconds: z.number().int().min(1).max(60),
  }),
  z.object({
    ...blockId,
    type: z.literal("collection"),
    prompt: z.string().trim().min(1).max(1000),
    field: z.enum(["email", "phone", "full_name", "last_text_input"]),
    retry: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default("Please enter a valid answer."),
  }),
  z.object({
    ...blockId,
    type: z.literal("card"),
    cards: z.array(card).length(1),
  }),
  z.object({
    ...blockId,
    type: z.literal("gallery"),
    cards: z.array(card).min(1).max(10),
  }),
]);
export const messageNodeSchema = z.object({
  id: stableId,
  name: z.string().trim().min(1).max(80),
  sendMode: z.enum(["private_reply", "within_window"]).optional(),
  blocks: z.array(contentBlockSchema).max(20),
  quickReplies: z.array(messageButtonSchema).max(13).default([]),
});
export type MessageButton = z.infer<typeof messageButtonSchema>;
export type ContentBlock = z.infer<typeof contentBlockSchema>;
export type MessageNode = z.infer<typeof messageNodeSchema>;
export type MessageSendMode = NonNullable<MessageNode["sendMode"]>;
export function messageSendMode(
  node: Pick<MessageNode, "id" | "sendMode">,
): MessageSendMode {
  return (
    node.sendMode ||
    (node.id === "private-reply" ? "private_reply" : "within_window")
  );
}
export function messageSendModeLabel(
  node: Pick<MessageNode, "id" | "sendMode">,
) {
  return messageSendMode(node) === "private_reply"
    ? "Send as a Private Reply"
    : "Send within 24-hour window";
}
export type MessageCard = z.infer<typeof card>;
export function supportsQuickReplies(node: MessageNode) {
  const last = node.blocks.at(-1);
  return last?.type === "text" && last.buttons.length === 0;
}
export function messageNodes(a: Partial<Automation>): MessageNode[] {
  return a.messageNodes?.length
    ? [
        ...a.messageNodes.filter((n) => n.id === "private-reply"),
        ...a.messageNodes.filter((n) => n.id !== "private-reply"),
      ]
    : [
        {
          id: "private-reply",
          name:
            hasWindowEntry(a) && !hasCommentEntry(a)
              ? "First message"
              : "Initial private reply",
          sendMode:
            hasWindowEntry(a) && !hasCommentEntry(a)
              ? "within_window"
              : "private_reply",
          blocks: [
            {
              id: "initial-text",
              type: "text",
              text: `${a.dm || ""}${a.link ? `\n\n${a.link}` : ""}`,
              buttons: [],
            },
          ],
          quickReplies: [],
        },
      ];
}
export function nodeButtons(node: MessageNode): MessageButton[] {
  return [
    ...node.blocks.flatMap((b) =>
      b.type === "text"
        ? b.buttons
        : b.type === "card" || b.type === "gallery"
          ? b.cards.flatMap((c) => c.buttons)
          : [],
    ),
    ...node.quickReplies,
  ];
}
export function nodeOutputs(node: MessageNode) {
  return [
    ...nodeButtons(node)
      .filter((button) => button.action === "node")
      .map((button) => ({
        id: button.id,
        title: button.title,
        kind: "button" as const,
      })),
    ...(node.blocks.some((block) => block.type === "messenger_list")
      ? [{ id: "optin", title: "Get updates", kind: "subscription" as const }]
      : []),
    {
      id: node.id === "private-reply" ? "response" : "next",
      title: "Next Step",
      kind: "next" as const,
    },
  ];
}
export function nodeSummary(node: MessageNode) {
  return node.blocks
    .map((b) =>
      b.type === "text"
        ? b.text
        : b.type === "collection"
          ? b.prompt
          : b.type === "messenger_list"
            ? b.title
            : b.type === "dynamic"
              ? "Dynamic server content"
              : b.type === "delay"
                ? `Wait ${b.seconds}s`
                : b.type === "card" || b.type === "gallery"
                  ? b.cards.map((c) => c.title).join(" · ")
                  : `${b.type}: ${b.name || b.url}`,
    )
    .join("\n");
}
export function supportsInitialPrivateReply(
  platform: Automation["platform"] | undefined,
  type: ContentBlock["type"],
) {
  return platform === "instagram"
    ? ["text", "image", "card"].includes(type)
    : !["delay", "messenger_list", "dynamic"].includes(type);
}
export function contentIssue(
  a: Partial<Automation>,
  { allowEmpty = false }: { allowEmpty?: boolean } = {},
): string | null {
  if (!a.messageNodes?.length) return null;
  const nodes = a.messageNodes;
  if (
    new Set(nodes.map((n) => n.id)).size !== nodes.length ||
    nodes.some((n) => ["comment-trigger", "public-response"].includes(n.id))
  )
    return "Each message must have a unique ID.";
  const root = nodes.find((n) => n.id === "private-reply");
  if (!root) return "Add the initial private reply.";
  const privateEntry = hasCommentEntry(a) || !hasWindowEntry(a);
  if (privateEntry && messageSendMode(root) !== "private_reply")
    return "The first message after a comment trigger must use Send as a Private Reply. A comment does not open the 24-hour messaging window.";
  if (
    nodes.some(
      (n) => n.id !== "private-reply" && messageSendMode(n) !== "within_window",
    )
  )
    return "Follow-up messages must use Send within 24-hour window and wait for the contact to interact. Only the initial message can be a private reply.";
  if (!privateEntry && messageSendMode(root) !== "within_window")
    return "Message and contact triggers must send their first message within the verified messaging window.";
  if (
    privateEntry &&
    (root.blocks.length > 1 ||
      (root.blocks[0] &&
        ["delay", "messenger_list", "dynamic"].includes(root.blocks[0].type)))
  )
    return "The initial private reply can contain one message. Add further content to a button's next message.";
  // A comment private reply uses the same button/quick-reply payloads as DMs,
  // but is addressed to the comment and limited to one content block.
  if (
    privateEntry &&
    a.platform === "instagram" &&
    root.blocks[0] &&
    !supportsInitialPrivateReply(a.platform, root.blocks[0].type)
  )
    return "Instagram's initial private reply supports one text or image message, including buttons or quick replies. Put other content after the contact interacts.";
  for (const node of nodes) {
    if (!node.blocks.length && !allowEmpty)
      return `Add a content block to “${node.name}” before publishing.`;
    const ids = [
      ...node.blocks.map((b) => b.id),
      ...nodeButtons(node).map((b) => b.id),
    ];
    if (new Set(ids).size !== ids.length)
      return `Use unique block and button IDs in ${node.name}.`;
    if (node.quickReplies.some((b) => b.action !== "node"))
      return "Quick replies must continue to a message.";
    const collections = node.blocks.filter(
      (b) => b.type === "collection" || b.type === "messenger_list",
    );
    if (
      collections.length > 1 ||
      (collections.length &&
        !["collection", "messenger_list"].includes(node.blocks.at(-1)!.type))
    )
      return "Place one data collection block at the end of a message.";
    if (
      collections.some((block) => block.type === "collection") &&
      nodeButtons(node).length
    )
      return "Data collection waits for a typed answer; put buttons in a separate message.";
    if (node.blocks.at(-1)?.type === "delay")
      return "Add content after the delay.";
    if (
      a.platform === "instagram" &&
      node.blocks.some((b) => ["file", "messenger_list"].includes(b.type))
    )
      return "Instagram does not support files or Messenger List widgets. Use a link button instead.";
    if (node.quickReplies.length && !supportsQuickReplies(node))
      return "Quick replies can only follow a final text block without buttons.";
    for (const b of node.blocks) {
      if (b.type === "dynamic" && /\{\{/u.test(b.url))
        return "Use a fixed dynamic endpoint URL. Contact fields are passed as query parameters.";
      const texts =
        b.type === "text"
          ? [b.text]
          : b.type === "collection"
            ? [b.prompt, b.retry]
            : b.type === "card" || b.type === "gallery"
              ? b.cards.flatMap((c) => [c.title, c.subtitle])
              : [];
      if (texts.some((t) => unknownVariables(t).length))
        return `An unsupported variable is used in ${node.name}.`;
      if (
        texts.some(
          (t) =>
            renderVariables(t, {}, a.firstNameFallback).length >
            (b.type === "text" && b.buttons.length ? 640 : 1000),
        )
      )
        return `Shorten the text in ${node.name}; text with buttons is limited to 640 characters.`;
    }
  }
  return null;
}
export function branchTarget(
  a: Partial<Automation>,
  nodeId: string,
  handle: string,
) {
  return a.graph?.edges.find(
    (e) => e.source === nodeId && e.sourceHandle === handle,
  )?.target;
}
export function postbackPayload(
  sessionId: string,
  nodeId: string,
  buttonId: string,
) {
  return `mc:${sessionId}:${nodeId}:${buttonId}`;
}
export function contentMessage(
  block: ContentBlock,
  node: MessageNode,
  sessionId: string,
  values: VariableValues,
  fallback = "there",
) {
  if (node.quickReplies.length && !supportsQuickReplies(node))
    throw new Error(
      "Quick replies can only follow a final text block without buttons.",
    );
  const render = (text: string) => renderVariables(text, values, fallback);
  const button = (b: MessageButton) =>
    b.action === "url"
      ? { type: "web_url", title: b.title, url: b.url }
      : {
          type: "postback",
          title: b.title,
          payload: postbackPayload(sessionId, node.id, b.id),
        };
  let message: Record<string, unknown>;
  if (block.type === "delay")
    throw new Error("A delay is scheduled, not sent.");
  if (block.type === "text" && block.buttons.length) {
    const text = render(block.text);
    if (text.length > 640)
      throw new Error(
        "Button message exceeds 640 characters after personalization.",
      );
    message = {
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text,
          buttons: block.buttons.map(button),
        },
      },
    };
  } else if (block.type === "text" || block.type === "collection") {
    const text = render(block.type === "text" ? block.text : block.prompt);
    if (text.length > 1000)
      throw new Error(
        "Message exceeds 1,000 characters after personalization.",
      );
    message = { text };
  } else if (block.type === "card" || block.type === "gallery") {
    if (
      block.cards.some(
        (c) =>
          !render(c.title).trim() ||
          render(c.title).length > 80 ||
          render(c.subtitle).length > 80,
      )
    )
      throw new Error(
        "Card titles and subtitles must fit within 80 characters after personalization.",
      );
    message = {
      attachment: {
        type: "template",
        payload: {
          template_type: "generic",
          elements: block.cards.map((c) => ({
            title: render(c.title),
            ...(c.subtitle ? { subtitle: render(c.subtitle) } : {}),
            ...(c.imageUrl ? { image_url: c.imageUrl } : {}),
            ...(c.buttons.length ? { buttons: c.buttons.map(button) } : {}),
          })),
        },
      },
    };
  } else if (block.type === "messenger_list") {
    if (render(block.title).length > 65)
      throw new Error(
        "Subscription title exceeds 65 characters after personalization.",
      );
    message = {
      attachment: {
        type: "template",
        payload: {
          template_type: "notification_messages",
          title: render(block.title),
          image_url: block.imageUrl,
          notification_messages_timezone: block.timezone,
          payload: postbackPayload(sessionId, node.id, "optin"),
        },
      },
    };
  } else if (block.type === "dynamic") {
    throw new Error("Resolve dynamic content on the server before sending.");
  } else {
    message = {
      attachment: {
        type: block.type,
        payload: { url: block.url, is_reusable: true },
      },
    };
  }
  if (node.blocks.at(-1)?.id === block.id && node.quickReplies.length)
    message.quick_replies = node.quickReplies.map((b) => ({
      content_type: "text",
      title: b.title,
      payload: postbackPayload(sessionId, node.id, b.id),
    }));
  return message;
}
export function collectionValue(field: string, input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 1000) return null;
  if (
    field === "email" &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value) || value.length > 254)
  )
    return null;
  if (field === "phone" && !/^\+?[\d\s().-]{6,30}$/u.test(value)) return null;
  if (field === "full_name" && value.length > 100) return null;
  return value;
}
