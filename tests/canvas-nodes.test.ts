import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CanvasMessageContent } from "../components/canvas-node";
import type { MessageNode } from "../lib/message-content";

test("an empty draft node renders an add-content placeholder", () => {
  const html = renderToStaticMarkup(
    createElement(CanvasMessageContent, {
      message: {
        id: "private-reply",
        name: "Empty reply",
        blocks: [],
        quickReplies: [],
      },
      port: () => null,
    }),
  );
  assert.ok(html.includes("Add content"));
  assert.ok(html.includes("Send as a Private Reply"));
});

test("canvas content retains full message text and stable ports across supported blocks", () => {
  const text =
    "A complete line that should never be clamped.\n".repeat(12) +
    "Hi {{first_name}}";
  const node: MessageNode = {
    id: "message",
    name: "Send Message",
    quickReplies: [{ id: "quick", title: "Help", action: "node", url: "" }],
    blocks: [
      {
        id: "text",
        type: "text",
        text,
        buttons: [{ id: "shop", title: "Shop", action: "node", url: "" }],
      },
      {
        id: "subscribe",
        type: "messenger_list",
        title: "Subscribe",
        imageUrl: "https://example.com/image.png",
        timezone: "UTC",
      },
      {
        id: "image",
        type: "image",
        url: "https://example.com/image.png",
        name: "Image",
      },
      {
        id: "file",
        type: "file",
        url: "https://example.com/file.pdf",
        name: "Guide",
      },
      {
        id: "audio",
        type: "audio",
        url: "https://example.com/audio.mp3",
        name: "Audio",
      },
      {
        id: "video",
        type: "video",
        url: "https://example.com/video.mp4",
        name: "Video",
      },
      { id: "wait", type: "delay", seconds: 5 },
      { id: "dynamic", type: "dynamic", url: "https://example.com/content" },
      {
        id: "cards",
        type: "gallery",
        cards: [
          {
            id: "card",
            title: "Our offer",
            subtitle: "A useful guide",
            imageUrl: "",
            buttons: [{ id: "offer", title: "More", action: "node", url: "" }],
          },
        ],
      },
      {
        id: "collect",
        type: "collection",
        prompt: "Your email?",
        field: "email",
        retry: "Try again",
      },
    ],
  };
  const html = renderToStaticMarkup(
    createElement(CanvasMessageContent, {
      message: node,
      port: (id: string) => createElement("span", { "data-port": id }),
    }),
  );
  assert.equal(
    (html.match(/A complete line that should never be clamped/g) || []).length,
    12,
  );
  for (const id of ["shop", "optin", "offer", "quick"])
    assert.ok(html.includes(`data-port="${id}"`));
  for (const label of [
    "First Name",
    "Subscribe",
    "Get updates",
    "Guide",
    "Audio",
    "Video",
    "Wait 5 seconds",
    "Dynamic content",
    "Our offer",
    "Your email?",
  ])
    assert.ok(html.includes(label), label);
  assert.ok(html.includes('data-variable-token="{{first_name}}"'));
  assert.ok(html.includes("Send within 24-hour window"));
  const initial = renderToStaticMarkup(
    createElement(CanvasMessageContent, {
      message: { ...node, id: "private-reply" },
      port: () => null,
    }),
  );
  assert.ok(initial.includes("Send as a Private Reply"));
});
