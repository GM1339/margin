import type {
  AccountUser,
  FollowRequest,
  Message,
  Post,
  PostMedia,
  ProfileUser,
  ThreadSummary,
  UserSummary,
} from "../shared/types";

export interface DemoThreadRecord {
  id: string;
  title?: string;
  users: UserSummary[];
  isGroup: boolean;
  isPending: boolean;
  unreadCount: number;
  updatedAt: number;
  messages: Message[];
}

export interface DemoProfileRecord {
  profile: ProfileUser;
  posts: Post[];
}

export interface DemoState {
  version: number;
  me: AccountUser;
  following: UserSummary[];
  profiles: Record<string, DemoProfileRecord>;
  threads: DemoThreadRecord[];
  pendingThreads: DemoThreadRecord[];
  followRequests: FollowRequest[];
}

export const DEMO_STATE_VERSION = 3;

const avatar = (name: string) => `/demo/avatars/${name}.svg`;
const postUrl = (name: string) => `/demo/posts/${name}.jpg`;

const ME: AccountUser = {
  pk: "me",
  username: "mina.park",
  fullName: "Mina Park",
  avatarUrl: avatar("mina"),
  isPrivate: false,
  bio: "Book designer. Slow mornings, good light, long letters.",
  followerCount: 318,
  followingCount: 6,
  postCount: 24,
};

const MARA: UserSummary = {
  pk: "u_mara",
  username: "mara.studio",
  fullName: "Mara Chen",
  avatarUrl: avatar("mara"),
  isPrivate: false,
  isVerified: false,
};

const THEO: UserSummary = {
  pk: "u_theo",
  username: "theo.reads",
  fullName: "Theo Okafor",
  avatarUrl: avatar("theo"),
  isPrivate: false,
};

const JUNE: UserSummary = {
  pk: "u_june",
  username: "juneonfilm",
  fullName: "June Alvarez",
  avatarUrl: avatar("june"),
  isPrivate: false,
};

const OLIVE: UserSummary = {
  pk: "u_olive",
  username: "oliveandrye",
  fullName: "Olive & Rye",
  avatarUrl: avatar("olive"),
  isPrivate: false,
};

const NORA: UserSummary = {
  pk: "u_nora",
  username: "nora.makes",
  fullName: "Nora Haddad",
  avatarUrl: avatar("nora"),
  isPrivate: false,
};

const CITYPLOT: UserSummary = {
  pk: "u_cityplot",
  username: "cityplot",
  fullName: "City Plot Collective",
  avatarUrl: avatar("cityplot"),
  isPrivate: false,
};

const INES: UserSummary = {
  pk: "u_ines",
  username: "ines.ceramics",
  fullName: "Inês Duarte",
  avatarUrl: avatar("ines"),
  isPrivate: true,
};

const MARKUS: UserSummary = {
  pk: "u_markus",
  username: "markus.trails",
  fullName: "Markus Bell",
  avatarUrl: avatar("markus"),
  isPrivate: false,
};

const BOOKFAIR: UserSummary = {
  pk: "u_bookfair",
  username: "bookfair.cle",
  fullName: "CLE Book Fair",
  avatarUrl: avatar("bookfair"),
  isPrivate: false,
};

const LENA: UserSummary = {
  pk: "u_lena",
  username: "lena.sketches",
  fullName: "Lena Ortiz",
  avatarUrl: avatar("lena"),
  isPrivate: true,
};

const BEN: UserSummary = {
  pk: "u_ben",
  username: "ben.cooks",
  fullName: "Ben Whitaker",
  avatarUrl: avatar("ben"),
  isPrivate: false,
};

const ROSA: UserSummary = {
  pk: "u_rosa",
  username: "rosa.makes",
  fullName: "Rosa Kim",
  avatarUrl: avatar("rosa"),
  isPrivate: true,
};

const USER_BY_PK: Record<string, UserSummary> = Object.fromEntries(
  [ME, MARA, THEO, JUNE, OLIVE, NORA, CITYPLOT, INES, MARKUS, BOOKFAIR, LENA, BEN, ROSA].map((u) => [u.pk, u]),
);

export function demoUser(pk: string): UserSummary | undefined {
  return USER_BY_PK[pk];
}

function baseMessage(
  threadId: string,
  id: string,
  sender: UserSummary,
  timestamp: number,
  fields: Pick<Message, "kind"> & Partial<Message>,
): Message {
  return {
    id,
    threadId,
    senderId: sender.pk,
    senderName: sender.fullName,
    senderAvatarUrl: sender.avatarUrl,
    timestamp,
    isMine: sender.pk === ME.pk,
    ...fields,
  };
}

