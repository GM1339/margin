import { useEffect, useState } from "react";
import type { ThreadSummary, UserSummary } from "../../shared/types";
import { cx, initials } from "../lib/format";

interface AvatarProps {
  src?: string;
  name: string;
  size?: number;
  className?: string;
}

export function Avatar({ src, name, size = 48, className }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const style = { width: size, height: size };

  if (!src || failed) {
    return (
      <span
        className={cx("avatar", "avatar-fallback", className)}
        style={{ ...style, fontSize: Math.max(11, Math.round(size * 0.33)) }}
        aria-hidden="true"
      >
        {initials(name)}
      </span>
    );
  }

  return (
    <img
      className={cx("avatar", className)}
      src={src}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function ThreadAvatar({ thread, size = 48 }: { thread: ThreadSummary; size?: number }) {
  const users = thread.users.slice(0, 3);
  if (!thread.isGroup && users.length <= 1) {
    return <Avatar src={thread.avatarUrls[0] || users[0]?.avatarUrl} name={thread.title} size={size} />;
  }
  const childSize = Math.round(size * 0.64);
  const shown = users.slice(0, 2);
  return (
    <span className="thread-avatar-group" style={{ width: size, height: size }} aria-hidden="true">
      {shown.map((user, index) => (
        <span
          key={user.pk || index}
          className={cx("thread-avatar-child", index === 0 ? "is-first" : "is-second")}
        >
          <Avatar src={user.avatarUrl} name={user.fullName || user.username} size={childSize} />
        </span>
      ))}
      {size >= 44 && users.length > 2 ? <span className="thread-avatar-more">+{users.length - 2}</span> : null}
    </span>
  );
}

export function AvatarStack({ users, size = 28, max = 3 }: { users: UserSummary[]; size?: number; max?: number }) {
  const shown = users.slice(0, max);
  return (
    <span className="avatar-stack" aria-hidden="true">
      {shown.map((user, index) => (
        <span key={user.pk || index} style={{ marginLeft: index === 0 ? 0 : -size * 0.32 }}>
          <Avatar src={user.avatarUrl} name={user.fullName || user.username} size={size} />
        </span>
      ))}
    </span>
  );
}
