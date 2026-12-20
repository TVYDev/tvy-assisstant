"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-[1.75rem] font-semibold leading-tight tracking-tight">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-0.5 text-sm text-base-content/55">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function LoadingBlock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="skeleton h-28 w-full rounded-2xl" />
      <div className="skeleton h-14 w-full rounded-2xl" />
      <div className="skeleton h-14 w-full rounded-2xl" />
      <div className="skeleton h-14 w-3/4 rounded-2xl" />
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="alert alert-error mb-4 rounded-2xl">
      <span className="flex-1">{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between gap-3 px-1 first:mt-0">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-base-content/45">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Group({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`mini-group ${className}`}>{children}</div>;
}

export function Row({
  href,
  onClick,
  leading,
  title,
  subtitle,
  trailing,
  chevron,
  disabled,
  className = "",
}: {
  href?: string;
  onClick?: () => void;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {leading ? <span className="shrink-0">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {subtitle ? (
          <span className="block truncate text-xs text-base-content/50">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? <span className="shrink-0 text-right">{trailing}</span> : null}
      {chevron ? <IconChevron className="size-4 shrink-0 text-base-content/30" /> : null}
    </>
  );
  const classes = `mini-row ${disabled ? "opacity-50" : ""} ${className}`;
  if (href) {
    return (
      <Link href={href} className={classes}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick} disabled={disabled}>
        {body}
      </button>
    );
  }
  return <div className={classes}>{body}</div>;
}

const AVATAR_TONES = [
  "bg-primary/15 text-primary",
  "bg-secondary/15 text-secondary",
  "bg-accent/15 text-accent",
  "bg-info/15 text-info",
  "bg-success/15 text-success",
  "bg-warning/20 text-warning",
];

export function Avatar({
  label,
  seed,
  size = "md",
}: {
  label: string;
  seed?: string;
  size?: "sm" | "md" | "lg";
}) {
  const initials =
    label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";
  const key = seed ?? label;
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  const dims =
    size === "lg" ? "size-14 text-lg" : size === "sm" ? "size-8 text-xs" : "size-10 text-sm";
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-semibold ${dims} ${tone}`}
    >
      {initials}
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "md",
}: {
  options: ReadonlyArray<readonly [T, ReactNode]>;
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex w-full gap-1 rounded-xl bg-base-content/[0.06] p-1" role="radiogroup">
      {options.map(([key, label]) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(key)}
            className={`flex-1 rounded-lg px-2 font-medium transition-colors ${
              size === "sm" ? "py-1.5 text-xs" : "py-2.5 text-sm"
            } ${active ? "bg-base-100 shadow-sm" : "text-base-content/60"}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  disabled,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`pressable shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${
        active
          ? "border-primary bg-primary text-primary-content"
          : "border-base-300 bg-base-100"
      } ${disabled ? "opacity-50" : ""}`}
    >
      {children}
    </button>
  );
}

/** Large money input: decimal keypad, $ prefix, optional quick chips. */
export function AmountField({
  value,
  onChange,
  autoFocus,
  quick,
  label = "Amount",
}: {
  value: string;
  onChange: (next: string) => void;
  autoFocus?: boolean;
  quick?: number[];
  label?: string;
}) {
  return (
    <div>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-base-content/55">{label}</span>
        <span className="flex items-center gap-1 rounded-2xl bg-base-200 px-4 py-3 focus-within:ring-2 focus-within:ring-primary/40">
          <span className="text-2xl font-semibold text-base-content/40">$</span>
          <input
            autoFocus={autoFocus}
            className="tabular w-full bg-transparent text-3xl font-semibold outline-none"
            style={{ fontSize: "1.875rem" }}
            inputMode="decimal"
            type="text"
            placeholder="0.00"
            value={value}
            onChange={(event) =>
              onChange(event.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))
            }
          />
        </span>
      </label>
      {quick && quick.length > 0 ? (
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
          {quick.map((amount) => (
            <Chip
              key={amount}
              active={Number(value) === amount}
              onClick={() => onChange(String(amount))}
            >
              ${amount % 1 === 0 ? amount : amount.toFixed(2)}
            </Chip>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
  inputMode,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputMode?: "text" | "numeric" | "decimal";
  type?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-base-content/55">{label}</span>
      <input
        autoFocus={autoFocus}
        className="input h-12 w-full rounded-xl border-0 bg-base-200"
        placeholder={placeholder}
        value={value}
        type={type}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      className="toggle toggle-primary"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="px-4 py-6 text-center text-sm text-base-content/45">{children}</p>
  );
}

export function IconChevron({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function IconPlus({ className = "size-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconSearch({ className = "size-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </svg>
  );
}