function profileFor(user: UserSummary, extra: Partial<ProfileUser>, posts: Post[]): DemoProfileRecord {
  return {
    profile: {
      ...user,
      bio: "",
      postCount: posts.length,
      followerCount: 0,
      followingCount: 0,
      isFollowing: true,
      isFollowedBy: true,
      ...extra,
    },
    posts,
  };
}

function makePost(
  id: string,
  image: string,
  caption: string,
  likeCount: number,
  commentCount: number,
  takenAt: number,
  carouselImages: string[] = [],
): Post {
  const images = carouselImages.length ? carouselImages : [image];
  const carousel: PostMedia[] = images.map((name) => ({
    url: postUrl(name),
    width: 512,
    height: 512,
    mediaType: "image",
  }));
  return {
    id,
    mediaType: carousel.length > 1 ? "carousel" : "image",
    imageUrl: carousel[0].url,
    width: 512,
    height: 512,
    caption,
    likeCount,
    commentCount,
    takenAt,
    carousel,
  };
}

export function seedDemoState(): DemoState {
  const now = Date.now();
  const m = (minutesAgo: number) => now - minutesAgo * 60_000;
  const h = (hoursAgo: number) => m(hoursAgo * 60);
  const d = (daysAgo: number) => h(daysAgo * 24);

  const profiles: Record<string, DemoProfileRecord> = {
    u_mara: profileFor(
      MARA,
      {
        bio: "Ceramics for slow mornings.\nSmall-batch stoneware from a sunlit studio in Portland.",
        externalUrl: "https://example.com/mara-studio",
        postCount: 4,
        followerCount: 12_480,
        followingCount: 312,
      },
      [
        makePost("mara-4", "mara-4", "First batch out of the new kiln. The speckled clay did its thing.", 128, 14, d(1)),
        makePost("mara-3", "mara-3", "A quiet matcha break between glazing rounds. Cup by me, linen by the thrift gods.", 96, 9, d(4)),
        makePost("mara-2", "mara-2", "Open studio shelves, rearranged for spring. The blue cups are finally ready.", 214, 21, d(9), ["mara-2", "mara-4"]),
        makePost("mara-1", "mara-1", "Wednesday afternoons are for centering. The clay usually disagrees.", 312, 28, d(14)),
      ],
    ),
    u_theo: profileFor(
      THEO,
      {
        bio: "Bookseller. Notes in margins.\nCurrently reading three books at once.",
        postCount: 4,
        followerCount: 2_840,
        followingCount: 410,
      },
      [
        makePost("theo-4", "theo-4", "April staff picks are up. I will not be taking questions about my top shelf.", 87, 12, d(2)),
        makePost("theo-3", "theo-3", "Commute tax: one essay, one chapter, one missed stop.", 141, 8, d(6)),
        makePost("theo-2", "theo-2", "The reading corner is finally done. Taking applications for silence.", 203, 19, d(11)),
        makePost("theo-1", "theo-1", "Three returns, two renewals, one very good morning.", 165, 16, d(18)),
      ],
    ),
    u_june: profileFor(
      JUNE,
      {
        bio: "35mm and long walks.\nLight is the whole story.",
        postCount: 4,
        followerCount: 8_910,
        followingCount: 285,
      },
      [
        makePost("june-4", "june-4", "Brought the point-and-shoot on a picnic and mostly photographed the light.", 388, 31, d(3)),
        makePost("june-3", "june-3", "Two eggs, rye toast, and the best window seat in town.", 276, 22, d(8)),
        makePost("june-2", "june-2", "Found this beauty outside the laundromat. Six-thirty light does half the work.", 412, 38, d(13)),
        makePost("june-1", "june-1", "Last light at the headlands. Roll 14, frame 22.", 604, 53, d(20)),
      ],
    ),
    u_olive: profileFor(
      OLIVE,
      {
        bio: "Neighborhood bakery & lunch counter.\nWed–Sun · 8am until sold out.",
        postCount: 4,
        followerCount: 5_230,
        followingCount: 190,
      },
      [
        makePost("olive-4", "olive-4", "Lemon tart season is officially open.", 192, 17, d(1)),
        makePost("olive-3", "olive-3", "Morning light in the back room. The good table is free until nine.", 148, 11, d(5)),
        makePost("olive-2", "olive-2", "Flat white + croissant. A complete sentence.", 231, 20, d(10)),
        makePost("olive-1", "olive-1", "Today's loaves are out. Thank you for making them disappear.", 344, 29, d(16)),
      ],
    ),
    u_nora: profileFor(
      NORA,
      {
        bio: "Risograph prints, zines & other paper things.\nShop opens first Friday.",
        externalUrl: "https://example.com/nora-makes",
        postCount: 4,
        followerCount: 6_420,
        followingCount: 398,
      },
      [
        makePost("nora-4", "nora-4", "Studio reset. New inks, old brayers, fresh paper.", 133, 10, d(2)),
        makePost("nora-3", "nora-3", "Zine No. 7 is here and it is loud. Pink and green forever.", 287, 34, d(6), ["nora-3", "nora-1"]),
        makePost("nora-2", "nora-2", "Pull, check, pull again. The green finally sang.", 176, 13, d(12)),
        makePost("nora-1", "nora-1", "Drying line, this morning. Six colours, four layers, zero patience.", 351, 41, d(19)),
      ],
    ),
    u_cityplot: profileFor(
      CITYPLOT,
      {
        bio: "Growing food and neighbors on one city block.\nVolunteer days: Sat 9am.",
        postCount: 4,
        followerCount: 3_100,
        followingCount: 164,
      },
      [
        makePost("cityplot-4", "cityplot-4", "Leave a corner wild and the bees will handle the rest.", 154, 15, d(4)),
        makePost("cityplot-3", "cityplot-3", "Greenhouse shift. The tomatoes are getting ideas.", 118, 7, d(7)),
        makePost("cityplot-2", "cityplot-2", "First proper harvest. Still warm from the vine.", 263, 24, d(12)),
        makePost("cityplot-1", "cityplot-1", "Spring beds are in. Basil, beans, chard, and one mystery squash.", 205, 18, d(17)),
      ],
    ),
    u_ines: profileFor(
      INES,
      {
        bio: "Glaze notes & quiet pots.\nLisbon → everywhere.",
        postCount: 0,
        followerCount: 1_840,
        followingCount: 297,
        isFollowing: false,
        isFollowedBy: false,
        isPrivate: true,
      },
      [],
    ),
    u_markus: profileFor(
      MARKUS,
      {
        bio: "Trail maps and slow mornings.",
        postCount: 0,
        followerCount: 642,
        followingCount: 380,
        isFollowing: false,
        isFollowedBy: false,
      },
      [],
    ),
    u_bookfair: profileFor(
      BOOKFAIR,
      {
        bio: "Independent books & printed matter. Spring fair applications are open.",
        postCount: 0,
        followerCount: 4_120,
        followingCount: 88,
        isFollowing: false,
        isFollowedBy: false,
      },
      [],
    ),
    u_lena: profileFor(
      LENA,
      {
        bio: "Illustrator. Mostly ink and late-night trains.",
        postCount: 0,
        followerCount: 1_208,
        followingCount: 522,
        isFollowing: false,
        isFollowedBy: false,
        isPrivate: true,
      },
      [],
    ),
    u_ben: profileFor(
      BEN,
      {
        bio: "Recipe tester. One pot, one pan, one camera.",
        postCount: 0,
        followerCount: 2_310,
        followingCount: 604,
        isFollowing: false,
        isFollowedBy: false,
      },
      [],
    ),
    u_rosa: profileFor(
      ROSA,
      {
        bio: "Textiles & natural dye. Slow colour.",
        postCount: 0,
        followerCount: 980,
        followingCount: 341,
        isFollowing: false,
        isFollowedBy: false,
        isPrivate: true,
      },
      [],
    ),
  };

  const threads: DemoThreadRecord[] = [
    {
      id: "t_mara",
      users: [MARA],
      isGroup: false,
      isPending: false,
      unreadCount: 1,
      updatedAt: m(22),
      messages: [
        baseMessage("t_mara", "m1", ME, h(3), { kind: "text", text: "How did the new glaze test come out?" }),
        baseMessage("t_mara", "m2", MARA, m(176), { kind: "text", text: "Better than I hoped. That blue is finally behaving." }),
        baseMessage("t_mara", "m3", MARA, m(170), { kind: "image", imageUrl: postUrl("mara-4"), imageWidth: 512, imageHeight: 512 }),
        baseMessage("t_mara", "m4", ME, m(150), { kind: "text", text: "Oh that's the one. The speckles are perfect." }),
        baseMessage("t_mara", "m5", MARA, m(42), { kind: "text", text: "Right? I'm setting aside one of the mugs for you." }),
        baseMessage("t_mara", "m6", ME, m(38), { kind: "text", text: "You're dangerous. Thank you." }),
        baseMessage("t_mara", "m7", MARA, m(22), { kind: "text", text: "Come by Thursday? I'll make coffee." }),
      ],
    },
    {
      id: "t_studio",
      title: "Sunday studio club",
      users: [MARA, NORA, THEO],
      isGroup: true,
      isPending: false,
      unreadCount: 1,
      updatedAt: m(70),
      messages: [
        baseMessage("t_studio", "g1", NORA, h(2), { kind: "text", text: "Who's bringing snacks tomorrow?" }),
        baseMessage("t_studio", "g2", MARA, m(110), { kind: "text", text: "I have leftover focaccia." }),
        baseMessage("t_studio", "g3", ME, m(95), { kind: "text", text: "I'll bring oranges." }),
        baseMessage("t_studio", "g4", THEO, m(70), { kind: "text", text: "Room for one more book swap?" }),
      ],
    },
    {
      id: "t_olive",
      users: [OLIVE],
      isGroup: false,
      isPending: false,
      unreadCount: 2,
      updatedAt: h(3),
      messages: [
        baseMessage("t_olive", "o1", OLIVE, h(4), { kind: "text", text: "Good morning! Cardamom buns are coming out of the oven at ten." }),
        baseMessage("t_olive", "o2", ME, h(3), { kind: "text", text: "Two, please. I'll come by before the rush." }),
        baseMessage("t_olive", "o3", OLIVE, m(170), { kind: "text", text: "Saved you a lemon tart too." }),
        baseMessage("t_olive", "o4", OLIVE, m(169), { kind: "image", imageUrl: postUrl("olive-4"), imageWidth: 512, imageHeight: 512 }),
      ],
    },
    {
      id: "t_theo",
      users: [THEO],
      isGroup: false,
      isPending: false,
      unreadCount: 1,
      updatedAt: m(55),
      messages: [
        baseMessage("t_theo", "b1", ME, h(23), { kind: "text", text: "Did you get to the essay collection yet?" }),
        baseMessage("t_theo", "b2", THEO, h(22), { kind: "text", text: "Finished it last night. The middle one wrecked me a little." }),
        baseMessage("t_theo", "b3", ME, h(21), { kind: "text", text: "The one about the map? I knew it would." }),
        baseMessage("t_theo", "b4", THEO, h(20), { kind: "text", text: "Bring it back whenever. Or don't — I've already recommended it twice." }),
        baseMessage("t_theo", "b5", THEO, m(55), {
          kind: "post",
          text: "Staff picks are up. Come argue with me about the top shelf.",
          sharedPost: {
            imageUrl: postUrl("theo-4"),
            title: "Shared a post",
            subtitle: "April staff picks are up. I will not be taking questions about my top shelf.",
            username: "theo.reads",
          },
        }),
      ],
    },
    {
      id: "t_june",
      users: [JUNE],
      isGroup: false,
      isPending: false,
      unreadCount: 0,
      updatedAt: d(1),
      messages: [
        baseMessage("t_june", "j1", JUNE, d(2) - 3_600_000, {
          kind: "image",
          text: "Last light, Point Reyes. Worth the windburn.",
          imageUrl: postUrl("june-1"),
          imageWidth: 512,
          imageHeight: 512,
        }),
        baseMessage("t_june", "j2", ME, d(2), { kind: "text", text: "This is unreal. Print it?" }),
        baseMessage("t_june", "j3", JUNE, d(1) - 3_600_000, { kind: "text", text: "Already in the darkroom queue. I'll save you a small one." }),
        baseMessage("t_june", "j4", ME, d(1), { kind: "text", text: "Deal." }),
      ],
    },
    {
      id: "t_nora",
      users: [NORA],
      isGroup: false,
      isPending: false,
      unreadCount: 0,
      updatedAt: d(2),
      messages: [
        baseMessage("t_nora", "n1", NORA, d(3) - 7_200_000, { kind: "text", text: "The zine is back from the printer and it's so loud. In the best way." }),
        baseMessage("t_nora", "n2", NORA, d(3) - 7_100_000, { kind: "image", imageUrl: postUrl("nora-3"), imageWidth: 512, imageHeight: 512 }),
        baseMessage("t_nora", "n3", ME, d(3), { kind: "text", text: "The pink and green spread! It's perfect." }),
        baseMessage("t_nora", "n4", NORA, d(2) - 3_600_000, { kind: "text", text: "First Friday at the studio? I'll put one aside." }),
        baseMessage("t_nora", "n5", ME, d(2), { kind: "text", text: "Wouldn't miss it." }),
      ],
    },
    {
      id: "t_cityplot",
      users: [CITYPLOT],
      isGroup: false,
      isPending: false,
      unreadCount: 0,
      updatedAt: d(4),
      messages: [
        baseMessage("t_cityplot", "c1", CITYPLOT, d(5) - 3_600_000, { kind: "text", text: "We have more tomatoes than we know what to do with. Stop by Saturday for the share." }),
        baseMessage("t_cityplot", "c2", ME, d(5), { kind: "text", text: "I can take a box and help weed." }),
        baseMessage("t_cityplot", "c3", CITYPLOT, d(4), { kind: "text", text: "You're a lifesaver. Bring gloves." }),
      ],
    },
  ];

  const pendingThreads: DemoThreadRecord[] = [
    {
      id: "t_req_ines",
      users: [INES],
      isGroup: false,
      isPending: true,
      unreadCount: 2,
      updatedAt: m(140),
      messages: [
        baseMessage("t_req_ines", "r1", INES, m(145), {
          kind: "text",
          text: "Hi Mina! Mara passed along your question about the blue glaze. I've been testing a similar recipe — happy to send my notes.",
        }),
        baseMessage("t_req_ines", "r2", INES, m(144), {
          kind: "image",
          text: "These are the test tiles from last week.",
          imageUrl: postUrl("ines-glaze"),
          imageWidth: 512,
          imageHeight: 512,
        }),
        baseMessage("t_req_ines", "r3", INES, m(140), {
          kind: "text",
          text: "No pressure to reply — I know requests are a quiet place.",
        }),
      ],
    },
    {
      id: "t_req_markus",
      users: [MARKUS],
      isGroup: false,
      isPending: true,
      unreadCount: 2,
      updatedAt: h(6),
      messages: [
        baseMessage("t_req_markus", "r4", MARKUS, h(6), {
          kind: "text",
          text: "Hey Mina — June mentioned you were looking for a print from her coast series. I ended up with two from the same roll and only need one.",
        }),
        baseMessage("t_req_markus", "r5", MARKUS, h(6) + 30_000, {
          kind: "image",
          imageUrl: postUrl("markus-print"),
          imageWidth: 512,
          imageHeight: 512,
        }),
      ],
    },
    {
      id: "t_req_bookfair",
      users: [BOOKFAIR],
      isGroup: false,
      isPending: true,
      unreadCount: 1,
      updatedAt: d(1),
      messages: [
        baseMessage("t_req_bookfair", "r6", BOOKFAIR, d(1), {
          kind: "text",
          text: "Hello! Your table application for the Spring Printed Matter Fair was received. We'll confirm details here once the jury meets.",
        }),
      ],
    },
  ];

  return {
    version: DEMO_STATE_VERSION,
    me: ME,
    following: [MARA, THEO, JUNE, OLIVE, NORA, CITYPLOT],
    profiles,
    threads,
    pendingThreads,
    followRequests: [
      { user: LENA, requestedAt: h(5) },
      { user: BEN, requestedAt: h(19) },
      { user: ROSA, requestedAt: d(2) },
    ],
  };
}

