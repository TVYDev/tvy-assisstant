"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

type ToastTone = "success" | "error" | "info";

type Toast = { id: number; message: string; tone: ToastTone };

type ToastFn = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<ToastFn | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback<ToastFn>(
    (message, tone = "success") => {
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      // Long messages (cron output) stay up longer.
      const ms = tone === "error" ? 5000 : message.length > 80 ? 6000 : 2400;
      window.setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="mini-toasts" aria-live="polite">
        {toasts.map((toast) => (
          <button
            key={toast.id}
            type="button"
            onClick={() => dismiss(toast.id)}
            className={`mini-toast flex w-full items-start gap-2 rounded-2xl px-4 py-3 text-left text-sm shadow-lg ${
              toast.tone === "error"
                ? "bg-error text-error-content"
                : toast.tone === "info"
                  ? "bg-neutral text-neutral-content"
                  : "bg-success text-success-content"
            }`}
          >
            <span aria-hidden className="mt-px font-bold">
              {toast.tone === "error" ? "!" : toast.tone === "info" ? "i" : "✓"}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              {toast.message}
            </span>
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
