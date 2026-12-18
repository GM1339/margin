import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Heart,
  ImageOff,
  Layers,
  Link2,
  Lock,
  MessageCircle,
  Play,
  Users,
} from "lucide-react";
import type { Post, ProfileResponse, ProfileUser } from "../../shared/types";
import { api, errorMessage } from "../lib/api";
import { compactNumber, cx, formatJoinedDate, hostnameOf, truncate } from "../lib/format";
import { Avatar } from "../components/Avatar";
import { PostModal } from "../components/PostModal";

export function ProfilePage() {
  const { pk } = useParams<{ pk: string }>();
  const navigate = useNavigate();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hiddenReels, setHiddenReels] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!pk) return;
    let cancelled = false;
    setProfile(null);
    setPosts([]);
    setNextCursor(null);
    setHiddenReels(0);
    setLoading(true);
    setError(null);
    setLoadMoreError(null);
    setLoadingMore(false);
    setSelectedPost(null);
    if (pageRef.current) pageRef.current.scrollTop = 0;

    (async () => {
      try {
        const result = await api<ProfileResponse>(`/profiles/${encodeURIComponent(pk)}`);
        if (cancelled) return;
        setProfile(result.profile);
        setPosts(result.posts);
        setNextCursor(result.nextCursor);
        setHiddenReels(result.hiddenReels);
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
  }, [pk, reloadNonce]);

  const goBack = () => {
    const state = window.history.state as { idx?: number } | null;
    if (typeof state?.idx === "number" && state.idx > 0) navigate(-1);
    else navigate("/people", { replace: true });
  };

  const loadMore = useCallback(async () => {
    if (!pk || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    let cursor: string | null = nextCursor;
    let attempts = 0;
    const collected: Post[] = [];
    let extraReels = 0;
    let finalCursor: string | null = nextCursor;
    try {
      // If a page holds only Reels, keep paging a little so the button actually reveals posts.
      while (cursor && attempts < 4) {
        attempts += 1;
        const result: ProfileResponse = await api<ProfileResponse>(
          `/profiles/${encodeURIComponent(pk)}?cursor=${encodeURIComponent(cursor)}`,
        );
        collected.push(...result.posts);
        extraReels += result.hiddenReels;
        finalCursor = result.nextCursor;
        cursor = result.nextCursor;
        if (result.posts.length > 0 || !result.nextCursor) break;
      }
      setPosts((previous) => {
        const known = new Set(previous.map((post) => post.id));
        return [...previous, ...collected.filter((post) => !known.has(post.id))];
      });
      setHiddenReels((previous) => previous + extraReels);
      setNextCursor(finalCursor);
      if (collected.length === 0 && !finalCursor) {
        setLoadMoreError("No more posts to show.");
      }
    } catch (err) {
      setLoadMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextCursor, pk]);

  const privateAndLocked = Boolean(profile?.isPrivate && !profile?.isFollowing);
  const hiddenReelLabel = `${hiddenReels} Reel${hiddenReels === 1 ? "" : "s"} hidden`;
  const loadedLabel = `${posts.length} post${posts.length === 1 ? "" : "s"} loaded`;

  return (
    <div className="page-scroll" ref={pageRef}>
      <div className="page-inner profile-inner">
        <div className="profile-topbar">
          <button type="button" className="back-btn" onClick={goBack}>
            <ArrowLeft size={17} />
            Back
          </button>
          <span className="profile-topbar-label">Profile</span>
        </div>

        {loading ? (
          <ProfileSkeleton />
        ) : error || !profile ? (
          <div className="profile-state">
            <div className="state-icon state-icon-error">
              <Users size={24} />
            </div>
            <h2>This profile did not load</h2>
            <p>{error || "The profile is not available."}</p>
            <div className="state-actions">
              <button type="button" className="btn btn-primary" onClick={() => setReloadNonce((value) => value + 1)}>
                Try again
              </button>
              <button type="button" className="btn btn-outline" onClick={() => navigate("/people")}>
                Back to people
              </button>
            </div>
          </div>
        ) : (
          <>
            <ProfileHero profile={profile} />

            <section className="profile-posts" aria-labelledby="profile-posts-title">
              <div className="profile-posts-head">
                <div>
                  <h2 id="profile-posts-title">Posts</h2>
                  <p className="profile-posts-sub">
                    {posts.length > 0 ? loadedLabel : "Nothing loaded yet"}
                    {hiddenReels > 0 ? (
                      <>
                        <span className="dot-sep">·</span>
                        {hiddenReelLabel}
                      </>
                    ) : null}
                    {nextCursor ? (
                      <>
                        <span className="dot-sep">·</span>
                        more available below
                      </>
                    ) : null}
                  </p>
                </div>
                <span className="posts-rule-label">No Reels · No scrolling feed</span>
              </div>

              {posts.length === 0 ? (
                <div className="posts-empty">
                  <div className="state-icon">
                    {privateAndLocked ? <Lock size={24} /> : hiddenReels > 0 ? <Layers size={24} /> : <ImageOff size={24} />}
                  </div>
                  {privateAndLocked ? (
                    <>
                      <h3>This account is private</h3>
                      <p>Follow @{profile.username} on Instagram to see their posts here.</p>
                    </>
                  ) : hiddenReels > 0 ? (
                    <>
                      <h3>Only Reels on this page</h3>
                      <p>
                        {hiddenReelLabel} so far. Margin does not show Reels, so there are no regular posts to display
                        from what has loaded.
                      </p>
                    </>
                  ) : (
                    <>
                      <h3>No posts yet</h3>
                      <p>When @{profile.username} shares a post, it will appear here.</p>
                    </>
                  )}
                  {nextCursor ? (
                    <button type="button" className="btn btn-outline btn-small" onClick={() => void loadMore()} disabled={loadingMore}>
                      {loadingMore ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : null}
                      {loadingMore ? "Looking for more posts…" : "Check older posts"}
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="post-grid">
                    {posts.map((post) => (
                      <PostTile key={post.id} post={post} onOpen={() => setSelectedPost(post)} />
                    ))}
                  </div>
                  {nextCursor ? (
                    <div className="load-more-wrap">
                      {loadMoreError ? <p className="older-error">{loadMoreError}</p> : null}
                      <button type="button" className="pill-btn" onClick={() => void loadMore()} disabled={loadingMore}>
                        {loadingMore ? <span className="btn-spinner btn-spinner-dark" aria-hidden="true" /> : null}
                        {loadingMore ? "Loading more posts…" : "Load more posts"}
                      </button>
                    </div>
                  ) : (
                    <p className="ledger-end">
                      {hiddenReels > 0 ? "You've reached the end of the regular posts." : "You've reached the end of the posts."}
                    </p>
                  )}
                  {loadMoreError && !nextCursor ? <p className="older-error center-error">{loadMoreError}</p> : null}
                </>
              )}
            </section>

            {selectedPost ? (
              <PostModal post={selectedPost} author={profile} onClose={() => setSelectedPost(null)} />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function ProfileHero({ profile }: { profile: ProfileUser }) {
  const name = profile.fullName || profile.username;
  return (
    <header className="profile-hero">
      <div className="profile-hero-shape" aria-hidden="true" />
      <div className="profile-identity">
        <div className="profile-avatar-wrap">
          <Avatar src={profile.avatarUrl} name={name} size={124} />
        </div>
        <div className="profile-titles">
          <p className="page-kicker">Profile</p>
          <div className="profile-name-line">
            <h1>{name}</h1>
            {profile.isVerified ? <BadgeCheck size={24} className="verified-icon" aria-label="Verified account" /> : null}
          </div>
          <p className="profile-handle">@{profile.username}</p>
          <div className="profile-chips">
            {profile.isFollowing ? (
              <span className="profile-chip profile-chip-following">
                <Check size={13} />
                Following
              </span>
            ) : null}
            {profile.isFollowedBy ? <span className="profile-chip">Follows you</span> : null}
            {profile.isPrivate ? (
              <span className="profile-chip">
                <Lock size={12} />
                Private
              </span>
            ) : null}
          </div>
        </div>
        <dl className="profile-stats">
          <div>
            <dt>Posts</dt>
            <dd>{compactNumber(profile.postCount)}</dd>
          </div>
          <div>
            <dt>Followers</dt>
            <dd>{compactNumber(profile.followerCount)}</dd>
          </div>
          <div>
            <dt>Following</dt>
            <dd>{compactNumber(profile.followingCount)}</dd>
          </div>
        </dl>
      </div>
      <div className="profile-bio-row">
        <div className="profile-bio">
          {profile.bio ? (
            profile.bio.split("\n").map((line, index) => <p key={index}>{line || "\u00A0"}</p>)
          ) : (
            <p className="profile-bio-muted">No bio on this profile.</p>
          )}
        </div>
        {profile.externalUrl ? (
          <a
            className="profile-link"
            href={profile.externalUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            <Link2 size={15} />
            {hostnameOf(profile.externalUrl)}
          </a>
        ) : null}
      </div>
    </header>
  );
}

function PostTile({ post, onOpen }: { post: Post; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [post.id]);

  const caption = post.caption.trim();
  const label = caption ? `Open post: ${truncate(caption, 70)}` : "Open post without caption";

  return (
    <button type="button" className="post-tile" onClick={onOpen} aria-label={label}>
      {failed ? (
        <span className="post-tile-fallback">
          <ImageOff size={24} />
          <span>Image unavailable</span>
        </span>
      ) : (
        <img
          src={post.imageUrl}
          alt={caption ? truncate(caption, 120) : "Post thumbnail"}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
      <span className="post-tile-overlay" aria-hidden="true">
        <span>
          <Heart size={16} fill="currentColor" />
          {compactNumber(post.likeCount)}
        </span>
        <span>
          <MessageCircle size={16} />
          {compactNumber(post.commentCount)}
        </span>
      </span>
      {post.mediaType === "carousel" ? (
        <span className="post-tile-badge" aria-hidden="true">
          <Layers size={14} />
          {post.carousel.length}
        </span>
      ) : post.mediaType === "video" ? (
        <span className="post-tile-badge" aria-hidden="true">
          <Play size={14} fill="currentColor" />
        </span>
      ) : null}
    </button>
  );
}

function ProfileSkeleton() {
  return (
    <div className="profile-skeleton" aria-label="Loading profile">
      <div className="profile-hero profile-hero-skeleton">
        <span className="skeleton skeleton-avatar skeleton-avatar-xl" />
        <div className="profile-skeleton-text">
          <span className="skeleton skeleton-line" style={{ width: "45%", height: 26 }} />
          <span className="skeleton skeleton-line skeleton-line-soft" style={{ width: "28%" }} />
          <span className="skeleton skeleton-line skeleton-line-soft" style={{ width: "60%" }} />
        </div>
      </div>
      <div className="post-grid">
        {Array.from({ length: 6 }).map((_, index) => (
          <span className="post-tile-skeleton skeleton" key={index} />
        ))}
      </div>
    </div>
  );
}

/* Keep unused import check quiet for date helper if it is dropped later. */
void formatJoinedDate;
void cx;
