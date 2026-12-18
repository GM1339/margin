import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Inbox, RefreshCw, Search, UserPlus, Users, X } from "lucide-react";
import type { InboxResponse, ThreadSummary } from "../../shared/types";
import { useApp } from "../app-context";
import { api, errorMessage } from "../lib/api";
import { cx, formatListTime } from "../lib/format";
import { ThreadAvatar } from "../components/Avatar";
import { ConversationView } from "../components/ConversationView";

const INBOX_POLL_MS = 20_000;

type InboxFilter = "all" | "unread";

export function InboxPage() {
  const { threadId } = useParams<{ threadId?: string }>();
  const navigate = useNavigate();
  const { refreshBadges } = useApp();
  const [inbox, setInbox] = useState<InboxResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchInbox = useCallback(
    async (options: { cursor?: string; append?: boolean; silent?: boolean; spinner?: boolean } = {}) => {
      if (options.append) {
        setLoadingMore(true);
        setLoadMoreError(null);
      } else if (options.spinner) {
        setRefreshing(true);
      } else if (!options.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const query = options.cursor ? `?cursor=${encodeURIComponent(options.cursor)}` : "";
        const result = await api<InboxResponse>(`/inbox${query}`);
        if (!mountedRef.current) return;
        if (options.append) {
          setInbox((previous) => {
            if (!previous) return result;
            const known = new Set(previous.threads.map((t) => t.id));
            const merged = [...previous.threads, ...result.threads.filter((t) => !known.has(t.id))];
            return { ...previous, threads: merged, nextCursor: result.nextCursor };
          });
        } else if (options.silent) {
          setInbox((previous) => {
            if (!previous) return result;
            const updated = new Map(result.threads.map((t) => [t.id, t]));
            const merged = previous.threads.map((t) => updated.get(t.id) ?? t);
            for (const thread of result.threads) {
              if (!previous.threads.some((t) => t.id === thread.id)) merged.push(thread);
            }
            merged.sort((a, b) => b.updatedAt - a.updatedAt);
            return {
              ...result,
              threads: merged,
              nextCursor: previous.nextCursor,
            };
          });
        } else {
          setInbox(result);
        }
        setError(null);
      } catch (err) {
        if (!mountedRef.current) return;
        if (options.append) setLoadMoreError(errorMessage(err));
        else if (!options.silent) setError(errorMessage(err));
      } finally {
        if (!mountedRef.current) return;
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchInbox();
  }, [fetchInbox]);

  useEffect(() => {
    if (loading || error) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchInbox({ silent: true });
    }, INBOX_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchInbox({ silent: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchInbox, loading, error]);

  const handleSeen = useCallback(() => {
    if (!threadId) return;
    setInbox((previous) => {
      if (!previous) return previous;
      let removed = 0;
      const threads = previous.threads.map((thread) => {
        if (thread.id === threadId && thread.unreadCount > 0) {
          removed = thread.unreadCount;
          return { ...thread, unreadCount: 0 };
        }
        return thread;
      });
      if (!removed) return previous;
      return { ...previous, threads, unseenTotal: Math.max(0, previous.unseenTotal - removed) };
    });
    void refreshBadges();
  }, [refreshBadges, threadId]);

  const visibleThreads = useMemo(() => {
    const threads = inbox?.threads ?? [];
    const query = search.trim().toLowerCase().replace(/^@/, "");
    return threads.filter((thread) => {
      if (filter === "unread" && thread.unreadCount === 0) return false;
      if (!query) return true;
      const haystack = [
        thread.title,
        thread.subtitle ?? "",
        thread.lastMessage?.text ?? "",
        ...thread.users.map((u) => `${u.fullName} ${u.username}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [filter, inbox?.threads, search]);

  const selectedThread = inbox?.threads.find((thread) => thread.id === threadId);

  return (
    <div className={cx("inbox-layout", threadId && "has-thread")}>
      <aside className="conversation-pane" aria-label="Conversations">
        <header className="list-header">
          <div className="list-heading-row">
            <div>
              <p className="page-kicker">Your inbox</p>
              <h1>Messages</h1>
            </div>
            <button
              type="button"
              className="icon-btn icon-btn-bordered"
              onClick={() => void fetchInbox({ spinner: true })}
              disabled={refreshing || loading}
              aria-label="Refresh conversations"
              title="Refresh conversations"
            >
              <RefreshCw size={18} className={refreshing ? "spin" : undefined} />
            </button>
          </div>
          <p className="list-sub">
            {inbox
              ? inbox.unseenTotal > 0
                ? `${inbox.unseenTotal} unread message${inbox.unseenTotal === 1 ? "" : "s"}`
                : "You're all caught up"
              : "Gathering your conversations…"}
            {inbox?.pendingRequests ? (
              <>
                <span className="dot-sep">·</span>
                <Link to="/requests" className="inline-link">
                  {inbox.pendingRequests} request{inbox.pendingRequests === 1 ? "" : "s"} waiting
                </Link>
              </>
            ) : null}
          </p>

          <div className="search-shell">
            <Search size={18} className="search-icon" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              autoComplete="off"
              spellCheck={false}
            />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search">
                <X size={16} />
              </button>
            ) : null}
          </div>

          <div className="filter-row" role="tablist" aria-label="Filter conversations">
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              className={cx("filter-chip", filter === "all" && "is-active")}
              onClick={() => setFilter("all")}
            >
              All
              {inbox ? <span className="filter-count">{inbox.threads.length}</span> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "unread"}
              className={cx("filter-chip", filter === "unread" && "is-active")}
              onClick={() => setFilter("unread")}
            >
              Unread
              {inbox && inbox.unseenTotal > 0 ? <span className="filter-count filter-count-alert">{inbox.unseenTotal}</span> : null}
            </button>
          </div>
        </header>

        <div className="conv-list" role="list">
          {loading && !inbox ? (
            <ConversationListSkeleton />
          ) : error && !inbox ? (
            <div className="list-state">
              <div className="state-icon state-icon-error">
                <Inbox size={22} />
              </div>
              <h3>Conversations did not load</h3>
              <p>{error}</p>
              <button type="button" className="btn btn-outline btn-small" onClick={() => void fetchInbox()}>
                Try again
              </button>
            </div>
          ) : visibleThreads.length === 0 ? (
            <div className="list-state">
              <div className="state-icon">
                {filter === "unread" && !search ? <Inbox size={22} /> : <Search size={22} />}
              </div>
              <h3>
                {search
                  ? "No matches here"
                  : filter === "unread"
                    ? "No unread conversations"
                    : "No conversations yet"}
              </h3>
              <p>
                {search
                  ? inbox?.nextCursor
                    ? "No matches in the conversations loaded so far. Load older conversations to search further back."
                    : "Try a name, username, or a word from the message."
                  : filter === "unread"
                    ? "You have read everything in your inbox."
                    : "When someone sends you a message, it will land right here."}
              </p>
              {filter === "unread" || search ? (
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Show all conversations
                </button>
              ) : null}
            </div>
          ) : (
            visibleThreads.map((thread) => (
              <ConversationRow key={thread.id} thread={thread} active={thread.id === threadId} />
            ))
          )}

          {inbox?.nextCursor && !search && filter === "all" ? (
            <div className="load-more-wrap">
              {loadMoreError ? <p className="older-error">{loadMoreError}</p> : null}
              <button
                type="button"
                className="pill-btn load-more-btn"
                onClick={() => void fetchInbox({ cursor: inbox.nextCursor || undefined, append: true })}
                disabled={loadingMore}
              >
                {loadingMore ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : null}
                {loadingMore ? "Loading older conversations…" : "Load older conversations"}
              </button>
            </div>
          ) : null}

          {error && inbox ? (
            <p className="list-inline-error" role="status">
              Could not refresh just now. Showing the last loaded conversations.
            </p>
          ) : null}
        </div>
      </aside>

      <div className="chat-column">
        {threadId ? (
          <ConversationView
            key={threadId}
            threadId={threadId}
            thread={selectedThread}
            markSeen={Boolean(selectedThread)}
            onSeen={handleSeen}
            onBack={() => navigate("/inbox")}
          />
        ) : (
          <ChatPlaceholder />
        )}
      </div>
    </div>
  );
}

function ConversationRow({ thread, active }: { thread: ThreadSummary; active: boolean }) {
  const last = thread.lastMessage;
  let prefix = "";
  if (last) {
    if (last.isMine) prefix = "You: ";
    else if (thread.isGroup && last.senderName) prefix = `${last.senderName.split(" ")[0]}: `;
  }
  const preview = last ? `${prefix}${last.text}` : "No messages yet";
  const unread = thread.unreadCount > 0;

  return (
    <Link
      to={`/inbox/${thread.id}`}
      role="listitem"
      className={cx("conv-row", unread && "is-unread", active && "is-active")}
      aria-current={active ? "page" : undefined}
    >
      <span className="conv-avatar">
        <ThreadAvatar thread={thread} size={50} />
      </span>
      <span className="conv-body">
        <span className="conv-top">
          <span className="conv-name">{thread.title}</span>
          <span className="conv-time">{formatListTime(thread.updatedAt)}</span>
        </span>
        <span className="conv-bottom">
          <span className="conv-preview">{preview}</span>
          {unread ? <span className="unread-pill">{thread.unreadCount > 99 ? "99+" : thread.unreadCount}</span> : null}
        </span>
      </span>
    </Link>
  );
}

function ConversationListSkeleton() {
  return (
    <div className="conv-skeleton" aria-label="Loading conversations">
      {Array.from({ length: 6 }).map((_, index) => (
        <div className="conv-skeleton-row" key={index}>
          <span className="skeleton skeleton-avatar" />
          <span className="conv-skeleton-text">
            <span className="skeleton skeleton-line" style={{ width: `${42 + (index % 3) * 12}%` }} />
            <span className="skeleton skeleton-line skeleton-line-soft" style={{ width: `${68 + ((index + 1) % 3) * 8}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function ChatPlaceholder() {
  return (
    <div className="chat-placeholder">
      <div className="placeholder-paper" aria-hidden="true">
        <div className="placeholder-envelope">
          <span className="placeholder-flap" />
          <span className="placeholder-stamp">M</span>
          <span className="placeholder-lines">
            <i />
            <i />
          </span>
        </div>
        <div className="placeholder-note placeholder-note-one" />
        <div className="placeholder-note placeholder-note-two" />
      </div>
      <p className="page-kicker">Nothing to scroll here</p>
      <h2>Pick a conversation.</h2>
      <p className="placeholder-copy">
        Your messages live on the left. Open one to read it, reply, or peek at the person's profile and posts. No feed,
        no Reels, no suggestions.
      </p>
      <div className="placeholder-links">
        <Link to="/requests" className="placeholder-link">
          <span className="placeholder-link-icon placeholder-link-icon-coral">
            <UserPlus size={18} />
          </span>
          <span>
            <strong>Check requests</strong>
            <small>Message and follow requests wait here.</small>
          </span>
          <ArrowRight size={17} />
        </Link>
        <Link to="/people" className="placeholder-link">
          <span className="placeholder-link-icon placeholder-link-icon-cobalt">
            <Users size={18} />
          </span>
          <span>
            <strong>Browse people</strong>
            <small>See profiles and posts from accounts you follow.</small>
          </span>
          <ArrowRight size={17} />
        </Link>
      </div>
    </div>
  );
}
