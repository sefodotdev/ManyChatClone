"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Automation, Channel, Platform } from "@/lib/types";
import { templates } from "@/lib/templates";
import { renderMessage } from "@/lib/automation";
import Modal from "./modal";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
export default function TemplateCatalog({
  channels,
  onClose,
  onScratch,
  onInstalled,
}: {
  channels: Channel[];
  onClose: () => void;
  onScratch: () => void;
  onInstalled: (id: string) => Promise<void>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(""),
    [goal, setGoal] = useState("all"),
    [platform, setPlatform] = useState<Platform>("instagram"),
    [chosen, setChosen] = useState<(typeof templates)[number] | null>(null),
    [name, setName] = useState(""),
    [keyword, setKeyword] = useState(""),
    [link, setLink] = useState(""),
    [channelId, setChannelId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const results = templates.filter(
    (t) =>
      (goal === "all" || t.goal === goal) &&
      `${t.name} ${t.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <Modal
      wide
      title={chosen ? `Set up ${chosen.name}` : "Automation templates"}
      subtitle="Independent templates for the working comment engine. Installs create inactive drafts."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {chosen ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            let installedId: string | null = null;
            try {
              const result = await api<{ automation: Automation }>(
                "/api/templates",
                {
                  method: "POST",
                  body: JSON.stringify({
                    templateId: chosen.id,
                    platform,
                    name,
                    keyword,
                    link,
                    channelId,
                  }),
                },
              );
              installedId = result.automation.id;
              await onInstalled(installedId);
            } catch (e) {
              if (installedId) {
                router.push(`/automation/${installedId}`);
                onClose();
              } else setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <button
            type="button"
            className="back-link"
            disabled={busy}
            onClick={() => {
              setChosen(null);
              setError("");
            }}
          >
            <Icon name="back" size={16} />
            All templates
          </button>
          <p>{chosen.prerequisites}</p>
          <label className="field-label" htmlFor="template-name">
            Draft name
          </label>
          <input
            id="template-name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label className="field-label" htmlFor="template-channel">
            Account (optional for draft)
          </label>
          <select
            id="template-channel"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            <option value="">Choose later in editor</option>
            {channels
              .filter((c) => c.platform === platform)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.enabled === false ? " (disabled)" : ""}
                </option>
              ))}
          </select>
          {chosen.keyword && (
            <>
              <label className="field-label" htmlFor="template-keyword">
                Comment keyword
              </label>
              <input
                id="template-keyword"
                required
                maxLength={60}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </>
          )}
          <label className="field-label" htmlFor="template-link">
            Destination URL {chosen.requiresLink ? "(required)" : "(optional)"}
          </label>
          <input
            id="template-link"
            type="url"
            required={chosen.requiresLink}
            maxLength={500}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
          />
          <div className="info-note">
            <Icon name="info" />
            <p>
              Review: version {chosen.version} ·{" "}
              {platform === "facebook" ? "Messenger" : "Instagram"} · one new
              draft · no fields, tags, credentials, schedules or additional
              automations are installed. Nothing is published or sent.
            </p>
          </div>
          <div className="message-preview">
            <PlatformIcon platform={platform} />
            <strong>Approximate private text preview</strong>
            <div className="message-bubble">
              {renderMessage(chosen.dm, "", "there")}
              {link && (
                <>
                  <br />
                  {link}
                </>
              )}
            </div>
            {chosen.publicReply && (
              <p>Independent public reply: {chosen.publicReply}</p>
            )}
          </div>
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <div className="modal-buttons">
            <button className="button primary" disabled={busy}>
              {busy ? "Creating draft…" : "Install as draft"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="table-toolbar">
            <label className="search-field">
              <Icon name="search" size={18} />
              <input
                aria-label="Search templates"
                placeholder="Search templates"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Template goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            >
              <option value="all">All goals</option>
              <option>Drive traffic</option>
              <option>Engage your audience</option>
            </select>
            <select
              aria-label="Template channel"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value as Platform);
                setChannelId("");
              }}
            >
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook Messenger</option>
            </select>
          </div>
          <div className="automation-grid">
            {results.map((t) => (
              <article className="panel" key={t.id}>
                <PlatformIcon platform={platform} />
                <h3>{t.name}</h3>
                <p>{t.description}</p>
                <small>
                  {t.goal} · Comment trigger · v{t.version}
                </small>
                <button
                  className="button secondary full"
                  onClick={() => {
                    setChosen(t);
                    setName(t.name);
                    setKeyword(t.keyword);
                    setLink("");
                  }}
                >
                  Preview and set up
                </button>
              </article>
            ))}
          </div>
          {!results.length && (
            <p role="status">
              No matching templates. Clear the search or choose another goal.
            </p>
          )}
          <div className="modal-buttons">
            <button className="button secondary" onClick={onScratch}>
              Start from scratch
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
