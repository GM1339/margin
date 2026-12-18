import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { Readable } from "node:stream";
import type { AddressInfo } from "node:net";
import type { SourceMode } from "../shared/types";
import {
  clearSessionCookie,
  readSessionCookie,
  requireSameOrigin,
  setSessionCookie,
} from "./auth";
import { AppError, str, type InstagramSource } from "./core";
import { loadDemoSource, resetDemoSource } from "./instagram-demo";
import {
  beginLiveLogin,
  clearLiveSource,
  completeLiveChallenge,
  loadLiveSource,
} from "./instagram-live";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const isProduction = process.env.NODE_ENV === "production";
const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function wrap(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function getSession(req: Request): { mode: SourceMode } | null {
  return readSessionCookie(req);
}

async function resolveSource(req: Request, res: Response): Promise<InstagramSource> {
  const session = getSession(req);
  if (!session) throw new AppError("Sign in to continue.", 401, "AUTH_REQUIRED");
  if (session.mode === "demo") return loadDemoSource();
  try {
    return await loadLiveSource();
  } catch (error) {
    if (error instanceof AppError && error.code === "SESSION_EXPIRED") {
      clearSessionCookie(req, res);
    }
    throw error;
  }
}

const authAttempts = new Map<string, number[]>();
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 20;

function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (authAttempts.get(key) || []).filter((t) => now - t < AUTH_WINDOW_MS);
  if (recent.length >= AUTH_MAX_ATTEMPTS) {
    res.status(429).json({ error: "Too many sign-in attempts. Wait 10 minutes and try again.", code: "RATE_LIMITED" });
    return;
  }
  recent.push(now);
  authAttempts.set(key, recent);
  if (authAttempts.size > 500) {
    for (const [k, hits] of authAttempts) {
      if (!hits.some((t) => now - t < AUTH_WINDOW_MS)) authAttempts.delete(k);
    }
  }
  next();
}

/* ------------------------------- API ------------------------------- */

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(cookieParser());
app.use(express.json({ limit: "12mb" }));
app.use("/api", requireSameOrigin);
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

const api = express.Router();

api.get("/health", (_req, res) => {
  res.json({ ok: true });
});

api.get(
  "/auth/session",
  wrap(async (req, res) => {
    const session = getSession(req);
    if (!session) {
      res.json({ connected: false });
      return;
    }
    try {
      const source = session.mode === "demo" ? loadDemoSource() : await loadLiveSource();
      const user = await source.getMe();
      res.json({ connected: true, mode: session.mode, user });
    } catch (error) {
      if (error instanceof AppError && error.code === "SESSION_EXPIRED") {
        clearSessionCookie(req, res);
        res.json({ connected: false });
        return;
      }
      throw error;
    }
  }),
);

api.post(
  "/auth/demo",
  wrap(async (req, res) => {
    const source = resetDemoSource();
    const user = await source.getMe();
    setSessionCookie(req, res, "demo");
    res.json({ status: "connected", mode: "demo", user });
  }),
);

api.post(
  "/auth/login",
  authRateLimit,
  wrap(async (req, res) => {
    const result = await beginLiveLogin(req.body?.username, req.body?.password);
    if (result.status === "connected") setSessionCookie(req, res, "live");
    res.json(result);
  }),
);

api.post(
  "/auth/challenge",
  authRateLimit,
  wrap(async (req, res) => {
    const result = await completeLiveChallenge(req.body?.challengeId, req.body?.code);
    if (result.status === "connected") setSessionCookie(req, res, "live");
    res.json(result);
  }),
);

api.post(
  "/auth/logout",
  wrap(async (req, res) => {
    const session = getSession(req);
    if (session?.mode === "live") await clearLiveSource();
    clearSessionCookie(req, res);
    res.json({ ok: true });
  }),
);

api.get(
  "/inbox",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.slice(0, 600) : undefined;
    res.json(await source.getInbox({ cursor }));
  }),
);

api.get(
  "/requests",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    res.json(await source.getRequests());
  }),
);

api.get(
  "/badges",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    res.json(await source.getBadges());
  }),
);

api.get(
  "/threads/:id",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    const id = str(req.params.id);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.slice(0, 600) : undefined;
    const markSeen = req.query.seen !== "0";
    res.json(await source.getThread(id, { cursor, markSeen }));
  }),
);

api.post(
  "/threads/:id/messages",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    const id = str(req.params.id);
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const imageDataUrl = typeof req.body?.imageDataUrl === "string" ? req.body.imageDataUrl : "";

    if (!text && !imageDataUrl) {
      throw new AppError("Write a message before sending.", 400, "VALIDATION");
    }
    if (text.length > 1000) {
      throw new AppError("Messages can be up to 1,000 characters.", 400, "VALIDATION");
    }

    let imageBuffer: Buffer | undefined;
    if (imageDataUrl) {
      const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(imageDataUrl);
      if (!match) throw new AppError("Attach a JPEG image.", 400, "VALIDATION");
      imageBuffer = Buffer.from(match[1], "base64");
      if (imageBuffer.length === 0 || imageBuffer.length > 6 * 1024 * 1024) {
        throw new AppError("Images must be smaller than 6 MB.", 400, "VALIDATION");
      }
      if (!(imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8 && imageBuffer[2] === 0xff)) {
        throw new AppError("Attach a valid JPEG image.", 400, "VALIDATION");
      }
    }

    const result = await source.sendMessage(id, {
      text: text || undefined,
      imageBuffer,
      imageDataUrl: imageBuffer && source.mode === "demo" ? imageDataUrl : undefined,
    });
    res.json(result);
  }),
);

