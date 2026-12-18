import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, MessageCircle, X } from "lucide-react";
import type { Post, ProfileUser } from "../../shared/types";
import { compactNumber, cx, formatJoinedDate } from "../lib/format";
import { Avatar } from "./Avatar";

interface PostModalProps {
  post: Post;
  author: ProfileUser;
  onClose: () => void;
}

export function PostModal({ post, author, onClose }: PostModalProps) {
  const [index, setIndex] = useState(0);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const media = post.carousel[index] ?? post.carousel[0];

  useEffect(() => {
    setIndex(0);
    setFailedUrl(null);
  }, [post.id]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousActive = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousActive?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (post.carousel.length > 1 && event.key === "ArrowRight") {
        setIndex((current) => (current + 1) % post.carousel.length);
      }
      if (post.carousel.length > 1 && event.key === "ArrowLeft") {
        setIndex((current) => (current - 1 + post.carousel.length) % post.carousel.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, post.carousel.length]);

  const showPrevious = () => setIndex((current) => (current - 1 + post.carousel.length) % post.carousel.length);
  const showNext = () => setIndex((current) => (current + 1) % post.carousel.length);
  const mediaFailed = !media || failedUrl === media.url;
  const authorName = author.fullName || author.username;
  const captionAlt = post.caption ? post.caption.slice(0, 180) : `Post by @${author.username}`;

  return (
    <div
      className="post-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-modal-author"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="post-modal">
        <button ref={closeRef} type="button" className="post-modal-close" onClick={onClose} aria-label="Close post">
          <X size={20} />
        </button>

        <div className="post-media">
          {mediaFailed || !media ? (
            <div className="post-media-fallback">
              <p>This post could not be loaded.</p>
              <span>It may have been removed, or the link expired.</span>
            </div>
          ) : media.mediaType === "video" && media.videoUrl ? (
            <video
              key={media.videoUrl}
              className="post-video"
              controls
              playsInline
              preload="metadata"
              poster={media.url}
              onError={() => setFailedUrl(media.url)}
            >
              <source src={media.videoUrl} type="video/mp4" />
            </video>
          ) : (
            <img
              key={media.url}
              className="post-media-image"
              src={media.url}
              alt={captionAlt}
              referrerPolicy="no-referrer"
              onError={() => setFailedUrl(media.url)}
            />
          )}

          {post.carousel.length > 1 && !mediaFailed ? (
            <>
              <button type="button" className="carousel-btn carousel-prev" onClick={showPrevious} aria-label="Previous media">
                <ChevronLeft size={22} />
              </button>
              <button type="button" className="carousel-btn carousel-next" onClick={showNext} aria-label="Next media">
                <ChevronRight size={22} />
              </button>
              <span className="carousel-count">
                {index + 1} / {post.carousel.length}
              </span>
              <div className="carousel-dots" aria-hidden="true">
                {post.carousel.map((item, dotIndex) => (
                  <span key={`${item.url}-${dotIndex}`} className={cx("carousel-dot", dotIndex === index && "is-active")} />
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div className="post-side">
          <header className="post-side-header">
            <Avatar src={author.avatarUrl} name={authorName} size={40} />
            <div className="post-side-author" id="post-modal-author">
              <strong>{authorName}</strong>
              <span>@{author.username}</span>
            </div>
          </header>

          <div className="post-side-body">
            {post.caption ? (
              <p className="post-caption">
                <strong>{author.username}</strong> {post.caption}
              </p>
            ) : (
              <p className="post-no-caption">No caption on this post.</p>
            )}
          </div>

          <footer className="post-side-footer">
            <div className="post-stats-row">
              <span className="post-stat">
                <Heart size={18} />
                {compactNumber(post.likeCount)} like{post.likeCount === 1 ? "" : "s"}
              </span>
              <span className="post-stat">
                <MessageCircle size={18} />
                {compactNumber(post.commentCount)} comment{post.commentCount === 1 ? "" : "s"}
              </span>
            </div>
            <p className="post-date">{formatJoinedDate(post.takenAt)}</p>
            <p className="post-note">Posts only. Reels are not shown in Margin.</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
