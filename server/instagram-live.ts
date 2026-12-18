import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  IgActionSpamError,
  IgApiClient,
  IgChallengeWrongCodeError,
  IgCheckpointError,
  IgLoginBadPasswordError,
  IgLoginInvalidUserError,
  IgLoginRequiredError,
  IgLoginTwoFactorRequiredError,
  IgNetworkError,
  IgNotFoundError,
  IgPrivateUserError,
  IgRequestsLimitError,
  IgResponseError,
  IgSentryBlockError,
  IgUserHasLoggedOutError,
} from "instagram-private-api";
import type {
  AccountUser,
  BadgeSummary,
  FollowingResponse,
  InboxResponse,
  LoginResponse,
  Message,
  MessageKind,
  MessagePreview,
  Post,
  PostMedia,
  ProfileResponse,
  RequestsResponse,
  SendMessageResponse,
  ThreadMessagesResponse,
  ThreadSummary,
  UserSummary,
} from "../shared/types";
import {
  AppError,
  avatarForLiveUser,
  clampText,
  mapUser,
  pickCandidate,
  proxyMedia,
  str,
  toMs,
  type InstagramSource,
  type SendInput,
} from "./core";
import { DATA_DIR, decryptJson, encryptJson, ensurePrivateFile } from "./auth";

const LIVE_SESSION_FILE = path.join(DATA_DIR, "instagram-session.enc");

/* ------------------------------------------------------------------ */
/* Error mapping                                                       */
/* ------------------------------------------------------------------ */

export function mapIgError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const e = error as any;
  const body = e?.response?.body ?? {};
  const statusCode = Number(e?.response?.statusCode ?? 0);
  const msg = String(body.message ?? e?.message ?? "");
  const errorType = String(body.error_type ?? "");

  if (
    error instanceof IgLoginRequiredError ||
    error instanceof IgUserHasLoggedOutError ||
    msg === "login_required" ||
    msg === "user_has_logged_out"
  ) {
    return new AppError("Instagram ended this session. Sign in again.", 401, "SESSION_EXPIRED");
  }
  if (error instanceof IgLoginBadPasswordError || error instanceof IgLoginInvalidUserError || errorType === "bad_password") {
    return new AppError("The username or password is not correct.", 401, "BAD_CREDENTIALS");
  }
  if (
    error instanceof IgActionSpamError ||
    error instanceof IgSentryBlockError ||
    errorType === "sentry_block" ||
    errorType === "feedback_required" ||
    msg.includes("feedback_required") ||
    body.spam === true
  ) {
    return new AppError(
      "Instagram blocked this request to protect your account. Wait a while before trying again.",
      403,
      "IG_BLOCKED",
    );
  }
  if (error instanceof IgRequestsLimitError || statusCode === 429) {
    return new AppError("Instagram asked us to slow down. Try again in a few minutes.", 429, "RATE_LIMITED");
  }
  if (error instanceof IgPrivateUserError || msg.toLowerCase() === "not authorized to view user") {
    return new AppError("This account is private.", 403, "PRIVATE");
  }
  if (error instanceof IgNotFoundError || statusCode === 404) {
    return new AppError("Instagram could not find that item.", 404, "NOT_FOUND");
  }
  if (error instanceof IgNetworkError || statusCode >= 500) {
    return new AppError("Could not reach Instagram. Check the connection and try again.", 502, "NETWORK");
  }
  if (error instanceof IgResponseError) {
    return new AppError("Instagram did not complete the request. Try again.", 502, "IG_ERROR");
  }
  return new AppError("Something went wrong while talking to Instagram.", 500, "UNKNOWN");
}

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

interface NormalizeContext {
  threadId: string;
  mePk: string;
  usersByPk: Map<string, UserSummary>;
}

function previewText(message: Message): string {
  switch (message.kind) {
    case "text":
      return message.text || "";
    case "image":
      return "Photo";
    case "post":
      return "Shared a post";
    case "reel":
      return "Shared a reel";
    case "story":
      return "Shared a story";
    case "like":
      return "Liked a message";
    case "voice":
      return "Voice message";
    case "profile":
      return "Shared a profile";
    default:
      return message.text || "Message";
  }
}

