"use client";

import { use, useMemo, useState, type ReactNode } from "react";
import {
  cancelDebtAction,
  payAllAction,
  toggleAllYoutubeAction,
  toggleDebtPaidAction,
  toggleYoutubeMonthAction,
  updateDebtAction,
  updateUserAction,
} from "@/app/actions/mini";
import { AddDebtSheet, DepositSheet, SettleSheet } from "@/components/mini/ledger-sheets";
import { Money } from "@/components/mini/money";
import { OwnerGuard } from "@/components/mini/owner-guard";
import { Sheet } from "@/components/mini/sheet";
import {
  AmountField,
  Avatar,
  EmptyState,
  ErrorBanner,
  Group,
  IconChevron,
  IconPlus,
  LoadingBlock,
  Row,
  SectionTitle,
  TextField,
} from "@/components/mini/ui";
import { useMiniApp } from "@/components/mini/provider";
import { useMiniGet } from "@/components/mini/use-mini-get";
import { useOwnerAction } from "@/components/mini/use-owner-action";
import { formatMoney } from "@/lib/mini-app/format";
import type { PersonLedger } from "@/lib/mini-app/queries";
import type { SettleInput } from "@/lib/mini-app/mutations";
import type { DebtItem } from "@/lib/debt";

type SettleTarget =
  | { kind: "item"; item: DebtItem }
  | { kind: "month"; month: string; fee: number }
  | { kind: "all-youtube"; total: number }
  | { kind: "everything"; total: number };

