"use client";
import Select, { SelectItem } from "./select";
import { useState, type ReactNode } from "react";
import type { Automation } from "@/lib/types";
import {
  branchTarget,
  messageNodes,
  messageSendMode,
  nodeOutputs,
  supportsInitialPrivateReply,
  supportsQuickReplies,
  type ContentBlock,
  type MessageButton,
  type MessageCard,
  type MessageNode,
} from "@/lib/message-content";
import {
  addMessage,
  addStep,
  connectMessage,
  duplicateContentBlock,
  reorderMessageButtons,
} from "@/lib/message-editing";
import { commentFlow } from "@/lib/flow";
import VariableTextarea from "./variable-textarea";
import { Icon, type IconName } from "./icons";
import MessageButtons from "./message-buttons";
import MessageActionDialog from "./message-action-dialog";
import DelayBlockEditor from "./delay-block-editor";
import { stepChoices } from "@/lib/automation-steps";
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
const contentIcons: Record<ContentBlock["type"], IconName> = {
  text: "list",
  image: "image",
  delay: "clock",
  collection: "users",
  file: "file",
  audio: "audio",
  video: "video",
  card: "grid",
  gallery: "grid",
  messenger_list: "messenger",
  dynamic: "globe",
};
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
  const [nextStep, setNextStep] = useState<{
    handle: string;
    label: string;
    anchor: HTMLElement;
  } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [blockActions, setBlockActions] = useState<string | null>(null);
  const [addAnchor, setAddAnchor] = useState<HTMLElement | null>(null);
  const nodes = messageNodes(a),
    node = nodes.find((n) => n.id === nodeId) || nodes[0];
  const root = node.id === "private-reply";
  const privateReply = messageSendMode(node) === "private_reply";
  function change(next: MessageNode) {
    const validOutputs = new Set(nodeOutputs(next).map((output) => output.id));
    const graph = commentFlow(a);
    const edges = graph.edges.filter(
      (e) =>
        e.source !== node.id ||
        !e.sourceHandle ||
        validOutputs.has(e.sourceHandle),
    );
    onChange({
      messageNodes: nodes.map((n) => (n.id === node.id ? next : n)),
      ...(root
        ? {
            dm:
              next.blocks[0]?.type === "text"
                ? next.blocks[0].text.slice(0, 900)
                : next.blocks.length
                  ? "Message content"
                  : "",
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
  function canMove(blockId: string, position: number) {
    const blocks = reorderMessageButtons(node.blocks, blockId, position);
    return (
      blocks === node.blocks ||
      ((!node.quickReplies.length ||
        supportsQuickReplies({ ...node, blocks })) &&
        !blocks
          .slice(0, -1)
          .some(
            (block) =>
              block.type === "collection" || block.type === "messenger_list",
          ) &&
        blocks.at(-1)?.type !== "delay")
    );
  }
  function moveBlock(blockId: string, position: number) {
    if (!privateReply && !disabled && canMove(blockId, position))
      change({
        ...node,
        blocks: reorderMessageButtons(node.blocks, blockId, position),
      });
    setMoving(null);
    setBlockActions(null);
  }
  function choose(
    source: string,
    handle: string,
    value: string,
    type: "text" | "delay" | "collection" = "text",
  ) {
    if (value === "new") {
      const { patch, step } = addMessage(a, source, handle);
      if (type !== "text") {
        const added = patch.messageNodes!.at(-1)!;
        added.blocks =
          type === "delay"
            ? [blankBlock("delay"), blankBlock("text")]
            : [blankBlock("collection")];
      }
      setNextStep(null);
      onChange(patch);
      onSelect(step);
    } else {
      onChange(connectMessage(a, source, handle, value));
      setNextStep(null);
    }
  }
  function actionOptions(handle: string) {
    const selected = branchTarget(a, node.id, handle) || "";
    const targets = [...nodes, ...(a.steps || [])];
    const selectedIndex = nodes.findIndex((n) => n.id === selected);
    const validTargets = targets.filter((target) => {
      if (target.id === "private-reply" || target.id === node.id) return false;
      const visited = new Set<string>();
      const reaches = (id: string): boolean => {
        if (id === node.id) return true;
        if (visited.has(id)) return false;
        visited.add(id);
        return (a.graph?.edges || [])
          .filter((e) => e.source === id)
          .some((e) => reaches(e.target));
      };
      return !reaches(target.id);
    });
    return (
      <div className="message-action-options">
        {selected && (
          <div className="connected-action">
            <span>
              Connected to{" "}
              <strong>{targets.find((n) => n.id === selected)?.name}</strong>
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setNextStep(null);
                onSelect(
                  selectedIndex >= 0
                    ? selectedIndex + 2
                    : 100 + (a.steps || []).findIndex((s) => s.id === selected),
                );
              }}
            >
              {selectedIndex >= 0 ? "Edit message" : "Edit step"}
            </button>
            <button
              type="button"
              className="text-button danger-text"
              disabled={disabled}
              onClick={() => choose(node.id, handle, "")}
            >
              Disconnect
            </button>
          </div>
        )}
        <button
          type="button"
          className="message-action-option"
          disabled={disabled || nodes.length >= 50}
          onClick={() => choose(node.id, handle, "new")}
        >
          <Icon
            name={a.platform === "facebook" ? "messenger" : "instagram"}
            size={26}
          />
          <span>
            {a.platform === "facebook" ? "Messenger" : "Instagram"}
            <small>Create a new message</small>
          </span>
        </button>
        {stepChoices.map((choice) => (
          <button
            key={choice.type}
            type="button"
            className="message-action-option"
            disabled={disabled || (a.steps?.length || 0) >= 50}
            onClick={() => {
              const added = addStep(a, choice.type, node.id, handle);
              if (added) {
                setNextStep(null);
                onChange(added.patch);
                onSelect(added.step);
              }
            }}
          >
            <Icon
              name={choice.type === "smart_delay" ? "clock" : "plus"}
              size={26}
            />
            <span>{choice.label}</span>
          </button>
        ))}
        <button
          type="button"
          className="message-action-option"
          disabled={disabled || nodes.length >= 50}
          onClick={() => choose(node.id, handle, "new", "collection")}
        >
          <Icon name="users" size={26} />
          <span>
            Data Collection<small>Ask a question and save the answer</small>
          </span>
        </button>
        <details className="existing-step-picker">
          <summary>
            <Icon name="click" size={26} />
            Select Existing Step
          </summary>
          <div>
            {validTargets.map((n) => (
              <button
                key={n.id}
                type="button"
                className="message-action-option"
                disabled={disabled}
                onClick={() => choose(node.id, handle, n.id)}
              >
                <Icon name="comment" size={20} />
                <span>{n.name}</span>
                {selected === n.id && <Icon name="check" size={18} />}
              </button>
            ))}
            {!validTargets.length && (
              <p className="field-hint">
                Create a message to connect an existing step.
              </p>
            )}
          </div>
        </details>
      </div>
    );
  }
  function target(handle: string, label: string) {
    const selected = branchTarget(a, node.id, handle);
    return (
      <div className="branch-target">
        <span>{label}</span>
        <button
          type="button"
          className="next-step-trigger"
          disabled={disabled}
          onClick={(event) =>
            setNextStep({ handle, label, anchor: event.currentTarget })
          }
        >
          {[...nodes, ...(a.steps || [])].find((n) => n.id === selected)
            ?.name || "Choose next step"}
          <Icon name="right" size={16} />
        </button>
      </div>
    );
  }
  function buttons(
    items: MessageButton[],
    set: (items: MessageButton[]) => void,
    quick = false,
    children?: ReactNode,
    addDisabled = false,
    addHint?: string,
  ) {
    return (
      <MessageButtons
        key={node.id}
        items={items}
        onChange={set}
        quick={quick}
        disabled={disabled}
        addDisabled={addDisabled}
        addHint={addHint}
        connected={(button) =>
          button.action === "url"
            ? !!button.url
            : !!branchTarget(a, node.id, button.id)
        }
        renderTarget={(button) => actionOptions(button.id)}
      >
        {children}
      </MessageButtons>
    );
  }

  return (
    <div className="message-composer">
      <details className="delivery-method-details">
        <summary>Delivery rules</summary>
        <label className="field-label sr-only" htmlFor={`send-mode-${node.id}`}>
          Delivery method
        </label>
        <Select
          id={`send-mode-${node.id}`}
          value={messageSendMode(node)}
          disabled={disabled}
          onValueChange={(value) =>
            change({
              ...node,
              sendMode: value as MessageNode["sendMode"],
            })
          }
          aria-describedby={`send-mode-hint-${node.id}`}
        >
          <SelectItem value="private_reply" disabled={!root || !privateReply}>
            Send as a Private Reply
          </SelectItem>
          <SelectItem value="within_window" disabled={root && privateReply}>
            Send within 24-hour window
          </SelectItem>
        </Select>
        <p className="field-hint" id={`send-mode-hint-${node.id}`}>
          {privateReply
            ? "Required for a comment trigger: one private message within 7 days of the comment. Sending it does not open the 24-hour window."
            : "Delivered only within 24 hours of the contact’s latest verified reply, postback button click, or quick reply. A comment or website-button click does not open this window."}
        </p>
        {privateReply && (
          <p className="field-hint">
            One initial message is sent as a private reply. Further steps wait
            for a button click or a response.
          </p>
        )}
        {a.platform === "instagram" && privateReply && (
          <p className="info-note">
            Sent as a private reply to the comment. You can include buttons or
            quick replies. Opening a website button does not allow follow-up
            messages; the contact must reply or tap a conversation button.
          </p>
        )}
        {privateReply && node.blocks.length > 0 && (
          <label className="field-label">
            Initial message format
            <Select
              value={node.blocks[0].type}
              disabled={disabled}
              onValueChange={(value) =>
                change({
                  ...node,
                  blocks: [blankBlock(value as ContentBlock["type"])],
                  quickReplies: [],
                })
              }
            >
              {contentTypes
                .filter(([type]) =>
                  supportsInitialPrivateReply(a.platform, type),
                )
                .map(([type, label]) => (
                  <SelectItem key={type} value={type}>
                    {label}
                  </SelectItem>
                ))}
            </Select>
            <span className="field-hint">
              Changing format resets this initial message. Add blocks to a
              follow-up to keep existing content.
            </span>
          </label>
        )}
      </details>
      {!node.blocks.length && (
        <div className="message-composer-empty" role="status">
          <span>Use the buttons below to add text and pictures.</span>
          {privateReply && (
            <button
              type="button"
              className="button"
              disabled={disabled}
              onClick={(event) => setAddAnchor(event.currentTarget)}
            >
              <Icon name="plus" size={16} />
              Add content
            </button>
          )}
        </div>
      )}
      {node.blocks.map((block, index) => (
        <section
          className={`content-block-editor ${block.type === "text" ? "text-message-block" : ["image", "file", "audio", "video"].includes(block.type) ? "media-message-block" : ""} ${blockActions === block.id ? "has-block-actions" : ""}`}
          key={block.id}
          onBlurCapture={(event) => {
            if (
              blockActions === block.id &&
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              setBlockActions(null);
              setMoving(null);
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              (moving === block.id || blockActions === block.id)
            ) {
              event.stopPropagation();
              setMoving(null);
              setBlockActions(null);
            }
          }}
          onDragOver={(event) => {
            if (
              event.dataTransfer.types.includes("application/x-message-block")
            )
              event.preventDefault();
          }}
          onDrop={(event) => {
            const id = event.dataTransfer.getData(
              "application/x-message-block",
            );
            if (id) {
              event.preventDefault();
              moveBlock(id, index);
            }
          }}
        >
          <div className="content-block-heading sr-only">
            <strong>
              {contentTypes.find(([type]) => type === block.type)?.[1]}
            </strong>
          </div>
          <button
            type="button"
            className="mobile-block-actions-trigger"
            aria-label={`${block.type} block ${index + 1} actions`}
            aria-expanded={blockActions === block.id}
            onClick={() => {
              setBlockActions(blockActions === block.id ? null : block.id);
              setMoving(null);
            }}
          >
            <Icon name="more" size={22} />
          </button>
          <div
            className="content-block-tools"
            role="group"
            aria-label={`${block.type} block ${index + 1} controls`}
          >
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove ${block.type} block ${index + 1}`}
              title="Delete block"
              disabled={disabled}
              onClick={() => {
                setBlockActions(null);
                change({
                  ...node,
                  blocks: node.blocks.filter((b) => b.id !== block.id),
                  quickReplies:
                    index === node.blocks.length - 1 ? [] : node.quickReplies,
                });
              }}
            >
              <Icon name="close" size={17} />
              <span className="content-block-tool-label">Delete</span>
            </button>
            <button
              type="button"
              className="icon-button block-move-handle"
              draggable={!disabled && !privateReply && node.blocks.length > 1}
              aria-label={`Move ${block.type} block ${index + 1}`}
              aria-expanded={moving === block.id}
              title="Drag to move, or click for move options"
              disabled={disabled || privateReply || node.blocks.length < 2}
              onDragStart={(event) => {
                event.dataTransfer.setData(
                  "application/x-message-block",
                  block.id,
                );
                event.dataTransfer.effectAllowed = "move";
              }}
              onClick={() => setMoving(moving === block.id ? null : block.id)}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  moveBlock(
                    block.id,
                    index + (event.key === "ArrowUp" ? -1 : 1),
                  );
                }
              }}
            >
              <Icon name="grip" size={19} />
              <span className="content-block-tool-label">Move</span>
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Duplicate ${block.type} block ${index + 1}`}
              title={
                privateReply
                  ? "The initial private reply contains one message"
                  : "Duplicate block"
              }
              disabled={
                disabled ||
                privateReply ||
                node.blocks.length >= 20 ||
                block.type === "collection" ||
                block.type === "messenger_list"
              }
              onClick={() => {
                const patch = duplicateContentBlock(a, node.id, block.id);
                if (patch) onChange(patch);
                setBlockActions(null);
              }}
            >
              <Icon name="copy" size={18} />
              <span className="content-block-tool-label">Duplicate</span>
            </button>
            {moving === block.id && (
              <div
                className="block-move-menu"
                role="group"
                aria-label="Move content block"
              >
                <button
                  type="button"
                  disabled={index === 0 || !canMove(block.id, index - 1)}
                  onClick={() => moveBlock(block.id, index - 1)}
                >
                  Move up
                </button>
                <button
                  type="button"
                  disabled={
                    index === node.blocks.length - 1 ||
                    !canMove(block.id, index + 1)
                  }
                  onClick={() => moveBlock(block.id, index + 1)}
                >
                  Move down
                </button>
              </div>
            )}
          </div>
          {block.type === "text" &&
            buttons(
              block.buttons,
              (items) => blockChange(index, { ...block, buttons: items }),
              false,
              <VariableTextarea
                bubble
                disabled={disabled}
                id={`text-${block.id}`}
                label={privateReply ? "Private reply text" : "Message text"}
                value={block.text}
                maxLength={block.buttons.length ? 640 : 1000}
                onChange={(text) => blockChange(index, { ...block, text })}
              />,
              index === node.blocks.length - 1 && node.quickReplies.length > 0,
              "Remove quick replies before adding buttons to this text block.",
            )}

          {(block.type === "image" ||
            block.type === "file" ||
            block.type === "audio" ||
            block.type === "video") && (
            <div className="media-block-fields">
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
            </div>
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
              {target("optin", "After subscription")}
            </>
          )}
          {block.type === "delay" && (
            <DelayBlockEditor
              seconds={block.seconds}
              disabled={disabled}
              onChange={(seconds) => blockChange(index, { ...block, seconds })}
            />
          )}
          {block.type === "collection" && (
            <>
              <VariableTextarea
                disabled={disabled}
                id={`prompt-${block.id}`}
                label="Question"
                rows={2}
                value={block.prompt}
                onChange={(prompt) => blockChange(index, { ...block, prompt })}
              />
              <label className="field-label">
                Save answer to
                <Select
                  value={block.field}
                  onValueChange={(value) =>
                    blockChange(index, {
                      ...block,
                      field: value as typeof block.field,
                    })
                  }
                >
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="phone">Phone</SelectItem>
                  <SelectItem value="full_name">Full Name</SelectItem>
                  <SelectItem value="last_text_input">
                    Last Text Input
                  </SelectItem>
                </Select>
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
      {(supportsQuickReplies(node) || node.quickReplies.length > 0) &&
        buttons(
          node.quickReplies,
          (items) => change({ ...node, quickReplies: items }),
          true,
          undefined,
          !supportsQuickReplies(node),
          "Quick replies can only follow a text block without buttons.",
        )}
      {!privateReply && (
        <div className="content-palette">
          <p>Add one of the content blocks:</p>
          {node.quickReplies.length > 0 && !privateReply && (
            <p className="field-hint">
              New content is added before the final text so its quick replies
              stay attached.
            </p>
          )}
          <div className="content-type-picker" aria-label="Add content block">
            {contentTypes
              .filter(
                ([type]) =>
                  (!privateReply ||
                    supportsInitialPrivateReply(a.platform, type)) &&
                  (a.platform !== "instagram" ||
                    !["file", "messenger_list"].includes(type)),
              )
              .map(([type, label, description]) => (
                <button
                  key={type}
                  type="button"
                  disabled={
                    disabled ||
                    (privateReply && node.blocks.length > 0) ||
                    node.blocks.length >= (type === "delay" ? 19 : 20) ||
                    (node.quickReplies.length > 0 &&
                      ["collection", "messenger_list"].includes(type)) ||
                    node.blocks.some(
                      (block) =>
                        block.type === "collection" ||
                        block.type === "messenger_list",
                    ) ||
                    (type === "collection" &&
                      node.blocks.some(
                        (block) =>
                          (block.type === "text" && block.buttons.length > 0) ||
                          ((block.type === "card" ||
                            block.type === "gallery") &&
                            block.cards.some(
                              (card) => card.buttons.length > 0,
                            )),
                      ))
                  }
                  title={
                    privateReply && node.blocks.length > 0
                      ? "Use a follow-up message for additional content"
                      : undefined
                  }
                  onClick={() => {
                    const block = blankBlock(type);
                    const position = node.quickReplies.length
                      ? node.blocks.length - 1
                      : node.blocks.length;
                    const additions =
                      type === "delay" && !node.quickReplies.length
                        ? [block, blankBlock("text")]
                        : [block];
                    change({
                      ...node,
                      blocks: [
                        ...node.blocks.slice(0, position),
                        ...additions,
                        ...node.blocks.slice(position),
                      ],
                    });
                  }}
                >
                  <Icon name={contentIcons[type]} size={26} />
                  <span>
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
      {!privateReply &&
        target(
          "next",
          node.blocks.some((b) => b.type === "collection")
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
      {nextStep && (
        <MessageActionDialog
          title={nextStep.label}
          anchor={nextStep.anchor}
          onClose={() => setNextStep(null)}
          footer={
            <button
              type="button"
              className="button"
              onClick={() => setNextStep(null)}
            >
              Done
            </button>
          }
        >
          {actionOptions(nextStep.handle)}
        </MessageActionDialog>
      )}
      {privateReply && !node.blocks.length && addAnchor && (
        <MessageActionDialog
          title="Add content"
          anchor={addAnchor}
          onClose={() => setAddAnchor(null)}
          footer={
            <button
              type="button"
              className="button"
              onClick={() => setAddAnchor(null)}
            >
              Done
            </button>
          }
        >
          {contentTypes
            .filter(([type]) => supportsInitialPrivateReply(a.platform, type))
            .map(([type, label, description]) => (
              <button
                key={type}
                type="button"
                className="message-action-option"
                disabled={disabled}
                onClick={() => {
                  change({
                    ...node,
                    blocks: [blankBlock(type)],
                    quickReplies: [],
                  });
                  setAddAnchor(null);
                }}
              >
                <Icon name={contentIcons[type]} size={24} />
                <span>
                  {label}
                  <small>{description}</small>
                </span>
              </button>
            ))}
        </MessageActionDialog>
      )}
    </div>
  );
}