function normalizeItem(raw: any, ctx: NormalizeContext): Message {
  const senderId = str(raw?.user_id ?? raw?.sender_id ?? "");
  const isMine = senderId === ctx.mePk || raw?.is_sent_by_viewer === true;
  const sender = ctx.usersByPk.get(senderId);
  const itemType = str(raw?.item_type ?? raw?.itemType ?? "unknown");
  const timestamp = toMs(raw?.timestamp);
  const base = {
    id: str(raw?.item_id ?? raw?.itemId ?? `${timestamp}_${Math.random().toString(36).slice(2)}`),
    threadId: ctx.threadId,
    senderId,
    senderName: sender?.fullName || sender?.username || "Unknown",
    senderAvatarUrl: sender?.avatarUrl || "",
    timestamp,
    isMine,
  };

  const text = str(raw?.text).trim();

  const build: Partial<Message> & { kind: MessageKind } = { kind: "unsupported" };

  const setImageFrom = (media: any): boolean => {
    if (!media || media.media_type === 2) return false;
    const image = pickCandidate(media, 900);
    if (!image) return false;
    build.kind = "image";
    build.imageUrl = proxyMedia(image.url);
    build.imageWidth = image.width;
    build.imageHeight = image.height;
    if (text) build.text = text;
    return true;
  };

  switch (itemType) {
    case "text": {
      build.kind = "text";
      build.text = text;
      break;
    }
    case "link": {
      build.kind = "text";
      const link = raw?.link ?? {};
      const linkText = str(link.text).trim() || text;
      const linkUrl = str(link?.link_context?.link_url ?? link?.link_url ?? "").trim();
      build.text = linkUrl && !linkText.includes(linkUrl) ? `${linkText}\n${linkUrl}`.trim() : linkText || linkUrl;
      break;
    }
    case "like": {
      build.kind = "like";
      const liked = raw?.like;
      build.text = typeof liked === "string" && liked.length <= 6 && liked !== "like" ? liked : "Liked a message";
      break;
    }
    case "action_log": {
      build.kind = "text";
      build.text = str(raw?.action_log?.description) || "Updated the conversation";
      break;
    }
    case "media":
    case "configure_photo": {
      const media = raw?.media ?? raw;
      if (!setImageFrom(media)) {
        build.kind = "unsupported";
        build.text =
          media?.media_type === 2
            ? "Video attachment. Videos sent in chats are not shown in Margin."
            : "Media attachment. Open Instagram to view it.";
      }
      break;
    }
    case "animated_media": {
      const gif = raw?.animated_media?.images?.fixed_height ?? raw?.animated_media?.images?.fixed_height_small;
      if (gif?.url) {
        build.kind = "image";
        build.imageUrl = proxyMedia(gif.url);
        build.imageWidth = Number(gif.width) || 300;
        build.imageHeight = Number(gif.height) || 300;
      } else {
        build.kind = "unsupported";
        build.text = "GIF. Open Instagram to view it.";
      }
      break;
    }
    case "media_share": {
      const media = raw?.media_share ?? raw?.media;
      const isReel = media?.product_type === "clips";
      if (isReel) {
        build.kind = "reel";
        build.text = "Shared a reel. Reels are hidden in Margin.";
        break;
      }
      const image = pickCandidate(media, 640);
      const username = str(media?.user?.username);
      const caption = str(media?.caption?.text).trim();
      build.kind = "post";
      if (text) build.text = text;
      build.sharedPost = {
        imageUrl: proxyMedia(image?.url),
        title: username ? `Post from @${username}` : "Shared a post",
        subtitle: clampText(caption, 160) || undefined,
        username: username || undefined,
      };
      break;
    }
    case "clip": {
      build.kind = "reel";
      build.text = "Shared a reel. Reels are hidden in Margin.";
      break;
    }
    case "reel_share": {
      build.kind = "reel";
      build.text = "Shared a reel. Reels are hidden in Margin.";
      break;
    }
    case "story_share": {
      build.kind = "story";
      build.text = "Shared a story. Stories are hidden in Margin.";
      break;
    }
    case "raven_media":
    case "visual_media": {
      build.kind = "unsupported";
      build.text = "One-time photo or video. Open Instagram to view it.";
      break;
    }
    case "voice_media": {
      build.kind = "voice";
      build.text = "Voice message. Audio is not played in Margin.";
      break;
    }
    case "profile": {
      const p = raw?.profile ?? {};
      const username = str(p.username);
      build.kind = "profile";
      build.sharedPost = {
        imageUrl: proxyMedia(p.profile_pic_url),
        title: str(p.full_name) || (username ? `@${username}` : "Shared profile"),
        subtitle: username ? `@${username}` : undefined,
        username: username || undefined,
      };
      break;
    }
    case "placeholder": {
      build.kind = "unsupported";
      build.text = str(raw?.placeholder?.message) || str(raw?.placeholder?.title) || "Message unavailable";
      break;
    }
    default: {
      build.kind = "unsupported";
      build.text = text || "Shared content that Margin cannot show.";
      break;
    }
  }

  return { ...base, ...build } as Message;
}

