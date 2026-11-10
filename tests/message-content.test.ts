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
  contentIssue,
  messageSendMode,
  nodeOutputs,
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
import {
  addMessage,
  duplicateContentBlock,
  reorderMessageButtons,
} from "../lib/message-editing";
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
test("empty message drafts save while publication and evaluation require content", () => {
  for (const id of ["private-reply", "products"]) {
    const draft = structuredClone(flow);
    const node = draft.messageNodes!.find((node) => node.id === id)!;
    node.blocks = [];
    node.quickReplies = [];
    if (id === "private-reply") {
      draft.dm = "";
      draft.link = "";
    }
    assert.equal(automationSchema.safeParse(draft).success, true);
    assert.equal(contentIssue(draft, { allowEmpty: true }), null);
    assert.match(contentIssue(draft)!, /Add a content block/);
    assert.match(commentGraphIssue(draft)!, /Add a content block/);
  }
  assert.equal(
    automationSchema.safeParse({
      ...commentDraft,
      dm: "",
      messageNodes: undefined,
    }).success,
    false,
  );
});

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
  assert.equal(commentGraphIssue({ ...flow, platform: "instagram" }), null);
  const bad = structuredClone(flow);
  bad.messageNodes![0].blocks.push({ id: "wait", type: "delay", seconds: 3 });
  assert.match(commentGraphIssue(bad)!, /one message/);
});
test("Instagram initial private replies retain buttons and quick replies in one comment-addressed DM", () => {
  const instagram = { ...flow, platform: "instagram" as const };
  assert.equal(automationSchema.safeParse(instagram).success, true);
  assert.equal(commentGraphIssue(instagram), null);
  const root = nodes[0];
  const message = contentMessage(root.blocks[0], root, "session", {});
  const request = deliveryRequest({
    platform: "instagram",
    accountId: "ig-account",
    commentId: "comment",
    action: "dm",
    text: "",
    message,
  });
  assert.deepEqual(request, {
    path: "ig-account/messages",
    body: { recipient: { comment_id: "comment" }, message },
  });
  const quickRoot: MessageNode = {
    ...root,
    blocks: [
      { id: "intro", type: "text", text: "Want the guide?", buttons: [] },
    ],
    quickReplies: [
      { id: "shop", title: "Send guide", action: "node", url: "" },
    ],
  };
  assert.equal(
    commentGraphIssue({
      ...instagram,
      messageNodes: [quickRoot, ...nodes.slice(1)],
    }),
    null,
  );
  assert.deepEqual(
    contentMessage(quickRoot.blocks[0], quickRoot, "session", {}),
    {
      text: "Want the guide?",
      quick_replies: [
        {
          content_type: "text",
          title: "Send guide",
          payload: "mc:session:private-reply:shop",
        },
      ],
    },
  );
});
test("comment flows keep private replies distinct from window messages, including legacy nodes", () => {
  assert.equal(messageSendMode(nodes[0]), "private_reply");
  assert.equal(messageSendMode(nodes[1]), "within_window");
  const invalidRoot = structuredClone(flow);
  invalidRoot.messageNodes![0].sendMode = "within_window";
  assert.match(
    contentIssue(invalidRoot)!,
    /first message.*Send as a Private Reply/,
  );
  assert.equal(automationSchema.safeParse(invalidRoot).success, false);
  const invalidFollowup = structuredClone(flow);
  invalidFollowup.messageNodes![1].sendMode = "private_reply";
  assert.match(
    contentIssue(invalidFollowup)!,
    /Follow-up messages must use Send within 24-hour window/,
  );
  const job = {
    platform: "instagram" as const,
    accountId: "ig",
    commentId: "comment",
    action: "dm" as const,
    text: "Hello",
  };
  assert.throws(
    () => deliveryRequest({ ...job, sendMode: "within_window" }),
    /verified recipient/,
  );
  assert.throws(
    () =>
      deliveryRequest({
        ...job,
        sendMode: "private_reply",
        recipientId: "person",
      }),
    /addressed to a comment/,
  );
  const windowRequest = deliveryRequest({
    ...job,
    sendMode: "within_window",
    recipientId: "person",
  });
  assert.ok("recipient" in windowRequest.body);
  assert.deepEqual(windowRequest.body.recipient, { id: "person" });
});
test("Instagram initial image replies are supported while collection and multi-message content remain blocked", () => {
  const root: MessageNode = {
    id: "private-reply",
    name: "Image",
    quickReplies: [],
    blocks: [
      {
        id: "image",
        type: "image",
        url: "https://example.com/image.png",
        name: "Guide",
      },
    ],
  };
  const draft: Partial<Automation> = {
    platform: "instagram",
    messageNodes: [root],
  };
  assert.equal(contentIssue(draft), null);
  const card: MessageNode = {
    ...root,
    blocks: [
      {
        id: "card",
        type: "card",
        cards: [
          {
            id: "guide",
            title: "Guide",
            subtitle: "",
            imageUrl: "https://example.com/image.png",
            buttons: [
              {
                id: "site",
                title: "Open guide",
                action: "url",
                url: "https://example.com",
              },
            ],
          },
        ],
      },
    ],
  };
  assert.equal(contentIssue({ ...draft, messageNodes: [card] }), null);
  assert.match(
    contentIssue({
      ...draft,
      messageNodes: [{ ...root, blocks: [...root.blocks, ...card.blocks] }],
    })!,
    /one message/,
  );
  assert.match(
    contentIssue({
      ...draft,
      messageNodes: [
        {
          ...root,
          blocks: [
            {
              id: "email",
              type: "collection",
              prompt: "Email?",
              field: "email",
              retry: "Try again",
            },
          ],
        },
      ],
    })!,
    /initial private reply supports/,
  );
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
  assert.equal(created.patch.messageNodes!.at(-1)!.sendMode, "within_window");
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

test("duplicating a message gives nested content fresh IDs and preserves outgoing branches without adding an incoming edge", async () => {
  const { duplicateMessage } = await import("../lib/message-editing");
  const original = structuredClone(flow);
  original.messageNodes![0].sendMode = "private_reply";
  const copied = duplicateMessage(original, "private-reply")!;
  const result = copied.patch.messageNodes!.at(-1)!;
  assert.equal(result.name, "Welcome (copy)");
  assert.notEqual(result.id, "private-reply");
  assert.equal(result.sendMode, "within_window");
  assert.equal(result.blocks[0].type, "text");
  if (result.blocks[0].type !== "text")
    throw Error("Expected copied text block");
  assert.notEqual(result.blocks[0].id, nodes[0].blocks[0].id);
  assert.notEqual(result.blocks[0].buttons[0].id, "shop");
  assert.equal(result.blocks[0].buttons[1].url, "https://example.com");
  assert.equal(
    copied.patch.graph!.edges.some((edge) => edge.target === result.id),
    false,
  );
  const branch = copied.patch.graph!.edges.find(
    (edge) => edge.source === result.id,
  )!;
  assert.equal(branch.sourceHandle, result.blocks[0].buttons[0].id);
  assert.equal(branch.target, "products");
  result.blocks[0].text = "Changed only on the copy";
  assert.equal(
    original.messageNodes![0].blocks[0].type === "text" &&
      original.messageNodes![0].blocks[0].text,
    "Hi {{first_name}}",
  );
  assert.equal(duplicateMessage(original, "comment-trigger"), null);
  assert.equal(duplicateMessage(original, "public-response"), null);
  assert.equal(copied.step, original.messageNodes!.length + 2);
});

test("message copies refresh gallery and quick-reply identities and remap every output", async () => {
  const { duplicateMessage } = await import("../lib/message-editing");
  const original = structuredClone(flow);
  original.messageNodes![1].blocks = [
    {
      id: "gallery",
      type: "gallery",
      cards: [
        {
          id: "card",
          title: "Offer",
          subtitle: "Details",
          imageUrl: "https://example.com/offer.png",
          buttons: [
            { id: "card-button", title: "More", action: "node", url: "" },
          ],
        },
      ],
    },
  ];
  original.graph!.edges.push({
    id: "card-output",
    source: "products",
    sourceHandle: "card-button",
    target: "help",
  });
  const copied = duplicateMessage(original, "products")!;
  const message = copied.patch.messageNodes!.at(-1)!;
  const gallery = message.blocks[0];
  if (gallery.type !== "gallery") throw Error("Expected a copied gallery");
  assert.notEqual(gallery.id, "gallery");
  assert.notEqual(gallery.cards[0].id, "card");
  assert.notEqual(gallery.cards[0].buttons[0].id, "card-button");
  assert.notEqual(message.quickReplies[0].id, "help");
  assert.deepEqual(
    new Set(
      copied.patch
        .graph!.edges.filter((edge) => edge.source === message.id)
        .map((edge) => edge.sourceHandle),
    ),
    new Set([gallery.cards[0].buttons[0].id, message.quickReplies[0].id]),
  );
  assert.equal(gallery.cards[0].imageUrl, "https://example.com/offer.png");
});

test("reordering buttons preserves identities and outgoing branches", () => {
  const buttons =
    nodes[0].blocks[0].type === "text" ? nodes[0].blocks[0].buttons : [];
  const moved = reorderMessageButtons(buttons, "site", 0);
  assert.deepEqual(
    moved.map((button) => button.id),
    ["site", "shop"],
  );
  assert.equal(moved[0], buttons[1]);
  assert.equal(moved[1], buttons[0]);
  assert.deepEqual(
    buttons.map((button) => button.id),
    ["shop", "site"],
  );
  for (const index of [-1, 2, 0.5, NaN])
    assert.equal(reorderMessageButtons(buttons, "site", index), buttons);
  assert.equal(reorderMessageButtons(buttons, "unknown", 0), buttons);
  assert.equal(reorderMessageButtons(buttons, "shop", 0), buttons);
  const reordered = {
    ...flow,
    messageNodes: [
      { ...nodes[0], blocks: [{ ...nodes[0].blocks[0], buttons: moved }] },
      ...nodes.slice(1),
    ],
  };
  assert.equal(commentGraphIssue(reordered), null);
  assert.equal(
    reordered.graph?.edges.find((edge) => edge.sourceHandle === "shop")?.target,
    "products",
  );
});

test("quick replies reject button templates and media as their final block", () => {
  for (const platform of ["instagram", "facebook"] as const) {
    const source = structuredClone(flow);
    source.platform = platform;
    const node = source.messageNodes![1];
    assert.equal(contentIssue(source), null);
    if (node.blocks[0].type !== "text") throw Error("Expected text");
    node.blocks[0].buttons = [
      { id: "mixed", title: "More", action: "node", url: "" },
    ];
    assert.match(contentIssue(source)!, /text block without buttons/);
    assert.equal(automationSchema.safeParse(source).success, false);
    assert.throws(
      () => contentMessage(node.blocks[0], node, "session", {}),
      /text block without buttons/,
    );
    node.blocks[0] = {
      id: "photo",
      type: "image",
      url: "https://example.com/photo.png",
      name: "Photo",
    };
    assert.match(contentIssue(source)!, /text block without buttons/);
  }
});

test("duplicating content regenerates nested identities and preserves branch targets", () => {
  const source = structuredClone(flow);
  const node = source.messageNodes![1];
  node.quickReplies = [];
  node.blocks = [
    {
      id: "offer",
      type: "gallery",
      cards: [
        {
          id: "offer-card",
          title: "Offer",
          subtitle: "Details",
          imageUrl: "",
          buttons: [
            { id: "offer-button", title: "More", action: "node", url: "" },
          ],
        },
      ],
    },
  ];
  source.graph!.edges.push({
    id: "offer-branch",
    source: node.id,
    sourceHandle: "offer-button",
    target: "help",
  });
  source.graph!.edges = source.graph!.edges.filter(
    (edge) => edge.sourceHandle !== "help",
  );
  const patch = duplicateContentBlock(source, node.id, "offer")!;
  const blocks = patch.messageNodes![1].blocks;
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0], node.blocks[0]);
  const copy = blocks[1];
  if (copy.type !== "gallery") throw Error("Expected copied gallery");
  assert.notEqual(copy.id, "offer");
  assert.notEqual(copy.cards[0].id, "offer-card");
  assert.notEqual(copy.cards[0].buttons[0].id, "offer-button");
  assert.equal(
    patch.graph!.edges.find(
      (edge) => edge.sourceHandle === copy.cards[0].buttons[0].id,
    )?.target,
    "help",
  );
  assert.equal(
    patch.graph!.edges.find((edge) => edge.id === "offer-branch")?.sourceHandle,
    "offer-button",
  );
  assert.equal(commentGraphIssue({ ...source, ...patch }), null);
  assert.equal(node.blocks.length, 1);
  assert.equal(duplicateContentBlock(source, "private-reply", "welcome"), null);
});