function monthLabel(month: string): string {
  const [y, m] = month.slice(0, 7).split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function shortDate(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en", { day: "numeric", month: "short" });
}

export default function PersonPage({
  params,
}: {
  params: Promise<{ shortcode: string }>;
}) {
  const { shortcode } = use(params);
  const code = shortcode.toUpperCase();
  const { initData } = useMiniApp();
  const { data, error, loading, reload } = useMiniGet<PersonLedger>(
    `/api/mini/owner/people/${code}`,
  );
  const { busy, run } = useOwnerAction(reload);

  const [debtOpen, setDebtOpen] = useState(false);
  const [depositMode, setDepositMode] = useState<"add" | "reduce" | null>(null);
  const [settleTarget, setSettleTarget] = useState<SettleTarget | null>(null);
  const [itemOpen, setItemOpen] = useState<DebtItem | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [showAllMonths, setShowAllMonths] = useState(false);

  const unpaid = useMemo(() => data?.items.filter((item) => !item.paid) ?? [], [data]);
  const paid = useMemo(() => data?.items.filter((item) => item.paid) ?? [], [data]);
  const unpaidMonths = useMemo(
    () => data?.youtubeMonths.filter((month) => !month.paid) ?? [],
    [data],
  );
  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    for (const item of [...(data?.items ?? [])].reverse()) {
      const text = item.description.trim();
      if (text && !seen.has(text)) seen.add(text);
      if (seen.size >= 5) break;
    }
    return [...seen];
  }, [data]);

  const name = data?.user
    ? [data.user.first_name, data.user.last_name].filter(Boolean).join(" ")
    : "";
  const net = data?.snapshot.netOwed ?? 0;
  const ytUnpaidTotal = unpaidMonths.reduce((sum, month) => sum + month.fee, 0);

  async function confirmSettle(settle: SettleInput) {
    const target = settleTarget;
    if (!target) return;
    let ok = false;
    if (target.kind === "item") {
      ok = await run(
        () =>
          toggleDebtPaidAction(initData, { itemId: target.item.id, paid: true, settle }),
        `Paid · ${target.item.description}`,
      );
    } else if (target.kind === "month") {
      ok = await run(
        () =>
          toggleYoutubeMonthAction(initData, {
            shortcode: code,
            month: target.month,
            paid: true,
            settle,
          }),
        `YouTube ${monthLabel(target.month)} paid`,
      );
    } else if (target.kind === "all-youtube") {
      ok = await run(
        () => toggleAllYoutubeAction(initData, { shortcode: code, paid: true, settle }),
        "All YouTube months paid",
      );
    } else {
      ok = await run(() => payAllAction(initData, { shortcode: code, settle }), `${code} is all clear`);
    }
    if (ok) {
      setSettleTarget(null);
      setItemOpen(null);
    }
  }

  const settleTitle =
    settleTarget?.kind === "item"
      ? `Mark paid · ${settleTarget.item.description}`
      : settleTarget?.kind === "month"
        ? `YouTube · ${monthLabel(settleTarget.month)}`
        : settleTarget?.kind === "all-youtube"
          ? "Mark all YouTube paid"
          : `Settle everything for ${code}`;
  const settleAmount =
    settleTarget?.kind === "item"
      ? settleTarget.item.amount
      : settleTarget?.kind === "month"
        ? settleTarget.fee
        : (settleTarget?.total ?? 0);

  return (
    <OwnerGuard>
      {error && !data ? <ErrorBanner message={error} onRetry={() => void reload()} /> : null}
      {loading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          {/* Hero: who + how much + the three things you do most */}
          <section className="rounded-3xl bg-base-200 p-4">
            <div className="flex items-center gap-3">
              <Avatar label={name || code} seed={code} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold leading-tight">{name || code}</p>
                <p className="truncate text-sm text-base-content/55">
                  {code}
                  {data.user?.telegram_username ? ` · @${data.user.telegram_username}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-circle"
                aria-label="Edit profile"
                onClick={() => setProfileOpen(true)}
              >
                <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                </svg>
              </button>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium uppercase tracking-wider text-base-content/45">
                {net > 0 ? "Owes you" : net < 0 ? "You owe them" : "Balance"}
              </p>
              <p
                className={`tabular text-4xl font-bold tracking-tight ${
                  net > 0 ? "text-error" : net < 0 ? "text-success" : ""
                }`}
              >
                <Money amount={Math.abs(net)} />
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/60">
                <span>
                  Debts <Money amount={data.owesMe} className="font-semibold text-base-content" />
                </span>
                <span>
                  YouTube{" "}
                  <Money amount={ytUnpaidTotal} className="font-semibold text-base-content" />
                </span>
                <span>
                  Deposit{" "}
                  <Money amount={data.deposit} className="font-semibold text-base-content" />
                </span>
                {data.iOwe > 0 ? (
                  <span>
                    You owe <Money amount={data.iOwe} className="font-semibold text-success" />
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <HeroAction label="Add debt" onClick={() => setDebtOpen(true)} tone="primary">
                <IconPlus />
              </HeroAction>
              <HeroAction
                label="Settle all"
                disabled={unpaid.length === 0 && unpaidMonths.length === 0}
                onClick={() =>
                  setSettleTarget({ kind: "everything", total: data.owesMe + ytUnpaidTotal })
                }
                tone="success"
              >
                <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="m5 12 5 5L20 7" />
                </svg>
              </HeroAction>
              <HeroAction label="Deposit" onClick={() => setDepositMode("add")}>
                <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="6" width="18" height="13" rx="2" />
                  <path d="M3 10h18M16 15h2" />
                </svg>
              </HeroAction>
            </div>
          </section>

          {/* Debts */}
          <SectionTitle
            action={
              <button type="button" className="text-sm text-primary" onClick={() => setDebtOpen(true)}>
                + Add
              </button>
            }
          >
            Unpaid · {unpaid.length}
          </SectionTitle>
          <Group>
            {unpaid.length === 0 ? (
              <EmptyState>No unpaid items. 🎉</EmptyState>
            ) : (
              unpaid.map((item) => (
                <Row
                  key={item.id}
                  onClick={() => setItemOpen(item)}
                  title={item.description}
                  subtitle={shortDate(item.date)}
                  trailing={<Money amount={item.amount} className="tabular font-semibold" />}
                  chevron
                />
              ))
            )}
          </Group>
          {paid.length > 0 ? (
            <>
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-center gap-1 py-2 text-sm text-base-content/55"
                onClick={() => setShowPaid((open) => !open)}
              >
                {showPaid ? "Hide" : "Show"} {paid.length} paid
                <IconChevron className={`size-3.5 transition-transform ${showPaid ? "-rotate-90" : "rotate-90"}`} />
              </button>
              {showPaid ? (
                <Group>
                  {paid.map((item) => (
                    <Row
                      key={item.id}
                      onClick={() => setItemOpen(item)}
                      title={<span className="text-base-content/55 line-through">{item.description}</span>}
                      subtitle={shortDate(item.date)}
                      trailing={<Money amount={item.amount} className="tabular text-base-content/45" />}
                      chevron
                    />
                  ))}
                </Group>
              ) : null}
            </>
          ) : null}

          {/* YouTube */}
          {data.youtubeMonths.length > 0 ? (
            <>
              <SectionTitle
                action={
                  unpaidMonths.length > 1 ? (
                    <button
                      type="button"
                      className="text-sm text-primary"
                      onClick={() => setSettleTarget({ kind: "all-youtube", total: ytUnpaidTotal })}
                    >
                      Pay all
                    </button>
                  ) : null
                }
              >
                YouTube · {unpaidMonths.length} unpaid
              </SectionTitle>
              <div className="grid grid-cols-3 gap-2">
                {(showAllMonths ? data.youtubeMonths : data.youtubeMonths.slice(0, 9)).map((month) => (
                  <button
                    key={month.id}
                    type="button"
                    disabled={busy}
                    className={`pressable rounded-2xl px-2 py-2.5 text-center ${
                      month.paid ? "bg-base-200 text-base-content/50" : "bg-error/10 text-error"
                    }`}
                    onClick={() => {
                      if (month.paid) {
                        void run(
                          () =>
                            toggleYoutubeMonthAction(initData, {
                              shortcode: code,
                              month: month.month,
                              paid: false,
                            }),
                          `${monthLabel(month.month)} marked unpaid`,
                        );
                      } else {
                        setSettleTarget({ kind: "month", month: month.month, fee: month.fee });
                      }
                    }}
                  >
                    <span className="block text-sm font-semibold">{monthLabel(month.month)}</span>
                    <span className="tabular block text-xs">
                      {month.paid ? "✓ paid" : formatMoney(month.fee)}
                    </span>
                  </button>
                ))}
              </div>
              {data.youtubeMonths.length > 9 ? (
                <button
                  type="button"
                  className="mt-2 w-full py-2 text-sm text-base-content/55"
                  onClick={() => setShowAllMonths((open) => !open)}
                >
                  {showAllMonths ? "Show fewer" : `Show all ${data.youtubeMonths.length} months`}
                </button>
              ) : null}
              <p className="mt-2 px-1 text-xs text-base-content/45">
                Tap an unpaid month to mark it paid. Tap a paid month to undo.
              </p>
            </>
          ) : null}

          {/* Deposit */}
          <SectionTitle
            action={
              data.deposit > 0 ? (
                <button type="button" className="text-sm text-primary" onClick={() => setDepositMode("reduce")}>
                  Take out
                </button>
              ) : null
            }
          >
            Deposit · {formatMoney(data.deposit)}
          </SectionTitle>
          <Group>
            {data.depositHistory.length === 0 ? (
              <EmptyState>No deposit history.</EmptyState>
            ) : (
              data.depositHistory.slice(0, 6).map((tx) => (
                <Row
                  key={tx.id}
                  title={tx.note || (tx.type === "add" ? "Added" : "Taken out")}
                  subtitle={`${shortDate(tx.created_at)} · balance ${formatMoney(tx.balance_after)}`}
                  trailing={
                    <span
                      className={`tabular font-semibold ${tx.type === "add" ? "text-success" : "text-error"}`}
                    >
                      {tx.type === "add" ? "+" : "−"}
                      {formatMoney(tx.amount)}
                    </span>
                  }
                />
              ))
            )}
          </Group>
          <div className="h-4" />
        </>
      )}

      {data ? (
        <>
          <AddDebtSheet
            open={debtOpen}
            onClose={() => setDebtOpen(false)}
            shortcode={code}
            suggestions={suggestions}
            busy={busy}
            run={run}
          />
          <DepositSheet
            open={depositMode !== null}
            onClose={() => setDepositMode(null)}
            shortcode={code}
            balance={data.deposit}
            initialMode={depositMode ?? "add"}
            busy={busy}
            run={run}
          />
          <SettleSheet
            open={settleTarget !== null}
            onClose={() => setSettleTarget(null)}
            title={settleTitle}
            amount={settleAmount}
            deposit={data.deposit}
            confirmLabel={settleTarget?.kind === "everything" ? "Clear everything" : "Mark paid"}
            busy={busy}
            onConfirm={confirmSettle}
          />
          <ItemSheet
            item={itemOpen}
            onClose={() => setItemOpen(null)}
            busy={busy}
            onMarkPaid={(item) => setSettleTarget({ kind: "item", item })}
            onMarkUnpaid={async (item) => {
              const ok = await run(
                () => toggleDebtPaidAction(initData, { itemId: item.id, paid: false }),
                "Marked unpaid",
              );
              if (ok) setItemOpen(null);
            }}
            onSave={async (item, amount, description) => {
              const ok = await run(
                () => updateDebtAction(initData, { itemId: item.id, amount, description }),
                "Updated",
              );
              if (ok) setItemOpen(null);
            }}
            onDelete={async (item) => {
              const ok = await run(() => cancelDebtAction(initData, item.id), "Deleted");
              if (ok) setItemOpen(null);
            }}
          />
          <ProfileSheet
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            ledger={data}
            busy={busy}
            onSave={async (changes) => {
              let ok = true;
              for (const [field, value] of changes) {
                ok = await run(
                  () => updateUserAction(initData, { shortcode: code, field, value }),
                  null,
                );
                if (!ok) break;
              }
              if (ok) setProfileOpen(false);
            }}
          />
        </>
      ) : null}
    </OwnerGuard>
  );
}

function HeroAction({
  label,
  onClick,
  children,
  tone,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  tone?: "primary" | "success";
  disabled?: boolean;
}) {
  const toneClass =
    tone === "primary"
      ? "bg-primary text-primary-content"
      : tone === "success"
        ? "bg-success text-success-content"
        : "bg-base-100";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`pressable flex flex-col items-center gap-1 rounded-2xl py-3 text-xs font-semibold ${toneClass} ${
        disabled ? "opacity-40" : ""
      }`}
    >
      {children}
      {label}
    </button>
  );
}

function ItemSheet({
  item,
  onClose,
  busy,
  onMarkPaid,
  onMarkUnpaid,
  onSave,
  onDelete,
}: {
  item: DebtItem | null;
  onClose: () => void;
  busy: boolean;
  onMarkPaid: (item: DebtItem) => void;
  onMarkUnpaid: (item: DebtItem) => void;
  onSave: (item: DebtItem, amount: number, description: string) => void;
  onDelete: (item: DebtItem) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [lastId, setLastId] = useState<number | null>(null);

  // Reset local state whenever a different item opens.
  if (item && item.id !== lastId) {
    setLastId(item.id);
    setEditing(false);
    setConfirmDelete(false);
    setAmount(String(item.amount));
    setDescription(item.description);
  }

  if (!item) return null;
  const value = Number(amount);

  return (
    <Sheet
      open
      onClose={() => {
        setLastId(null);
        onClose();
      }}
      title={item.description}
      subtitle={`${formatMoney(item.amount)} · ${shortDate(item.date)}${item.paid ? " · paid" : ""}`}
      footer={
        editing ? (
          <button
            type="button"
            className="btn btn-primary h-12 rounded-xl text-base"
            disabled={busy || !(value > 0) || !description.trim()}
            onClick={() => onSave(item, value, description.trim())}
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        ) : item.paid ? (
          <button
            type="button"
            className="btn h-12 rounded-xl text-base"
            disabled={busy}
            onClick={() => onMarkUnpaid(item)}
          >
            Mark unpaid
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-success h-12 rounded-xl text-base"
            disabled={busy}
            onClick={() => onMarkPaid(item)}
          >
            Mark paid
          </button>
        )
      }
    >
      {editing ? (
        <div className="flex flex-col gap-4 pb-2">
          <AmountField value={amount} onChange={setAmount} autoFocus />
          <TextField label="Description" value={description} onChange={setDescription} />
          <button type="button" className="text-sm text-base-content/55" onClick={() => setEditing(false)}>
            Cancel edit
          </button>
        </div>
      ) : (
        <div className="pb-2">
          <Group>
            <Row
              onClick={() => setEditing(true)}
              title="Edit amount or description"
              chevron
            />
            <Row
              onClick={() => {
                if (confirmDelete) onDelete(item);
                else setConfirmDelete(true);
              }}
              disabled={busy}
              title={
                <span className="text-error">
                  {confirmDelete ? "Tap again to delete" : "Delete item"}
                </span>
              }
            />
          </Group>
        </div>
      )}
    </Sheet>
  );
}

type UserField = "first_name" | "last_name" | "telegram_username" | "telegram_user_id";

function ProfileSheet({
  open,
  onClose,
  ledger,
  busy,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  ledger: PersonLedger;
  busy: boolean;
  onSave: (changes: Array<[UserField, string]>) => void;
}) {
  const initial: Record<UserField, string> = {
    first_name: ledger.user?.first_name ?? "",
    last_name: ledger.user?.last_name ?? "",
    telegram_username: ledger.user?.telegram_username ?? "",
    telegram_user_id: ledger.user?.telegram_user_id ? String(ledger.user.telegram_user_id) : "",
  };
  const [form, setForm] = useState(initial);
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setForm(initial);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  const changes = (Object.keys(form) as UserField[])
    .filter((field) => form[field].trim() !== initial[field])
    .map((field): [UserField, string] => [
      field,
      field === "telegram_user_id" && !form[field].trim() ? "clear" : form[field].trim(),
    ]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Profile · ${ledger.shortcode}`}
      footer={
        <button
          type="button"
          className="btn btn-primary h-12 rounded-xl text-base"
          disabled={busy || changes.length === 0}
          onClick={() => onSave(changes)}
        >
          {busy ? "Saving…" : changes.length ? "Save" : "No changes"}
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <TextField label="First name" value={form.first_name} onChange={(v) => setForm({ ...form, first_name: v })} />
        <TextField label="Last name" value={form.last_name} onChange={(v) => setForm({ ...form, last_name: v })} />
        <TextField
          label="Telegram username"
          placeholder="without @"
          value={form.telegram_username}
          onChange={(v) => setForm({ ...form, telegram_username: v })}
        />
        <TextField
          label="Telegram user ID"
          inputMode="numeric"
          value={form.telegram_user_id}
          onChange={(v) => setForm({ ...form, telegram_user_id: v })}
        />
      </div>
    </Sheet>
  );
}
