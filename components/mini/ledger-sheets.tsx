"use client";

import { useEffect, useState } from "react";
import {
  addDebtAction,
  addDepositAction,
  reduceDepositAction,
} from "@/app/actions/mini";
import type { SettleInput } from "@/lib/mini-app/mutations";
import { formatMoney } from "@/lib/mini-app/format";
import type { getPeoplePayload } from "@/lib/mini-app/queries";
import { miniGet } from "./api";
import { useMiniApp } from "./provider";
import { Sheet } from "./sheet";
import { AmountField, Avatar, Chip, Segmented, TextField } from "./ui";

type Run = (
  action: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>,
  success?: string | null,
) => Promise<boolean>;

type PeoplePayload = Awaited<ReturnType<typeof getPeoplePayload>>;

const QUICK_AMOUNTS = [1, 2, 5, 10, 20, 50];

function parseAmount(raw: string): number {
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Add a debt item. With `shortcode` it is fixed to that person; without it
 * the sheet shows a person picker first (used by the Home quick action).
 */
type AddDebtProps = {
  open: boolean;
  onClose: () => void;
  shortcode?: string;
  suggestions?: string[];
  busy: boolean;
  run: Run;
};

// Each sheet mounts its body only while open, so form state starts fresh.
export function AddDebtSheet(props: AddDebtProps) {
  return props.open ? <AddDebtBody {...props} /> : null;
}

function AddDebtBody({
  open,
  onClose,
  shortcode,
  suggestions = [],
  busy,
  run,
}: AddDebtProps) {
  const { initData } = useMiniApp();
  const [picked, setPicked] = useState<string | null>(shortcode ?? null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [people, setPeople] = useState<PeoplePayload["people"] | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (shortcode || people) return;
    void miniGet<PeoplePayload>("/api/mini/owner/people", initData)
      .then((data) => setPeople(data.people.filter((person) => person.shortcode)))
      .catch(() => setPeople([]));
  }, [shortcode, people, initData]);

  const code = shortcode ?? picked;
  const value = parseAmount(amount);
  const canSave = Boolean(code) && value > 0 && description.trim().length > 0 && !busy;

  const filtered = (people ?? []).filter((person) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return [person.shortcode, person.first_name, person.last_name, person.telegram_username]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={code ? `New debt · ${code}` : "New debt"}
      subtitle={code ? "They owe you" : "Who owes you?"}
      footer={
        code ? (
          <button
            type="button"
            className="btn btn-primary h-12 rounded-xl text-base"
            disabled={!canSave}
            onClick={async () => {
              const ok = await run(
                () =>
                  addDebtAction(initData, {
                    shortcode: code,
                    amount: value,
                    description: description.trim(),
                  }),
                `Added ${formatMoney(value)} to ${code}`,
              );
              if (ok) onClose();
            }}
          >
            {busy ? "Saving…" : value > 0 ? `Add ${formatMoney(value)}` : "Add debt"}
          </button>
        ) : null
      }
    >
      {!code ? (
        <div className="flex flex-col gap-3 pb-2">
          <input
            className="input h-11 w-full rounded-xl border-0 bg-base-200"
            placeholder="Search name or code"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          {people === null ? (
            <div className="flex justify-center py-6">
              <span className="loading loading-dots" />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {filtered.map((person) => (
                <button
                  key={person.shortcode}
                  type="button"
                  className="pressable flex flex-col items-center gap-1 rounded-2xl bg-base-200 px-2 py-3"
                  onClick={() => setPicked(person.shortcode)}
                >
                  <Avatar label={person.first_name || person.shortcode!} seed={person.shortcode!} />
                  <span className="text-sm font-semibold">{person.shortcode}</span>
                  <span className="w-full truncate text-center text-xs text-base-content/50">
                    {person.first_name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 pb-2">
          {!shortcode ? (
            <button
              type="button"
              className="self-start text-sm text-primary"
              onClick={() => setPicked(null)}
            >
              ← Change person
            </button>
          ) : null}
          <AmountField value={amount} onChange={setAmount} autoFocus quick={QUICK_AMOUNTS} />
          <TextField
            label="What for?"
            placeholder="Lunch, Grab, coffee…"
            value={description}
            onChange={setDescription}
          />
          {suggestions.length > 0 ? (
            <div className="no-scrollbar -mt-2 flex gap-2 overflow-x-auto">
              {suggestions.map((text) => (
                <Chip
                  key={text}
                  active={description === text}
                  onClick={() => setDescription(text)}
                >
                  {text}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}

/**
 * Asks how a payment was settled before marking something paid.
 * Replaces the old page-wide "Settlement" selector that was easy to miss.
 */
type SettleProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  amount: number;
  deposit: number;
  confirmLabel?: string;
  danger?: boolean;
  busy: boolean;
  onConfirm: (settle: SettleInput) => void | Promise<void>;
};

export function SettleSheet(props: SettleProps) {
  return props.open ? <SettleBody {...props} /> : null;
}

function SettleBody({
  open,
  onClose,
  title,
  amount,
  deposit,
  confirmLabel = "Mark paid",
  danger,
  busy,
  onConfirm,
}: SettleProps) {
  const [mode, setMode] = useState<SettleInput["mode"]>("mark_only");
  const [received, setReceived] = useState(amount > 0 ? amount.toFixed(2) : "");

  const receivedValue = parseAmount(received);
  const invalid = mode === "received_cash" && !(receivedValue > 0);

  const options: Array<{ mode: SettleInput["mode"]; title: string; hint: string }> = [
    {
      mode: "mark_only",
      title: "Already paid",
      hint: "Just mark it — no money moves in Dino",
    },
    {
      mode: "use_deposit",
      title: "Take from deposit",
      hint:
        deposit > 0
          ? `${formatMoney(deposit)} available`
          : "No deposit on file",
    },
    {
      mode: "received_cash",
      title: "Cash / transfer received",
      hint: "Extra goes to their deposit",
    },
  ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={amount > 0 ? `Total ${formatMoney(amount)}` : undefined}
      footer={
        <button
          type="button"
          className={`btn h-12 rounded-xl text-base ${danger ? "btn-error" : "btn-success"}`}
          disabled={busy || invalid}
          onClick={() =>
            void onConfirm(
              mode === "received_cash" ? { mode, received: receivedValue } : { mode },
            )
          }
        >
          {busy ? "Working…" : confirmLabel}
        </button>
      }
    >
      <div className="flex flex-col gap-2 pb-2">
        {options.map((option) => {
          const active = option.mode === mode;
          const disabled = option.mode === "use_deposit" && deposit <= 0;
          return (
            <button
              key={option.mode}
              type="button"
              disabled={disabled}
              onClick={() => setMode(option.mode)}
              className={`pressable flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left ${
                active ? "border-primary bg-primary/5" : "border-transparent bg-base-200"
              } ${disabled ? "opacity-40" : ""}`}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                  active ? "border-primary" : "border-base-content/25"
                }`}
              >
                {active ? <span className="size-2.5 rounded-full bg-primary" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{option.title}</span>
                <span className="block text-xs text-base-content/55">{option.hint}</span>
              </span>
            </button>
          );
        })}
        {mode === "received_cash" ? (
          <div className="mt-2">
            <AmountField label="Amount received" value={received} onChange={setReceived} />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

type DepositProps = {
  open: boolean;
  onClose: () => void;
  shortcode: string;
  balance: number;
  initialMode?: "add" | "reduce";
  busy: boolean;
  run: Run;
};

export function DepositSheet(props: DepositProps) {
  return props.open ? <DepositBody {...props} /> : null;
}

function DepositBody({
  open,
  onClose,
  shortcode,
  balance,
  initialMode = "add",
  busy,
  run,
}: DepositProps) {
  const { initData } = useMiniApp();
  const [mode, setMode] = useState<"add" | "reduce">(initialMode);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const value = parseAmount(amount);
  const tooMuch = mode === "reduce" && value > balance;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Deposit · ${shortcode}`}
      subtitle={`Balance ${formatMoney(balance)}`}
      footer={
        <button
          type="button"
          className="btn btn-primary h-12 rounded-xl text-base"
          disabled={busy || !(value > 0) || tooMuch}
          onClick={async () => {
            const input = { shortcode, amount: value, note: note.trim() || undefined };
            const ok = await run(
              () =>
                mode === "add"
                  ? addDepositAction(initData, input)
                  : reduceDepositAction(initData, input),
              mode === "add"
                ? `Deposit +${formatMoney(value)}`
                : `Deposit −${formatMoney(value)}`,
            );
            if (ok) onClose();
          }}
        >
          {busy
            ? "Saving…"
            : mode === "add"
              ? `Add ${value > 0 ? formatMoney(value) : "deposit"}`
              : `Take out ${value > 0 ? formatMoney(value) : ""}`}
        </button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <Segmented
          options={[
            ["add", "Add money"],
            ["reduce", "Take out"],
          ]}
          value={mode}
          onChange={setMode}
        />
        <AmountField
          value={amount}
          onChange={setAmount}
          autoFocus
          quick={mode === "reduce" && balance > 0 ? [balance] : [5, 10, 20, 50]}
        />
        {tooMuch ? (
          <p className="-mt-2 text-sm text-error">
            Only {formatMoney(balance)} on deposit.
          </p>
        ) : null}
        <TextField label="Note (optional)" value={note} onChange={setNote} />
      </div>
    </Sheet>
  );
}
