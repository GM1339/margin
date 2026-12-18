import type {
  AccountUser,
  BadgeSummary,
  FollowingResponse,
  InboxResponse,
  ProfileResponse,
  RequestsResponse,
  SendMessageResponse,
  SourceMode,
  ThreadMessagesResponse,
  UserSummary,
} from "../shared/types";

export class AppError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export interface SendInput {
  text?: string;
  imageBuffer?: Buffer;
  /** Used only by the demo adapter so sent images persist across refreshes. */
  imageDataUrl?: string;
}

export interface InstagramSource {
  readonly mode: SourceMode;
  getMe(): Promise<AccountUser>;
  getInbox(opts: { cursor?: string }): Promise<InboxResponse>;
  getRequests(): Promise<RequestsResponse>;
  getBadges(): Promise<BadgeSummary>;
  getThread(
    threadId: string,
    opts: { cursor?: string; markSeen?: boolean },
  ): Promise<ThreadMessagesResponse>;
  sendMessage(threadId: string, input: SendInput): Promise<SendMessageResponse>;
  respondToMessageRequest(threadId: string, action: "accept" | "decline"): Promise<void>;
  respondToFollowRequest(pk: string, action: "accept" | "decline"): Promise<void>;
  getFollowing(opts: { cursor?: string; query?: string }): Promise<FollowingResponse>;
  getProfile(pk: string, opts: { cursor?: string }): Promise<ProfileResponse>;
  destroy?(): void;
}

/** Route remote Instagram CDN media through our authenticated media endpoint. */
export function proxyMedia(url: unknown): string {
  if (typeof url !== "string" || !url.trim()) return "";
  const value = url.trim();
  if (value.startsWith("/") || value.startsWith("data:image/")) return value;
  if (!/^https?:\/\//i.test(value)) return "";
  return `/api/media?u=${encodeURIComponent(value)}`;
}

/** Instagram timestamps show up as seconds, milliseconds, or microseconds. */
export function toMs(value: unknown): number {
  let n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return Date.now();
  if (n < 1e11) n *= 1000;
  else if (n > 1e14) n /= 1000;
  return Math.round(n);
}

export function str(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return fallback;
}

export function clampText(value: unknown, max: number): string {
  const text = str(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export interface ImageCandidate {
  url: string;
  width: number;
  height: number;
}

export function pickImageCandidates(node: any): ImageCandidate[] {
  const raw = node?.image_versions2?.candidates ?? node?.image_versions?.candidates ?? [];
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c.url === "string" && c.url)
    .map((c) => ({
      url: c.url as string,
      width: Number(c.width) || 0,
      height: Number(c.height) || 0,
    }));
}

/** Prefer a candidate around `target` pixels wide, for quick previews. */
export function pickCandidate(node: any, target = 640): ImageCandidate | null {
  const candidates = pickImageCandidates(node);
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => a.width - b.width);
  const ok = sorted.filter((c) => c.width >= target);
  return ok[0] ?? sorted[sorted.length - 1];
}

export function mapUser(raw: any): UserSummary {
  const pk = str(raw?.pk ?? raw?.user_id ?? raw?.id);
  const username = str(raw?.username);
  const fullName = str(raw?.full_name ?? raw?.fullName) || username || "Unknown";
  const avatar =
    raw?.profile_pic_url_hd && !raw?.has_anonymous_profile_picture
      ? raw.profile_pic_url_hd
      : raw?.profile_pic_url ?? raw?.avatarUrl;
  return {
    pk,
    username,
    fullName,
    avatarUrl: proxyMedia(avatar),
    isPrivate: Boolean(raw?.is_private),
    isVerified: Boolean(raw?.is_verified),
  };
}

export function avatarForLiveUser(raw: any): string {
  const url =
    raw?.hd_profile_pic_url_info?.url ??
    raw?.hd_profile_pic_versions?.[0]?.url ??
    raw?.profile_pic_url;
  return proxyMedia(url);
}
