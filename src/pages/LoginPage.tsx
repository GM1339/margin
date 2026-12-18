import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Eye,
  EyeOff,
  Images,
  KeyRound,
  MessageCircle,
  ShieldAlert,
  Sparkles,
  UserPlus,
} from "lucide-react";
import type { LoginResponse } from "../../shared/types";
import { ApiError, api, errorMessage } from "../lib/api";
import { Brand } from "../components/Brand";

type Connected = Extract<LoginResponse, { status: "connected" }>;

interface LoginPageProps {
  onConnected: (result: Connected) => void;
  notice?: string | null;
}

type LoginStep = { kind: "credentials" } | { kind: "challenge"; challengeId: string; message: string };

export function LoginPage({ onConnected, notice }: LoginPageProps) {
  const [step, setStep] = useState<LoginStep>({ kind: "credentials" });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"live" | "demo" | null>(null);

  const finish = (result: Connected) => {
    onConnected(result);
  };

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const cleanUsername = username.trim().replace(/^@/, "");
    if (!cleanUsername) {
      setError("Enter your Instagram username.");
      return;
    }
    if (!password) {
      setError("Enter your Instagram password.");
      return;
    }
    setBusy("live");
    try {
      const result = await api<LoginResponse>("/auth/login", {
        method: "POST",
        body: { username: cleanUsername, password },
      });
      if (result.status === "connected") {
        finish(result);
      } else {
        setStep({ kind: "challenge", challengeId: result.challengeId, message: result.message });
        setCode("");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || step.kind !== "challenge") return;
    setError(null);
    if (!code.trim()) {
      setError("Enter the code Instagram sent you.");
      return;
    }
    setBusy("live");
    try {
      const result = await api<LoginResponse>("/auth/challenge", {
        method: "POST",
        body: { challengeId: step.challengeId, code: code.trim() },
      });
      if (result.status === "connected") {
        onConnected(result);
      } else {
        setStep({ kind: "challenge", challengeId: result.challengeId, message: result.message });
        setCode("");
      }
    } catch (err) {
      if (err instanceof ApiError && (err.code === "CHALLENGE_EXPIRED" || err.code === "TOO_MANY_ATTEMPTS")) {
        setError(err.message);
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const startDemo = async () => {
    if (busy) return;
    setError(null);
    setBusy("demo");
    try {
      const result = await api<LoginResponse>("/auth/demo", { method: "POST" });
      if (result.status === "connected") finish(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const resetStep = () => {
    setStep({ kind: "credentials" });
    setCode("");
    setError(null);
    setPassword("");
  };

  return (
    <div className="login-page">
      <section className="login-poster" aria-label="About Margin">
        <div className="poster-orbit poster-orbit-one" aria-hidden="true" />
        <div className="poster-orbit poster-orbit-two" aria-hidden="true" />

        <header className="poster-top">
          <Brand tone="dark" />
          <span className="poster-tagline">A small app for keeping in touch</span>
        </header>

        <div className="poster-main">
          <p className="poster-kicker">
            <span className="kicker-dot" aria-hidden="true" />
            No feed. No Reels. No noise.
          </p>
          <h1>
            Your people,
            <br />
            <span>not the feed.</span>
          </h1>
          <p className="poster-lede">
            Messages, requests, and the profiles you actually follow — gathered in one calm place.
          </p>
          <ul className="poster-points">
            <li>
              <span className="poster-point-icon">
                <MessageCircle size={19} />
              </span>
              Read and send Instagram messages
            </li>
            <li>
              <span className="poster-point-icon">
                <UserPlus size={19} />
              </span>
              Accept message and follow requests
            </li>
            <li>
              <span className="poster-point-icon">
                <Images size={19} />
              </span>
              Browse posts from people you follow
            </li>
            <li>
              <span className="poster-point-icon">
                <Ban size={19} />
              </span>
              No scrolling feed. No Reels. Ever.
            </li>
          </ul>
        </div>

        <div className="poster-collage" aria-hidden="true">
          <div className="collage-card collage-request">
            <span className="collage-avatar">I</span>
            <div>
              <strong>Inês sent a request</strong>
              <p>“Mara passed along your glaze question…”</p>
            </div>
            <span className="collage-pill">Accept</span>
          </div>
          <div className="collage-card collage-message">
            <span className="collage-avatar collage-avatar-coral">M</span>
            <div>
              <strong>Mara Chen</strong>
              <p>Come by Thursday? I'll make coffee.</p>
            </div>
          </div>
          <div className="collage-stamp">
            <span>No feed</span>
            <strong>Just people</strong>
          </div>
        </div>

        <footer className="poster-foot">
          <span>Encrypted session</span>
          <span className="poster-foot-dot" />
          <span>No timeline requests</span>
          <span className="poster-foot-dot" />
          <span>Yours alone</span>
        </footer>
      </section>

      <section className="login-panel">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <Brand tone="light" compact />
          </div>

          {step.kind === "credentials" ? (
            <>
              <p className="form-eyebrow">Welcome back</p>
              <h2>Sign in with Instagram</h2>
              <p className="form-intro">
                Use your Instagram username and password. Margin connects straight to your account and keeps the
                session on this server.
              </p>

              {notice ? (
                <div className="form-banner form-banner-info" role="status">
                  <KeyRound size={18} />
                  <span>{notice}</span>
                </div>
              ) : null}

              {error ? (
                <div className="form-banner form-banner-error" role="alert">
                  <ShieldAlert size={18} />
                  <span>{error}</span>
                </div>
              ) : null}

              <form className="auth-form" onSubmit={(event) => void submitCredentials(event)} noValidate>
                <label className="field">
                  <span className="field-label">Instagram username</span>
                  <div className="input-shell">
                    <span className="input-prefix">@</span>
                    <input
                      type="text"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      placeholder="your.username"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={40}
                      disabled={busy !== null}
                      aria-label="Instagram username"
                    />
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Password</span>
                  <div className="input-shell">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Your Instagram password"
                      autoComplete="current-password"
                      maxLength={200}
                      disabled={busy !== null}
                      aria-label="Instagram password"
                    />
                    <button
                      type="button"
                      className="input-action"
                      onClick={() => setShowPassword((current) => !current)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </label>

                <button type="submit" className="btn btn-primary btn-large btn-full" disabled={busy !== null}>
                  {busy === "live" ? (
                    <>
                      <span className="btn-spinner" aria-hidden="true" />
                      Connecting to Instagram…
                    </>
                  ) : (
                    <>
                      Connect my account
                      <ArrowRight size={19} />
                    </>
                  )}
                </button>
              </form>

              <div className="auth-divider">
                <span>or look around first</span>
              </div>

              <button
                type="button"
                className="btn btn-outline btn-large btn-full demo-btn"
                onClick={() => void startDemo()}
                disabled={busy !== null}
              >
                {busy === "demo" ? (
                  <>
                    <span className="btn-spinner btn-spinner-dark" aria-hidden="true" />
                    Setting up the demo…
                  </>
                ) : (
                  <>
                    <Sparkles size={19} />
                    Explore the demo
                  </>
                )}
              </button>
              <p className="demo-hint">Sample conversations and profiles. No Instagram account needed.</p>

              <aside className="login-risk-note">
                <ShieldAlert size={20} className="risk-icon" />
                <div>
                  <strong>Use your own judgement before connecting.</strong>
                  <p>
                    Margin uses Instagram's private API because Meta's official tools cannot read a normal inbox,
                    accept follow requests, or list the accounts you follow. Instagram may ask for a security code,
                    temporarily limit sign-in, or change this access at any time.
                  </p>
                </div>
              </aside>
            </>
          ) : (
            <>
              <p className="form-eyebrow">One more step</p>
              <h2>Confirm it's you</h2>
              <p className="form-intro">{step.message}</p>

              {error ? (
                <div className="form-banner form-banner-error" role="alert">
                  <ShieldAlert size={18} />
                  <span>{error}</span>
                </div>
              ) : null}

              <form className="auth-form" onSubmit={(event) => void submitCode(event)} noValidate>
                <label className="field">
                  <span className="field-label">Security code</span>
                  <div className="input-shell input-shell-code">
                    <KeyRound size={18} className="input-leading-icon" />
                    <input
                      type="text"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      placeholder="6-digit code"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      autoFocus
                      maxLength={24}
                      disabled={busy !== null}
                      aria-label="Security code"
                    />
                  </div>
                </label>

                <button type="submit" className="btn btn-primary btn-large btn-full" disabled={busy !== null}>
                  {busy === "live" ? (
                    <>
                      <span className="btn-spinner" aria-hidden="true" />
                      Checking the code…
                    </>
                  ) : (
                    <>
                      Verify and sign in
                      <ArrowRight size={19} />
                    </>
                  )}
                </button>
              </form>

              <button type="button" className="text-link back-link" onClick={resetStep} disabled={busy !== null}>
                <ArrowLeft size={16} />
                Start over with my password
              </button>

              <aside className="login-risk-note">
                <ShieldAlert size={20} className="risk-icon" />
                <div>
                  <strong>Code not arriving?</strong>
                  <p>
                    Open the Instagram app and check for a login alert. If Instagram blocks this sign-in, approve the
                    attempt in the app, wait a little, then try again.
                  </p>
                </div>
              </aside>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
