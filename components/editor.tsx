"use client";
import { useEffect, useState } from "react";
import type { Automation, Channel, Media, Platform } from "@/lib/types";
import { matches } from "@/lib/automation";
import { api, PlatformIcon } from "./shared";
import { Icon } from "./icons";
export default function Editor({
  initial,
  channels,
  onSave,
  onBack,
  onConnect,
}: {
  initial: Partial<Automation>;
  channels: Channel[];
  onSave: (a: Partial<Automation>) => Promise<Automation>;
  onBack: () => void;
  onConnect: (p: Platform) => void;
}) {
  const [form, setForm] = useState<Partial<Automation>>({ ...initial }),
    [step, setStep] = useState(0),
    [keyword, setKeyword] = useState(""),
    [postMode, setPostMode] = useState(initial.postId ? "specific" : "all"),
    [posts, setPosts] = useState<Media[]>([]),
    [loadingPosts, setLoadingPosts] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [comment, setComment] = useState(
      initial.keywords?.[0]
        ? `I’d love the ${initial.keywords[0]}!`
        : "Love this! Tell me more.",
    ),
    [tested, setTested] = useState<boolean | null>(null),
    [previewTab, setPreviewTab] = useState("dm"),
    [dirty, setDirty] = useState(!initial.id);
  const platform = form.platform || "instagram",
    channel = channels.find((c) => c.id === form.channelId),
    available = channels.filter((c) => c.platform === platform);
  function update(patch: Partial<Automation>) {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
    setTested(null);
    setError("");
  }
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    let current = true;
    setPosts([]);
    if (!form.channelId) return;
    setLoadingPosts(true);
    api<{ data: Media[] }>(
      `/api/channels?media=${encodeURIComponent(form.channelId)}`,
    )
      .then((r) => {
        if (current) setPosts(r.data || []);
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoadingPosts(false);
      });
    return () => {
      current = false;
    };
  }, [form.channelId]);
  async function save(status: Automation["status"]) {
    setSaving(true);
    setError("");
    try {
      if (postMode === "specific" && !form.postId)
        throw new Error("Choose a post or enter its Meta post ID.");
      const saved = await onSave({ ...form, status });
      setForm(saved);
      setDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  function addKeyword() {
    const k = keyword.trim();
    if (k && !form.keywords?.some((x) => x.toLowerCase() === k.toLowerCase()))
      update({ keywords: [...(form.keywords || []), k] });
    setKeyword("");
  }
  const steps = [
    {
      title: "Choose your trigger",
      description: "A comment starts it all",
      icon: "comment" as const,
    },
    {
      title: "Reply to the comment",
      description: "A little public appreciation",
      icon: "comment" as const,
    },
    {
      title: "Send a private DM",
      description: "Make it personal",
      icon: "send" as const,
    },
  ];
  return (
    <div className="editor">
      <div className="editor-header">
        <div>
          <button className="back-link" onClick={onBack}>
            <Icon name="back" size={16} />
            Automations
          </button>
          <input
            className="automation-title"
            aria-label="Automation name"
            maxLength={100}
            value={form.name || ""}
            onChange={(e) => update({ name: e.target.value })}
          />
          <span className={`status ${form.status || "draft"}`}>
            <span />
            {form.status === "active"
              ? "Live"
              : form.status === "paused"
                ? "Paused"
                : "Draft"}
          </span>
        </div>
        <div className="editor-header-actions">
          <span className="save-state">
            {dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          <button
            className="button secondary small"
            disabled={saving}
            onClick={() => save(form.status === "active" ? "active" : "draft")}
          >
            {saving
              ? "Saving…"
              : form.status === "active"
                ? "Save changes"
                : "Save draft"}
          </button>
          <button
            className="button primary small"
            disabled={saving}
            onClick={() => save(form.status === "active" ? "paused" : "active")}
          >
            <Icon
              name={form.status === "active" ? "pause" : "play"}
              size={16}
              weight="fill"
            />
            {form.status === "active" ? "Pause automation" : "Go live"}
          </button>
        </div>
      </div>
      <div className="editor-layout">
        <aside className="builder-steps">
          <span className="nav-caption">YOUR AUTOMATION</span>
          {steps.map((s, i) => (
            <button
              key={s.title}
              className={`builder-step ${step === i ? "current" : ""}`}
              onClick={() => setStep(i)}
            >
              <span className="step-number">{i + 1}</span>
              <div>
                <strong>{s.title}</strong>
                <small>{s.description}</small>
              </div>
              <Icon name="right" size={16} />
            </button>
          ))}
          <div className="builder-note">
            <Icon name="sparkle" size={25} />
            <h3>
              A real connection.
              <br />
              On autopilot.
            </h3>
            <p>
              You write the words. Your automation takes care of the timing.
            </p>
          </div>
          <div className="editor-platform">
            <PlatformIcon platform={platform} />
            <span>
              {platform === "instagram" ? "Instagram" : "Facebook"} automation
            </span>
          </div>
        </aside>
        <section className="builder-form">
          {error && (
            <div className="error-inline" role="alert">
              <Icon name="warning" size={18} />
              {error}
            </div>
          )}
          <div className="step-heading">
            <span className="step-kicker">STEP 0{step + 1} OF 03</span>
            <h2>
              {step === 0
                ? "It starts with a comment."
                : step === 1
                  ? "Make them feel seen."
                  : "Slide into the conversation."}
            </h2>
            <p>
              {step === 0
                ? "Choose where and when your automation starts."
                : step === 1
                  ? "Let people know something good is waiting in their inbox."
                  : "Send something worth opening. A link, a freebie, or a friendly hello."}
            </p>
          </div>
          {step === 0 && (
            <>
              <label className="field-label">Choose a channel</label>
              <div className="platform-picker">
                {(["instagram", "facebook"] as const).map((p) => (
                  <button
                    className={platform === p ? "chosen" : ""}
                    key={p}
                    onClick={() => {
                      update({ platform: p, channelId: "", postId: "" });
                      setPostMode("all");
                    }}
                  >
                    <PlatformIcon platform={p} />
                    {p === "instagram" ? "Instagram" : "Facebook"}
                    <span className="radio-dot" />
                  </button>
                ))}
              </div>
              <label className="field-label" htmlFor="account">
                Connected account
              </label>
              {available.length ? (
                <select
                  id="account"
                  value={form.channelId || ""}
                  onChange={(e) =>
                    update({ channelId: e.target.value, postId: "" })
                  }
                >
                  <option value="">Select an account</option>
                  {available.map((c) => (
                    <option key={c.id} value={c.id}>
                      {platform === "instagram" ? "@" : ""}
                      {c.username}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  className="connect-inline"
                  onClick={() => onConnect(platform)}
                >
                  <Icon name="plus" size={18} />
                  <span>
                    Connect your{" "}
                    {platform === "instagram" ? "Instagram" : "Facebook"}{" "}
                    account
                  </span>
                  <Icon name="arrow" size={17} />
                </button>
              )}
              <label className="field-label">When someone comments on</label>
              <div className="choice-stack">
                <button
                  className={`radio-card ${postMode === "all" ? "chosen" : ""}`}
                  onClick={() => {
                    setPostMode("all");
                    update({ postId: "" });
                  }}
                >
                  <span className="radio-dot" />
                  <div>
                    <strong>Any post or reel</strong>
                    <small>Works on existing and future posts.</small>
                  </div>
                  <span className="recommended">EASY START</span>
                </button>
                <button
                  className={`radio-card ${postMode === "specific" ? "chosen" : ""}`}
                  onClick={() => {
                    setPostMode("specific");
                    setDirty(true);
                  }}
                >
                  <span className="radio-dot" />
                  <div>
                    <strong>A specific post or reel</strong>
                    <small>
                      Give one piece of content a little extra love.
                    </small>
                  </div>
                </button>
              </div>
              {postMode === "specific" && (
                <div className="specific-post">
                  {loadingPosts ? (
                    <p className="muted">Loading your recent posts…</p>
                  ) : posts.length ? (
                    <select
                      aria-label="Choose a recent post"
                      value={
                        posts.some((p) => p.id === form.postId)
                          ? form.postId
                          : ""
                      }
                      onChange={(e) => update({ postId: e.target.value })}
                    >
                      <option value="">Choose from your latest 30 posts</option>
                      {posts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {(p.caption || p.message || p.id).slice(0, 90)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="muted small-text">
                      {channel
                        ? "No recent posts returned. You can enter a post ID below."
                        : "Connect an account to browse your posts."}
                    </p>
                  )}
                  <label className="small-label">
                    Meta post ID
                    <input
                      placeholder={
                        platform === "instagram"
                          ? "e.g. 18000000000000000"
                          : "e.g. 100001_200002"
                      }
                      value={form.postId || ""}
                      onChange={(e) => update({ postId: e.target.value })}
                    />
                  </label>
                </div>
              )}
              <label className="field-label">And the comment contains</label>
              <div className="choice-stack">
                <button
                  className={`radio-card ${form.trigger === "keywords" ? "chosen" : ""}`}
                  onClick={() => update({ trigger: "keywords" })}
                >
                  <span className="radio-dot" />
                  <div>
                    <strong>A specific word or phrase</strong>
                    <small>
                      Only start when a comment matches your keywords.
                    </small>
                  </div>
                </button>
                {form.trigger === "keywords" && (
                  <div className="keyword-input-area">
                    <div className="keyword-chips">
                      {form.keywords?.map((k) => (
                        <span className="keyword editable" key={k}>
                          {k}
                          <button
                            aria-label={`Remove keyword ${k}`}
                            onClick={() =>
                              update({
                                keywords: form.keywords?.filter((x) => x !== k),
                              })
                            }
                          >
                            <Icon name="close" size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="keyword-add">
                      <input
                        aria-label="Add a keyword"
                        maxLength={60}
                        placeholder="e.g. LINK, GUIDE, YES"
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            addKeyword();
                          }
                        }}
                        onBlur={() => {
                          if (keyword.trim()) addKeyword();
                        }}
                      />
                      <button
                        className="icon-button"
                        aria-label="Add keyword"
                        disabled={
                          !keyword.trim() || (form.keywords?.length || 0) >= 30
                        }
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={addKeyword}
                      >
                        <Icon name="plus" size={19} />
                      </button>
                    </div>
                    <small>
                      Press Enter to add. Matches whole words, regardless of
                      capitalization.
                    </small>
                  </div>
                )}
                <button
                  className={`radio-card ${form.trigger === "any" ? "chosen" : ""}`}
                  onClick={() => update({ trigger: "any" })}
                >
                  <span className="radio-dot" />
                  <div>
                    <strong>Any words</strong>
                    <small>
                      Every new comment gets a conversation started.
                    </small>
                  </div>
                </button>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <div className="public-reply-toggle">
                <div>
                  <Icon name="comment" size={23} />
                  <span>
                    <strong>Reply under their comment</strong>
                    <small>A friendly nudge to check their DMs.</small>
                  </span>
                </div>
                <button
                  className={`switch ${form.publicReply ? "on" : ""}`}
                  role="switch"
                  aria-checked={!!form.publicReply}
                  aria-label="Enable public comment reply"
                  onClick={() =>
                    update({
                      publicReply: form.publicReply
                        ? ""
                        : "Just sent you a DM! Check your inbox.",
                    })
                  }
                >
                  <span />
                </button>
              </div>
              {form.publicReply ? (
                <>
                  <label className="field-label" htmlFor="reply">
                    Your public reply
                  </label>
                  <div className="message-input">
                    <textarea
                      id="reply"
                      rows={5}
                      maxLength={1000}
                      value={form.publicReply}
                      onChange={(e) => update({ publicReply: e.target.value })}
                    />
                    <div>
                      <span>
                        <Icon name="smiley" size={18} />
                        Keep it short and friendly.
                      </span>
                      <small>{form.publicReply.length}/1000</small>
                    </div>
                  </div>
                  <label className="field-label">A little inspiration</label>
                  <div className="suggestions">
                    {[
                      "Just sent you a DM! Check your inbox.",
                      "Thanks for the love! The link is in your DMs.",
                      "On its way! Check your message requests, too.",
                    ].map((text) => (
                      <button
                        key={text}
                        onClick={() => update({ publicReply: text })}
                      >
                        {text}
                        <Icon name="plus" size={16} />
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="info-note">
                  <Icon name="info" size={20} />
                  <p>
                    Public replies are off. Your automation will still send a
                    private DM when a comment matches.
                  </p>
                </div>
              )}
              <div className="info-note">
                <Icon name="shield" size={20} />
                <p>
                  Your own comments and replies to comments won’t trigger this
                  automation.
                </p>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <label className="field-label" htmlFor="dm">
                The DM they’ll receive
              </label>
              <div className="message-input">
                <textarea
                  id="dm"
                  rows={7}
                  maxLength={900}
                  value={form.dm || ""}
                  onChange={(e) => update({ dm: e.target.value })}
                  placeholder="Hey! So glad you’re here…"
                />
                <div>
                  <span>
                    <Icon name="smiley" size={18} />
                    Write like you.
                  </span>
                  <small>{form.dm?.length || 0}/900</small>
                </div>
              </div>
              <label className="field-label" htmlFor="dm-link">
                Add a link <span className="muted">(optional)</span>
              </label>
              <div className="link-field">
                <Icon name="link" size={19} />
                <input
                  id="dm-link"
                  type="url"
                  placeholder="https://your-good-stuff.com"
                  maxLength={1000}
                  value={form.link || ""}
                  onChange={(e) => update({ link: e.target.value })}
                />
              </div>
              <small className="field-hint">
                Your link is included as plain text at the end of the DM.
              </small>
              <div className="info-note">
                <Icon name="shield" size={22} />
                <p>
                  One comment. One initial DM. Meta allows one private reply
                  within 7 days. The recipient needs to respond before you can
                  send follow-ups.
                </p>
              </div>
              {!channel && (
                <div className="connect-reminder">
                  <Icon name="channels" size={20} />
                  <p>
                    You can save and preview now. Connect an account in step 1
                    before going live.
                  </p>
                </div>
              )}
            </>
          )}
          <div className="step-footer">
            {step > 0 ? (
              <button className="text-button" onClick={() => setStep(step - 1)}>
                <Icon name="back" size={17} />
                Back
              </button>
            ) : (
              <span />
            )}
            {step < 2 ? (
              <button
                className="button dark"
                onClick={() => {
                  if (keyword.trim()) addKeyword();
                  setStep(step + 1);
                }}
              >
                Next step
                <Icon name="arrow" size={17} />
              </button>
            ) : (
              <button
                className="button primary"
                disabled={saving}
                onClick={() =>
                  save(form.status === "active" ? "active" : "draft")
                }
              >
                {saving ? "Saving…" : "Save automation"}
                <Icon name="check" size={18} />
              </button>
            )}
          </div>
        </section>
        <aside className="preview-panel">
          <div className="preview-title">
            <Icon name="play" size={15} weight="fill" />
            <span>THEIR SIDE OF THE CONVERSATION</span>
            <span className="preview-pill">PREVIEW</span>
          </div>
          <div className="phone">
            <div className="phone-status">
              <strong>9:41</strong>
              <span>••• ▰</span>
            </div>
            <div className="phone-header">
              <Icon name="back" size={20} />
              <span className="phone-profile">{channel?.name?.[0] || "Y"}</span>
              <div>
                <strong>{channel?.username || "your.brand"}</strong>
                <small>
                  {platform === "instagram" ? "Instagram" : "Messenger"}
                </small>
              </div>
              <Icon name="more" size={22} />
            </div>
            <div className="preview-tabs">
              <button
                className={previewTab === "comment" ? "selected" : ""}
                onClick={() => setPreviewTab("comment")}
              >
                Comment
              </button>
              <button
                className={previewTab === "dm" ? "selected" : ""}
                onClick={() => setPreviewTab("dm")}
              >
                Direct message
              </button>
            </div>
            <div className="phone-conversation">
              {previewTab === "dm" ? (
                <>
                  <div className="phone-person">
                    <span>Y</span>
                    <strong>{channel?.name || "Your brand"}</strong>
                    <small>
                      {channel?.username
                        ? "@" + channel.username
                        : "@your.brand"}
                    </small>
                    <small>
                      You’re connected on{" "}
                      {platform === "instagram" ? "Instagram" : "Facebook"}
                    </small>
                  </div>
                  <div className="phone-timestamp">Today, 9:41 AM</div>
                  <div className="phone-dm">
                    {form.dm || "Your message goes here…"}
                    {form.link && (
                      <>
                        <br />
                        <br />
                        <span className="preview-link">{form.link}</span>
                      </>
                    )}
                  </div>
                  <div className="phone-sent">
                    {tested === true
                      ? "Test matched · Preview message"
                      : "Message preview"}
                    <Icon name="check" size={11} />
                  </div>
                </>
              ) : (
                <>
                  <div className="preview-post">
                    <Icon name="image" size={36} />
                    <span>Your next great post.</span>
                    <small>Comment to get the good stuff.</small>
                  </div>
                  <div className="preview-comment">
                    <span className="comment-avatar">J</span>
                    <div>
                      <strong>jules.creates</strong>
                      <p>{comment || "Your test comment…"}</p>
                      <small>1m · Reply</small>
                      {form.publicReply && (
                        <div className="preview-reply">
                          <span className="comment-avatar brand-avatar">Y</span>
                          <div>
                            <strong>{channel?.username || "your.brand"}</strong>
                            <p>{form.publicReply}</p>
                            <small>Just now</small>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="phone-compose">
              <span>Message…</span>
              <Icon name="image" size={20} />
              <Icon name="smiley" size={20} />
            </div>
            <div className="phone-home" />
          </div>
          <div className="test-panel">
            <div>
              <Icon name="sparkle" size={19} />
              <strong>Give it a little test.</strong>
            </div>
            <p>Try a comment to see if your trigger matches.</p>
            <div className="test-comment">
              <input
                aria-label="Test comment"
                value={comment}
                maxLength={1000}
                onChange={(e) => {
                  setComment(e.target.value);
                  setTested(null);
                }}
              />
              <button
                aria-label="Run comment test"
                disabled={!comment.trim()}
                onClick={() => {
                  setTested(
                    matches(
                      { ...form, status: "active", postId: "" } as Automation,
                      {
                        id: "preview",
                        accountId: "preview",
                        platform,
                        postId: "",
                        text: comment,
                        username: "jules",
                        authorId: "",
                        timestamp: Date.now(),
                      },
                    ),
                  );
                }}
              >
                <Icon name="arrow" size={18} />
              </button>
            </div>
            {tested !== null && (
              <div
                className={`test-result ${tested ? "matched" : "unmatched"}`}
                role="status"
              >
                <Icon name={tested ? "success" : "info"} size={17} />
                {tested
                  ? "It’s a match! This would send your DM."
                  : "No match. Try a comment with your keyword."}
              </div>
            )}
            <small>No messages are sent during a preview.</small>
          </div>
        </aside>
      </div>
    </div>
  );
}
