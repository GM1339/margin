import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  AccountUser,
  BadgeSummary,
  FollowingResponse,
  InboxResponse,
  Message,
  ProfileResponse,
  RequestsResponse,
  SendMessageResponse,
  ThreadMessagesResponse,
  UserSummary,
} from "../shared/types";
import { AppError, type InstagramSource, type SendInput } from "./core";
import { DATA_DIR, ensurePrivateFile } from "./auth";
import {
  DEMO_STATE_VERSION,
  seedDemoState,
  summaryFromRecord,
  type DemoState,
  type DemoThreadRecord,
} from "./demo-data";

const DEMO_STATE_FILE = path.join(DATA_DIR, "demo-state.json");

function isDemoState(value: unknown): value is DemoState {
  const v = value as Partial<DemoState> | null;
  return Boolean(
    v &&
      v.version === DEMO_STATE_VERSION &&
      v.me &&
      Array.isArray(v.following) &&
      Array.isArray(v.threads) &&
      Array.isArray(v.pendingThreads) &&
      Array.isArray(v.followRequests) &&
      v.profiles,
  );
}

export class DemoSource implements InstagramSource {
  readonly mode = "demo" as const;
  private state: DemoState;

  constructor(state: DemoState) {
    this.state = state;
  }

  private save(): void {
    ensurePrivateFile(DEMO_STATE_FILE, JSON.stringify(this.state));
  }

  async getMe(): Promise<AccountUser> {
    return this.state.me;
  }

  async getInbox(opts: { cursor?: string }): Promise<InboxResponse> {
    if (opts.cursor) {
      return { threads: [], nextCursor: null, pendingRequests: this.state.pendingThreads.length, unseenTotal: 0, fetchedAt: Date.now() };
    }
    const threads = this.state.threads
      .map(summaryFromRecord)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const unseenTotal = threads.reduce((sum, t) => sum + t.unreadCount, 0);
    return {
      threads,
      nextCursor: null,
      pendingRequests: this.state.pendingThreads.length,
      unseenTotal,
      fetchedAt: Date.now(),
    };
  }

  async getRequests(): Promise<RequestsResponse> {
    return {
      messageRequests: this.state.pendingThreads
        .map(summaryFromRecord)
        .sort((a, b) => b.updatedAt - a.updatedAt),
      followRequests: [...this.state.followRequests],
      pendingMessageCount: this.state.pendingThreads.length,
      fetchedAt: Date.now(),
    };
  }

  async getBadges(): Promise<BadgeSummary> {
    return {
      messages: this.state.pendingThreads.length,
      followRequests: this.state.followRequests.length,
      unreadMessages: this.state.threads.reduce((sum, t) => sum + t.unreadCount, 0),
    };
  }

  private findThread(threadId: string): { record: DemoThreadRecord; pending: boolean } {
    const inInbox = this.state.threads.find((t) => t.id === threadId);
    if (inInbox) return { record: inInbox, pending: false };
    const inPending = this.state.pendingThreads.find((t) => t.id === threadId);
    if (inPending) return { record: inPending, pending: true };
    throw new AppError("Conversation not found.", 404, "NOT_FOUND");
  }

  async getThread(threadId: string, opts: { cursor?: string; markSeen?: boolean }): Promise<ThreadMessagesResponse> {
    const { record, pending } = this.findThread(threadId);
    if (opts.markSeen && !pending && record.unreadCount > 0) {
      record.unreadCount = 0;
      this.save();
    }
    return {
      threadId,
      messages: [...record.messages].sort((a, b) => a.timestamp - b.timestamp),
      nextCursor: null,
      hasOlder: false,
    };
  }

  async sendMessage(threadId: string, input: SendInput): Promise<SendMessageResponse> {
    const record = this.state.threads.find((t) => t.id === threadId);
    if (!record) {
      const isPending = this.state.pendingThreads.some((t) => t.id === threadId);
      if (isPending) throw new AppError("Accept this message request before you reply.", 409, "REQUEST_PENDING");
      throw new AppError("Conversation not found.", 404, "NOT_FOUND");
    }
    const timestamp = Date.now();
    const message: Message = {
      id: `local_${crypto.randomUUID()}`,
      threadId,
      senderId: this.state.me.pk,
      senderName: this.state.me.fullName,
      senderAvatarUrl: this.state.me.avatarUrl,
      kind: input.imageDataUrl ? "image" : "text",
      text: input.text || undefined,
      imageUrl: input.imageDataUrl || undefined,
      imageWidth: input.imageDataUrl ? 1200 : undefined,
      imageHeight: input.imageDataUrl ? 1200 : undefined,
      timestamp,
      isMine: true,
    };
    record.messages.push(message);
    record.updatedAt = timestamp;
    record.unreadCount = 0;
    this.save();
    return { ok: true, threadId, timestamp };
  }

