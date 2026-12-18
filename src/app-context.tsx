import { createContext, useContext } from "react";
import type { AccountUser, BadgeSummary, SourceMode } from "../shared/types";

export interface AuthedSession {
  mode: SourceMode;
  user: AccountUser;
}

export type ToastTone = "info" | "error";

export interface AppContextValue {
  session: AuthedSession;
  badges: BadgeSummary;
  refreshBadges: () => Promise<void>;
  logout: () => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
  notifyPermission: NotificationPermission | "unsupported";
  enableNotifications: () => Promise<void>;
  sendTestNotification: () => Promise<void>;
  installAvailable: boolean;
  installApp: () => Promise<void>;
  isStandalone: boolean;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside the app shell.");
  return value;
}
