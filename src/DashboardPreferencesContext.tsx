import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";

export type NotificationCategory =
  | "joins"
  | "leaves"
  | "cash"
  | "bus"
  | "route"
  | "stop"
  | "team"
  | "other";

export type DashboardPreferencesState = {
  compactLists: boolean;
  detailedServerView: boolean;
  notificationsVisible: boolean;
  notificationsCollapsed: boolean;
  notificationCategories: Record<NotificationCategory, boolean>;
};

type DashboardPreferencesContextValue = DashboardPreferencesState & {
  setCompactLists: (value: boolean) => void;
  setDetailedServerView: (value: boolean) => void;
  setNotificationsVisible: (value: boolean) => void;
  setNotificationsCollapsed: (value: boolean) => void;
  setNotificationCategoryEnabled: (
    category: NotificationCategory,
    value: boolean
  ) => void;
};

const DASHBOARD_PREFERENCES_KEY = "netdash-dashboard-preferences";

const defaultState: DashboardPreferencesState = {
  compactLists: false,
  detailedServerView: false,
  notificationsVisible: true,
  notificationsCollapsed: false,
  notificationCategories: {
    joins: true,
    leaves: true,
    cash: true,
    bus: true,
    route: true,
    stop: true,
    team: true,
    other: true,
  },
};

const DashboardPreferencesContext =
  createContext<DashboardPreferencesContextValue | null>(null);

const isCategoryEnabledRecord = (
  value: unknown
): value is Record<NotificationCategory, boolean> => {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.joins === "boolean" &&
    typeof row.leaves === "boolean" &&
    typeof row.cash === "boolean" &&
    typeof row.bus === "boolean" &&
    typeof row.route === "boolean" &&
    typeof row.stop === "boolean" &&
    typeof row.team === "boolean" &&
    typeof row.other === "boolean"
  );
};

const readStoredState = (): DashboardPreferencesState => {
  if (typeof window === "undefined") return defaultState;
  try {
    const raw = window.localStorage.getItem(DASHBOARD_PREFERENCES_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<DashboardPreferencesState>;
    const legacyCompactPlayers =
      typeof (parsed as { compactPlayers?: unknown }).compactPlayers === "boolean"
        ? Boolean((parsed as { compactPlayers?: boolean }).compactPlayers)
        : null;
    const legacyCompactServers =
      typeof (parsed as { compactServers?: unknown }).compactServers === "boolean"
        ? Boolean((parsed as { compactServers?: boolean }).compactServers)
        : null;
    return {
      compactLists:
        typeof parsed.compactLists === "boolean"
          ? parsed.compactLists
          : legacyCompactPlayers ?? false,
      detailedServerView:
        typeof parsed.detailedServerView === "boolean"
          ? parsed.detailedServerView
          : legacyCompactServers !== null
            ? legacyCompactServers
            : defaultState.detailedServerView,
      notificationsVisible:
        typeof parsed.notificationsVisible === "boolean"
          ? parsed.notificationsVisible
          : defaultState.notificationsVisible,
      notificationsCollapsed:
        typeof parsed.notificationsCollapsed === "boolean"
          ? parsed.notificationsCollapsed
          : defaultState.notificationsCollapsed,
      notificationCategories: isCategoryEnabledRecord(
        parsed.notificationCategories
      )
        ? parsed.notificationCategories
        : defaultState.notificationCategories,
    };
  } catch {
    return defaultState;
  }
};

export const DashboardPreferencesProvider: React.FC<PropsWithChildren> = ({
  children,
}) => {
  const [state, setState] = useState<DashboardPreferencesState>(readStoredState);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        DASHBOARD_PREFERENCES_KEY,
        JSON.stringify(state)
      );
    } catch {
      // Ignore storage failures.
    }
  }, [state]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== DASHBOARD_PREFERENCES_KEY) return;
      setState(readStoredState());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const value = useMemo<DashboardPreferencesContextValue>(
    () => ({
      ...state,
      setCompactLists: (compactLists) =>
        setState((current) => ({ ...current, compactLists })),
      setDetailedServerView: (detailedServerView) =>
        setState((current) => ({ ...current, detailedServerView })),
      setNotificationsVisible: (notificationsVisible) =>
        setState((current) => ({ ...current, notificationsVisible })),
      setNotificationsCollapsed: (notificationsCollapsed) =>
        setState((current) => ({ ...current, notificationsCollapsed })),
      setNotificationCategoryEnabled: (category, enabled) =>
        setState((current) => ({
          ...current,
          notificationCategories: {
            ...current.notificationCategories,
            [category]: enabled,
          },
        })),
    }),
    [state]
  );

  return (
    <DashboardPreferencesContext.Provider value={value}>
      {children}
    </DashboardPreferencesContext.Provider>
  );
};

export const useDashboardPreferences = () => {
  const context = useContext(DashboardPreferencesContext);
  if (!context) {
    throw new Error(
      "useDashboardPreferences must be used within DashboardPreferencesProvider"
    );
  }
  return context;
};