function normalizeSharedUser(raw: any): UserSummary {
  return mapUser(raw);
}

/* ------------------------------------------------------------------ */
/* Live source                                                         */
/* ------------------------------------------------------------------ */

export class LiveSource implements InstagramSource {
  readonly mode = "live" as const;
  private cache = new Map<string, { expires: number; value: unknown }>();

  constructor(
    private readonly ig: IgApiClient,
    private readonly me: AccountUser,
    private readonly onStateChange?: (ig: IgApiClient) => void,
  ) {}

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      const result = await fn();
      this.onStateChange?.(this.ig);
      return result;
    } catch (error) {
      throw mapIgError(error);
    }
  }

  private async cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as T;
    const value = await load();
    this.cache.set(key, { expires: Date.now() + ttlMs, value });
    return value;
  }

  private invalidate(...prefixes: string[]): void {
    for (const key of [...this.cache.keys()]) {
      if (prefixes.some((prefix) => key.startsWith(prefix))) this.cache.delete(key);
    }
  }

  async getMe(): Promise<AccountUser> {
    return this.me;
  }

  private normalizeThread(raw: any, isPending: boolean): ThreadSummary {
    const usersRaw: any[] = Array.isArray(raw?.users) ? raw.users : [];
    const otherRaw = usersRaw.filter((u) => str(u?.pk) !== this.me.pk);
    const picked = otherRaw.length ? otherRaw : raw?.inviter ? [raw.inviter] : [];
    const users = picked.map(normalizeSharedUser).filter((u) => u.pk);
    const lastRaw = raw?.last_permanent_item ?? (Array.isArray(raw?.items) ? raw.items[0] : undefined);
    const usersByPk = new Map<string, UserSummary>([[this.me.pk, this.me], ...users.map((u) => [u.pk, u] as const)]);
    const lastMessage: MessagePreview | undefined = lastRaw
      ? (() => {
          const msg = normalizeItem(lastRaw, { threadId: str(raw?.thread_id), mePk: this.me.pk, usersByPk });
          return {
            text: previewText(msg),
            kind: msg.kind,
            timestamp: msg.timestamp,
            isMine: msg.isMine,
            senderName: msg.isMine ? undefined : msg.senderName,
          };
        })()
      : undefined;

    const isGroup = Boolean(raw?.is_group) || users.length > 1;
    const title = isGroup
      ? str(raw?.thread_title) || users.map((u) => u.fullName || u.username).join(", ") || "Group chat"
      : users[0]?.fullName || users[0]?.username || "Notes";

    const seenAtRaw = raw?.last_seen_at?.[this.me.pk] ?? raw?.last_seen_at?.[Number(this.me.pk)];
    const seenTs = seenAtRaw?.timestamp ? toMs(seenAtRaw.timestamp) : 0;
    let unread = Number(raw?.unread_count);
    if (!Number.isFinite(unread)) {
      const visible = [...(Array.isArray(raw?.items) ? raw.items : []), ...(raw?.last_permanent_item ? [raw.last_permanent_item] : [])];
      const unreadIds = new Set<string>();
      for (const item of visible) {
        if (str(item?.user_id) !== this.me.pk && item?.timestamp && toMs(item.timestamp) > seenTs) {
          unreadIds.add(str(item?.item_id));
        }
      }
      unread = seenTs > 0 ? unreadIds.size : 0;
    }
    unread = Math.max(0, Math.min(999, Math.trunc(unread)));

    const updatedAt = toMs(raw?.last_activity_at ?? lastRaw?.timestamp ?? Date.now());

    return {
      id: str(raw?.thread_id),
      title,
      subtitle: isGroup ? `${users.length + 1} people` : users[0]?.username ? `@${users[0].username}` : undefined,
      users,
      isGroup,
      isPending,
      unreadCount: unread,
      lastMessage,
      updatedAt,
      avatarUrls: users.slice(0, 3).map((u) => u.avatarUrl).filter(Boolean),
    };
  }

  async getInbox(opts: { cursor?: string }): Promise<InboxResponse> {
    const cursor = opts.cursor || "";
    return this.cached(`inbox:${cursor}`, 6000, async () => {
      const feed: any = this.ig.feed.directInbox();
      if (cursor) feed.cursor = cursor;
      const body: any = await this.run(() => feed.request());
      const rawThreads: any[] = Array.isArray(body?.inbox?.threads) ? body.inbox.threads : [];
      const threads = rawThreads
        .filter((t) => !t.pending)
        .map((t) => this.normalizeThread(t, false))
        .filter((t) => t.id)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      const unseenTotal = Number(body?.inbox?.unseen_count);
      return {
        threads,
        nextCursor: body?.inbox?.has_older ? str(body?.inbox?.oldest_cursor) || null : null,
        pendingRequests: Math.max(0, Number(body?.pending_requests_total) || 0),
        unseenTotal: Number.isFinite(unseenTotal) ? unseenTotal : threads.reduce((sum, t) => sum + t.unreadCount, 0),
        fetchedAt: Date.now(),
      };
    });
  }

  async getRequests(): Promise<RequestsResponse> {
    return this.cached("requests", 8000, async () => {
      const pendingFeed: any = this.ig.feed.directPending();
      const [pendingBody, followBody]: [any, any] = await Promise.all([
        this.run(() => pendingFeed.request()),
        this.run(() => this.ig.feed.pendingFriendships().request()),
      ]);
      const rawThreads: any[] = Array.isArray(pendingBody?.inbox?.threads) ? pendingBody.inbox.threads : [];
      const messageRequests = rawThreads
        .map((t) => this.normalizeThread(t, true))
        .filter((t) => t.id)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      const followRaw: any[] = Array.isArray(followBody?.users) ? followBody.users : [];
      const followRequests = followRaw
        .map((u) => ({ user: normalizeSharedUser(u) }))
        .filter((r) => r.user.pk);
      return {
        messageRequests,
        followRequests,
        pendingMessageCount: Math.max(0, Number(pendingBody?.pending_requests_total) || messageRequests.length),
        fetchedAt: Date.now(),
      };
    });
  }

  async getBadges(): Promise<BadgeSummary> {
    const inbox = await this.getInbox({});
    const followCount = await this.cached("follow-count", 15_000, async () => {
      const body: any = await this.run(() => this.ig.feed.pendingFriendships().request());
      const users: any[] = Array.isArray(body?.users) ? body.users : [];
      const count = Number(body?.count);
      return Number.isFinite(count) ? Math.max(count, users.length) : users.length;
    });
    return {
      messages: inbox.pendingRequests,
      followRequests: followCount,
      unreadMessages: inbox.unseenTotal,
    };
  }

  async getThread(threadId: string, opts: { cursor?: string; markSeen?: boolean }): Promise<ThreadMessagesResponse> {
    if (!/^\d+$/.test(threadId)) throw new AppError("Invalid conversation id.", 400, "VALIDATION");
    const feed = this.ig.feed.directThread({ thread_id: threadId, oldest_cursor: opts.cursor || "" } as any);
    const body: any = await this.run(() => feed.request());
    const thread = body?.thread ?? {};
    const usersRaw: any[] = Array.isArray(thread.users) ? thread.users : [];
    const users = usersRaw.map(normalizeSharedUser).filter((u) => u.pk);
    const usersByPk = new Map<string, UserSummary>([
      [this.me.pk, this.me],
      ...users.map((u) => [u.pk, u] as const),
    ]);
    const itemsRaw: any[] = Array.isArray(thread.items) ? thread.items : [];
    const messages = itemsRaw
      .map((raw) => normalizeItem(raw, { threadId, mePk: this.me.pk, usersByPk }))
      .sort((a, b) => a.timestamp - b.timestamp);

    if (!opts.cursor && opts.markSeen) {
      const latestIncoming = [...itemsRaw]
        .filter((item) => str(item?.user_id) !== this.me.pk && item?.item_id)
        .sort((a, b) => toMs(b.timestamp) - toMs(a.timestamp))[0];
      if (latestIncoming) {
        await this.run(() => this.ig.directThread.markItemSeen(threadId, str(latestIncoming.item_id))).catch(() => undefined);
        this.invalidate("inbox");
      }
    }

    const hasOlder = Boolean(thread.has_older);
    return {
      threadId,
      messages,
      nextCursor: hasOlder ? str(thread.oldest_cursor) || null : null,
      hasOlder,
    };
  }

  async sendMessage(threadId: string, input: SendInput): Promise<SendMessageResponse> {
    if (!/^\d+$/.test(threadId)) throw new AppError("Invalid conversation id.", 400, "VALIDATION");
    const entity = this.ig.entity.directThread(threadId);
    let response: any;
    if (input.imageBuffer) {
      response = await this.run(() => entity.broadcastPhoto({ file: input.imageBuffer! }));
    } else {
      const text = (input.text || "").trim();
      if (!text) throw new AppError("Write a message first.", 400, "VALIDATION");
      response = await this.run(() => entity.broadcastText(text));
    }
    const payload = response?.payload ?? (Array.isArray(response?.message_metadata) ? response.message_metadata[0] : undefined);
    this.invalidate("inbox", "requests", "follow-count");
    return {
      ok: true,
      threadId,
      timestamp: payload?.timestamp ? toMs(payload.timestamp) : Date.now(),
    };
  }

  async respondToMessageRequest(threadId: string, action: "accept" | "decline"): Promise<void> {
    if (!/^\d+$/.test(threadId)) throw new AppError("Invalid request id.", 400, "VALIDATION");
    await this.run(() =>
      action === "accept" ? this.ig.directThread.approve(threadId) : this.ig.directThread.decline(threadId),
    );
    this.invalidate("inbox", "requests", "follow-count");
  }

  async respondToFollowRequest(pk: string, action: "accept" | "decline"): Promise<void> {
    if (!/^\d+$/.test(pk)) throw new AppError("Invalid user id.", 400, "VALIDATION");
    await this.run(() => (action === "accept" ? this.ig.friendship.approve(pk) : this.ig.friendship.deny(pk)));
    this.invalidate("requests", "follow-count", "following:");
  }

  async getFollowing(opts: { cursor?: string; query?: string }): Promise<FollowingResponse> {
    const cursor = opts.cursor || "";
    const query = (opts.query || "").trim().slice(0, 60);
    return this.cached(`following:${cursor}:${query.toLowerCase()}`, 60_000, async () => {
      const feed = this.ig.feed.accountFollowing(this.me.pk);
      if (query) feed.query = query;
      if (cursor) feed.nextMaxId = cursor;
      const body: any = await this.run(() => feed.request());
      const usersRaw: any[] = Array.isArray(body?.users) ? body.users : [];
      const users = usersRaw
        .map(normalizeSharedUser)
        .filter((u) => u.pk && u.username);
      return {
        users,
        nextCursor: str(body?.next_max_id) || null,
        fetchedAt: Date.now(),
      };
    });
  }

  private mapPost(raw: any): { post: Post | null; isReel: boolean } {
    const productType = str(raw?.product_type).toLowerCase();
    if (productType === "clips") return { post: null, isReel: true };

    const carousel: PostMedia[] = [];
    const rawCarousel: any[] = Array.isArray(raw?.carousel_media) ? raw.carousel_media : [];
    for (const child of rawCarousel) {
      const image = pickCandidate(child, 1080);
      const videoUrl = child?.video_versions?.[0]?.url;
      const mediaType = Number(child?.media_type) === 2 ? "video" : "image";
      const url = proxyMedia(image?.url) || proxyMedia(videoUrl);
      if (!url) continue;
      carousel.push({
        url,
        width: image?.width || Number(child?.original_width) || 0,
        height: image?.height || Number(child?.original_height) || 0,
        mediaType,
        videoUrl: videoUrl ? proxyMedia(videoUrl) : undefined,
      });
    }

    const mainImage = pickCandidate(raw, 1080);
    const mainVideoUrl = raw?.video_versions?.[0]?.url ? proxyMedia(raw.video_versions[0].url) : undefined;
    if (!carousel.length) {
      const url = proxyMedia(mainImage?.url) || mainVideoUrl;
      if (url) {
        carousel.push({
          url,
          width: mainImage?.width || Number(raw?.original_width) || 0,
          height: mainImage?.height || Number(raw?.original_height) || 0,
          mediaType: Number(raw?.media_type) === 2 ? "video" : "image",
          videoUrl: mainVideoUrl,
        });
      }
    }
    if (!carousel.length) return { post: null, isReel: false };

    const rawType = Number(raw?.media_type);
    const isCarousel = rawType === 8 || (Array.isArray(raw?.carousel_media) && raw.carousel_media.length > 1);
    const mediaType: Post["mediaType"] = isCarousel ? "carousel" : rawType === 2 || mainVideoUrl ? "video" : "image";
    const first = carousel[0];
    const post: Post = {
      id: str(raw?.id ?? raw?.pk ?? raw?.code),
      code: str(raw?.code) || undefined,
      mediaType,
      imageUrl: first.url,
      width: first.width || Number(raw?.original_width) || 1080,
      height: first.height || Number(raw?.original_height) || 1080,
      caption: str(raw?.caption?.text),
      likeCount: Number(raw?.like_count) || 0,
      commentCount: Number(raw?.comment_count) || 0,
      takenAt: toMs(raw?.taken_at),
      videoUrl: first.videoUrl,
      carousel,
    };
    return { post, isReel: false };
  }

  async getProfile(pk: string, opts: { cursor?: string }): Promise<ProfileResponse> {
    if (!/^\d+$/.test(pk)) throw new AppError("Invalid profile id.", 400, "VALIDATION");
    const cursor = opts.cursor || "";

    const infoPromise = this.cached(`profile-info:${pk}`, 60_000, () =>
      this.run(() => this.ig.user.info(pk)),
    );
    const relationPromise = this.cached(`relation:${pk}`, 30_000, async () => {
      try {
        return await this.run(() => this.ig.friendship.show(pk));
      } catch {
        return null;
      }
    });
    const feedPromise = this.cached(`posts:${pk}:${cursor}`, 20_000, async () => {
      const feed: any = this.ig.feed.user(pk);
      if (cursor) feed.nextMaxId = cursor;
      try {
        return await this.run(() => feed.request());
      } catch (error) {
        if (error instanceof AppError && error.code === "PRIVATE") {
          return { items: [], more_available: false, next_max_id: null };
        }
        throw error;
      }
    });

    const [info, relation, feedBody]: [any, any, any] = await Promise.all([infoPromise, relationPromise, feedPromise]);
    if (!info?.pk) throw new AppError("Profile not found.", 404, "NOT_FOUND");

    const avatar = avatarForLiveUser(info) || this.me.avatarUrl;
    const profile: ProfileResponse["profile"] = {
      pk: str(info.pk),
      username: str(info.username),
      fullName: str(info.full_name) || str(info.username) || "Unknown",
      avatarUrl: avatar,
      isPrivate: Boolean(info.is_private),
      isVerified: Boolean(info.is_verified),
      bio: str(info.biography),
      externalUrl: /^https?:\/\//i.test(str(info.external_url)) ? str(info.external_url) : undefined,
      postCount: Number(info.media_count) || 0,
      followerCount: Number(info.follower_count) || 0,
      followingCount: Number(info.following_count) || 0,
      isFollowing: relation?.following,
      isFollowedBy: relation?.followed_by,
    };

    const rawItems: any[] = Array.isArray(feedBody?.items) ? feedBody.items : [];
    const posts: Post[] = [];
    let hiddenReels = 0;
    for (const raw of rawItems) {
      const mapped = this.mapPost(raw);
      if (mapped.isReel) hiddenReels += 1;
      else if (mapped.post) posts.push(mapped.post);
    }

    return {
      profile,
      posts,
      nextCursor: feedBody?.more_available ? str(feedBody?.next_max_id) || null : null,
      hiddenReels,
      fetchedAt: Date.now(),
    };
  }

  destroy(): void {
    try {
      this.ig.destroy();
    } catch {
      // Already destroyed.
    }
  }
}

