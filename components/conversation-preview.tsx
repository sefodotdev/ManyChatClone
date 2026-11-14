"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Automation, Channel } from "@/lib/types";
import {
  branchTarget,
  collectionValue,
  messageNodes,
  nodeButtons,
  type MessageButton,
  type MessageNode,
  messageSendMode,
} from "@/lib/message-content";
import { chooseBranch, conditionMatches } from "@/lib/automation-steps";
import { scheduledDelay } from "@/lib/step-scheduling";
import { useCachedQuery } from "./data-cache";
import {
  nameVariables,
  renderVariables,
  type VariableValues,
} from "@/lib/message-variables";
import ChannelAvatar from "./channel-avatar";
import { Icon } from "./icons";

type Turn = {
  id: string;
  values: VariableValues;
  reply?: string;
  flow?: Partial<Automation>;
};
function previewMessages(a: Partial<Automation>): MessageNode[] {
  return [
    ...messageNodes(a),
    ...(a.steps || []).flatMap((step): MessageNode[] =>
      step.type === "ai"
        ? [
            {
              id: step.id,
              name: step.name,
              sendMode: "within_window",
              quickReplies: [],
              blocks: [
                {
                  id: "ai-reply",
                  type: "text",
                  text:
                    step.previewReply ||
                    "Add a sample AI reply in this step’s settings to preview its message.",
                  buttons: [],
                },
              ],
            },
          ]
        : [],
    ),
  ];
}
// Keep preview pacing local; configured automation delays remain separate.
const messagePauseMs = 650;

function PreviewImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <img
        className={className}
        src={src}
        alt={alt}
        hidden={failed}
        onError={() => setFailed(true)}
      />
      {failed && (
        <div className="message-bubble preview-placeholder">
          <Icon name="image" size={24} />
          Image unavailable<small>{alt}</small>
        </div>
      )}
    </>
  );
}

