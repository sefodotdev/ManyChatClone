"use client";
import { operation, parameter } from "@/lib/operation-client";
import type { Input } from "@/lib/operations";
import { editableSystemFields } from "@/lib/triggers";
import type { Contact } from "@/lib/types";
import { useState } from "react";
import { useApi, useCachedQuery } from "./data-cache";
import Modal from "./modal";
import Select, { SelectItem } from "./select";

export function ContactEventControls({ contact }: { contact: Contact }) {
  const api = useApi();
  const { data: sequences } = useCachedQuery(operation("sequences", {}));
  const [editing, setEditing] = useState(false),
    [kind, setKind] = useState<"system" | "custom">("custom"),
    [field, setField] = useState(""),
    [value, setValue] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function change(
    body:
      | ({ action: "set_field" } & Omit<Input<"setContactField">, "id">)
      | ({ action: "sequence" } & Omit<Input<"setContactSequence">, "id">),
  ) {
    setBusy(true);
    setError("");
    try {
      const { action, ...input } = body;
      if (action === "set_field" && "field" in input)
        await api(operation("setContactField", { id: contact.id, ...input }));
      else if ("sequenceId" in input)
        await api(
          operation("setContactSequence", { id: contact.id, ...input }),
        );
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="contact-event-controls">
      <h3>Custom fields</h3>
      <dl className="detail-grid">
        {Object.entries(contact.customFields || {}).map(([key, text]) => (
          <div className="contact-custom-field" key={key}>
            <dt>{key}</dt>
            <dd>
              {text || "Empty"}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setKind("custom");
                  setField(key);
                  setValue(text);
                  setEditing(true);
                }}
              >
                Edit
              </button>
            </dd>
          </div>
        ))}
      </dl>
      {!Object.keys(contact.customFields || {}).length && (
        <p className="field-hint">
          No custom fields yet. Date/time fields can hold an ISO timestamp or a
          local date and time.
        </p>
      )}
      <button
        type="button"
        className="button secondary small"
        onClick={() => {
          setEditing(!editing);
          setError("");
        }}
      >
        Edit contact fields
      </button>
      {editing && (
        <form
          className="contact-field-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await change({ action: "set_field", kind, field, value }))
              setEditing(false);
          }}
        >
          <label className="field-label">
            Field type
            <Select
              value={kind}
              onValueChange={(next) => {
                setKind(next === "system" ? "system" : "custom");
                setField("");
                setValue("");
              }}
            >
              <SelectItem value="custom">Custom field</SelectItem>
              <SelectItem value="system">System field</SelectItem>
            </Select>
          </label>
          <label className="field-label">
            Field key
            {kind === "system" ? (
              <Select
                value={field}
                onValueChange={(next) => {
                  setField(next);
                  setValue(
                    contact.fields?.[
                      next as keyof NonNullable<Contact["fields"]>
                    ] || "",
                  );
                }}
              >
                <SelectItem value="">Choose a field</SelectItem>
                {editableSystemFields.map((key) => (
                  <SelectItem key={key} value={key}>
                    {key.replaceAll("_", " ")}
                  </SelectItem>
                ))}
              </Select>
            ) : (
              <input
                required
                value={field}
                maxLength={60}
                onChange={(e) => setField(e.target.value)}
                placeholder="appointment_at"
              />
            )}
          </label>
          <label className="field-label">
            Field value
            <input
              value={value}
              maxLength={1000}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <button className="button primary small" disabled={busy || !field}>
            Save field
          </button>
          <button
            type="button"
            className="button secondary small"
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </form>
      )}
      <h3>Sequences</h3>
      <p className="field-hint">
        Sequence membership is separate from messaging consent. Steps send only
        while the verified conversation window is open.
      </p>
      <div className="tag-controls">
        {sequences?.map((sequence) => {
          const member = contact.sequences?.find(
            (item) => item.id === sequence.id,
          );
          return (
            <button
              type="button"
              key={sequence.id}
              className={`button small ${member ? "primary" : "secondary"}`}
              disabled={busy || (!member && !sequence.enabled)}
              onClick={() =>
                change({
                  action: "sequence",
                  sequenceId: sequence.id,
                  remove: !!member,
                })
              }
            >
              {member ? "Unsubscribe from" : "Subscribe to"} {sequence.name}
              {member?.status === "completed" ? " (completed)" : ""}
            </button>
          );
        })}
      </div>
      {!sequences?.length && (
        <p className="field-hint">
          Create a sequence using Manage sequences on the Contacts page.
        </p>
      )}
      {error && (
        <p role="alert" className="error-inline">
          {error}
        </p>
      )}
    </div>
  );
}