/* ------------------------------------------------------------------ */
/* Live session persistence                                            */
/* ------------------------------------------------------------------ */

interface StoredLiveSession {
  state: unknown;
  user: AccountUser;
  savedAt: number;
}

let cachedLive: { source: LiveSource } | null = null;
let saveChain: Promise<void> = Promise.resolve();

function queueStateSave(ig: IgApiClient, user: AccountUser): void {
  saveChain = saveChain
    .then(async () => {
      try {
        const state = await ig.state.serialize();
        ensurePrivateFile(LIVE_SESSION_FILE, encryptJson({ state, user, savedAt: Date.now() } satisfies StoredLiveSession));
      } catch (error) {
        console.error("[margin] Could not save the Instagram session:", error instanceof Error ? error.message : error);
      }
    })
    .catch(() => undefined);
}

export async function loadLiveSource(): Promise<LiveSource> {
  if (cachedLive) return cachedLive.source;
  let raw: string;
  try {
    raw = fs.readFileSync(LIVE_SESSION_FILE, "utf8");
  } catch {
    throw new AppError("No saved Instagram session was found. Sign in again.", 401, "SESSION_EXPIRED");
  }
  try {
    const stored = decryptJson<StoredLiveSession>(raw);
    if (!stored?.state || !stored?.user?.pk) throw new Error("Incomplete saved session.");
    const ig = new IgApiClient();
    await ig.state.deserialize(stored.state as any);
    const user = stored.user;
    const source = new LiveSource(ig, user, (client) => queueStateSave(client, user));
    cachedLive = { source };
    return source;
  } catch (error) {
    console.error("[margin] Could not restore the Instagram session:", error instanceof Error ? error.message : error);
    throw new AppError("The saved Instagram session could not be read. Sign in again.", 401, "SESSION_EXPIRED");
  }
}

