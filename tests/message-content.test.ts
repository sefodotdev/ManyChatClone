import test from "node:test";
import assert from "node:assert/strict";
import {
  automationSchema,
  extractComments,
  renderMessage,
} from "../lib/automation";
import { commentGraphIssue } from "../lib/comment-graph";
import {
  contentMessage,
  collectionValue,
  type MessageNode,
} from "../lib/message-content";
import { renderVariables } from "../lib/message-variables";
import { extractMessaging } from "../lib/messaging-events";
import { deliveryRequest } from "../lib/capabilities";
import {
  dynamicBlock,
  dynamicEndpoint,
  publicIPv4,
} from "../lib/dynamic-content";
import { addMessage } from "../lib/message-editing";
import { commentDraft } from "../lib/templates";
import type { Automation } from "../lib/types";
const nodes: MessageNode[] = [
  {
    id: "private-reply",
    name: "Welcome",
    blocks: [
      {
        id: "welcome",
        type: "text",
        text: "Hi {{first_name}}",
        buttons: [
          { id: "shop", title: "Shop", action: "node", url: "" },
          {
            id: "site",
            title: "Website",
            action: "url",
            url: "https://example.com",
          },
        ],
      },
    ],
    quickReplies: [],
  },
  {
    id: "products",
    name: "Products",
    blocks: [
      { id: "products-text", type: "text", text: "Our products", buttons: [] },
    ],
    quickReplies: [{ id: "help", title: "Help", action: "node", url: "" }],
  },
  {
    id: "help",
    name: "Help",
    blocks: [
      { id: "help-text", type: "text", text: "How can we help?", buttons: [] },
    ],
    quickReplies: [],
  },
];
const flow = {
  ...commentDraft,
  platform: "facebook",
  publicReply: "",
  messageNodes: nodes,
  graph: {
    version: 1,
    positions: {},
    edges: [
      { id: "root", source: "comment-trigger", target: "private-reply" },
      {
        id: "shop",
        source: "private-reply",
        sourceHandle: "shop",
        target: "products",
      },
      { id: "help", source: "products", sourceHandle: "help", target: "help" },
    ],
  },
} as Partial<Automation>;
test("button payloads have independent outputs and use immutable session references", () => {
  assert.equal(automationSchema.safeParse(flow).success, true);
  assert.equal(commentGraphIssue(flow), null);
  const message = contentMessage(nodes[0].blocks[0], nodes[0], "session", {
    first_name: "Jules",
  });
  assert.deepEqual(message, {
    attachment: {
      type: "template",
      payload: {
        template_type: "button",
        text: "Hi Jules",
        buttons: [
          {
            type: "postback",
            title: "Shop",
            payload: "mc:session:private-reply:shop",
          },
          { type: "web_url", title: "Website", url: "https://example.com" },
        ],
      },
    },
  });
  const quick = contentMessage(nodes[1].blocks[0], nodes[1], "session", {});
  assert.deepEqual(quick.quick_replies, [
    {
      content_type: "text",
      title: "Help",
      payload: "mc:session:products:help",
    },
  ]);
  const req = deliveryRequest({
    platform: "facebook",
    accountId: "page",
    commentId: "comment",
    action: "dm",
    text: "",
    recipientId: "person",
    message,
  });
  assert.ok("recipient" in req.body);
  assert.deepEqual(req.body.recipient, { id: "person" });
  assert.equal(req.body.message, message);
});
test("publishing rejects dangling outputs, unreachable messages, cycles and invalid initial blocks", () => {
  assert.match(
    commentGraphIssue({
      ...flow,
      graph: { ...flow.graph!, edges: flow.graph!.edges.slice(0, 1) },
    })!,
    /Choose a next message/,
  );
  const cycle = {
    ...flow,
    graph: {
      ...flow.graph!,
      edges: [
        ...flow.graph!.edges,
        {
          id: "loop",
          source: "help",
          sourceHandle: "next",
          target: "products",
        },
      ],
    },
  };
  assert.match(commentGraphIssue(cycle)!, /cycle/);
  assert.match(
    commentGraphIssue({ ...flow, platform: "instagram" })!,
    /plain text/,
  );
  const bad = structuredClone(flow);
  bad.messageNodes![0].blocks.push({ id: "wait", type: "delay", seconds: 3 });
  assert.match(commentGraphIssue(bad)!, /one message/);
});
test("variables render verified names, collected values and explicit fallbacks", () => {
  assert.equal(
    renderVariables(
      "{{ first_name }} {{last_name}} {{email}} {{phone}} {{contact_id}} {{locale}} {{last_text_input}} {{subscribed}}",
      {
        first_name: "Jules",
        last_name: "Smith",
        email: "j@example.com",
        phone: "+20123456789",
        contact_id: "contact",
        locale: "en_US",
        last_text_input: "Hi",
        subscribed: "unknown",
      },
    ),
    "Jules Smith j@example.com +20123456789 contact en_US Hi unknown",
  );
  assert.equal(
    renderMessage("Hi {{first_name}}. {{email}}", undefined, "friend"),
    "Hi friend. ",
  );
  assert.equal(
    automationSchema.safeParse({
      ...commentDraft,
      dm: "{{email}} {{full_name}}",
    }).success,
    true,
  );
  const [comment] = extractComments({
    object: "page",
    entry: [
      {
        id: "page",
        changes: [
          {
            field: "feed",
            value: {
              item: "comment",
              verb: "add",
              comment_id: "c",
              message: "Hi",
              from: { id: "person", name: "Jules Smith" },
            },
          },
        ],
      },
    ],
  });
  assert.equal(comment.firstName, "Jules");
  assert.equal(comment.fullName, "Jules Smith");
});
test("collection validates input without treating a comment or button click as consent", () => {
  assert.equal(collectionValue("email", "no"), null);
  assert.equal(collectionValue("email", " j@example.com "), "j@example.com");
  assert.equal(collectionValue("phone", "hello"), null);
  assert.equal(collectionValue("phone", "+20 123 456 789"), "+20 123 456 789");
  const events = extractMessaging({
    object: "page",
    entry: [
      {
        id: "page",
        messaging: [
          {
            sender: { id: "person" },
            recipient: { id: "page" },
            timestamp: 100,
            postback: { mid: "m1", title: "Shop", payload: "mc:s:root:button" },
          },
          {
            sender: { id: "person" },
            recipient: { id: "page" },
            timestamp: 101,
            message: {
              mid: "m2",
              text: "Help",
              quick_reply: { payload: "mc:s:products:help" },
            },
          },
          {
            sender: { id: "page" },
            recipient: { id: "person" },
            timestamp: 102,
            message: { is_echo: true, text: "Echo" },
          },
        ],
      },
    ],
  });
  assert.equal(events.length, 2);
  assert.equal(events[0].optinStatus, undefined);
  assert.equal(events[1].payload, "mc:s:products:help");
});
test("new messages preserve the graph and connect a specific button", () => {
  const created = addMessage(flow, "help", "next");
  assert.equal(created.patch.messageNodes!.length, 4);
  assert.equal(created.patch.graph!.edges.at(-1)!.sourceHandle, "next");
  assert.equal(created.step, 5);
});
test("dynamic content refuses internal endpoints, redirects by contract and executable branches", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "192.168.0.1",
    "172.16.0.1",
    "198.18.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4("8.8.8.8"), true);
  assert.throws(() =>
    dynamicEndpoint("https://evil.example/path", "https://approved.example"),
  );
  assert.throws(() =>
    dynamicEndpoint(
      "https://user:password@approved.example/path",
      "https://approved.example",
    ),
  );
  assert.throws(() =>
    dynamicEndpoint("https://127.0.0.1/path", "https://127.0.0.1"),
  );
  assert.equal(
    dynamicEndpoint("https://approved.example/path", "https://approved.example")
      .origin,
    "https://approved.example",
  );
  assert.throws(() =>
    dynamicBlock({ id: "d", type: "dynamic", url: "https://approved.example" }),
  );
  assert.throws(() => dynamicBlock(nodes[0].blocks[0]));
  assert.equal(
    dynamicBlock({ id: "t", type: "text", text: "Hello", buttons: [] }).type,
    "text",
  );
});

test("variable chips preserve serialized values and leave unknown or unfinished text untouched", async () => {
  const { variableTextParts } = await import("../lib/message-variables");
  const text = "إزيك {{ first_name }} ❤️ {{email}} {{unknown}} {{last_";
  const parts = variableTextParts(text);
  assert.equal(parts.map((part) => part.text).join(""), text);
  assert.deepEqual(
    parts.filter((part) => part.type === "variable").map((part) => part.label),
    ["First Name", "Email"],
  );
  assert.equal(parts.at(-1)!.text, " {{unknown}} {{last_");
});
test("variable text limits never split a recognized placeholder", async () => {
  const { limitVariableText } = await import("../lib/message-variables");
  assert.equal(limitVariableText("Hi {{first_name}}!", 10), "Hi ");
  assert.equal(
    limitVariableText("Hi {{first_name}}!", 17),
    "Hi {{first_name}}",
  );
  assert.equal(limitVariableText("hello", 3), "hel");
});
