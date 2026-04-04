import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type AppNotificationTone = "success" | "error" | "pending" | "info";

export type AppNotificationInput = {
  tone: AppNotificationTone;
  title: string;
  message: string;
  durationMs?: number | null;
};

type NotificationRecord = AppNotificationInput & {
  id: number;
};

type NotificationContextValue = {
  show: (input: AppNotificationInput) => number;
  update: (id: number, input: Partial<AppNotificationInput>) => void;
  dismiss: (id: number) => void;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

const notificationStyles = `
  .app-notification-center {
    position: fixed;
    top: 22px;
    right: 22px;
    z-index: 2600;
    display: grid;
    gap: 12px;
    width: min(340px, calc(100vw - 24px));
    pointer-events: none;
  }

  .app-notification {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
    align-items: start;
    padding: 13px 15px;
    border-radius: 16px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background:
      linear-gradient(135deg, rgba(15, 23, 42, 0.94), rgba(15, 23, 42, 0.82));
    color: var(--text);
    box-shadow:
      0 18px 40px rgba(2, 6, 23, 0.34),
      inset 0 1px 0 rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    animation: app-notification-enter 220ms ease both;
  }

  .app-notification--success {
    border-color: rgba(34, 197, 94, 0.34);
  }

  .app-notification--error {
    border-color: rgba(239, 68, 68, 0.34);
  }

  .app-notification--pending,
  .app-notification--info {
    border-color: rgba(96, 165, 250, 0.28);
  }

  .app-notification__dot {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    margin-top: 5px;
    box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.04);
    flex-shrink: 0;
  }

  .app-notification__dot--success {
    background: #22c55e;
  }

  .app-notification__dot--error {
    background: #ef4444;
  }

  .app-notification__dot--pending,
  .app-notification__dot--info {
    background: #60a5fa;
  }

  .app-notification__dot--pending {
    width: 14px;
    height: 14px;
    margin-top: 4px;
    background: transparent;
    border: 2px solid rgba(96, 165, 250, 0.22);
    border-top-color: #60a5fa;
    border-right-color: #93c5fd;
    box-shadow:
      0 0 0 6px rgba(96, 165, 250, 0.08),
      0 0 22px rgba(96, 165, 250, 0.18);
    animation: app-notification-spin 820ms linear infinite;
  }

  .app-notification__copy {
    display: grid;
    gap: 4px;
  }

  .app-notification__title {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.01em;
  }

  .app-notification__message {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }

  @keyframes app-notification-enter {
    from {
      opacity: 0;
      transform: translateY(-10px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes app-notification-pulse {
    0%, 100% {
      transform: scale(0.95);
      box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.32);
    }
    50% {
      transform: scale(1.08);
      box-shadow: 0 0 0 8px rgba(96, 165, 250, 0);
    }
  }

  @keyframes app-notification-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  @media (max-width: 720px) {
    .app-notification-center {
      top: auto;
      right: 12px;
      bottom: 14px;
      width: calc(100vw - 24px);
    }
  }
`;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const update = useCallback((id: number, input: Partial<AppNotificationInput>) => {
    setItems((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...input };
        const timer = timersRef.current.get(id);
        if (timer) {
          window.clearTimeout(timer);
          timersRef.current.delete(id);
        }
        const durationMs =
          next.durationMs ??
          (next.tone === "error" ? 3800 : next.tone === "pending" ? null : 2500);
        if (typeof durationMs === "number" && durationMs > 0) {
          const nextTimer = window.setTimeout(() => dismiss(id), durationMs);
          timersRef.current.set(id, nextTimer);
        }
        return next;
      })
    );
  }, [dismiss]);

  const show = useCallback(
    (input: AppNotificationInput) => {
      const id = nextIdRef.current++;
      const durationMs =
        input.durationMs ??
        (input.tone === "error" ? 3800 : input.tone === "pending" ? null : 2500);
      setItems((current) => [...current, { ...input, id }].slice(-4));
      if (typeof durationMs === "number" && durationMs > 0) {
        const timer = window.setTimeout(() => dismiss(id), durationMs);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [dismiss]
  );

  useEffect(
    () => () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
    },
    []
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      show,
      update,
      dismiss,
    }),
    [dismiss, show, update]
  );

  return (
    <NotificationContext.Provider value={value}>
      <style>{notificationStyles}</style>
      {children}
      <div className="app-notification-center" aria-live="polite" aria-atomic="true">
        {items.map((item) => (
          <div
            key={item.id}
            className={`app-notification app-notification--${item.tone}`}
            role="status"
          >
            <span
              className={`app-notification__dot app-notification__dot--${item.tone}`}
              aria-hidden="true"
            />
            <div className="app-notification__copy">
              <span className="app-notification__title">{item.title}</span>
              <span className="app-notification__message">{item.message}</span>
            </div>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};

export const useNotification = (): NotificationContextValue => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotification must be used within NotificationProvider");
  }
  return context;
};