export async function clearLiveSource(): Promise<void> {
  if (cachedLive) {
    cachedLive.source.destroy();
    cachedLive = null;
  }
  await saveChain.catch(() => undefined);
  try {
    fs.unlinkSync(LIVE_SESSION_FILE);
  } catch {
    // Already gone.
  }
}

/* ------------------------------------------------------------------ */
/* Sign-in, two-factor, and checkpoint challenges                      */
/* ------------------------------------------------------------------ */

interface PendingLogin {
  kind: "two_factor" | "challenge";
  ig: IgApiClient;
  username: string;
  twoFactorIdentifier?: string;
  verificationMethod?: string;
  createdAt: number;
  attempts: number;
}

const pendingLogins = new Map<string, PendingLogin>();
const PENDING_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

function prunePendingLogins(): void {
  const cutoff = Date.now() - PENDING_TTL_MS;
  for (const [id, entry] of pendingLogins) {
    if (entry.createdAt < cutoff) {
      try {
        entry.ig.destroy();
      } catch {
        // Ignore cleanup errors.
      }
      pendingLogins.delete(id);
    }
  }
}

function createPending(entry: Omit<PendingLogin, "createdAt" | "attempts">): string {
  prunePendingLogins();
  if (pendingLogins.size >= 12) {
    const oldest = [...pendingLogins.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) pendingLogins.delete(oldest[0]);
  }
  const id = crypto.randomUUID();
  pendingLogins.set(id, { ...entry, createdAt: Date.now(), attempts: 0 });
  return id;
}

