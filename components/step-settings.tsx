"use client";
import { publishedAutomation } from "@/lib/automation-document";
import { operation } from "@/lib/operation-client";
import { type CSSProperties } from "react";
import type { Automation } from "@/lib/types";
import {
  type AutomationStep,
  stepOutputs,
  branchColor,
  branchColors,
} from "@/lib/automation-steps";
import { messageVariables } from "@/lib/message-variables";
import { useCachedQuery } from "./data-cache";
import Select, { SelectItem } from "./select";
import { Icon } from "./icons";
import StepNextAction from "./step-next-action";

export default function StepSettings({
  step,
  a,
  onChange,
  onSelect,
  timezone = "UTC",
}: {
  step: AutomationStep;
  a: Partial<Automation>;
  onChange: (patch: Partial<Automation>) => void;
  onSelect: (step: number) => void;
  timezone?: string;
}) {
  const { data: tags } = useCachedQuery(
    step.type === "actions" ? operation("tags", {}) : null,
  );
  const { data: automations } = useCachedQuery(
    step.type === "start_automation" ? operation("listAutomations", {}) : null,
  );
  function change(next: AutomationStep) {
    if (next.type === "randomizer")
      next = {
        ...next,
        branches: next.branches.map((b, i) => ({
          ...b,
          color:
            b.color ||
            branchColor(
              b,
              step.type === "randomizer"
                ? Math.max(
                    0,
                    step.branches.findIndex((old) => old.id === b.id),
                  )
                : i,
            ),
        })),
      };
    const handles = new Set(stepOutputs(next).map((o) => o.id));
    onChange({
      steps: a.steps?.map((s) => (s.id === next.id ? next : s)),
      ...(a.graph
        ? {
            graph: {
              ...a.graph,
              edges: a.graph.edges.filter(
                (e) =>
                  e.source !== next.id || handles.has(e.sourceHandle || ""),
              ),
            },
          }
        : {}),
    });
  }
  return (
    <div className="automation-step-settings">
      {step.type === "actions" && (
        <>
          <p className="field-hint">
            Update contact fields or manage tags, then continue to the next
            step.
          </p>
          {step.actions.map((action, index) => (
            <div className="step-action-row" key={index}>
              <label>
                Action
                <Select
                  aria-label={`Action ${index + 1}`}
                  value={action.type}
                  onValueChange={(type) =>
                    change({
                      ...step,
                      actions: step.actions.map((old, i) =>
                        i !== index
                          ? old
                          : type === "set_field"
                            ? { type, field: "last_text_input", value: "" }
                            : {
                                type: type as "add_tag" | "remove_tag",
                                tagId: "",
                              },
                      ),
                    })
                  }
                >
                  <SelectItem value="set_field">Set contact field</SelectItem>
                  <SelectItem value="add_tag">Add tag</SelectItem>
                  <SelectItem value="remove_tag">Remove tag</SelectItem>
                </Select>
              </label>
              {action.type === "set_field" ? (
                <>
                  <label>
                    Contact field
                    <Select
                      aria-label="Contact field"
                      value={action.field}
                      onValueChange={(field) =>
                        change({
                          ...step,
                          actions: step.actions.map((old, i) =>
                            i === index
                              ? {
                                  ...action,
                                  field: field as typeof action.field,
                                }
                              : old,
                          ),
                        })
                      }
                    >
                      {messageVariables
                        .filter(
                          (v) =>
                            ![
                              "contact_id",
                              "subscribed",
                              "subscription_status",
                            ].includes(v.key),
                        )
                        .map((v) => (
                          <SelectItem key={v.key} value={v.key}>
                            {v.label}
                          </SelectItem>
                        ))}
                    </Select>
                  </label>
                  <label>
                    Value
                    <input
                      maxLength={1000}
                      value={action.value}
                      onChange={(e) =>
                        change({
                          ...step,
                          actions: step.actions.map((old, i) =>
                            i === index
                              ? { ...action, value: e.target.value }
                              : old,
                          ),
                        })
                      }
                    />
                  </label>
                </>
              ) : (
                <label>
                  Tag
                  <Select
                    aria-label="Tag"
                    value={action.tagId}
                    onValueChange={(tagId) =>
                      change({
                        ...step,
                        actions: step.actions.map((old, i) =>
                          i === index ? { ...action, tagId } : old,
                        ),
                      })
                    }
                  >
                    <SelectItem value="">Choose a tag</SelectItem>
                    {tags?.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </Select>
                  {!tags?.length && (
                    <small>Create tags in Contacts first.</small>
                  )}
                </label>
              )}
              <button
                type="button"
                className="button small"
                onClick={() =>
                  change({
                    ...step,
                    actions: step.actions.filter((_, i) => i !== index),
                  })
                }
              >
                <Icon name="trash" size={15} />
                Remove action
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button full"
            disabled={step.actions.length >= 20}
            onClick={() =>
              change({
                ...step,
                actions: [
                  ...step.actions,
                  { type: "set_field", field: "last_text_input", value: "" },
                ],
              })
            }
          >
            <Icon name="plus" size={16} />
            Add action
          </button>
        </>
      )}
      {step.type === "condition" && (
        <>
          <p className="field-hint">
            Route contacts to Yes when this rule matches, or No when it does
            not. Text comparisons ignore case.
          </p>
          <label>
            Contact field
            <Select
              aria-label="Contact field"
              value={step.field}
              onValueChange={(field) =>
                change({ ...step, field: field as typeof step.field })
              }
            >
              {messageVariables.map((v) => (
                <SelectItem key={v.key} value={v.key}>
                  {v.label}
                </SelectItem>
              ))}
            </Select>
          </label>
          <label>
            Rule
            <Select
              aria-label="Rule"
              value={step.operator}
              onValueChange={(operator) =>
                change({ ...step, operator: operator as typeof step.operator })
              }
            >
              {["equals", "not_equals", "contains", "is_set", "is_not_set"].map(
                (op) => (
                  <SelectItem value={op} key={op}>
                    {op.replaceAll("_", " ")}
                  </SelectItem>
                ),
              )}
            </Select>
          </label>
          {!step.operator.includes("set") && (
            <label>
              Value
              <input
                maxLength={1000}
                value={step.value}
                onChange={(e) => change({ ...step, value: e.target.value })}
              />
            </label>
          )}
        </>
      )}
      {step.type === "randomizer" && (
        <div className="randomizer-settings">
          <h3>Split the traffic</h3>
          <label className="step-toggle-row">
            <button
              type="button"
              role="switch"
              aria-label="Pick a random path every time"
              aria-checked={step.randomEveryTime !== false}
              className="step-switch"
              onClick={() =>
                change({
                  ...step,
                  randomEveryTime: step.randomEveryTime === false,
                })
              }
            />
            <span>Pick a random path every time</span>
            <span title="When off, each contact keeps the same branch on future visits. Existing flows keep their previous random-every-time behavior until changed.">
              <Icon name="help" size={16} />
            </span>
          </label>
          <div
            className={`assigned-traffic ${step.branches.reduce((sum, b) => sum + b.weight, 0) !== 100 ? "is-invalid" : ""}`}
            role="status"
          >
            <span>Assigned traffic</span>
            <strong>
              {step.branches.reduce((sum, b) => sum + b.weight, 0)}%
            </strong>
          </div>
          {step.branches.map((b, index) => {
            const setWeight = (weight: number) => {
              if (Number.isInteger(weight) && weight >= 1 && weight <= 100)
                change({
                  ...step,
                  branches: step.branches.map((old) =>
                    old.id === b.id ? { ...b, weight } : old,
                  ),
                });
            };
            return (
              <div
                className="random-branch-block"
                key={b.id}
                style={
                  {
                    "--branch-color": branchColor(b, index),
                    "--branch-percent": `${b.weight}%`,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="icon-button random-branch-remove"
                  aria-label={`Remove ${b.name}`}
                  disabled={step.branches.length <= 2}
                  onClick={() =>
                    change({
                      ...step,
                      branches: step.branches
                        .filter((old) => old.id !== b.id)
                        .map((old, i) => ({
                          ...old,
                          color:
                            old.color ||
                            branchColor(old, i < index ? i : i + 1),
                        })),
                    })
                  }
                >
                  <Icon name="close" size={17} />
                </button>
                <div className="random-branch-controls">
                  <input
                    className="random-branch-name"
                    aria-label={`Branch ${index + 1} name`}
                    maxLength={40}
                    value={b.name}
                    onChange={(e) =>
                      change({
                        ...step,
                        branches: step.branches.map((old) =>
                          old.id === b.id
                            ? {
                                ...b,
                                name:
                                  e.target.value ||
                                  String.fromCharCode(65 + index),
                              }
                            : old,
                        ),
                      })
                    }
                  />
                  <input
                    type="range"
                    className="random-branch-slider"
                    aria-label={`${b.name} traffic percentage`}
                    min={1}
                    max={100}
                    value={b.weight}
                    onChange={(e) => setWeight(Number(e.target.value))}
                  />
                  <label className="random-branch-percent">
                    <span className="sr-only">{b.name} percent</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={b.weight}
                      onChange={(e) => setWeight(Number(e.target.value))}
                    />
                    <span aria-hidden="true">%</span>
                  </label>
                </div>
                <StepNextAction
                  a={a}
                  source={step.id}
                  handle={b.id}
                  onChange={onChange}
                  onSelect={onSelect}
                />
              </div>
            );
          })}
          {step.branches.reduce((sum, b) => sum + b.weight, 0) !== 100 && (
            <p className="error-inline">
              Percentages must total 100 before publishing.
            </p>
          )}
          <button
            type="button"
            className="step-add-variation"
            disabled={step.branches.length >= 10}
            onClick={() => {
              const count = step.branches.length + 1;
              const color =
                branchColors.find(
                  (color) =>
                    !step.branches.some((b, i) => branchColor(b, i) === color),
                ) || branchColors[step.branches.length % branchColors.length];
              const name =
                Array.from({ length: 26 }, (_, i) =>
                  String.fromCharCode(65 + i),
                ).find((name) => !step.branches.some((b) => b.name === name)) ||
                `Branch ${count}`;
              change({
                ...step,
                branches: [
                  ...step.branches,
                  {
                    id: `branch-${crypto.randomUUID()}`,
                    name,
                    weight: 1,
                    color,
                  },
                ].map((b, i) => ({
                  ...b,
                  weight: Math.floor(100 / count) + (i < 100 % count ? 1 : 0),
                })),
              });
            }}
          >
            <Icon name="plus" size={16} />
            New Variation
          </button>
        </div>
      )}
      {step.type === "smart_delay" && (
        <div className="smart-delay-settings">
          <div className="delay-mode-tabs" role="group" aria-label="Delay mode">
            {["duration", "date"].map((mode) => (
              <button
                type="button"
                key={mode}
                aria-pressed={(step.mode || "duration") === mode}
                onClick={() =>
                  change({
                    ...step,
                    mode: mode as "duration" | "date",
                    ...(mode === "date" ? { sendHours: undefined } : {}),
                  })
                }
              >
                {mode === "duration" ? "Duration" : "Date"}
              </button>
            ))}
          </div>
          {step.mode === "date" ? (
            <>
              <label>
                Wait until
                <Select aria-label="Wait until" value="specific">
                  <SelectItem value="specific">Specific date</SelectItem>
                </Select>
              </label>
              <label>
                <span className="sr-only">Select a date and time</span>
                <input
                  aria-label="Select a date and time"
                  type="datetime-local"
                  value={step.dateTime || ""}
                  onChange={(e) =>
                    change({ ...step, dateTime: e.target.value })
                  }
                />
              </label>
              <div className="delay-date-info">
                <Icon name="info" size={22} />
                <p>
                  Automation stops here if the date has already passed. We use
                  the contact’s timezone, or your account timezone if theirs is
                  unknown.
                </p>
              </div>
            </>
          ) : (
            <>
              <label>
                Wait for
                <div className="delay-duration-fields">
                  <input
                    aria-label="Wait for"
                    inputMode="decimal"
                    placeholder="Enter a duration"
                    maxLength={200}
                    value={step.durationExpression ?? String(step.duration)}
                    onChange={(e) => {
                      const value = e.target.value;
                      const duration = Number(value);
                      change({
                        ...step,
                        durationExpression: value,
                        ...(Number.isFinite(duration) &&
                        duration >= 1 &&
                        duration <= 31536000
                          ? { duration }
                          : {}),
                      });
                    }}
                  />
                  <Select
                    aria-label="Unit"
                    value={step.unit}
                    onValueChange={(unit) =>
                      change({ ...step, unit: unit as typeof step.unit })
                    }
                  >
                    {["seconds", "minutes", "hours", "days"].map((unit) => (
                      <SelectItem key={unit} value={unit}>
                        {unit[0].toUpperCase() + unit.slice(1)}
                      </SelectItem>
                    ))}
                  </Select>
                </div>
              </label>
              <p className="field-hint">
                Enter a number or a numeric contact field formula, such as{" "}
                {"{{last_text_input}} * 2"}. Max 365 days.
              </p>
              <label className="step-toggle-row delay-hours-toggle">
                <span>Send within specific hours</span>
                <button
                  type="button"
                  role="switch"
                  aria-label="Send within specific hours"
                  aria-checked={!!step.sendHours}
                  className="step-switch"
                  onClick={() =>
                    change({
                      ...step,
                      sendHours: step.sendHours
                        ? undefined
                        : { start: "09:00", end: "17:00" },
                    })
                  }
                />
              </label>
              <p className="field-hint">
                Sends when the contact’s local time is within the hours you set.
                Your account timezone is used if theirs is unknown.
              </p>
              {step.sendHours && (
                <div className="delay-hours-fields">
                  <label>
                    From
                    <input
                      type="time"
                      value={step.sendHours.start}
                      onChange={(e) => {
                        if (e.target.value)
                          change({
                            ...step,
                            sendHours: {
                              ...step.sendHours!,
                              start: e.target.value,
                            },
                          });
                      }}
                    />
                  </label>
                  <label>
                    Until
                    <input
                      type="time"
                      value={step.sendHours.end}
                      onChange={(e) => {
                        if (e.target.value)
                          change({
                            ...step,
                            sendHours: {
                              ...step.sendHours!,
                              end: e.target.value,
                            },
                          });
                      }}
                    />
                  </label>
                </div>
              )}
            </>
          )}
          <p className="field-hint">
            Account timezone: {timezone}. Messages still need an open 24-hour
            conversation window.
          </p>
          <StepNextAction
            a={a}
            source={step.id}
            handle="next"
            onChange={onChange}
            onSelect={onSelect}
          />
        </div>
      )}
      {step.type === "start_automation" && (
        <>
          <p className="field-hint">
            Continue this conversation in another live automation on the same
            account. Its comment trigger is skipped.
          </p>
          <label>
            Automation
            <Select
              aria-label="Automation"
              value={step.automationId}
              onValueChange={(automationId) =>
                change({ ...step, automationId })
              }
            >
              <SelectItem value="">Choose an automation</SelectItem>
              {automations
                ?.filter(
                  (target) =>
                    target.id !== a.id &&
                    !target.deletedAt &&
                    target.status === "active" &&
                    target.triggerEnabled !== false &&
                    publishedAutomation(target).channelId === a.channelId,
                )
                .map((target) => (
                  <SelectItem key={target.id} value={target.id}>
                    {target.name}
                  </SelectItem>
                ))}
            </Select>
          </label>
          <p className="field-hint">
            This ends the current path. The selected automation must remain
            live.
          </p>
        </>
      )}
      {step.type === "ai" && (
        <>
          <p className="field-hint">
            Generate one reply using your instructions and the contact’s latest
            message. The reply follows the same delivery window as other
            messages.
          </p>
          <label>
            Instructions
            <textarea
              rows={6}
              maxLength={4000}
              value={step.prompt}
              placeholder="Describe how the assistant should help and what it should know."
              onChange={(e) => change({ ...step, prompt: e.target.value })}
            />
          </label>
          <label>
            Sample reply for preview
            <textarea
              rows={3}
              maxLength={1000}
              value={step.previewReply}
              placeholder="A sample reply to test this path locally"
              onChange={(e) =>
                change({ ...step, previewReply: e.target.value })
              }
            />
          </label>
          <p className="field-hint">
            Set up the AI provider on the server before publishing. Preview uses
            your sample and makes no AI requests.
          </p>
        </>
      )}
      {step.type !== "randomizer" &&
        step.type !== "smart_delay" &&
        stepOutputs(step).length > 0 && (
          <p className="field-hint">
            Connect{" "}
            {stepOutputs(step)
              .map((o) => o.title)
              .join(" and ")}{" "}
            on the canvas to continue.
          </p>
        )}
    </div>
  );
}
