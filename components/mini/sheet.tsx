"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Bottom sheet: thumb-reachable replacement for modals and window.prompt.
 * The body stays scrollable inside; the footer (primary action) is pinned.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <>
      <div className="mini-sheet-backdrop" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" className="mini-sheet">
        <div className="flex justify-center pb-1 pt-2.5">
          <span className="h-1.5 w-10 rounded-full bg-base-content/15" />
        </div>
        {title ? (
          <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-1">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-tight">{title}</h2>
              {subtitle ? (
                <p className="mt-0.5 text-sm text-base-content/55">{subtitle}</p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Close"
              className="btn btn-circle btn-ghost btn-sm -mr-2 -mt-1"
              onClick={onClose}
            >
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2">
          {children}
        </div>
        {footer ? <div className="flex flex-col gap-2 px-5 pt-3">{footer}</div> : null}
      </div>
    </>,
    document.body,
  );
}