async function finalizeLiveLogin(ig: IgApiClient, rawUser: any): Promise<AccountUser> {
  const user: AccountUser = {
    pk: str(rawUser?.pk ?? ig.state.cookieUserId),
    username: str(rawUser?.username),
    fullName: str(rawUser?.full_name) || str(rawUser?.username),
    avatarUrl: avatarForLiveUser(rawUser),
    isPrivate: Boolean(rawUser?.is_private),
    isVerified: Boolean(rawUser?.is_verified),
    bio: str(rawUser?.biography) || undefined,
    followerCount: Number.isFinite(Number(rawUser?.follower_count)) ? Number(rawUser.follower_count) : undefined,
    followingCount: Number.isFinite(Number(rawUser?.following_count)) ? Number(rawUser.following_count) : undefined,
    postCount: Number.isFinite(Number(rawUser?.media_count)) ? Number(rawUser.media_count) : undefined,
  };
  if (!user.pk || !user.username) {
    throw new AppError("Instagram signed in, but did not return your account details. Try again.", 502, "IG_ERROR");
  }
  const state = await ig.state.serialize();
  ensurePrivateFile(LIVE_SESSION_FILE, encryptJson({ state, user, savedAt: Date.now() } satisfies StoredLiveSession));
  if (cachedLive) {
    cachedLive.source.destroy();
    cachedLive = null;
  }
  const source = new LiveSource(ig, user, (client) => queueStateSave(client, user));
  cachedLive = { source };
  return user;
}

