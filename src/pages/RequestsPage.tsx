import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Inbox,
  MailCheck,
  MailOpen,
  RefreshCw,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import type { FollowRequest, RequestsResponse, ThreadSummary } from "../../shared/types";
import { useApp } from "../app-context";
import { api, errorMessage } from "../lib/api";
import { cx, formatListTime } from "../lib/format";
import { Avatar, ThreadAvatar } from "../components/Avatar";
import { ConversationView } from "../components/ConversationView";

type RequestTab = "messages" | "follows";

export function RequestsPage() {
  const { threadId } = useParams<{ threadId?: string }>();
  const navigate = useNavigate();
  const { refreshBadges, showToast } = useApp();
  const [tab, setTab] = useState<RequestTab>("messages");
  const [requests, setRequests] = useState<RequestsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actingRequest, setActingRequest] = useState<string | null>(null);
  const [actingFollow, setActingFollow] = useState<string | null>(null);

  const loadRequests = useCallback(async (spinner = false) => {
    if (spinner) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await api<RequestsResponse>("/requests");
      setRequests(result);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (threadId) setTab("messages");
  }, [threadId]);

  const switchTab = (next: RequestTab) => {
    setTab(next);
    if (next === "follows" && threadId) navigate("/requests");
  };

  const acceptMessageRequest = async (id: string) => {
    if (actingRequest) return;
    setActingRequest(id);
    try {
      await api(`/requests/messages/${id}/accept`, { method: "POST" });
      setRequests((previous) =>
        previous
          ? {
              ...previous,
              messageRequests: previous.messageRequests.filter((request) => request.id !== id),
              pendingMessageCount: Math.max(0, previous.pendingMessageCount - 1),
            }
          : previous,
      );
      showToast("Request accepted. It is now in your messages.");
      await refreshBadges();
      navigate(`/inbox/${id}`);
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setActingRequest(null);
    }
  };

  const declineMessageRequest = async (id: string) => {
    if (actingRequest) return;
    setActingRequest(id);
    try {
      await api(`/requests/messages/${id}/decline`, { method: "POST" });
      setRequests((previous) =>
        previous
          ? {
              ...previous,
              messageRequests: previous.messageRequests.filter((request) => request.id !== id),
              pendingMessageCount: Math.max(0, previous.pendingMessageCount - 1),
            }
          : previous,
      );
      showToast("Request declined.");
      await refreshBadges();
      if (threadId) navigate("/requests");
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setActingRequest(null);
    }
  };

  const answerFollowRequest = async (request: FollowRequest, action: "accept" | "decline") => {
    if (actingFollow) return;
    const pk = request.user.pk;
    setActingFollow(pk);
    try {
      await api(`/requests/follows/${pk}/${action}`, { method: "POST" });
      setRequests((previous) =>
        previous
          ? { ...previous, followRequests: previous.followRequests.filter((item) => item.user.pk !== pk) }
          : previous,
      );
      showToast(
        action === "accept"
          ? `Accepted @${request.user.username}'s follow request.`
          : `Declined @${request.user.username}'s follow request.`,
      );
      await refreshBadges();
    } catch (err) {
      showToast(errorMessage(err), "error");
    } finally {
      setActingFollow(null);
    }
  };

  const messageRequests = requests?.messageRequests ?? [];
  const followRequests = requests?.followRequests ?? [];
  const selectedRequest = messageRequests.find((request) => request.id === threadId);
  const hasThread = Boolean(threadId);

  return (
    <div className={cx("requests-page", hasThread && "has-request")}>
      <div className="requests-shell">
        <header className="requests-header">
          <div>
            <p className="page-kicker">Between you and the noise</p>
            <h1>Requests</h1>
            <p className="page-lede">
              People who want to reach you. Accept to open the door, decline to clear it. Nothing here is marked seen
              until you accept it.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={() => void loadRequests(true)}
            disabled={refreshing || loading}
            aria-label="Refresh requests"
            title="Refresh requests"
          >
            <RefreshCw size={18} className={refreshing ? "spin" : undefined} />
          </button>
        </header>

        <div className="segmented-tabs" role="tablist" aria-label="Request types">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "messages"}
            className={cx("segment-btn", tab === "messages" && "is-active")}
            onClick={() => switchTab("messages")}
          >
            <Inbox size={17} />
            Message requests
            <span className="segment-count">{messageRequests.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "follows"}
            className={cx("segment-btn", tab === "follows" && "is-active")}
            onClick={() => switchTab("follows")}
          >
            <UserPlus size={17} />
            Follow requests
            <span className="segment-count">{followRequests.length}</span>
          </button>
        </div>

        {loading && !requests ? (
          <div className="requests-loading" aria-label="Loading requests">
            <span className="skeleton skeleton-line" style={{ width: "38%" }} />
            <span className="skeleton skeleton-card" />
            <span className="skeleton skeleton-card" />
          </div>
        ) : error && !requests ? (
          <div className="requests-state">
            <div className="state-icon state-icon-error">
              <Inbox size={24} />
            </div>
            <h2>Requests did not load</h2>
            <p>{error}</p>
            <button type="button" className="btn btn-outline" onClick={() => void loadRequests()}>
              Try again
            </button>
          </div>
        ) : tab === "messages" ? (
          messageRequests.length === 0 ? (
            <div className="requests-state">
              <div className="state-icon">
                <MailCheck size={24} />
              </div>
              <h2>No message requests</h2>
              <p>
                When someone you don't follow sends you a message, it waits here until you accept or decline it.
              </p>
              {requests && requests.pendingMessageCount > 0 ? (
                <p className="requests-state-note">
                  Instagram reports {requests.pendingMessageCount} pending request
                  {requests.pendingMessageCount === 1 ? "" : "s"}, but none could be loaded. Try refreshing.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="requests-split">
              <aside className="request-list-pane" aria-label="Message requests">
                <p className="request-list-note">
                  Requests from people you don't follow yet. Open one to read it before you decide.
                </p>
                <div className="request-list">
                  {messageRequests.map((request) => (
                    <RequestRow key={request.id} request={request} active={request.id === threadId} />
                  ))}
                </div>
              </aside>
              <div className="request-preview-pane">
                {threadId && selectedRequest ? (
                  <ConversationView
                    key={threadId}
                    threadId={threadId}
                    thread={selectedRequest}
                    markSeen={false}
                    mode="request"
                    actionBusy={actingRequest === threadId}
                    onAccept={() => void acceptMessageRequest(threadId)}
                    onDecline={() => void declineMessageRequest(threadId)}
                    onBack={() => navigate("/requests")}
                  />
                ) : threadId ? (
                  <div className="request-placeholder">
                    <div className="state-icon">
                      <MailOpen size={24} />
                    </div>
                    <h3>That request has moved on</h3>
                    <p>It may have been accepted or declined already.</p>
                    <Link to="/requests" className="btn btn-outline btn-small">
                      Back to requests
                    </Link>
                  </div>
                ) : (
                  <div className="request-placeholder">
                    <div className="state-icon">
                      <MailOpen size={24} />
                    </div>
                    <h3>Choose a request to read it</h3>
                    <p>Open a conversation from the list. Accept it to reply, or decline to clear it.</p>
                  </div>
                )}
              </div>
            </div>
          )
        ) : followRequests.length === 0 ? (
          <div className="requests-state">
            <div className="state-icon">
              <Users size={24} />
            </div>
            <h2>No follow requests</h2>
            <p>When a private account asks to follow you, their request will wait here for an answer.</p>
          </div>
        ) : (
          <div className="follow-panel">
            <p className="follow-intro">
              <UserPlus size={17} />
              These accounts asked to follow you. Accepting lets them follow you. You do not follow them back
              automatically.
            </p>
            <div className="follow-list">
              {followRequests.map((request) => {
                const busy = actingFollow === request.user.pk;
                return (
                  <article className="follow-row" key={request.user.pk}>
                    <Avatar
                      src={request.user.avatarUrl}
                      name={request.user.fullName || request.user.username}
                      size={56}
                    />
                    <div className="follow-main">
                      <div className="follow-name-row">
                        <strong>{request.user.fullName || request.user.username}</strong>
                        {request.user.isPrivate ? <span className="tiny-chip">Private</span> : null}
                      </div>
                      <span className="follow-handle">@{request.user.username}</span>
                      <p>wants to follow you{request.requestedAt ? ` · ${formatListTime(request.requestedAt)}` : ""}</p>
                    </div>
                    <div className="follow-actions">
                      <Link
                        to={`/people/${request.user.pk}`}
                        className="icon-btn icon-btn-bordered"
                        aria-label={`View @${request.user.username}'s profile`}
                        title="View profile"
                      >
                        <UserRound size={18} />
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => void answerFollowRequest(request, "decline")}
                        disabled={busy}
                      >
                        <X size={17} />
                        Decline
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        onClick={() => void answerFollowRequest(request, "accept")}
                        disabled={busy}
                      >
                        {busy ? <span className="btn-spinner" aria-hidden="true" /> : <Check size={17} />}
                        Accept
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="follow-footnote">
              <Link to="/people" className="inline-link">
                Browse the accounts you follow
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RequestRow({ request, active }: { request: ThreadSummary; active: boolean }) {
  const last = request.lastMessage;
  return (
    <Link
      to={`/requests/${request.id}`}
      className={cx("request-row", active && "is-active", request.unreadCount > 0 && "is-unread")}
      aria-current={active ? "page" : undefined}
    >
      <ThreadAvatar thread={request} size={48} />
      <span className="request-row-body">
        <span className="request-row-top">
          <strong>{request.title}</strong>
          <span className="request-row-time">{formatListTime(request.updatedAt)}</span>
        </span>
        <span className="request-row-handle">@{request.users[0]?.username || "unknown"}</span>
        <span className="request-row-preview">{last?.text || "Sent you a request"}</span>
      </span>
      {request.unreadCount > 0 ? (
        <span className="unread-dot" aria-label={`${request.unreadCount} unread`} />
      ) : null}
    </Link>
  );
}
