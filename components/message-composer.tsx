"use client";
import { useState } from "react";
import type { Automation } from "@/lib/types";
import {
  branchTarget,
  messageNodes,
  nodeButtons,
  type ContentBlock,
  type MessageButton,
  type MessageCard,
  type MessageNode,
} from "@/lib/message-content";
import { addMessage, connectMessage } from "@/lib/message-editing";
import { commentFlow } from "@/lib/flow";
import VariableTextarea from "./variable-textarea";
import { Icon } from "./icons";
const uid = () => crypto.randomUUID();
const contentTypes = [
  ["text", "Text", "Text and buttons"],
  ["image", "Image", "Send an image"],
  ["delay", "Delay", "Pause between messages"],
  ["collection", "Data Collection", "Save an email, phone or answer"],
  ["file", "File", "Send a document"],
  ["audio", "Audio", "Send an audio clip"],
  ["video", "Video", "Share a video"],
  ["card", "Card", "Image, text and buttons"],
  ["gallery", "Gallery", "Up to 10 cards"],
  ["messenger_list", "Messenger List", "Request subscription consent"],
  ["dynamic", "Dynamic", "Load content from your server"],
] as const;
function blankCard(): MessageCard {
  return {
    id: uid(),
    title: "New card",
    subtitle: "",
    imageUrl: "",
    buttons: [],
  };
}
function blankBlock(type: ContentBlock["type"]): ContentBlock {
  const id = uid();
  if (type === "text")
    return { id, type, text: "Write your message here.", buttons: [] };
  if (type === "dynamic") return { id, type, url: "" };
  if (type === "messenger_list")
    return {
      id,
      type,
      title: "Get updates in Messenger",
      imageUrl: "",
      timezone: "UTC",
    };
  if (type === "delay") return { id, type, seconds: 3 };
  if (type === "collection")
    return {
      id,
      type,
      prompt: "What is your email address?",
      field: "email",
      retry: "Please enter a valid email address.",
    };
  if (type === "card" || type === "gallery")
    return { id, type, cards: [blankCard()] };
  return { id, type, url: "", name: "" };
}
export default function MessageComposer({
  a,
  nodeId,
  onChange,
  onSelect,
  disabled = false,
}: {
  a: Partial<Automation>;
  nodeId: string;
  onChange: (patch: Partial<Automation>) => void;
  onSelect: (step: number) => void;
  disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const nodes = messageNodes(a),
    node = nodes.find((n) => n.id === nodeId) || nodes[0];
  const root = node.id === "private-reply";
  function change(next: MessageNode) {
    const oldButtons = new Set(nodeButtons(node).map((b) => b.id)),
      newButtons = new Set(
        nodeButtons(next)
          .filter((b) => b.action === "node")
          .map((b) => b.id),
      );
    const graph = commentFlow(a);
    const edges = graph.edges.filter(
      (e) =>
        e.source !== node.id ||
        !e.sourceHandle ||
        ((!oldButtons.has(e.sourceHandle) || newButtons.has(e.sourceHandle)) &&
          !(newButtons.size && ["next", "response"].includes(e.sourceHandle))),
    );
    onChange({
      messageNodes: nodes.map((n) => (n.id === node.id ? next : n)),
      ...(root
        ? {
            dm:
              next.blocks[0]?.type === "text"
                ? next.blocks[0].text.slice(0, 900)
                : "Message content",
            link: "",
          }
        : {}),
      graph: { version: 1, positions: a.graph?.positions || {}, edges },
    });
  }
  function blockChange(index: number, block: ContentBlock) {
    change({
      ...node,
      blocks: node.blocks.map((b, i) => (i === index ? block : b)),
    });
  }
  function choose(source: string, handle: string, value: string) {
    if (value === "new") {
      const { patch, step } = addMessage(a, source, handle);
      onChange(patch);
      onSelect(step);
    } else onChange(connectMessage(a, source, handle, value));
  }
  function target(handle: string, label: string) {
    const selected = branchTarget(a, node.id, handle) || "";
    return (
      <label className="branch-target">
        <span>{label}</span>
        <select
          aria-label={label}
          value={selected}
          onChange={(e) => choose(node.id, handle, e.target.value)}
        >
          <option value="">Choose next step</option>
          {nodes
            .filter((n) => n.id !== node.id && n.id !== "private-reply")
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          <option value="new">+ Create new message</option>
        </select>
        {selected && (
          <button
            type="button"
            className="text-button"
            onClick={() =>
              onSelect(nodes.findIndex((n) => n.id === selected) + 2)
            }
          >
            Edit message
          </button>
        )}
      </label>
    );
  }
  function buttons(
    items: MessageButton[],
    set: (items: MessageButton[]) => void,
    quick = false,
  ) {
    return (
      <div className="message-buttons-editor">
        {items.map((b, i) => (
          <div className="message-button-editor" key={b.id}>
            <div className="row-actions">
              <input
                aria-label={`${quick ? "Quick reply" : "Button"} ${i + 1} label`}
                value={b.title}
                maxLength={20}
                onChange={(e) =>
                  set(
                    items.map((item) =>
                      item.id === b.id ? { ...b, title: e.target.value } : item,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="icon-button danger-text"
                aria-label={`Remove ${b.title}`}
                onClick={() => set(items.filter((item) => item.id !== b.id))}
              >
                <Icon name="trash" size={15} />
              </button>
            </div>
            {!quick && (
              <select
                aria-label={`Action for ${b.title}`}
                value={b.action}
                onChange={(e) =>
                  set(
                    items.map((item) =>
                      item.id === b.id
                        ? { ...b, action: e.target.value as "node" | "url" }
                        : item,
                    ),
                  )
                }
              >
                <option value="node">Send another message</option>
                <option value="url">Open website</option>
              </select>
            )}
            {b.action === "url" ? (
              <input
                aria-label={`Website URL for ${b.title}`}
                type="url"
                placeholder="https://example.com"
                value={b.url}
                onChange={(e) =>
                  set(
                    items.map((item) =>
                      item.id === b.id ? { ...b, url: e.target.value } : item,
                    ),
                  )
                }
              />
            ) : (
              target(b.id, `Next step for ${b.title}`)
            )}
          </div>
        ))}
        <button
          type="button"
          className="add-content-button"
          disabled={items.length >= (quick ? 13 : 3)}
          onClick={() =>
            set([
              ...items,
              {
                id: uid(),
                title: quick ? "Quick reply" : "New button",
                action: "node",
                url: "",
              },
            ])
          }
        >
          <Icon name="plus" size={15} />{" "}
          {quick ? "Add quick reply" : "Add Button"}
          <small>
            {items.length}/{quick ? 13 : 3}
          </small>
        </button>
      </div>
    );
  }
  return (
    <div className="message-composer">
      {!root && (
        <label className="field-label">
          Message name
          <input
            value={node.name}
            maxLength={80}
            onChange={(e) => change({ ...node, name: e.target.value })}
          />
        </label>
      )}
      {root && (
        <p className="field-hint">
          One initial message is sent as a private reply. Further steps wait for
          a button click or a response.
        </p>
      )}
      {a.platform === "instagram" && root && (
        <p className="info-note">
          Instagram’s first comment reply uses plain text. Connect “After
          contact replies” for buttons and media.
        </p>
      )}
      {node.blocks.map((block, index) => (
        <section className="content-block-editor" key={block.id}>
          <div className="content-block-heading">
            <strong>
              {contentTypes.find(([type]) => type === block.type)?.[1]}
            </strong>
            <div className="row-actions">
              {!root && (
                <>
                  <button
                    type="button"
                    className="text-button"
                    disabled={index === 0}
                    onClick={() => {
                      const blocks = [...node.blocks];
                      [blocks[index - 1], blocks[index]] = [
                        blocks[index],
                        blocks[index - 1],
                      ];
                      change({ ...node, blocks });
                    }}
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    className="icon-button danger-text"
                    aria-label={`Remove ${block.type} block`}
                    disabled={node.blocks.length === 1}
                    onClick={() =>
                      change({
                        ...node,
                        blocks: node.blocks.filter((b) => b.id !== block.id),
                      })
                    }
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
          {block.type === "text" && (
            <>
              <VariableTextarea
                disabled={disabled}
                id={`text-${block.id}`}
                label={root ? "Private reply text" : "Message text"}
                value={block.text}
                maxLength={block.buttons.length ? 640 : 1000}
                onChange={(text) => blockChange(index, { ...block, text })}
              />
              {buttons(block.buttons, (items) =>
                blockChange(index, { ...block, buttons: items }),
              )}
            </>
          )}
          {(block.type === "image" ||
            block.type === "file" ||
            block.type === "audio" ||
            block.type === "video") && (
            <>
              <label className="field-label">
                {block.type} URL
                <input
                  type="url"
                  placeholder="https://…"
                  value={block.url}
                  onChange={(e) =>
                    blockChange(index, { ...block, url: e.target.value })
                  }
                />
              </label>
              <p className="field-hint">
                Use a public HTTPS link to the actual media file.
              </p>
              <label className="field-label">
                Display name
                <input
                  value={block.name}
                  maxLength={100}
                  onChange={(e) =>
                    blockChange(index, { ...block, name: e.target.value })
                  }
                />
              </label>
              {block.type === "image" && block.url.startsWith("https://") && (
                <img
                  className="composer-image"
                  src={block.url}
                  alt={block.name || "Message image"}
                />
              )}
            </>
          )}
          {block.type === "dynamic" && (
            <>
              <label className="field-label">
                Content endpoint
                <input
                  type="url"
                  placeholder="https://your-server.com/message"
                  value={block.url}
                  onChange={(e) =>
                    blockChange(index, { ...block, url: e.target.value })
                  }
                />
              </label>
              <p className="field-hint">
                Your server returns one text, media, or card block. Its origin
                must be enabled by the server administrator.
              </p>
            </>
          )}
          {block.type === "messenger_list" && (
            <>
              <label className="field-label">
                Subscription title
                <input
                  maxLength={65}
                  value={block.title}
                  onChange={(e) =>
                    blockChange(index, { ...block, title: e.target.value })
                  }
                />
              </label>
              <label className="field-label">
                Image URL
                <input
                  type="url"
                  value={block.imageUrl}
                  onChange={(e) =>
                    blockChange(index, { ...block, imageUrl: e.target.value })
                  }
                />
              </label>
              <label className="field-label">
                Customer timezone
                <input
                  placeholder="Africa/Cairo"
                  value={block.timezone}
                  onChange={(e) =>
                    blockChange(index, { ...block, timezone: e.target.value })
                  }
                />
              </label>
              <p className="field-hint">
                Requires Meta marketing-message approval and server activation.
                Consent is saved only after Meta confirms the person opted in.
              </p>
            </>
          )}
          {block.type === "delay" && (
            <label className="field-label">
              Delay in seconds
              <input
                type="number"
                min={1}
                max={60}
                value={block.seconds}
                onChange={(e) =>
                  blockChange(index, {
                    ...block,
                    seconds: Number(e.target.value),
                  })
                }
              />
            </label>
          )}
          {block.type === "collection" && (
            <>
              <VariableTextarea
                disabled={disabled}
                id={`prompt-${block.id}`}
                label="Question"
                value={block.prompt}
                onChange={(prompt) => blockChange(index, { ...block, prompt })}
              />
              <label className="field-label">
                Save answer to
                <select
                  value={block.field}
                  onChange={(e) =>
                    blockChange(index, {
                      ...block,
                      field: e.target.value as typeof block.field,
                    })
                  }
                >
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="full_name">Full Name</option>
                  <option value="last_text_input">Last Text Input</option>
                </select>
              </label>
              <VariableTextarea
                disabled={disabled}
                id={`retry-${block.id}`}
                label="Invalid answer message"
                value={block.retry}
                rows={2}
                onChange={(retry) => blockChange(index, { ...block, retry })}
              />
              <p className="field-hint">
                Waits for a typed answer, validates it, and saves it to the
                contact before continuing.
              </p>
            </>
          )}
          {(block.type === "card" || block.type === "gallery") && (
            <>
              {block.cards.map((card, ci) => {
                const setCard = (next: MessageCard) =>
                  blockChange(index, {
                    ...block,
                    cards: block.cards.map((c) =>
                      c.id === card.id ? next : c,
                    ),
                  });
                return (
                  <div className="message-card-editor" key={card.id}>
                    <div className="row-actions">
                      <strong>Card {ci + 1}</strong>
                      {block.type === "gallery" && (
                        <button
                          type="button"
                          className="text-button danger-text"
                          disabled={block.cards.length === 1}
                          onClick={() =>
                            blockChange(index, {
                              ...block,
                              cards: block.cards.filter(
                                (c) => c.id !== card.id,
                              ),
                            })
                          }
                        >
                          Remove card
                        </button>
                      )}
                    </div>
                    <VariableTextarea
                      disabled={disabled}
                      id={`title-${card.id}`}
                      label="Title"
                      value={card.title}
                      rows={2}
                      maxLength={80}
                      onChange={(title) => setCard({ ...card, title })}
                    />
                    <VariableTextarea
                      disabled={disabled}
                      id={`subtitle-${card.id}`}
                      label="Subtitle"
                      value={card.subtitle}
                      rows={2}
                      maxLength={80}
                      onChange={(subtitle) => setCard({ ...card, subtitle })}
                    />
                    <label className="field-label">
                      Image URL
                      <input
                        type="url"
                        value={card.imageUrl}
                        placeholder="https://…"
                        onChange={(e) =>
                          setCard({ ...card, imageUrl: e.target.value })
                        }
                      />
                    </label>
                    {buttons(card.buttons, (items) =>
                      setCard({ ...card, buttons: items }),
                    )}
                  </div>
                );
              })}
              {block.type === "gallery" && (
                <button
                  type="button"
                  className="add-content-button"
                  disabled={block.cards.length >= 10}
                  onClick={() =>
                    blockChange(index, {
                      ...block,
                      cards: [...block.cards, blankCard()],
                    })
                  }
                >
                  <Icon name="plus" size={15} />
                  Add card ({block.cards.length}/10)
                </button>
              )}
            </>
          )}
        </section>
      ))}
      {buttons(
        node.quickReplies,
        (items) => change({ ...node, quickReplies: items }),
        true,
      )}
      <button
        type="button"
        className="add-content-button"
        aria-expanded={adding}
        onClick={() => setAdding(!adding)}
      >
        <Icon name="plus" size={16} />
        {root ? "Replace content block" : "Add content block"}
      </button>
      {adding && (
        <div className="content-type-picker">
          {contentTypes
            .filter(
              ([type]) =>
                !root || !["delay", "messenger_list", "dynamic"].includes(type),
            )
            .map(([type, label, description]) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  const block = blankBlock(type);
                  change({
                    ...node,
                    blocks: root ? [block] : [...node.blocks, block],
                  });
                  setAdding(false);
                }}
              >
                <strong>{label}</strong>
                <span>{description}</span>
              </button>
            ))}
        </div>
      )}
      {!nodeButtons(node).some((b) => b.action === "node") &&
        target(
          root ? "response" : "next",
          root
            ? "After contact replies"
            : node.blocks.some((b) => b.type === "collection")
              ? "After valid answer"
              : "Next step",
        )}
      <label className="field-label" htmlFor="fallback">
        First-name fallback
      </label>
      <input
        id="fallback"
        value={a.firstNameFallback ?? "there"}
        maxLength={60}
        onChange={(e) => onChange({ firstNameFallback: e.target.value })}
      />
    </div>
  );
}