export function summaryFromRecord(record: DemoThreadRecord): ThreadSummary {
  const last = record.messages[record.messages.length - 1];
  const lead = record.users[0];
  const title = record.isGroup
    ? record.title || record.users.map((u) => u.fullName || u.username).join(", ")
    : lead?.fullName || lead?.username || "Unknown";
  let previewText = "";
  if (last) {
    switch (last.kind) {
      case "text":
        previewText = last.text || "";
        break;
      case "image":
        previewText = last.text ? `Photo · ${last.text}` : "Photo";
        break;
      case "post":
        previewText = "Shared a post";
        break;
      case "reel":
        previewText = "Shared a reel";
        break;
      case "story":
        previewText = "Shared a story";
        break;
      case "like":
        previewText = "Liked a message";
        break;
      case "voice":
        previewText = "Voice message";
        break;
      case "profile":
        previewText = "Shared a profile";
        break;
      default:
        previewText = last.text || "Message";
    }
  }
  return {
    id: record.id,
    title,
    subtitle: record.isGroup ? `${record.users.length + 1} people` : lead?.username ? `@${lead.username}` : undefined,
    users: record.users,
    isGroup: record.isGroup,
    isPending: record.isPending,
    unreadCount: record.unreadCount,
    lastMessage: last
      ? {
          text: previewText,
          kind: last.kind,
          timestamp: last.timestamp,
          isMine: last.isMine,
          senderName: record.isGroup ? last.senderName : undefined,
        }
      : undefined,
    updatedAt: record.updatedAt,
    avatarUrls: record.users.slice(0, 3).map((u) => u.avatarUrl),
  };
}