for (const action of ["accept", "decline"] as const) {
  api.post(
    `/requests/messages/:id/${action}`,
    wrap(async (req, res) => {
      const source = await resolveSource(req, res);
      await source.respondToMessageRequest(str(req.params.id), action);
      res.json({ ok: true });
    }),
  );

  api.post(
    `/requests/follows/:pk/${action}`,
    wrap(async (req, res) => {
      const source = await resolveSource(req, res);
      await source.respondToFollowRequest(str(req.params.pk), action);
      res.json({ ok: true });
    }),
  );
}

api.get(
  "/following",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.slice(0, 600) : undefined;
    const query = typeof req.query.q === "string" ? req.query.q.slice(0, 60) : undefined;
    res.json(await source.getFollowing({ cursor, query }));
  }),
);

api.get(
  "/profiles/:pk",
  wrap(async (req, res) => {
    const source = await resolveSource(req, res);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.slice(0, 600) : undefined;
    res.json(await source.getProfile(str(req.params.pk), { cursor }));
  }),
);

/* --------------------------- Media proxy --------------------------- */

const MEDIA_HOST_SUFFIXES = [".cdninstagram.com", ".fbcdn.net", ".instagram.com"];

function isAllowedMediaUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return MEDIA_HOST_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
  } catch {
    return false;
  }
}

async function fetchMediaFollowingSafeRedirects(initialUrl: string, range?: string): Promise<globalThis.Response> {
  let url = initialUrl;
  for (let hop = 0; hop < 4; hop += 1) {
    if (!isAllowedMediaUrl(url)) throw new AppError("Media URL is not allowed.", 400, "VALIDATION");
    const upstream = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,video/*,*/*;q=0.8",
        Referer: "https://www.instagram.com/",
        ...(range ? { Range: range } : {}),
      },
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get("location");
      if (!location) throw new AppError("Media redirect had no target.", 502, "NETWORK");
      url = new URL(location, url).toString();
      continue;
    }
    return upstream;
  }
  throw new AppError("Too many media redirects.", 502, "NETWORK");
}

api.get(
  "/media",
  wrap(async (req, res) => {
    // Auth check: the browser sends the session cookie with <img> and <video> requests.
    if (!getSession(req)) throw new AppError("Sign in to continue.", 401, "AUTH_REQUIRED");
    const rawUrl = typeof req.query.u === "string" ? req.query.u : "";
    if (!rawUrl || !isAllowedMediaUrl(rawUrl)) {
      throw new AppError("Media URL is not allowed.", 400, "VALIDATION");
    }
    const range = typeof req.headers.range === "string" ? req.headers.range.slice(0, 100) : undefined;
    let upstream: globalThis.Response;
    try {
      upstream = await fetchMediaFollowingSafeRedirects(rawUrl, range);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("Could not load this media from Instagram.", 502, "NETWORK");
    }
    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status === 404 ? 404 : 502).end();
      return;
    }
    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    res.status(upstream.status);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=1800");
    for (const header of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    if (!upstream.body) {
      res.end();
      return;
    }
    const stream = Readable.fromWeb(upstream.body as any);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  }),
);

api.use((req, res) => {
  res.status(404).json({ error: "API route not found.", code: "NOT_FOUND" });
});

app.use("/api", api);

/* --------------------------- Error handler ------------------------- */

app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  const anyError = error as any;
  if (anyError?.type === "entity.too.large") {
    res.status(413).json({ error: "That file is too large. Use an image under 6 MB.", code: "TOO_LARGE" });
    return;
  }
  if (anyError?.type === "entity.parse.failed") {
    res.status(400).json({ error: "The request body is not valid JSON.", code: "VALIDATION" });
    return;
  }
  console.error("[margin] Unhandled API error:", error);
  res.status(500).json({ error: "Something went wrong in Margin. Try again.", code: "UNKNOWN" });
});

/* ----------------------------- Frontend ---------------------------- */

async function start(): Promise<void> {
  if (!isProduction) {
    // Allow the VM's preview hostname through Vite's dev-server host check (per-process setting).
    if (!process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS) {
      process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS = `${os.hostname()}-${PORT}.agent37.app,.freebuff.site`;
    }
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      root: rootDir,
      server: { middlewareMode: true, hmr: { port: 24678 } },
      appType: "spa",
    });
    app.use(vite.middlewares as unknown as express.RequestHandler);
  } else {
    if (!fs.existsSync(path.join(distDir, "index.html"))) {
      throw new Error("dist/index.html is missing. Run `npm run build` before `npm start`.");
    }
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    const address = server.address() as AddressInfo | null;
    console.log(`[margin] ${isProduction ? "Production" : "Development"} server ready on http://localhost:${address?.port ?? PORT}`);
  });
}

start().catch((error) => {
  console.error("[margin] Failed to start:", error);
  process.exit(1);
});