export function SequenceManager({ onClose }: { onClose: () => void }) {
  const api = useApi();
  const { data: sequences } = useCachedQuery(operation("sequences", {}));
  const { data: automations } = useCachedQuery(
    operation("listAutomations", {}),
  );
  const choices = (automations || []).filter(
    (a) => a.status === "active" && !a.deletedAt,
  );
  const empty = () => ({
    name: "",
    enabled: true,
    steps: [{ automationId: "", delaySeconds: 0 }],
  });
  const [form, setForm] = useState<ReturnType<typeof empty> & { id?: string }>(
      empty,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      await api(
        operation("deleteSequence", {
          id: parameter(`/api/sequences?id=${encodeURIComponent(id)}`, "id"),
        }),
      );
      if (form.id === id) setForm(empty());
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Manage sequences" onClose={onClose} wide>
      <p className="field-hint">
        Each step starts a live automation after its delay from the previous
        step. The first delay starts at subscription. Closed conversation
        windows are skipped and recorded in the contact's history. Editing a
        sequence applies to new subscriptions.
      </p>
      <div className="sequence-list">
        {sequences?.map((sequence) => (
          <div className="sequence-row" key={sequence.id}>
            <span>
              <strong>{sequence.name}</strong>
              <small>
                {sequence.steps.length} steps ·{" "}
                {sequence.enabled ? "Enabled" : "Disabled"}
              </small>
            </span>
            <button
              type="button"
              className="button secondary small"
              onClick={() => setForm(sequence)}
            >
              Edit
            </button>
            <button
              type="button"
              className="button secondary small"
              disabled={busy}
              onClick={() => remove(sequence.id)}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      <form
        className="sequence-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(operation("saveSequence", { sequence: form }));
            setForm(empty());
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3>{form.id ? "Edit sequence" : "New sequence"}</h3>
        <label className="field-label">
          Sequence name
          <input
            required
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          />
          Sequence enabled
        </label>
        {form.steps.map((step, index) => (
          <div className="sequence-step" key={index}>
            <label className="field-label">
              {`Step ${index + 1} automation`}
              <Select
                value={step.automationId}
                onValueChange={(automationId) =>
                  setForm({
                    ...form,
                    steps: form.steps.map((item, i) =>
                      i === index ? { ...item, automationId } : item,
                    ),
                  })
                }
              >
                <SelectItem value="">Choose a live automation</SelectItem>
                {choices.map((flow) => (
                  <SelectItem key={flow.id} value={flow.id}>
                    {flow.name}
                  </SelectItem>
                ))}
              </Select>
            </label>
            <label className="field-label">
              {`Step ${index + 1} delay (seconds)`}
              <input
                required
                type="number"
                min={0}
                max={31536000}
                value={step.delaySeconds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    steps: form.steps.map((item, i) =>
                      i === index
                        ? { ...item, delaySeconds: Number(e.target.value) }
                        : item,
                    ),
                  })
                }
              />
            </label>
            <button
              type="button"
              className="text-button"
              disabled={form.steps.length === 1}
              onClick={() =>
                setForm({
                  ...form,
                  steps: form.steps.filter((_, i) => i !== index),
                })
              }
            >
              Remove step
            </button>
          </div>
        ))}
        <button
          type="button"
          className="button secondary small"
          disabled={form.steps.length >= 30}
          onClick={() =>
            setForm({
              ...form,
              steps: [...form.steps, { automationId: "", delaySeconds: 0 }],
            })
          }
        >
          Add sequence step
        </button>
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
        <div className="modal-buttons">
          <button
            type="button"
            className="button secondary"
            onClick={() => setForm(empty())}
          >
            New sequence
          </button>
          <button
            className="button primary"
            disabled={busy || form.steps.some((step) => !step.automationId)}
          >
            Save sequence
          </button>
        </div>
      </form>
    </Modal>
  );
}