export default function ConversationPreview({
  a,
  firstName,
  comment,
  channel,
  timezone = "UTC",
}: {
  a: Partial<Automation>;
  firstName: string;
  comment: string;
  channel?: Channel;
  timezone?: string;
}) {
  const { data: automations } = useCachedQuery<Automation[]>(
    a.steps?.some((s) => s.type === "start_automation")
      ? "/api/automations"
      : null,
  );
  const initialValues: VariableValues = {
    ...nameVariables(firstName),
    contact_id: "preview-contact",
    subscribed: "",
    subscription_status: "unknown",
    last_text_input: comment,
  };
  const [path, setPath] = useState<Turn[]>([
    { id: "private-reply", values: initialValues },
  ]);
  const [visibleCount, setVisibleCount] = useState(0);
  const [answer, setAnswer] = useState("");
  const [notice, setNotice] = useState("");
  const [finished, setFinished] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const current = path.at(-1)!;
  const currentFlow = current.flow || a;
  const nodes = useMemo(() => previewMessages(currentFlow), [currentFlow]);
  const control = currentFlow.steps?.find(
    (s) => s.id === current.id && s.type !== "ai",
  );
  const [skippedStep, setSkippedStep] = useState("");
  const controlDeadline = useRef<{
    turn: Turn;
    duration: number;
    due: number;
  } | null>(null);
  const randomizerChoices = useRef<Record<string, string>>({});
  const node = nodes.find((n) => n.id === current.id);
  const waiting = node?.blocks[visibleCount];
  const delay = waiting?.type === "delay" ? waiting : undefined;
  const delivered = !!node && visibleCount === node.blocks.length;
  const collection = delivered
    ? node.blocks.find((b) => b.type === "collection")
    : undefined;
  const subscription = delivered
    ? node.blocks.find((b) => b.type === "messenger_list")
    : undefined;
  const automaticTarget =
    delivered &&
    !finished &&
    messageSendMode(node) !== "private_reply" &&
    !collection &&
    !subscription &&
    !nodeButtons(node).some((b) => b.action === "node")
      ? branchTarget(
          currentFlow,
          node.id,
          node.id === "private-reply" ? "response" : "next",
        )
      : undefined;
  const platform = a.platform || "instagram";
  const accountName = channel?.name || "Workspace account";
  const render = (text: string, values = current.values) =>
    renderVariables(text, values, a.firstNameFallback);

  const advance = useCallback(
    (
      target: string,
      reply?: string,
      values = current.values,
      flow = currentFlow,
    ) => {
      const next =
        previewMessages(flow).find((n) => n.id === target) ||
        flow.steps?.find((s) => s.id === target);
      if (!next) {
        setNotice(
          "This output points to a missing message. Choose a next step in the editor.",
        );
        return;
      }
      if (path.length >= 50) {
        setNotice(
          "Preview paused after 50 steps. Restart to try another path.",
        );
        setFinished(true);
        return;
      }
      setPath((previous) => [
        ...previous.slice(0, -1),
        { ...previous.at(-1)!, reply, flow: currentFlow },
        { id: target, values, flow },
      ]);
      setVisibleCount(0);
      setNotice("");
      setAnswer("");
      setSkippedStep("");
    },
    [currentFlow, path.length, current.values],
  );
  function follow(handle: string, reply: string, values = current.values) {
    const target = branchTarget(currentFlow, current.id, handle);
    if (target) advance(target, reply, values);
    else {
      setPath((previous) => [
        ...previous.slice(0, -1),
        { ...previous.at(-1)!, reply },
      ]);
      setFinished(true);
      setAnswer("");
      setNotice(
        "No next step is connected to this output. Connect one in the editor to continue.",
      );
    }
  }
  function restart() {
    setPath([{ id: "private-reply", values: initialValues }]);
    setVisibleCount(0);
    setAnswer("");
    setNotice("");
    setFinished(false);
    setSkippedStep("");
  }
  useEffect(() => {
    if (!waiting || finished) return;
    const timer = window.setTimeout(
      () => setVisibleCount((count) => count + 1),
      waiting.type === "delay" ? waiting.seconds * 1000 : messagePauseMs,
    );
    return () => window.clearTimeout(timer);
  }, [current, waiting, finished]);
  useEffect(() => {
    if (!automaticTarget) return;
    const timer = window.setTimeout(() => advance(automaticTarget), 450);
    return () => window.clearTimeout(timer);
  }, [automaticTarget, current, advance]);
  useEffect(() => {
    if (!control || finished) return;
    let duration = 450;
    if (control.type === "smart_delay" && skippedStep !== current.id) {
      try {
        const due = scheduledDelay(
          control,
          Date.now(),
          current.values,
          timezone,
        );
        if (due === null) {
          setNotice(
            "Automation stops here because the selected date has already passed.",
          );
          setFinished(true);
          return;
        }
        duration = Math.max(0, due - Date.now());
      } catch (error) {
        setNotice((error as Error).message);
        setFinished(true);
        return;
      }
    }
    if (
      controlDeadline.current?.turn !== current ||
      controlDeadline.current.duration !== duration
    )
      controlDeadline.current = {
        turn: current,
        duration,
        due: Date.now() + duration,
      };
    const due = controlDeadline.current.due;
    const execute = () => {
      let values = { ...current.values },
        handle = "next";
      if (control.type === "condition")
        handle = conditionMatches(control, values) ? "yes" : "no";
      if (control.type === "randomizer") {
        const key = `${currentFlow.id || "draft"}:${control.id}`;
        const previous =
          control.randomEveryTime === false
            ? randomizerChoices.current[key]
            : undefined;
        handle =
          previous && control.branches.some((b) => b.id === previous)
            ? previous
            : chooseBranch(control, Math.random());
        if (control.randomEveryTime === false)
          randomizerChoices.current[key] = handle;
      }
      if (control.type === "actions")
        for (const action of control.actions)
          if (action.type === "set_field") {
            values[action.field] = renderVariables(
              action.value,
              values,
              currentFlow.firstNameFallback,
            );
            if (action.field === "full_name")
              values = { ...values, ...nameVariables(values.full_name) };
          }
      if (control.type === "start_automation") {
        const target = automations?.find(
          (flow) =>
            flow.id === control.automationId &&
            !flow.deletedAt &&
            flow.status === "active" &&
            flow.triggerEnabled !== false &&
            (flow.published || flow).channelId === currentFlow.channelId,
        );
        if (target) {
          const flow = target.published || target;
          advance("private-reply", undefined, values, {
            ...flow,
            messageNodes: messageNodes(flow).map((n) =>
              n.id === "private-reply"
                ? { ...n, sendMode: "within_window" }
                : n,
            ),
          });
          return;
        }
        setNotice(
          "Choose an available live automation in this step’s settings.",
        );
        setFinished(true);
        return;
      }
      const target = branchTarget(currentFlow, control.id, handle);
      if (target) advance(target, undefined, values);
      else {
        setNotice(
          "No next step is connected to this output. Connect one in the editor to continue.",
        );
        setFinished(true);
      }
    };
    let timer: number;
    const schedule = () => {
      const remaining = Math.max(0, due - Date.now());
      // Browsers clamp timers beyond ~24.8 days to 1 ms. Schedule long waits
      // in chunks and retain the deadline across unrelated cache updates.
      timer = window.setTimeout(
        remaining > 2147483647 ? schedule : execute,
        Math.min(remaining, 2147483647),
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [
    control,
    current,
    currentFlow,
    finished,
    advance,
    automations,
    skippedStep,
    timezone,
  ]);
  useEffect(() => {
    const element = scroll.current;
    if (element)
      element.scrollTo({
        top: element.scrollHeight,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
  }, [path, visibleCount, notice]);

  function button(b: MessageButton, enabled: boolean, values: VariableValues) {
    return b.action === "url" ? (
      <a
        key={b.id}
        className="preview-message-button"
        href={b.url || undefined}
        target="_blank"
        rel="noreferrer"
        onClick={() =>
          setNotice(
            "Website links do not open the messaging window. Send a reply or choose a message button to continue.",
          )
        }
      >
        {render(b.title, values)} <Icon name="external" size={12} />
      </a>
    ) : (
      <button
        type="button"
        key={b.id}
        className="preview-message-button"
        disabled={!enabled}
        onClick={() =>
          follow(b.id, render(b.title), {
            ...current.values,
            last_text_input: render(b.title),
          })
        }
      >
        {render(b.title, values)}
      </button>
    );
  }
  return (
    <div className="conversation-preview">
      <div className="preview-phone">
        <div className="preview-phone-speaker" aria-hidden="true" />
        <header className="preview-chat-header">
          <ChannelAvatar
            name={accountName}
            platform={platform}
            pictureUrl={channel?.pictureUrl}
            compact
          />
          <div>
            <strong>{accountName}</strong>
            <small>Business chat</small>
          </div>
          <Icon name={platform} size={19} />
        </header>
        <div
          className="preview-chat-scroll"
          ref={scroll}
          role="log"
          aria-label="Preview conversation"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {path.map((turn, index) => {
            const flow = turn.flow || a;
            const message = previewMessages(flow).find((n) => n.id === turn.id);
            if (!message) {
              const step = flow.steps?.find((s) => s.id === turn.id);
              if (step?.type !== "smart_delay")
                return turn.reply ? (
                  <div
                    className="preview-outgoing-row"
                    key={`${turn.id}-${index}`}
                  >
                    <div className="preview-outgoing-bubble">{turn.reply}</div>
                  </div>
                ) : null;
              const active = index === path.length - 1;
              return (
                <p className="preview-delay" key={`${turn.id}-${index}`}>
                  <Icon name="clock" size={12} />
                  {active ? "Waiting" : "Waited"}{" "}
                  {step.mode === "date"
                    ? `until ${step.dateTime?.replace("T", " ") || "a date is set"}`
                    : `${step.durationExpression || step.duration} ${step.unit}`}
                  {active && !finished && (
                    <button
                      type="button"
                      className="preview-message-button"
                      onClick={() => setSkippedStep(current.id)}
                    >
                      Skip
                    </button>
                  )}
                </p>
              );
            }
            const active = index === path.length - 1;
            const enabled = active && delivered && !finished;
            const blocks = active
              ? message.blocks.slice(0, visibleCount)
              : message.blocks;
            const text = (value: string) => render(value, turn.values);
            return (
              <div
                key={`${turn.id}-${index}`}
                className="preview-message-group"
                aria-label={message.name}
              >
                <div className="preview-incoming-row">
                  <ChannelAvatar
                    name={accountName}
                    platform={platform}
                    pictureUrl={channel?.pictureUrl}
                    compact
                  />
                  <div className="preview-incoming-content">
                    {!message.blocks.length && (
                      <div className="message-bubble preview-placeholder">
                        This message is empty. Add content in the editor.
                      </div>
                    )}
                    {blocks.map((b) => (
                      <div key={b.id} className="preview-content-block">
                        {b.type === "text" && (
                          <div className="preview-text-message">
                            <div className="message-bubble">
                              {text(b.text) ||
                                "Add message text in the editor."}
                            </div>
                            {b.buttons.map((item) =>
                              button(item, enabled, turn.values),
                            )}
                          </div>
                        )}
                        {b.type === "dynamic" && (
                          <div className="message-bubble preview-placeholder">
                            Dynamic content appears during delivery. External
                            requests are disabled in preview.
                          </div>
                        )}
                        {b.type === "messenger_list" && (
                          <div className="message-bubble">
                            <strong>{text(b.title)}</strong>
                            <p>Messenger subscription request</p>
                            <button
                              type="button"
                              className="preview-message-button"
                              disabled={!enabled}
                              onClick={() =>
                                follow(
                                  branchTarget(a, turn.id, "optin")
                                    ? "optin"
                                    : "next",
                                  "Get updates",
                                  {
                                    ...current.values,
                                    subscription_status: "subscribed",
                                    subscribed: "Simulated subscription",
                                  },
                                )
                              }
                            >
                              Simulate subscription
                            </button>
                          </div>
                        )}
                        {b.type === "delay" && (
                          <p className="preview-delay">
                            <Icon name="clock" size={12} /> Waited {b.seconds}{" "}
                            seconds
                          </p>
                        )}
                        {(b.type === "card" || b.type === "gallery") && (
                          <div className="preview-gallery">
                            {b.cards.map((c) => (
                              <div key={c.id} className="preview-card">
                                {c.imageUrl && (
                                  <PreviewImage
                                    src={c.imageUrl}
                                    alt={text(c.title)}
                                  />
                                )}
                                <strong>{text(c.title)}</strong>
                                <p>{text(c.subtitle)}</p>
                                {c.buttons.map((item) =>
                                  button(item, enabled, turn.values),
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        {b.type === "image" &&
                          (b.url ? (
                            <PreviewImage
                              className="preview-chat-image"
                              src={b.url}
                              alt={b.name || "Message image"}
                            />
                          ) : (
                            <div className="message-bubble preview-placeholder">
                              <Icon name="image" size={24} />
                              Add an image URL in the editor.
                            </div>
                          ))}
                        {b.type === "audio" &&
                          (b.url ? (
                            <audio
                              controls
                              preload="none"
                              src={b.url}
                              aria-label={b.name || "Audio message"}
                            />
                          ) : (
                            <div className="message-bubble preview-placeholder">
                              Add an audio URL in the editor.
                            </div>
                          ))}
                        {b.type === "video" &&
                          (b.url ? (
                            <video
                              controls
                              preload="none"
                              src={b.url}
                              aria-label={b.name || "Video message"}
                            />
                          ) : (
                            <div className="message-bubble preview-placeholder">
                              Add a video URL in the editor.
                            </div>
                          ))}
                        {b.type === "file" && (
                          <a
                            className="preview-file"
                            href={b.url || undefined}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Icon name="file" size={20} />
                            {b.name || "Open file"}
                          </a>
                        )}
                        {b.type === "collection" && (
                          <div className="message-bubble">{text(b.prompt)}</div>
                        )}
                      </div>
                    ))}
                    {active && waiting && !finished && (
                      <div
                        className="preview-typing"
                        role="status"
                        aria-label={
                          delay
                            ? `Waiting ${delay.seconds} seconds`
                            : `${accountName} is typing`
                        }
                      >
                        <span
                          className="preview-typing-dots"
                          aria-hidden="true"
                        >
                          <i />
                          <i />
                          <i />
                        </span>
                        {delay && (
                          <>
                            <small>Waiting {delay.seconds}s</small>
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleCount((count) => count + 1)
                              }
                            >
                              Skip
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {(!active || delivered) && (
                  <div className="preview-quick-replies">
                    {message.quickReplies.map((b) =>
                      button(b, enabled, turn.values),
                    )}
                  </div>
                )}
                {turn.reply && (
                  <div className="preview-outgoing-row">
                    <div className="preview-outgoing-bubble">{turn.reply}</div>
                  </div>
                )}
              </div>
            );
          })}
          {notice && (
            <p role="status" className="preview-chat-notice">
              {notice}
            </p>
          )}
        </div>
        <form
          className="preview-chat-composer"
          onSubmit={(event) => {
            event.preventDefault();
            const reply = answer.trim();
            if (
              !reply ||
              !delivered ||
              finished ||
              subscription ||
              automaticTarget
            )
              return;
            let values = { ...current.values, last_text_input: reply };
            if (collection?.type === "collection") {
              const value = collectionValue(collection.field, reply);
              if (value === null) {
                setNotice(render(collection.retry));
                return;
              }
              values = {
                ...values,
                [collection.field]: value,
                ...(collection.field === "full_name"
                  ? nameVariables(value)
                  : {}),
              };
            }
            follow(
              current.id === "private-reply" ? "response" : "next",
              reply,
              values,
            );
          }}
        >
          <input
            aria-label={
              collection?.type === "collection"
                ? `Preview answer for ${collection.field}`
                : "Preview message"
            }
            placeholder={
              finished
                ? "Restart to try another path"
                : subscription
                  ? "Choose a subscription action"
                  : "Message…"
            }
            value={answer}
            maxLength={1000}
            disabled={
              !delivered || finished || !!subscription || !!automaticTarget
            }
            onChange={(event) => setAnswer(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Send preview message"
            disabled={
              !answer.trim() ||
              !delivered ||
              finished ||
              !!subscription ||
              !!automaticTarget
            }
          >
            <Icon name="send" size={19} />
          </button>
        </form>
        <div className="preview-phone-home" aria-hidden="true" />
      </div>
      <button
        type="button"
        className="preview-restart"
        aria-label="Restart preview"
        onClick={restart}
      >
        <Icon name="refresh" size={22} />
        Restart
      </button>
      <p className="preview-safety-note">
        Interactive preview · No messages are sent
      </p>
    </div>
  );
}
