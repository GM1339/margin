import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  Clapperboard,
  Heart,
  Image as ImageIcon,
  Info,
  Lock,
  Paperclip,
  RefreshCw,
  Send,
  UserRound,
  X,
} from "lucide-react";
import type { Message, ThreadMessagesResponse, ThreadSummary } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { cx, formatDayLabel, formatMessageTime } from "../lib/format";
import { fileToJpegDataUrl } from "../lib/images";
import { Avatar, ThreadAvatar } from "./Avatar";

interface ConversationViewProps {
  threadId: string;
  thread?: ThreadSummary;
  markSeen: boolean;
  mode?: "inbox" | "request";
  onSeen?: () => void;
  onAccept?: () => void;
  onDecline?: () => void;
  actionBusy?: boolean;
  onBack?: () => void;
}

interface Attachment {
  dataUrl: string;
  name: string;
}

interface PendingScroll {
  mode: "bottom" | "preserve";
  height?: number;
  top?: number;
}

const POLL_MS = 15_000;
const GROUP_GAP_MS = 5 * 60 * 1000;

function withinGroup(a: Message, b: Message | undefined): boolean {
  if (!b) return false;
  if (a.senderId !== b.senderId) return false;
  if (a.timestamp - b.timestamp > GROUP_GAP_MS) return false;
  return new Date(a.timestamp).toDateString() === new Date(b.timestamp).toDateString();
}