async function tryCurrentUser(ig: IgApiClient): Promise<any | null> {
  try {
    return await ig.account.currentUser();
  } catch {
    return null;
  }
}

async function handleCheckpoint(ig: IgApiClient, username: string): Promise<LoginResponse> {
  let response: any = null;
  try {
    response = await ig.challenge.auto(false);
  } catch {
    throw new AppError(
      "Instagram wants you to confirm this sign-in. Open the Instagram app, approve the login attempt, then try again.",
      400,
      "CHECKPOINT_REQUIRED",
    );
  }

  const current = await tryCurrentUser(ig);
  if (current?.pk) {
    const user = await finalizeLiveLogin(ig, current);
    return { status: "connected", mode: "live", user };
  }
  if (response?.logged_in_user?.pk) {
    const user = await finalizeLiveLogin(ig, response.logged_in_user);
    return { status: "connected", mode: "live", user };
  }

  const challenge = response?.step_name ? response : ig.state.challenge;
  if (challenge?.step_name === "verify_code") {
    const contact = str(challenge?.step_data?.contact_point) || str(challenge?.step_data?.email) || "your email or phone";
    const challengeId = createPending({ kind: "challenge", ig, username });
    return {
      status: "challenge",
      challengeId,
      message: `Instagram sent a security code to ${contact}. Enter it below.`,
    };
  }

  throw new AppError(
    "Instagram wants you to confirm this sign-in. Open the Instagram app, approve the login attempt, then try again.",
    400,
    "CHECKPOINT_REQUIRED",
  );
}

