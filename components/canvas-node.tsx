"use client";
import { useState, type ReactNode } from "react";
import type { Platform } from "@/lib/types";
import type { MessageNode, MessageButton } from "@/lib/message-content";
import { messageSendModeLabel } from "@/lib/message-content";
import { Icon } from "./icons";
import VariableText from "./variable-text";

function CanvasImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState("");
  return !src || failed === src ? (
    <span className="canvas-media-placeholder">
      <Icon name="image" size={28} />
      {src ? "Image unavailable" : "Image"}
    </span>
  ) : (
    <img
      className="canvas-media-image"
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailed(src)}
    />
  );
}

/** The default canvas frame for every current and future automation step. */
export function CanvasNodeFrame({
  platform,
  title,
  children,
  footer,
  category,
  controlType,
}: {
  platform: Platform;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  category?: string;
  controlType?: string;
}) {
  return (
    <div className="node-card">
      <div className="node-type">
        <span
          className={`node-channel-icon ${controlType === "randomizer" || controlType === "smart_delay" ? "node-control-icon" : platform}`}
        >
          <Icon
            name={
              controlType === "randomizer"
                ? "randomizer"
                : controlType === "smart_delay"
                  ? "clock"
                  : controlType === "trigger"
                    ? "automation"
                    : category
                      ? "flow"
                      : platform === "facebook"
                        ? "messenger"
                        : "instagram"
            }
            weight={
              !category && controlType !== "trigger" && platform === "facebook"
                ? "fill"
                : "regular"
            }
            size={22}
          />
        </span>
        <span className="node-heading">
          {controlType !== "trigger" &&
            controlType !== "randomizer" &&
            controlType !== "smart_delay" && (
              <small>
                {category ||
                  (platform === "facebook" ? "Facebook" : "Instagram")}
              </small>
            )}
          <strong>{title}</strong>
        </span>
      </div>
      <div className="node-body">{children}</div>
      {footer && <div className="node-footer">{footer}</div>}
    </div>
  );
}

export function CanvasMessageContent({
  message,
  port,
}: {
  message: MessageNode;
  port: (id: string, title: string) => ReactNode;
}) {
  function choices(buttons: MessageButton[]) {
    return (
      buttons.length > 0 && (
        <div className="canvas-message-buttons">
          {buttons.map((button) => (
            <div className="node-output canvas-message-button" key={button.id}>
              <span>{button.title}</span>
              {button.action === "node" ? (
                port(button.id, button.title)
              ) : (
                <span className="canvas-link-icon" title={button.url}>
                  <Icon name="external" size={14} />
                </span>
              )}
            </div>
          ))}
        </div>
      )
    );
  }
  return (
    <>
      <span className="node-detail">{messageSendModeLabel(message)}</span>
      {!message.blocks.length && (
        <div className="canvas-empty-message">Add content</div>
      )}
      {message.blocks.map((block) => {
        if (block.type === "text")
          return (
            <div
              key={block.id}
              className="canvas-content-block canvas-text-block"
              data-block-id={block.id}
            >
              <div className="node-message" dir="auto">
                <VariableText text={block.text} />
              </div>
              {choices(block.buttons)}
            </div>
          );
        if (block.type === "messenger_list")
          return (
            <div
              key={block.id}
              className="canvas-content-block canvas-subscription"
              data-block-id={block.id}
            >
              <div className="canvas-block-title" dir="auto">
                <VariableText text={block.title} />
              </div>
              <p>
                Want to get additional messages from us? You can opt out at any
                time.
              </p>
              <div className="node-output canvas-message-button">
                <span>Get updates</span>
                {port("optin", "Get updates")}
              </div>
            </div>
          );
        if (block.type === "card" || block.type === "gallery")
          return (
            <div
              className="canvas-gallery"
              key={block.id}
              data-block-id={block.id}
            >
              {block.cards.map((card) => (
                <div
                  className="canvas-content-block canvas-card-block"
                  key={card.id}
                >
                  {card.imageUrl && <CanvasImage src={card.imageUrl} alt="" />}
                  <div className="canvas-block-title" dir="auto">
                    <VariableText text={card.title} />
                  </div>
                  {card.subtitle && (
                    <div className="canvas-block-caption" dir="auto">
                      <VariableText text={card.subtitle} />
                    </div>
                  )}
                  {choices(card.buttons)}
                </div>
              ))}
            </div>
          );
        if (block.type === "image")
          return (
            <div
              key={block.id}
              className="canvas-content-block canvas-media-block"
              data-block-id={block.id}
            >
              {block.url ? (
                <CanvasImage
                  src={block.url}
                  alt={block.name || "Message image"}
                />
              ) : (
                <span className="canvas-media-placeholder">
                  <Icon name="image" size={28} />
                  Image
                </span>
              )}
              {block.name && (
                <span className="canvas-block-caption">{block.name}</span>
              )}
            </div>
          );
        if (block.type === "collection")
          return (
            <div
              key={block.id}
              className="canvas-content-block canvas-collection"
              data-block-id={block.id}
            >
              <div className="node-message" dir="auto">
                <VariableText text={block.prompt} />
              </div>
              <div className="canvas-collection-field">
                <Icon
                  name={block.field === "email" ? "email" : "edit"}
                  size={14}
                />
                {block.field === "last_text_input"
                  ? "Text reply"
                  : block.field.replaceAll("_", " ")}
              </div>
            </div>
          );
        return (
          <div
            key={block.id}
            className={`canvas-content-block canvas-${block.type}`}
            data-block-id={block.id}
          >
            <div className="canvas-block-label">
              <Icon
                name={
                  block.type === "delay"
                    ? "clock"
                    : block.type === "dynamic"
                      ? "globe"
                      : block.type === "file"
                        ? "file"
                        : block.type === "audio"
                          ? "audio"
                          : "video"
                }
                size={19}
              />
              <span>
                {block.type === "delay"
                  ? `Wait ${block.seconds} seconds`
                  : block.type === "dynamic"
                    ? "Dynamic content"
                    : block.name ||
                      (block.type === "audio"
                        ? "Audio message"
                        : block.type === "video"
                          ? "Video message"
                          : "File attachment")}
              </span>
            </div>
          </div>
        );
      })}
      {message.quickReplies.length > 0 && (
        <div className="canvas-quick-replies">
          {choices(message.quickReplies)}
        </div>
      )}
    </>
  );
}
