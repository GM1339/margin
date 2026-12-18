import {
  Ban,
  Bell,
  BellRing,
  Check,
  Download,
  LogOut,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import { useApp } from "../app-context";
import { Avatar } from "../components/Avatar";
import { cx } from "../lib/format";

export function SettingsPage() {
  const {
    session,
    logout,
    notifyPermission,
    enableNotifications,
    sendTestNotification,
    installAvailable,
    installApp,
    isStandalone,
  } = useApp();
  const { mode, user } = session;
  const name = user.fullName || user.username;

  return (
    <div className="page-scroll">
      <div className="page-inner settings-inner">
        <header className="page-header">
          <div>
            <p className="page-kicker">The small print</p>
            <h1>Settings</h1>
            <p className="page-lede">
              Your account, alerts, and the app on your home screen. Everything Margin does — and what it leaves out.
            </p>
          </div>
        </header>

        <div className="settings-sheet">
          <section className="settings-row">
            <div className="settings-label">
              <h2>Account</h2>
              <p>Who is connected right now.</p>
            </div>
            <div className="settings-content">
              <div className="settings-account">
                <Avatar src={user.avatarUrl} name={name} size={56} />
                <div>
                  <strong>{name}</strong>
                  <span>@{user.username}</span>
                </div>
                <span className={cx("mode-chip mode-chip-large", mode === "demo" ? "mode-chip-demo" : "mode-chip-live")}>
                  {mode === "demo" ? "Demo data" : "Live Instagram"}
                </span>
              </div>
              <p className="settings-copy">
                {mode === "demo"
                  ? "You are exploring Margin with sample conversations, requests, and profiles. Nothing here touches a real Instagram account."
                  : "Margin is connected to your Instagram account with a saved session. Requests you make here happen on your real account."}
              </p>
            </div>
          </section>

          <section className="settings-row">
            <div className="settings-label">
              <h2>Session</h2>
              <p>How your sign-in is kept.</p>
            </div>
            <div className="settings-content">
              {mode === "live" ? (
                <div className="settings-status-line">
                  <ShieldCheck size={19} className="status-good" />
                  <p>
                    Your Instagram session is encrypted on this server, and your password is never stored. Signing out
                    deletes the saved session from this app.
                  </p>
                </div>
              ) : (
                <div className="settings-status-line">
                  <ShieldCheck size={19} className="status-good" />
                  <p>
                    Demo replies and request decisions are saved on this server so they survive a refresh. Sign out and
                    start the demo again to reset everything.
                  </p>
                </div>
              )}
              <button type="button" className="btn btn-outline settings-signout" onClick={() => void logout()}>
                <LogOut size={18} />
                {mode === "live" ? "Sign out of Instagram" : "Sign out of the demo"}
              </button>
            </div>
          </section>

          <section className="settings-row">
            <div className="settings-label">
              <h2>Home screen app</h2>
              <p>Install Margin like a regular app.</p>
            </div>
            <div className="settings-content">
              {isStandalone ? (
                <div className="settings-status-line">
                  <span className="status-pill">
                    <Check size={15} />
                    Installed on this device
                  </span>
                  <p>Margin is running in its own app window. It opens straight to your messages.</p>
                </div>
              ) : installAvailable ? (
                <>
                  <p className="settings-copy">
                    Install Margin to give it its own icon and window. It opens without browser tabs or an address bar.
                  </p>
                  <button type="button" className="btn btn-primary" onClick={() => void installApp()}>
                    <Download size={18} />
                    Install Margin
                  </button>
                </>
              ) : (
                <div className="settings-status-line">
                  <Smartphone size={19} className="status-neutral" />
                  <p>
                    Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.
                    In some browsers this option appears only after you have used Margin for a moment.
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="settings-row">
            <div className="settings-label">
              <h2>New-message alerts</h2>
              <p>A quiet tap on the shoulder, not a siren.</p>
            </div>
            <div className="settings-content">
              <p className="settings-copy">
                Margin checks for new unread messages while it is open. If the tab is in the background and a new
                message arrives, your browser can show an alert. Alerts are not sent when Margin is fully closed.
              </p>
              {notifyPermission === "unsupported" ? (
                <div className="settings-status-line">
                  <Bell size={19} className="status-neutral" />
                  <p>This browser does not support notifications.</p>
                </div>
              ) : notifyPermission === "granted" ? (
                <div className="settings-alert-actions">
                  <span className="status-pill status-pill-green">
                    <BellRing size={15} />
                    Alerts are on for this browser
                  </span>
                  <button type="button" className="btn btn-outline btn-small" onClick={() => void sendTestNotification()}>
                    Send a test alert
                  </button>
                </div>
              ) : notifyPermission === "denied" ? (
                <div className="settings-status-line">
                  <Bell size={19} className="status-warn" />
                  <p>
                    Alerts are blocked in this browser. Allow notifications for this site in your browser's site
                    settings, then reload Margin.
                  </p>
                </div>
              ) : (
                <button type="button" className="btn btn-outline" onClick={() => void enableNotifications()}>
                  <Bell size={18} />
                  Turn on alerts
                </button>
              )}
            </div>
          </section>

          <section className="settings-row">
            <div className="settings-label">
              <h2>What Margin leaves out</h2>
              <p>By design, not by accident.</p>
            </div>
            <div className="settings-content">
              <ul className="settings-never">
                <li>
                  <Ban size={17} />
                  <span>No home feed, Explore page, or suggested posts.</span>
                </li>
                <li>
                  <Ban size={17} />
                  <span>No Reels player, Stories tray, or short-video scrolling.</span>
                </li>
                <li>
                  <Ban size={17} />
                  <span>No ads, suggested accounts, or follower recommendations.</span>
                </li>
                <li>
                  <Check size={17} className="status-good" />
                  <span>
                    Only your inbox, requests, the accounts you follow, their profiles, and their regular posts.
                  </span>
                </li>
              </ul>
            </div>
          </section>
        </div>

        <aside className="settings-warning">
          <TriangleAlert size={21} />
          <div>
            <strong>Good to know</strong>
            <p>
              Live connections use Instagram's private API, which Meta does not officially support. Instagram can ask
              for extra verification, rate-limit requests, or change access at any time. If this app is reachable by
              other people, anyone using this browser while you are signed in can read your messages — sign out when
              you step away from a shared device.
            </p>
          </div>
        </aside>

        <p className="settings-footer">Margin 1.0 · A small, finite place for messages.</p>
      </div>
    </div>
  );
}
