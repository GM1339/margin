import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), ".data");
const SECRET_FILE = path.join(DATA_DIR, "secret.key");
const COOKIE_NAME = "margin_session";
const COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const ENC_SALT = "margin-local-state-v1";

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}

let cachedSecret: string | null = null;

export function getSecret(): string {
  if (cachedSecret) return cachedSecret;
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 16) {
    cachedSecret = process.env.APP_SECRET;
    return cachedSecret;
  }
  ensureDataDir();
  try {
    const existing = fs.readFileSync(SECRET_FILE, "utf8").trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return cachedSecret;
    }
  } catch {
    // First run: make a new key below.
  }
  const fresh = crypto.randomBytes(48).toString("base64url");
  fs.writeFileSync(SECRET_FILE, fresh, { mode: 0o600 });
  cachedSecret = fresh;
  return cachedSecret;
}

function stateKey(): Buffer {
  return crypto.scryptSync(getSecret(), ENC_SALT, 32);
}

/** Encrypt JSON at rest (tokens and cookies never sit in plaintext on disk). */
export function encryptJson(value: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", stateKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptJson<T>(payload: string): T {
  const [version, ivB64, tagB64, dataB64] = payload.split(".");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) {
    throw new Error("Unsupported encrypted payload.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", stateKey(), Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as T;
}

function sign(value: string): string {
  return crypto.createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function readSessionCookie(req: Request): { mode: "demo" | "live" } | null {
  const raw = req.cookies?.[COOKIE_NAME];
  if (typeof raw !== "string") return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;
  if (!safeEqual(signature, sign(payload))) return null;
  const [expRaw, mode, nonce] = payload.split(":");
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now() || !nonce) return null;
  if (mode !== "demo" && mode !== "live") return null;
  return { mode };
}

export function setSessionCookie(req: Request, res: Response, mode: "demo" | "live"): void {
  const exp = Date.now() + COOKIE_MAX_AGE_MS;
  const nonce = crypto.randomBytes(12).toString("base64url");
  const payload = `${exp}:${mode}:${nonce}`;
  const token = `${payload}.${sign(payload)}`;
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    maxAge: COOKIE_MAX_AGE_MS,
    path: "/",
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    path: "/",
  });
}

/** Reject state-changing requests that come from another site. */
export function requireSameOrigin(req: Request, res: Response, next: () => void): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const origin = req.get("origin");
  if (!origin) {
    next();
    return;
  }
  try {
    // Browsers label same-origin fetches; this also holds behind TLS-terminating preview proxies
    // that rewrite the Host header before forwarding.
    if ((req.get("sec-fetch-site") || "").toLowerCase() === "same-origin") {
      next();
      return;
    }
    const originUrl = new URL(origin);
    const originNames = new Set([originUrl.host.toLowerCase(), originUrl.hostname.toLowerCase()]);
    const requestNames = [req.get("x-forwarded-host"), req.get("host")]
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => value.split(","))
      .flatMap((value) => {
        const host = value.trim().toLowerCase();
        if (!host) return [];
        return [host, host.replace(/:\d+$/, "")];
      });
    if (!requestNames.some((name) => originNames.has(name))) {
      res.status(403).json({ error: "Request blocked: origin does not match this app." });
      return;
    }
  } catch {
    res.status(403).json({ error: "Request blocked: invalid origin." });
    return;
  }
  next();
}

export function ensurePrivateFile(filePath: string, contents: string): void {
  ensureDataDir();
  fs.writeFileSync(filePath, contents, { mode: 0o600 });
}
