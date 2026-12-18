import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useMatch } from "react-router-dom";
import { Download, LogOut, MessageCircle, Settings, UserPlus, Users, X } from "lucide-react";
import type { BadgeSummary, LoginResponse, SessionResponse } from "../shared/types";
import { AppContext, useApp, type AppContextValue, type AuthedSession, type ToastTone } from "./app-context";
import { api, errorMessage } from "./lib/api";
import { cx } from "./lib/format";
import { Brand, BrandMark } from "./components/Brand";
import { Avatar } from "./components/Avatar";
import { LoginPage } from "./pages/LoginPage";
import { InboxPage } from "./pages/InboxPage";
import { RequestsPage } from "./pages/RequestsPage";
import { PeoplePage } from "./pages/PeoplePage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

const EMPTY_BADGES: BadgeSummary = { messages: 0, followRequests: 0, unreadMessages: 0 };
const BADGE_POLL_MS = 25_000;
const DEFAULT_TITLE = "Margin — Your people, not the feed";

export default function App() {
  const [session, setSession] = useState<AuthedSession | null>(null);
  const [bootState, setBootState] = useState<"loading" | "ready" | "error">("loading");
  const [bootError, setBootError] = useState("");
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  const boot = useCallback(async () => {
    setBootState("loading");
    setBootError("");
    try {
      const result = await api<SessionResponse>("/auth/session");
      if (result.connected && result.mode && result.user) {
        setSession({ mode: result.mode, user: result.user });
      } else {
        setSession(null);
      }
      setBootState("ready");
    } catch (error) {
      setBootError(errorMessage(error));
      setBootState("error");
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    const onExpired = () => {
      setLoginNotice("Instagram ended this session. Sign in again.");
      setSession(null);
      setBootState("ready");
    };
    window.addEventListener("margin:session-expired", onExpired);
    return () => window.removeEventListener("margin:session-expired", onExpired);
  }, []);

  const handleConnected = useCallback((result: Extract<LoginResponse, { status: "connected" }>) => {
    setLoginNotice(null);
    setSession({ mode: result.mode, user: result.user });
    setBootState("ready");
  }, []);

  if (bootState === "loading") {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <Brand tone="light" />
          <div className="boot-spinner" aria-hidden="true" />
          <p>Opening your quiet corner…</p>
        </div>
      </div>
    );
  }

  if (bootState === "error") {
    return (
      <div className="boot-screen">
        <div className="boot-card boot-error">
          <Brand tone="light" />
          <h1>Margin could not start.</h1>
          <p>{bootError}</p>
          <button className="btn btn-primary" onClick={() => void boot()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return <LoginPage onConnected={handleConnected} notice={loginNotice} />;
  }

  return (
    <AppProvider session={session} onSignedOut={() => setSession(null)}>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AppProvider>
  );
}

/* ------------------------------------------------------------------ */
/* App-wide state: badges, toasts, alerts, install prompt              */
/* ------------------------------------------------------------------ */

function AppProvider({
  session,
  onSignedOut,
  children,
}: {
  session: AuthedSession;
  onSignedOut: () => void;
  children: React.ReactNode;
}) {
  const [badges, setBadges] = useState<BadgeSummary>(EMPTY_BADGES);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const previousUnread = useRef<number | null>(null);
  const [notifyPermission, setNotifyPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const showToast = useCallback((message: string, tone: ToastTone = "info") => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const displayNotification = useCallback(async (title: string, body: string) => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, {
          body,
          icon: "/icons/icon-192.png",
          tag: "margin-new-message",
          data: { url: "/inbox" },
        });
        return;
      }
      const notification = new Notification(title, { body, icon: "/icons/icon-192.png", tag: "margin-new-message" });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // Notifications are a best-effort extra; never break the inbox for them.
    }
  }, []);

  const refreshBadges = useCallback(async () => {
    try {
      const next = await api<BadgeSummary>("/badges");
      setBadges(next);
      const total = next.unreadMessages;
      if (previousUnread.current !== null && total > previousUnread.current) {
        const diff = total - previousUnread.current;
        if (document.visibilityState === "visible") {
          showToast(`${diff} new unread message${diff === 1 ? "" : "s"}`);
        } else {
          void displayNotification(
            "New message on Instagram",
            `${diff} new unread message${diff === 1 ? "" : "s"}. Open Margin to read ${diff === 1 ? "it" : "them"}.`,
          );
        }
      }
      previousUnread.current = total;
      const badgeCount = total + next.messages + next.followRequests;
      const nav = navigator as Navigator & {
        setAppBadge?: (count?: number) => Promise<void>;
        clearAppBadge?: () => Promise<void>;
      };
      if (badgeCount > 0 && typeof nav.setAppBadge === "function") {
        void nav.setAppBadge(badgeCount).catch(() => undefined);
      } else if (typeof nav.clearAppBadge === "function") {
        void nav.clearAppBadge().catch(() => undefined);
      }
    } catch {
      // Polling failures stay quiet; pages show their own connection errors.
    }
  }, [displayNotification, showToast]);

  // Reset and load badges when the signed-in account changes.
  useEffect(() => {
    previousUnread.current = null;
    setBadges(EMPTY_BADGES);
    void refreshBadges();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshBadges();
    }, BADGE_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshBadges();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session.mode, session.user.pk, refreshBadges]);

  useEffect(() => {
    document.title = badges.unreadMessages > 0 ? `(${badges.unreadMessages}) Margin` : DEFAULT_TITLE;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [badges.unreadMessages]);

  const enableNotifications = useCallback(async () => {
    if (typeof Notification === "undefined") {
      showToast("This browser does not support notifications.", "error");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotifyPermission(permission);
      if (permission === "granted") {
        showToast("Alerts are on for this browser.");
      } else if (permission === "denied") {
        showToast("Alerts are blocked in this browser's site settings.", "error");
      }
    } catch {
      showToast("Could not ask for notification permission.", "error");
    }
  }, [showToast]);

  const sendTestNotification = useCallback(async () => {
    if (notifyPermission !== "granted") {
      await enableNotifications();
      return;
    }
    await displayNotification("Margin alerts are working", "You will see a note here when new unread messages arrive while Margin is open.");
    showToast("Test alert sent.");
  }, [displayNotification, enableNotifications, notifyPermission, showToast]);

  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const sync = () =>
      setIsStandalone(media.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      showToast("Margin is installed.");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [showToast]);

  const installApp = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") setInstallPrompt(null);
  }, [installPrompt]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
      previousUnread.current = null;
      setBadges(EMPTY_BADGES);
      document.title = DEFAULT_TITLE;
      onSignedOut();
    } catch (error) {
      showToast(errorMessage(error), "error");
    }
  }, [onSignedOut, showToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      session,
      badges,
      refreshBadges,
      logout,
      showToast,
      notifyPermission,
      enableNotifications,
      sendTestNotification,
      installAvailable: Boolean(installPrompt) && !isStandalone,
      installApp,
      isStandalone,
    }),
    [
      session,
      badges,
      refreshBadges,
      logout,
      showToast,
      notifyPermission,
      enableNotifications,
      sendTestNotification,
      installPrompt,
      installApp,
      isStandalone,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toast ? (
          <div key={toast.id} className={cx("toast", toast.tone === "error" && "toast-error")} role="status">
            <span>{toast.message}</span>
            <button className="toast-close" onClick={() => setToast(null)} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        ) : null}
      </div>
    </AppContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Signed-in shell                                                     */
