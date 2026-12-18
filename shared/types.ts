export type SourceMode = "demo" | "live";

export interface UserSummary {
  pk: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isPrivate?: boolean;
  isVerified?: boolean;
}

export interface AccountUser extends UserSummary {
  bio?: string;
  followerCount?: number;
  followingCount?: number;
  postCount?: number;
}

export interface ProfileUser extends UserSummary {
  bio: string;
  externalUrl?: string;
  postCount: number;
  followerCount: number;
  followingCount: number;
  isFollowing?: boolean;
  isFollowedBy?: boolean;
}

export type MessageKind =
  | "text"
  | "image"
  | "post"
  | "reel"
  | "story"
  | "like"
  | "voice"
  | "profile"
  | "unsupported";

export interface SharedPostPreview {
  imageUrl?: string;
  title: string;
  subtitle?: string;
  username?: string;
}

export interface Message {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  kind: MessageKind;
  text?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  sharedPost?: SharedPostPreview;
  timestamp: number;
  isMine: boolean;
}

export interface MessagePreview {
  text: string;
  kind: MessageKind;
  timestamp: number;
  isMine: boolean;
  senderName?: string;
}

export interface ThreadSummary {
  id: string;
  title: string;
  subtitle?: string;
  users: UserSummary[];
  isGroup: boolean;
  isPending: boolean;
  unreadCount: number;
  lastMessage?: MessagePreview;
  updatedAt: number;
  avatarUrls: string[];
}

export interface InboxResponse {
  threads: ThreadSummary[];
  nextCursor: string | null;
  pendingRequests: number;
  unseenTotal: number;
  fetchedAt: number;
}

export interface ThreadMessagesResponse {
  threadId: string;
  messages: Message[];
  nextCursor: string | null;
  hasOlder: boolean;
}

export interface FollowRequest {
  user: UserSummary;
  requestedAt?: number;
}

export interface RequestsResponse {
  messageRequests: ThreadSummary[];
  followRequests: FollowRequest[];
  pendingMessageCount: number;
  fetchedAt: number;
}

export interface BadgeSummary {
  messages: number;
  followRequests: number;
  unreadMessages: number;
}

export interface PostMedia {
  url: string;
  width: number;
  height: number;
  mediaType: "image" | "video";
  videoUrl?: string;
}

export interface Post {
  id: string;
  code?: string;
  mediaType: "image" | "video" | "carousel";
  imageUrl: string;
  width: number;
  height: number;
  caption: string;
  likeCount: number;
  commentCount: number;
  takenAt: number;
  videoUrl?: string;
  carousel: PostMedia[];
}

export interface ProfileResponse {
  profile: ProfileUser;
  posts: Post[];
  nextCursor: string | null;
  hiddenReels: number;
  fetchedAt: number;
}

export interface FollowingResponse {
  users: UserSummary[];
  nextCursor: string | null;
  fetchedAt: number;
}

export interface SendMessageResponse {
  ok: true;
  threadId: string;
  timestamp: number;
}

export interface SessionResponse {
  connected: boolean;
  mode?: SourceMode;
  user?: AccountUser;
}

export type LoginResponse =
  | { status: "connected"; mode: SourceMode; user: AccountUser }
  | { status: "challenge"; challengeId: string; message: string };

export interface ApiErrorBody {
  error: string;
  code?: string;
}