test("node outputs keep independent buttons, subscription and Next Step branches", () => {
  const message: MessageNode = {
    ...nodes[1],
    blocks: [
      {
        id: "offer",
        type: "text",
        text: "Our offers",
        buttons: [{ id: "shop", title: "Shop", action: "node", url: "" }],
      },
      {
        id: "subscribe",
        type: "messenger_list",
        title: "Subscribe",
        imageUrl: "https://example.com/image.png",
        timezone: "UTC",
      },
    ],
    quickReplies: [],
  };
  assert.deepEqual(
    nodeOutputs(message).map((output) => output.id),
    ["shop", "optin", "next"],
  );
  const draft = {
    ...flow,
    messageNodes: [nodes[0], message, nodes[2]],
    graph: {
      ...flow.graph!,
      edges: [
        { id: "root", source: "comment-trigger", target: "private-reply" },
        {
          id: "shop-root",
          source: "private-reply",
          sourceHandle: "shop",
          target: "products",
        },
        ...["shop", "optin", "next"].map((handle) => ({
          id: handle,
          source: "products",
          sourceHandle: handle,
          target: "help",
        })),
      ],
    },
  };
  assert.equal(automationSchema.safeParse(draft).success, true);
  assert.equal(commentGraphIssue(draft), null);
  assert.equal(
    commentGraphIssue({
      ...draft,
      graph: {
        ...draft.graph,
        edges: [
          ...draft.graph.edges,
          {
            id: "bad",
            source: "help",
            sourceHandle: "optin",
            target: "products",
          },
        ],
      },
    }),
    "Connect a message from a valid button or next-step output.",
  );
});

test("creating a node at a connector drop preserves existing branches and clamps its position", () => {
  const result = addMessage(flow, "products", "next", { x: 12000, y: -6000 });
  const added = result.patch.messageNodes!.at(-1)!;
  assert.deepEqual(result.patch.graph!.positions[added.id], {
    x: 10000,
    y: -5000,
  });
  assert.ok(
    result.patch.graph!.edges.some(
      (edge) => edge.sourceHandle === "help" && edge.target === "help",
    ),
  );
  assert.equal(
    result.patch.graph!.edges.find(
      (edge) => edge.source === "products" && edge.sourceHandle === "next",
    )?.target,
    added.id,
  );
});