/* ------------------------------------------------------------------ */

function badgeLabel(count: number): string {
  return count > 99 ? "99+" : String(count);
}

function AppShell() {
  const { session, badges, refreshBadges, installAvailable, installApp, logout } = useApp();
  const inboxChat = useMatch("/inbox/:threadId");
  const requestChat = useMatch("/requests/:threadId");
  const inChat = Boolean(inboxChat || requestChat);
  const location = useLocation();
  const requestTotal = badges.messages + badges.followRequests;

  useEffect(() => {
    // Make sure a route change shows the newest counts right away.
    const id = window.setTimeout(() => void refreshBadges(), 150);
    return () => window.clearTimeout(id);
  }, [location.pathname, refreshBadges]);

  return (
    <div className={cx("app-shell", inChat && "hide-tabbar")}>
      <aside className="nav-rail" aria-label="Main navigation">
        <div className="nav-brand">
          <Brand tone="dark" />
          <p className="nav-tagline">Nothing but people.</p>
        </div>
        <div className="airmail-rule" aria-hidden="true" />
        <nav className="nav-links">
          <NavRailLink to="/inbox" label="Messages" icon={<MessageCircle size={20} strokeWidth={1.9} />} badge={badges.unreadMessages} />
          <NavRailLink to="/requests" label="Requests" icon={<UserPlus size={20} strokeWidth={1.9} />} badge={requestTotal} />
          <NavRailLink to="/people" label="People" icon={<Users size={20} strokeWidth={1.9} />} />
          <NavRailLink to="/settings" label="Settings" icon={<Settings size={20} strokeWidth={1.9} />} />
        </nav>

        <div className="nav-bottom">
          {installAvailable ? (
            <button className="nav-install" onClick={() => void installApp()}>
              <Download size={17} />
              <span>Install app</span>
            </button>
          ) : null}
          <div className="nav-mode-row">
            <span className={cx("mode-dot", session.mode === "demo" ? "mode-dot-demo" : "mode-dot-live")} />
            <span>{session.mode === "demo" ? "Demo data" : "Live Instagram"}</span>
          </div>
          <div className="nav-account">
            <Avatar src={session.user.avatarUrl} name={session.user.fullName || session.user.username} size={38} />
            <div className="nav-account-text">
              <strong>{session.user.fullName || session.user.username}</strong>
              <span>@{session.user.username}</span>
            </div>
            <button className="nav-logout" onClick={() => void logout()} aria-label="Sign out" title="Sign out">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      <header className="mobile-topbar">
        <NavLink to="/inbox" className="mobile-brand" aria-label="Margin home">
          <BrandMark size={30} tone="dark" />
          <span>Margin</span>
        </NavLink>
        <span className={cx("mode-chip", session.mode === "demo" ? "mode-chip-demo" : "mode-chip-live")}>
          {session.mode === "demo" ? "Demo" : "Live"}
        </span>
      </header>

      <main className="app-main">
        <Routes>
          <Route path="/" element={<Navigate to="/inbox" replace />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/inbox/:threadId" element={<InboxPage />} />
          <Route path="/requests" element={<RequestsPage />} />
          <Route path="/requests/:threadId" element={<RequestsPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:pk" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/inbox" replace />} />
        </Routes>
      </main>

      <nav className="mobile-tabbar" aria-label="Main navigation">
        <MobileTab to="/inbox" label="Messages" icon={<MessageCircle size={22} strokeWidth={1.9} />} badge={badges.unreadMessages} />
        <MobileTab to="/requests" label="Requests" icon={<UserPlus size={22} strokeWidth={1.9} />} badge={requestTotal} />
        <MobileTab to="/people" label="People" icon={<Users size={22} strokeWidth={1.9} />} />
        <MobileTab to="/settings" label="Settings" icon={<Settings size={22} strokeWidth={1.9} />} />
      </nav>
    </div>
  );
}

function NavRailLink({
  to,
  label,
  icon,
  badge = 0,
}: {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}) {
  return (
    <NavLink to={to} className={({ isActive }) => cx("nav-link", isActive && "is-active")}>
      <span className="nav-link-icon">{icon}</span>
      <span className="nav-link-label">{label}</span>
      {badge > 0 ? <span className="nav-badge">{badgeLabel(badge)}</span> : null}
    </NavLink>
  );
}

function MobileTab({
  to,
  label,
  icon,
  badge = 0,
}: {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}) {
  return (
    <NavLink to={to} className={({ isActive }) => cx("mobile-tab", isActive && "is-active")}>
      <span className="mobile-tab-icon">
        {icon}
        {badge > 0 ? <span className="mobile-tab-badge">{badgeLabel(badge)}</span> : null}
      </span>
      <span className="mobile-tab-label">{label}</span>
    </NavLink>
  );
}
