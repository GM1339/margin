import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, Lock, RefreshCw, Search, Users, X } from "lucide-react";
import type { FollowingResponse, UserSummary } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { cx } from "../lib/format";
import { Avatar } from "../components/Avatar";

export function PeoplePage() {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLoadMoreError(null);
    setUsers([]);
    setNextCursor(null);
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    (async () => {
      try {
        const result = await api<FollowingResponse>(`/following${suffix}`);
        if (cancelled) return;
        setUsers(result.users);
        setNextCursor(result.nextCursor);
      } catch (err) {
        if (cancelled) return;
        setError(errorMessage(err));
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, refreshNonce]);

  const refresh = () => {
    setRefreshing(true);
    setRefreshNonce((value) => value + 1);
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const params = new URLSearchParams();
      params.set("cursor", nextCursor);
      if (debouncedQuery) params.set("q", debouncedQuery);
      const result = await api<FollowingResponse>(`/following?${params.toString()}`);
      setUsers((previous) => {
        const known = new Set(previous.map((user) => user.pk));
        return [...previous, ...result.users.filter((user) => !known.has(user.pk))];
      });
      setNextCursor(result.nextCursor);
    } catch (err) {
      setLoadMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const searching = debouncedQuery.length > 0;
  const countLabel = loading
    ? "Gathering the accounts you follow…"
    : searching
      ? `${users.length}${nextCursor ? "+" : ""} result${users.length === 1 ? "" : "s"} for “${debouncedQuery}”`
      : `${users.length}${nextCursor ? "+" : ""} account${users.length === 1 ? "" : "s"} you follow`;

  return (
    <div className="page-scroll">
      <div className="page-inner people-inner">
        <header className="page-header">
          <div>
            <p className="page-kicker">Your corner of Instagram</p>
            <h1>People</h1>
            <p className="page-lede">
              The accounts you follow, and nothing else. Open a profile to see who they are and what they have
              posted — no feed, no suggested accounts, no Reels.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={refresh}
            disabled={refreshing || loading}
            aria-label="Refresh people"
            title="Refresh people"
          >
            <RefreshCw size={18} className={refreshing || loading ? "spin" : undefined} />
          </button>
        </header>

        <div className="people-toolbar">
          <div className="search-shell search-shell-wide">
            <Search size={19} className="search-icon" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the accounts you follow"
              aria-label="Search accounts you follow"
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={16} />
              </button>
            ) : null}
          </div>
          <p className="people-count" aria-live="polite">
            {countLabel}
          </p>
        </div>

        {loading ? (
          <div className="people-ledger" aria-label="Loading people">
            {Array.from({ length: 6 }).map((_, index) => (
              <div className="person-row person-row-skeleton" key={index}>
                <span className="skeleton skeleton-avatar skeleton-avatar-lg" />
                <span className="person-skeleton-lines">
                  <span className="skeleton skeleton-line" style={{ width: `${44 + (index % 3) * 11}%` }} />
                  <span className="skeleton skeleton-line skeleton-line-soft" style={{ width: `${30 + (index % 2) * 14}%` }} />
                </span>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="people-state">
            <div className="state-icon state-icon-error">
              <Users size={24} />
            </div>
            <h2>Your people did not load</h2>
            <p>{error}</p>
            <button type="button" className="btn btn-outline" onClick={refresh}>
              Try again
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="people-state">
            <div className="state-icon">{searching ? <Search size={24} /> : <Users size={24} />}</div>
            <h2>{searching ? "No matches in the accounts you follow" : "You don't follow anyone yet"}</h2>
            <p>
              {searching
                ? "Check the spelling, or try a display name instead of a username."
                : "Follow people on Instagram, then come back here to browse their profiles and posts."}
            </p>
            {searching ? (
              <button type="button" className="btn btn-outline btn-small" onClick={() => setQuery("")}>
                Clear search
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div className="people-ledger">
              {users.map((user) => (
                <PersonRow key={user.pk} user={user} />
              ))}
            </div>
            {nextCursor ? (
              <div className="load-more-wrap">
                {loadMoreError ? <p className="older-error">{loadMoreError}</p> : null}
                <button type="button" className="pill-btn" onClick={() => void loadMore()} disabled={loadingMore}>
                  {loadingMore ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : null}
                  {loadingMore ? "Loading more people…" : "Load more people"}
                </button>
              </div>
            ) : (
              <p className="ledger-end">
                {searching ? "End of results" : "That's everyone you follow"}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function PersonRow({ user }: { user: UserSummary }) {
  const name = user.fullName || user.username;
  return (
    <Link to={`/people/${user.pk}`} className="person-row">
      <Avatar src={user.avatarUrl} name={name} size={62} />
      <span className="person-info">
        <span className="person-name-line">
          <strong>{name}</strong>
          {user.isVerified ? <BadgeCheck size={18} className="verified-icon" aria-label="Verified account" /> : null}
          {user.isPrivate ? (
            <span className="tiny-chip tiny-chip-lock">
              <Lock size={11} />
              Private
            </span>
          ) : null}
        </span>
        <span className="person-handle">@{user.username}</span>
        <span className="person-cta">View profile &amp; posts</span>
      </span>
      <span className="person-arrow" aria-hidden="true">
        <ArrowUpRight size={20} />
      </span>
    </Link>
  );
}