export async function beginLiveLogin(usernameRaw: unknown, passwordRaw: unknown): Promise<LoginResponse> {
  prunePendingLogins();
  const username = str(usernameRaw).trim().toLowerCase().replace(/^@/, "");
  const password = str(passwordRaw);
  if (!/^[a-z0-9._]{1,30}$/.test(username)) {
    throw new AppError("Enter a valid Instagram username.", 400, "VALIDATION");
  }
  if (!password || password.length > 200) {
    throw new AppError("Enter your Instagram password.", 400, "VALIDATION");
  }

  const ig = new IgApiClient();
  ig.state.generateDevice(username);

  try {
    // We deliberately skip the library's pre/post-login simulation flows:
    // the post-login flow requests the timeline and Explore, which Margin never uses.
    const rawUser = await ig.account.login(username, password);
    const user = await finalizeLiveLogin(ig, rawUser);
    return { status: "connected", mode: "live", user };
  } catch (error) {
    if (error instanceof IgLoginTwoFactorRequiredError) {
      const info: any = (error as any).response?.body?.two_factor_info ?? {};
      const smsOn = Boolean(info.sms_two_factor_on);
      const totpOn = Boolean(info.totp_two_factor_on);
      const verificationMethod = smsOn ? "1" : "3";
      const challengeId = createPending({
        kind: "two_factor",
        ig,
        username,
        twoFactorIdentifier: str(info.two_factor_identifier),
        verificationMethod,
      });
      let message = "Enter the security code from Instagram.";
      if (smsOn && info.obfuscated_phone_number) {
        message = `Enter the code Instagram sent to ${str(info.obfuscated_phone_number)}.`;
      } else if (totpOn) {
        message = "Enter the code from your authenticator app.";
      } else if (smsOn) {
        message = "Enter the code Instagram sent to your phone.";
      }
      return { status: "challenge", challengeId, message };
    }
    if (error instanceof IgCheckpointError || (error as any)?.response?.body?.message === "challenge_required") {
      try {
        return await handleCheckpoint(ig, username);
      } catch (checkpointError) {
        try {
          ig.destroy();
        } catch {
          // Ignore cleanup errors.
        }
        throw checkpointError;
      }
    }
    try {
      ig.destroy();
    } catch {
      // Ignore cleanup errors.
    }
    throw mapIgError(error);
  }
}

export async function completeLiveChallenge(challengeIdRaw: unknown, codeRaw: unknown): Promise<LoginResponse> {
  prunePendingLogins();
  const challengeId = str(challengeIdRaw);
  const code = str(codeRaw).trim().replace(/\s+/g, "");
  if (!/^[A-Za-z0-9-]{4,24}$/.test(code)) {
    throw new AppError("Enter the security code Instagram sent you.", 400, "VALIDATION");
  }
  const entry = pendingLogins.get(challengeId);
  if (!entry) {
    throw new AppError("This sign-in attempt expired. Start the sign-in again.", 400, "CHALLENGE_EXPIRED");
  }
  entry.attempts += 1;
  if (entry.attempts > MAX_CODE_ATTEMPTS) {
    pendingLogins.delete(challengeId);
    try {
      entry.ig.destroy();
    } catch {
      // Ignore cleanup errors.
    }
    throw new AppError("Too many incorrect codes. Start the sign-in again.", 429, "TOO_MANY_ATTEMPTS");
  }

  try {
    let rawUser: any = null;
    if (entry.kind === "two_factor") {
      rawUser = await entry.ig.account.twoFactorLogin({
        username: entry.username,
        verificationCode: code,
        twoFactorIdentifier: entry.twoFactorIdentifier || "",
        trustThisDevice: "1",
        verificationMethod: entry.verificationMethod || "1",
      });
    } else {
      const result: any = await entry.ig.challenge.sendSecurityCode(code);
      rawUser = (await tryCurrentUser(entry.ig)) || result?.logged_in_user || null;
      if (!rawUser) {
        const challenge = entry.ig.state.challenge || result;
        if (challenge?.step_name === "verify_code") {
          throw new AppError("That code did not work. Check it and try again.", 400, "BAD_CODE");
        }
        throw new AppError(
          "Instagram needs you to approve this sign-in inside the app, then try again.",
          400,
          "CHECKPOINT_REQUIRED",
        );
      }
    }
    pendingLogins.delete(challengeId);
    const user = await finalizeLiveLogin(entry.ig, rawUser);
    return { status: "connected", mode: "live", user };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof IgChallengeWrongCodeError || error instanceof IgLoginTwoFactorRequiredError) {
      throw new AppError("That code did not work. Check it and try again.", 400, "BAD_CODE");
    }
    const bodyMessage = String((error as any)?.response?.body?.message ?? "");
    if (/code|verification|two.factor|challenge/i.test(bodyMessage)) {
      throw new AppError("That code did not work. Check it and try again.", 400, "BAD_CODE");
    }
    const mapped = mapIgError(error);
    if (mapped.code === "IG_ERROR") {
      throw new AppError("That code did not work. Check it and try again.", 400, "BAD_CODE");
    }
    throw mapped;
  }
}