function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <>
      {parts.map((part, index) =>
        /^https?:\/\//i.test(part) ? (
          <a key={index} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function messagePlaceholder(kind: Message["kind"]): string {
  switch (kind) {
    case "reel":
      return "Reels are hidden in Margin.";
    case "story":
      return "Stories are hidden in Margin.";
    case "like":
      return "Liked a message";
    case "voice":
      return "Voice message";
    default:
      return "This message cannot be shown here.";
  }
}

export function ConversationView({
  threadId,
  thread,
  markSeen,
  mode = "inbox",
  onSeen,
  onAccept,
  onDecline,
  actionBusy = false,
  onBack,
}: ConversationViewProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingScrollRef = useRef<PendingScroll | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const threadIdRef = useRef(threadId);
  const seenNotifiedRef = useRef(false);
  const onSeenRef = useRef(onSeen);
  threadIdRef.current = threadId;
  onSeenRef.current = onSeen;

  const applyIncoming = useCallback((fresh: Message[], forceBottom: boolean): void => {
    const known = knownIdsRef.current;
    const newItems = fresh.filter((m) => !known.has(m.id));
    const el = scrollRef.current;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 140;

    if (forceBottom || (newItems.length > 0 && nearBottom)) {
      pendingScrollRef.current = { mode: "bottom" };
      setHasNewBelow(false);
    } else if (newItems.length > 0 && newItems.some((m) => !m.isMine)) {
      setHasNewBelow(true);
    }

    setMessages((previous) => {
      const map = new Map(previous.map((m) => [m.id, m]));
      for (const item of fresh) map.set(item.id, item);
      for (const item of fresh) known.add(item.id);
      return [...map.values()].sort((a, b) => a.timestamp - b.timestamp);
    });
  }, []);

  // Load a conversation when the selected thread changes.
  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setNextCursor(null);
    setLoading(true);
    setError(null);
    setLoadingOlder(false);
    setOlderError(null);
    setDraft("");
    setAttachment(null);
    setSendError(null);
    setHasNewBelow(false);
    setRefreshing(false);
    setLightbox(null);
    seenNotifiedRef.current = false;
    knownIdsRef.current = new Set();
    pendingScrollRef.current = null;

    (async () => {
      try {
        const result = await api<ThreadMessagesResponse>(`/threads/${threadId}?seen=${markSeen ? "1" : "0"}`);
        if (cancelled) return;
        knownIdsRef.current = new Set(result.messages.map((m) => m.id));
        pendingScrollRef.current = { mode: "bottom" };
        setMessages(result.messages);
        setNextCursor(result.nextCursor);
        if (markSeen && !seenNotifiedRef.current) {
          seenNotifiedRef.current = true;
          onSeenRef.current?.();
        }
      } catch (err) {
        if (cancelled) return;
        setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [threadId, markSeen]);

  // Silent refresh used by manual refresh, polling, and after sending.
  const refresh = useCallback(
    async (options: { spinner?: boolean; forceBottom?: boolean } = {}): Promise<boolean> => {
      const requestThread = threadId;
      if (options.spinner) setRefreshing(true);
      try {
        const result = await api<ThreadMessagesResponse>(`/threads/${requestThread}?seen=${markSeen ? "1" : "0"}`);
        if (threadIdRef.current !== requestThread) return false;
        applyIncoming(result.messages, Boolean(options.forceBottom));
        return true;
      } catch (err) {
        if (options.spinner) setSendError(errorMessage(err));
        return false;
      } finally {
        if (options.spinner) setRefreshing(false);
      }
    },
    [applyIncoming, markSeen, threadId],
  );

  // Poll while the tab is visible and the conversation is loaded.
  useEffect(() => {
    if (loading || error) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loading, error, refresh]);

  // Keep scroll position steady for older messages, or jump to newest.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const action = pendingScrollRef.current;
    if (!el || !action) return;
    if (action.mode === "bottom") {
      el.scrollTop = el.scrollHeight;
    } else if (action.mode === "preserve") {
      el.scrollTop = (action.top ?? 0) + (el.scrollHeight - (action.height ?? el.scrollHeight));
    }
    pendingScrollRef.current = null;
  }, [messages]);

  // Grow the composer textarea with its content.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  // Close the image lightbox with Escape.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  const loadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    const el = scrollRef.current;
    const previousHeight = el?.scrollHeight ?? 0;
    const previousTop = el?.scrollTop ?? 0;
    const requestThread = threadId;
    try {
      const result = await api<ThreadMessagesResponse>(
        `/threads/${requestThread}?cursor=${encodeURIComponent(nextCursor)}&seen=0`,
      );
      if (threadIdRef.current !== requestThread) return;
      pendingScrollRef.current = { mode: "preserve", height: previousHeight, top: previousTop };
      setMessages((previous) => {
        const map = new Map(previous.map((m) => [m.id, m]));
        for (const item of result.messages) {
          if (!map.has(item.id)) map.set(item.id, item);
          knownIdsRef.current.add(item.id);
        }
        return [...map.values()].sort((a, b) => a.timestamp - b.timestamp);
      });
      setNextCursor(result.nextCursor);
    } catch (err) {
      setOlderError(errorMessage(err));
    } finally {
      setLoadingOlder(false);
    }
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setHasNewBelow(false);
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) {
      setHasNewBelow(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    setSendError(null);
    setPreparingImage(true);
    try {
      const dataUrl = await fileToJpegDataUrl(file);
      setAttachment({ dataUrl, name: file.name });
    } catch (err) {
      setSendError(errorMessage(err));
    } finally {
      setPreparingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const canSend = Boolean(draft.trim() || attachment) && !sending && !preparingImage;

  const handleSend = async () => {
    const text = draft.trim();
    const attached = attachment;
    if ((!text && !attached) || sending || preparingImage) return;
    setSending(true);
    setSendError(null);
    let sentAny = false;
    try {
      if (attached) {
        await api(`/threads/${threadId}/messages`, { method: "POST", body: { imageDataUrl: attached.dataUrl } });
        sentAny = true;
        setAttachment(null);
      }
      if (text) {
        await api(`/threads/${threadId}/messages`, { method: "POST", body: { text } });
        sentAny = true;
        setDraft("");
      }
      pendingScrollRef.current = { mode: "bottom" };
      setHasNewBelow(false);
      const refreshed = await refresh({ forceBottom: true });
      if (!refreshed) {
        setSendError("Sent, but the conversation could not refresh yet. It will update on the next check.");
      }
      if (window.matchMedia("(hover: hover)").matches) textareaRef.current?.focus();
    } catch (err) {
      setSendError(errorMessage(err));
      if (sentAny) {
        pendingScrollRef.current = { mode: "bottom" };
        void refresh({ forceBottom: true });
      }
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (!window.matchMedia("(hover: hover)").matches) return;
    event.preventDefault();
    void handleSend();
  };

  const fallbackThread = useMemo<ThreadSummary>(
    () => ({
      id: threadId,
      title: "Conversation",
      subtitle: "Messages",
      users: [],
      isGroup: false,
      isPending: mode === "request",
      unreadCount: 0,
      updatedAt: Date.now(),
      avatarUrls: [],
    }),
    [mode, threadId],
  );

  const activeThread = thread ?? fallbackThread;
  const singleUser = !activeThread.isGroup && activeThread.users.length === 1 ? activeThread.users[0] : null;

  const renderedItems: Array<
    | { type: "day"; key: string; label: string }
    | {
        type: "message";
        key: string;
        message: Message;
        isFirst: boolean;
        isLast: boolean;
        showDate: boolean;
      }
  > = [];
  let lastDay = "";
  messages.forEach((message, index) => {
    const dateLabel = new Date(message.timestamp).toDateString();
    if (dateLabel !== lastDay) {
      renderedItems.push({
        type: "day",
        key: `day-${dateLabel}-${index}`,
        label: formatDayLabel(message.timestamp),
      });
      lastDay = dateLabel;
    }
    const previous = messages[index - 1];
    const next = messages[index + 1];
    const isFirst = !withinGroup(message, previous);
    const isLast = !withinGroup(message, next);
    renderedItems.push({ type: "message", key: message.id, message, isFirst, isLast, showDate: false });
  });

  return (
    <section className="chat-pane" aria-label={`Conversation with ${activeThread.title}`}>
      <header className={cx("chat-header", mode === "request" && "chat-header-request")}>
        <div className="chat-header-left">
          {onBack ? (
            <button type="button" className="icon-btn chat-back" onClick={onBack} aria-label="Back to list">
              <ArrowLeft size={20} />
            </button>
          ) : null}
          <ThreadAvatar thread={activeThread} size={44} />
          <div className="chat-header-text">
            <h2>{activeThread.title}</h2>
            <p>
              {activeThread.subtitle || (activeThread.isGroup ? `${activeThread.users.length + 1} people` : "Instagram message")}
            </p>
          </div>
        </div>
        <div className="chat-header-actions">
          {singleUser ? (
            <Link to={`/people/${singleUser.pk}`} className="btn btn-ghost btn-small chat-profile-btn" title="View profile and posts">
              <UserRound size={17} />
              <span>Profile</span>
            </Link>
          ) : null}
          {mode === "request" ? (
            <>
              <button type="button" className="btn btn-ghost btn-small" onClick={onDecline} disabled={actionBusy}>
                Decline
              </button>
              <button type="button" className="btn btn-primary btn-small" onClick={onAccept} disabled={actionBusy}>
                {actionBusy ? <span className="btn-spinner" aria-hidden="true" /> : <Check size={17} />}
                Accept
              </button>
            </>
          ) : (
            <button
              type="button"
              className="icon-btn"
              onClick={() => void refresh({ spinner: true })}
              aria-label="Refresh messages"
              title="Refresh messages"
              disabled={refreshing || loading}
            >
              <RefreshCw size={18} className={refreshing ? "spin" : undefined} />
            </button>
          )}
        </div>
      </header>

      <div className="chat-body">
        {loading ? (
          <div className="chat-loading" aria-label="Loading messages">
            <div className="skeleton-bubble skeleton-theirs" />
            <div className="skeleton-bubble skeleton-theirs skeleton-short" />
            <div className="skeleton-bubble skeleton-mine" />
            <div className="skeleton-bubble skeleton-theirs" />
          </div>
        ) : error ? (
          <div className="chat-state">
            <div className="state-icon state-icon-error">
              <Info size={24} />
            </div>
            <h3>Messages did not load</h3>
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setError(null);
                setLoading(true);
                void (async () => {
                  try {
                    const result = await api<ThreadMessagesResponse>(`/threads/${threadId}?seen=${markSeen ? "1" : "0"}`);
                    knownIdsRef.current = new Set(result.messages.map((m) => m.id));
                    pendingScrollRef.current = { mode: "bottom" };
                    setMessages(result.messages);
                    setNextCursor(result.nextCursor);
                    if (markSeen && !seenNotifiedRef.current) {
                      seenNotifiedRef.current = true;
                      onSeenRef.current?.();
                    }
                  } catch (retryError) {
                    setError(errorMessage(retryError));
                  } finally {
                    setLoading(false);
                  }
                })();
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="messages-scroll" ref={scrollRef} onScroll={handleScroll}>
            <div className="messages-inner">
              {nextCursor ? (
                <div className="older-row">
                  {olderError ? <p className="older-error">{olderError}</p> : null}
                  <button type="button" className="pill-btn" onClick={() => void loadOlder()} disabled={loadingOlder}>
                    {loadingOlder ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : null}
                    {loadingOlder ? "Loading earlier messages…" : "Load earlier messages"}
                  </button>
                </div>
              ) : messages.length > 0 ? (
                <p className="conversation-start">Beginning of this conversation</p>
              ) : null}

              {messages.length === 0 && !nextCursor ? (
                <div className="chat-state chat-state-inline">
                  <div className="state-icon">
                    <MessageCircleGlyph />
                  </div>
                  <h3>No messages here yet</h3>
                  <p>{mode === "request" ? "This request has no readable messages." : "Say hello — your words will show up here."}</p>
                </div>
              ) : null}

              {renderedItems.map((item) => {
                if (item.type === "day") {
                  return (
                    <div className="day-divider" key={item.key}>
                      <span>{item.label}</span>
                    </div>
                  );
                }
                const { message, isFirst, isLast } = item;
                const mine = message.isMine;
                const showSender = activeThread.isGroup && !mine && isFirst;
                const bubbleClass = cx(
                  "bubble",
                  mine ? "bubble-mine" : "bubble-theirs",
                  `bubble-kind-${message.kind}`,
                  isFirst && "is-first",
                  isLast && "is-last",
                );
                return (
                  <div
                    key={item.key}
                    className={cx(
                      "msg-row",
                      mine ? "msg-row-mine" : "msg-row-theirs",
                      isFirst && "group-first",
                      isLast && "group-last",
                    )}
                  >
                    {!mine ? (
                      <div className="msg-avatar-slot">
                        {isLast ? (
                          <Avatar
                            src={message.senderAvatarUrl}
                            name={message.senderName || "Instagram user"}
                            size={32}
                          />
                        ) : null}
                      </div>
                    ) : null}
                    <div className="msg-column">
                      {showSender ? <span className="msg-sender">{message.senderName}</span> : null}
                      <div className={bubbleClass}>
                        {message.kind === "text" ? (
                          <p className="bubble-text">
                            <LinkifiedText text={message.text || ""} />
                          </p>
                        ) : null}

                        {message.kind === "image" && message.imageUrl ? (
                          <>
                            <button
                              type="button"
                              className="bubble-image-btn"
                              onClick={() => setLightbox(message.imageUrl || null)}
                              aria-label="Open photo larger"
                            >
                              <img
                                src={message.imageUrl}
                                alt={message.text || "Photo shared in chat"}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                              />
                            </button>
                            {message.text ? (
                              <p className="bubble-text bubble-caption">
                                <LinkifiedText text={message.text} />
                              </p>
                            ) : null}
                          </>
                        ) : null}

                        {message.kind === "image" && !message.imageUrl ? (
                          <div className="redacted-note">
                            <ImageIcon size={18} />
                            <span>Photo unavailable. Open Instagram to view it.</span>
                          </div>
                        ) : null}

                        {message.kind === "post" || message.kind === "profile" ? (
                          <>
                            <div className={cx("share-card", message.kind === "profile" && "share-card-profile")}>
                              {message.sharedPost?.imageUrl ? (
                                message.kind === "profile" ? (
                                  <span className="share-avatar">
                                    <img
                                      src={message.sharedPost.imageUrl}
                                      alt=""
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                    />
                                  </span>
                                ) : (
                                  <img
                                    className="share-image"
                                    src={message.sharedPost.imageUrl}
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />
                                )
                              ) : null}
                              <div className="share-text">
                                <span className="share-label">{message.sharedPost?.title || "Shared post"}</span>
                                {message.sharedPost?.subtitle ? <p>{message.sharedPost.subtitle}</p> : null}
                              </div>
                            </div>
                            {message.text ? (
                              <p className="bubble-text bubble-caption">
                                <LinkifiedText text={message.text} />
                              </p>
                            ) : null}
                          </>
                        ) : null}

                        {message.kind === "reel" || message.kind === "story" ? (
                          <div className="redacted-note">
                            {message.kind === "reel" ? <Clapperboard size={18} /> : <EyeOffGlyph />}
                            <span>
                              {message.text ||
                                (message.kind === "reel" ? messagePlaceholder("reel") : messagePlaceholder("story"))}
                            </span>
                          </div>
                        ) : null}

                        {message.kind === "like" ? (
                          <div className="like-note">
                            <Heart size={17} fill="currentColor" />
                            <span>{message.text || "Liked a message"}</span>
                          </div>
                        ) : null}

                        {message.kind === "voice" || message.kind === "unsupported" ? (
                          <div className="redacted-note">
                            <Info size={18} />
                            <span>{message.text || messagePlaceholder(message.kind)}</span>
                          </div>
                        ) : null}
                      </div>
                      {isLast ? <span className="msg-time">{formatMessageTime(message.timestamp)}</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {hasNewBelow && !loading && !error ? (
          <button type="button" className="new-below" onClick={scrollToBottom}>
            New message
            <ArrowDown size={15} />
          </button>
        ) : null}
      </div>

      {mode === "request" ? (
        <div className="composer-locked">
          <Lock size={18} />
          <p>
            <strong>This is a message request.</strong> Accept it to reply, or decline to clear it. Replying is not
            possible until you accept.
          </p>
        </div>
      ) : (
        <div className="composer-wrap">
          {sendError ? (
            <div className="composer-error" role="alert">
              <span>{sendError}</span>
              <button type="button" onClick={() => setSendError(null)} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          ) : null}
          {attachment ? (
            <div className="attachment-chip">
              <img src={attachment.dataUrl} alt="Attachment preview" />
              <div className="attachment-meta">
                <strong>{attachment.name || "Photo"}</strong>
                <span>Ready to send as a JPEG</span>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn-small"
                onClick={() => setAttachment(null)}
                aria-label="Remove attachment"
                disabled={sending}
              >
                <X size={16} />
              </button>
            </div>
          ) : null}
          <div className="composer">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="visually-hidden"
              onChange={(event) => void handleFileChange(event)}
              tabIndex={-1}
            />
            <button
              type="button"
              className="icon-btn composer-attach"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || preparingImage}
              aria-label="Attach a photo"
              title="Attach a photo"
            >
              {preparingImage ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : <Paperclip size={20} />}
            </button>
            <textarea
              ref={textareaRef}
              className="composer-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={attachment ? "Add a note (sent as a separate message)…" : "Write a message…"}
              rows={1}
              maxLength={1000}
              disabled={sending}
              aria-label="Message"
            />
            <button
              type="button"
              className="send-btn"
              onClick={() => void handleSend()}
              disabled={!canSend}
              aria-label="Send message"
              title="Send"
            >
              {sending ? <span className="btn-spinner" aria-hidden="true" /> : <Send size={19} />}
            </button>
          </div>
          <p className="composer-hint">Enter sends · Shift + Enter adds a line break · Photos are sent as JPEG</p>
        </div>
      )}

      {lightbox ? (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo preview" onClick={() => setLightbox(null)}>
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightbox(null)}
            aria-label="Close photo preview"
          >
            <X size={24} />
          </button>
          <img src={lightbox} alt="" onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </section>
  );
}

function MessageCircleGlyph() {
  return <Send size={22} />;
}

function EyeOffGlyph() {
  return <Clapperboard size={18} />;
}