  async respondToMessageRequest(threadId: string, action: "accept" | "decline"): Promise<void> {
    const index = this.state.pendingThreads.findIndex((t) => t.id === threadId);
    if (index < 0) throw new AppError("Message request not found.", 404, "NOT_FOUND");
    const [record] = this.state.pendingThreads.splice(index, 1);
    if (action === "accept") {
      record.isPending = false;
      record.updatedAt = Date.now();
      this.state.threads.unshift(record);
    }
    this.save();
  }

  async respondToFollowRequest(pk: string, action: "accept" | "decline"): Promise<void> {
    const index = this.state.followRequests.findIndex((r) => r.user.pk === pk);
    if (index < 0) throw new AppError("Follow request not found.", 404, "NOT_FOUND");
    this.state.followRequests.splice(index, 1);
    if (action === "accept") {
      const profile = this.state.profiles[pk];
      if (profile) profile.profile.isFollowedBy = true;
    }
    this.save();
  }

  async getFollowing(opts: { cursor?: string; query?: string }): Promise<FollowingResponse> {
    if (opts.cursor) return { users: [], nextCursor: null, fetchedAt: Date.now() };
    const query = (opts.query || "").trim().toLowerCase().replace(/^@/, "");
    const users = query
      ? this.state.following.filter(
          (u) => u.username.toLowerCase().includes(query) || u.fullName.toLowerCase().includes(query),
        )
      : this.state.following;
    return { users: [...users], nextCursor: null, fetchedAt: Date.now() };
  }

  async getProfile(pk: string, opts: { cursor?: string }): Promise<ProfileResponse> {
    if (opts.cursor) {
      return { profile: this.state.profiles[pk]?.profile ?? this.fallbackProfile(pk), posts: [], nextCursor: null, hiddenReels: 0, fetchedAt: Date.now() };
    }
    const record = this.state.profiles[pk];
    if (!record) {
      const fallback = this.fallbackProfile(pk);
      if (!fallback.username) throw new AppError("Profile not found.", 404, "NOT_FOUND");
      return { profile: fallback, posts: [], nextCursor: null, hiddenReels: 0, fetchedAt: Date.now() };
    }
    return {
      profile: { ...record.profile, postCount: record.posts.length },
      posts: record.posts.map((p) => ({ ...p, carousel: p.carousel.map((m) => ({ ...m })) })),
      nextCursor: null,
      hiddenReels: 0,
      fetchedAt: Date.now(),
    };
  }

  private fallbackProfile(pk: string): ProfileResponse["profile"] {
    const user: UserSummary | undefined = [...this.state.following, ...this.state.pendingThreads.flatMap((t) => t.users), ...this.state.followRequests.map((r) => r.user)].find((u) => u.pk === pk);
    return {
      pk,
      username: user?.username || "",
      fullName: user?.fullName || "Unknown",
      avatarUrl: user?.avatarUrl || "",
      isPrivate: user?.isPrivate,
      isVerified: user?.isVerified,
      bio: "",
      postCount: 0,
      followerCount: 0,
      followingCount: 0,
      isFollowing: this.state.following.some((u) => u.pk === pk),
      isFollowedBy: false,
    };
  }
}

let cachedDemo: DemoSource | null = null;

export function loadDemoSource(): DemoSource {
  if (cachedDemo) return cachedDemo;
  let state: DemoState | null = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(DEMO_STATE_FILE, "utf8"));
    if (isDemoState(parsed)) state = parsed;
  } catch {
    // No saved demo, or an outdated format. Start fresh.
  }
  if (!state) state = seedDemoState();
  cachedDemo = new DemoSource(state);
  cachedDemo["save"]();
  return cachedDemo;
}

/** Start a clean demo each time someone chooses "Explore the demo". */
export function resetDemoSource(): DemoSource {
  cachedDemo = new DemoSource(seedDemoState());
  cachedDemo["save"]();
  return cachedDemo;
}
