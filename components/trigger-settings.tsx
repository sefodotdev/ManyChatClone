"use client";
import { operation } from "@/lib/operation-client";
import { useEffect, useState } from "react";
import type { Channel } from "@/lib/types";
import { systemTriggerFields, type EntryTrigger } from "@/lib/triggers";
import { triggerChoice } from "@/lib/trigger-catalog";
import { useCachedQuery } from "./data-cache";
import Select, { SelectItem } from "./select";
import Link from "next/link";
import { AdDetails, QrDetails, ReferralDetails } from "./trigger-entry-details";

function TriggerKeywords({
  values,
  onChange,
}: {
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const [raw, setRaw] = useState(values.join(", "));
  const parse = (value: string) =>
    value
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean);
  const serialized = values.join("\u0000");
  useEffect(() => {
    setRaw((current) =>
      parse(current).join("\u0000") === serialized
        ? current
        : serialized.split("\u0000").join(", "),
    );
  }, [serialized]);
  return (
    <input
      value={raw}
      maxLength={1900}
      onChange={(e) => {
        setRaw(e.target.value);
        onChange(parse(e.target.value));
      }}
    />
  );
}
export default function TriggerSettings({
  trigger: t,
  channel,
  onChange,
  children,
}: {
  trigger: EntryTrigger;
  channel?: Channel;
  onChange: (next: EntryTrigger) => void;
  children?: React.ReactNode;
}) {
  const { data: tags } = useCachedQuery(
    t.type.startsWith("tag-") ? operation("tags", {}) : null,
  );
  const { data: sequences } = useCachedQuery(
    t.type.startsWith("sequence-") ? operation("sequences", {}) : null,
  );
  const set = (patch: Partial<EntryTrigger>) => onChange({ ...t, ...patch });
  const comment = t.type.endsWith("-comment") || t.type === "instagram-live";
  const message = t.type.endsWith("-message") || t.type === "instagram-story";
  if (t.type === "facebook-qr")
    return <QrDetails trigger={t} channel={channel} onChange={onChange} />;
  if (t.type.endsWith("-ad") || t.type.endsWith("-referral"))
    return (
      <div className="trigger-event-settings">
        {t.type.endsWith("-ad") ? (
          <AdDetails trigger={t} onChange={onChange} />
        ) : (
          <ReferralDetails trigger={t} channel={channel} onChange={onChange} />
        )}
        <label className="trigger-switch-row">
          <input
            type="checkbox"
            role="switch"
            checked={t.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          <span>Trigger enabled</span>
        </label>
      </div>
    );
  return (
    <div className="trigger-event-settings">
      <h2>{triggerChoice(t.type).category}</h2>
      <p className="field-hint">{triggerChoice(t.type).title}</p>
      <label className="check-field">
        <input
          type="checkbox"
          checked={t.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
        />
        Trigger enabled
      </label>
      {comment ? (
        children
      ) : (
        <>
          {(message ||
            t.type.endsWith("-ad") ||
            t.type === "facebook-shop") && (
            <>
              {t.type !== "facebook-message" &&
                t.type !== "instagram-message" && (
                  <label className="field-label">
                    {t.type.endsWith("-ad")
                      ? "Ad ID (optional)"
                      : t.type === "instagram-story"
                        ? "Story ID (optional)"
                        : "Product ID (optional)"}
                    <input
                      value={t.resourceId}
                      maxLength={100}
                      onChange={(e) => set({ resourceId: e.target.value })}
                      placeholder="Leave empty to match any"
                    />
                  </label>
                )}
              <label className="field-label">
                Message matching
                <Select
                  value={t.match}
                  onValueChange={(match) =>
                    set({ match: match as EntryTrigger["match"] })
                  }
                >
                  <SelectItem value="any">Any message</SelectItem>
                  <SelectItem value="keywords">
                    Included words or phrases
                  </SelectItem>
                </Select>
              </label>
              {t.match === "keywords" && (
                <label className="field-label">
                  Trigger keywords
                  <TriggerKeywords
                    values={t.keywords}
                    onChange={(keywords) => set({ keywords })}
                  />
                  <small>Separate words or phrases with commas.</small>
                </label>
              )}
              <label className="field-label">
                Excluded trigger keywords
                <TriggerKeywords
                  values={t.excludedKeywords}
                  onChange={(excludedKeywords) => set({ excludedKeywords })}
                />
              </label>
              {t.type.endsWith("-ad") && (
                <p className="info-note">
                  Use a click-to-message ad for this connected account. This
                  trigger starts when Meta delivers the ad referral or the
                  person's message, not an ordinary website-ad click.
                </p>
              )}
              {t.type === "facebook-shop" && (
                <p className="info-note">
                  Matches messages containing a product attachment or a verified
                  Shop referral. Your connected Page must receive the Shop
                  conversation through Messenger.
                </p>
              )}
            </>
          )}
          {(t.type === "custom-field" || t.type === "system-field") && (
            <>
              <label className="field-label">
                {t.type === "system-field"
                  ? "System field"
                  : "Custom field key"}
                {t.type === "system-field" ? (
                  <Select
                    value={t.field}
                    onValueChange={(field) => set({ field })}
                  >
                    <SelectItem value="">Choose a field</SelectItem>
                    {systemTriggerFields.map((field) => (
                      <SelectItem key={field} value={field}>
                        {field.replaceAll("_", " ")}
                      </SelectItem>
                    ))}
                  </Select>
                ) : (
                  <input
                    value={t.field}
                    maxLength={60}
                    onChange={(e) => set({ field: e.target.value })}
                    placeholder="appointment_at"
                  />
                )}
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={t.compareValue}
                  onChange={(e) => set({ compareValue: e.target.checked })}
                />
                Only when the new value equals
              </label>
              {t.compareValue && (
                <label className="field-label">
                  New value
                  <input
                    value={t.value}
                    maxLength={1000}
                    onChange={(e) => set({ value: e.target.value })}
                  />
                </label>
              )}
              <p className="field-hint">
                Fires on an actual value change. Re-saving the same value does
                not start another run. Edit fields on a contact's profile.
              </p>
            </>
          )}
          {(t.type.startsWith("tag-") || t.type.startsWith("sequence-")) && (
            <label className="field-label">
              {t.type.startsWith("tag-") ? "Tag" : "Sequence"}
              <Select
                aria-label={t.type.startsWith("tag-") ? "Tag" : "Sequence"}
                value={t.resourceId}
                onValueChange={(resourceId) => set({ resourceId })}
              >
                <SelectItem value="">Choose an item</SelectItem>
                {(t.type.startsWith("tag-") ? tags || [] : sequences || []).map(
                  (item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ),
                )}
              </Select>
              <small>
                Manage tags and sequences in{" "}
                <Link href="/contacts">Contacts</Link>.
              </small>
            </label>
          )}
          {t.type === "date-time" && (
            <>
              <label className="field-label">
                Schedule type
                <Select
                  value={t.dateMode}
                  onValueChange={(dateMode) =>
                    set({ dateMode: dateMode as EntryTrigger["dateMode"] })
                  }
                >
                  <SelectItem value="fixed">
                    A specific date and time
                  </SelectItem>
                  <SelectItem value="field">
                    A contact's custom date/time field
                  </SelectItem>
                </Select>
              </label>
              {t.dateMode === "fixed" ? (
                <label className="field-label">
                  Date and time
                  <input
                    type="datetime-local"
                    value={t.dateTime}
                    onChange={(e) => set({ dateTime: e.target.value })}
                  />
                </label>
              ) : (
                <label className="field-label">
                  Custom date/time field
                  <input
                    value={t.field}
                    onChange={(e) => set({ field: e.target.value })}
                    placeholder="appointment_at"
                  />
                </label>
              )}
              <label className="field-label">
                Timezone
                <input
                  value={t.timezone}
                  onChange={(e) => set({ timezone: e.target.value })}
                  placeholder="Africa/Cairo"
                />
              </label>
              <label className="field-label">
                Offset in minutes
                <input
                  type="number"
                  min={-525600}
                  max={525600}
                  value={t.offsetMinutes}
                  onChange={(e) =>
                    set({ offsetMinutes: Number(e.target.value) })
                  }
                />
                <small>
                  Negative values run before the date; positive values run after
                  it.
                </small>
              </label>
              <p className="field-hint">
                A fixed date applies to existing contacts and contacts created
                before that date. Custom field dates are rescheduled when their
                value changes. Dates support local date/time or ISO timestamps
                with a timezone.
              </p>
            </>
          )}
          <p className="info-note">
            Messages require a verified recipient and an open 24-hour
            conversation window. Contact and date/time events do not open that
            window. A skipped run records the reason in the contact's automation
            history.
          </p>
        </>
      )}
      {t.type === "instagram-live" && (
        <p className="info-note">
          Requires Meta's live_comments subscription. Replies are sent during
          the live broadcast; events more than 60 seconds old expire.
        </p>
      )}
      {t.type.startsWith("instagram-") && t.type !== "instagram-live" && (
        <p className="field-hint">
          Meta setup: enable the matching Instagram webhook fields in your app
          dashboard. Messages and story replies use messages; referral links use
          messaging_referral; buttons use messaging_postbacks. Instagram
          messaging permission and any required App Review must be granted.
        </p>
      )}
      {t.type.startsWith("facebook-") && (
        <p className="field-hint">
          Meta setup: reconnect this Page to include messages,
          messaging_postbacks and messaging_referrals. Your app must have
          approved Page messaging permissions for the people who will use it.
        </p>
      )}
    </div>
  );
}
