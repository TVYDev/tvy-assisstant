"use client";

import { useState, type ReactNode } from "react";
import {
  addFeeAction,
  addWordGroupAction,
  removeWordGroupAction,
  runCronAction,
  setWordSendToMeAction,
  setYtGroupAlertsAction,
  toggleWordUserAction,
  updateStickerAction,
  updateUserAction,
} from "@/app/actions/mini";
import { OwnerGuard } from "@/components/mini/owner-guard";
import { Sheet } from "@/components/mini/sheet";
import { SnapshotCards } from "@/components/mini/snapshot-cards";
import {
  AmountField,
  Avatar,
  Chip,
  EmptyState,
  ErrorBanner,
  Group,
  LoadingBlock,
  PageHeader,
  Row,
  SectionTitle,
  TextField,
  Toggle,
} from "@/components/mini/ui";
import { useMiniApp } from "@/components/mini/provider";
import { useMiniGet } from "@/components/mini/use-mini-get";
import { useOwnerAction } from "@/components/mini/use-owner-action";
import { miniGet } from "@/components/mini/api";
import type { getMorePayload } from "@/lib/mini-app/queries";
import type { OweSnapshot } from "@/lib/owe-message";

const STICKER_COMMANDS = ["start", "owe", "qr", "about"] as const;

const CRON_JOBS = [
  ["youtube", "YouTube reminder", "Posts the monthly fee reminder in the group"],
  ["fitness", "Fitness reminder", "Asks you to log weight (skips checks)"],
  ["gym", "Gym motivation", "Sends the gym nudge (skips checks)"],
  ["reminders", "Due reminders", "Sends any reminders that are due"],
  ["word", "Word of the day", "Sends today's lesson to recipients"],
  ["random-word", "Random word", "Sends a random extra word"],
] as const;

type CronJob = (typeof CRON_JOBS)[number][0];
type MorePayload = Awaited<ReturnType<typeof getMorePayload>>;
type Panel = "fees" | "preview" | "stickers" | "words" | "jobs" | "users" | null;

function Icon({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`flex size-8 items-center justify-center rounded-lg text-base ${tone}`}>
      {children}
    </span>
  );
}

export default function MorePage() {
  const { initData, session } = useMiniApp();
  const { data, error, loading, reload } = useMiniGet<MorePayload>("/api/mini/owner/more");
  const { busy, run } = useOwnerAction(reload);
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);

  return (
    <OwnerGuard>
      <PageHeader title="More" subtitle="Settings and admin tools" />
      {error && !data ? <ErrorBanner message={error} onRetry={() => void reload()} /> : null}
      {loading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          <SectionTitle>Money</SectionTitle>
          <Group>
            <Row
              onClick={() => setPanel("fees")}
              leading={<Icon tone="bg-error/15 text-error">▶</Icon>}
              title="YouTube fee"
              subtitle={`${data.fees.length} period${data.fees.length === 1 ? "" : "s"}`}
              trailing={<span className="tabular font-semibold">${data.currentFee.toFixed(2)}/mo</span>}
              chevron
            />
            <Row
              onClick={() => setPanel("preview")}
              leading={<Icon tone="bg-info/15 text-info">👁</Icon>}
              title="Preview /owe"
              subtitle="See exactly what someone sees"
              chevron
            />
          </Group>

          <SectionTitle>Notifications</SectionTitle>
          <Group>
            <Row
              leading={<Icon tone="bg-error/15 text-error">📣</Icon>}
              title="YouTube group alerts"
              subtitle="Post paid/unpaid changes in the group"
              trailing={
                <Toggle
                  checked={data.ytGroupAlerts}
                  disabled={busy}
                  onChange={(next) =>
                    void run(
                      () => setYtGroupAlertsAction(initData, next),
                      next ? "Group alerts on" : "Group alerts off",
                    )
                  }
                />
              }
            />
            <Row
              leading={<Icon tone="bg-success/15 text-success">📖</Icon>}
              title="Send 08:19 lesson to me"
              subtitle="Others still get it"
              trailing={
                <Toggle
                  checked={data.sendWordToOwner}
                  disabled={busy}
                  onChange={(next) =>
                    void run(
                      () => setWordSendToMeAction(initData, next),
                      next ? "You'll get the lesson" : "Lesson muted for you",
                    )
                  }
                />
              }
            />
            <Row
              onClick={() => setPanel("words")}
              leading={<Icon tone="bg-success/15 text-success">👥</Icon>}
              title="Lesson recipients"
              subtitle={`${data.wordRecipients.userIds.length} people · ${data.wordRecipients.groupIds.length} chats`}
              chevron
            />
          </Group>

          <SectionTitle>Bot</SectionTitle>
          <Group>
            <Row
              onClick={() => setPanel("jobs")}
              leading={<Icon tone="bg-warning/20 text-warning">⚡</Icon>}
              title="Run a job now"
              subtitle="Trigger a cron manually"
              chevron
            />
            <Row
              onClick={() => setPanel("stickers")}
              leading={<Icon tone="bg-secondary/15 text-secondary">🦖</Icon>}
              title="Follow-up stickers"
              subtitle={`${STICKER_COMMANDS.filter((c) => data.stickers[c].enabled).length} of ${STICKER_COMMANDS.length} on`}
              chevron
            />
            <Row
              onClick={() => setPanel("users")}
              leading={<Icon tone="bg-primary/15 text-primary">🏷</Icon>}
              title="Users & shortcodes"
              subtitle={`${data.users.length} users`}
              chevron
            />
          </Group>

          <SectionTitle>App</SectionTitle>
          <Group className="mb-4">
            <Row
              href="/about"
              leading={<Icon tone="bg-base-300">ℹ️</Icon>}
              title="About Dino"
              trailing={<span className="text-sm text-base-content/50">v{session?.version ?? "…"}</span>}
              chevron
            />
          </Group>

          <FeesSheet open={panel === "fees"} onClose={close} data={data} busy={busy} run={run} />
          <PreviewSheet open={panel === "preview"} onClose={close} shortcodes={data.shortcodes} />
          <StickersSheet open={panel === "stickers"} onClose={close} data={data} busy={busy} run={run} />
          <WordsSheet open={panel === "words"} onClose={close} data={data} busy={busy} run={run} />
          <JobsSheet open={panel === "jobs"} onClose={close} busy={busy} run={run} />
          <UsersSheet open={panel === "users"} onClose={close} data={data} busy={busy} run={run} />
        </>
      )}
    </OwnerGuard>
  );
}

type Run = ReturnType<typeof useOwnerAction>["run"];
type SheetProps = { open: boolean; onClose: () => void; busy: boolean; run: Run };

function FeesSheet({ open, onClose, data, busy, run }: SheetProps & { data: MorePayload }) {
  const { initData } = useMiniApp();
  const [fee, setFee] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const canSave = Number(fee) > 0 && Boolean(from) && !busy;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="YouTube fee"
      subtitle={`Now $${data.currentFee.toFixed(2)} per month`}
      footer={
        <button
          type="button"
          className="btn btn-primary h-12 rounded-xl text-base"
          disabled={!canSave}
          onClick={async () => {
            const ok = await run(
              () => addFeeAction(initData, { fee: Number(fee), effectiveFrom: from, effectiveTo: to || null }),
              "Fee period added",
            );
            if (ok) {
              setFee("");
              setFrom("");
              setTo("");
            }
          }}
        >
          Add fee period
        </button>
      }
    >
      <Group>
        {data.fees.length === 0 ? (
          <EmptyState>No fee periods.</EmptyState>
        ) : (
          data.fees.map((schedule) => (
            <Row
              key={schedule.id}
              title={`$${schedule.fee.toFixed(2)}/mo`}
              subtitle={`${schedule.effective_from} → ${schedule.effective_to ?? "ongoing"}`}
            />
          ))
        )}
      </Group>
      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-base-content/45">
        New period
      </p>
      <div className="flex flex-col gap-3 pb-2">
        <AmountField label="Monthly fee" value={fee} onChange={setFee} />
        <div className="grid grid-cols-2 gap-2">
          <TextField label="From" type="date" value={from} onChange={setFrom} />
          <TextField label="To (optional)" type="date" value={to} onChange={setTo} />
        </div>
      </div>
    </Sheet>
  );
}

function PreviewSheet({
  open,
  onClose,
  shortcodes,
}: {
  open: boolean;
  onClose: () => void;
  shortcodes: string[];
}) {
  const { initData } = useMiniApp();
  const [code, setCode] = useState<string | null>(null);
  const [preview, setPreview] = useState<OweSnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(next: string) {
    setCode(next);
    setLoading(true);
    try {
      const result = await miniGet<{ snapshot: OweSnapshot }>(
        `/api/mini/owner/more?preview=${encodeURIComponent(next)}`,
        initData,
      );
      setPreview(result.snapshot);
    } catch {
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Preview /owe" subtitle="Pick someone to see their view">
      <div className="no-scrollbar -mx-5 mb-4 flex gap-2 overflow-x-auto px-5">
        {shortcodes.map((item) => (
          <Chip key={item} active={code === item} onClick={() => void load(item)}>
            {item}
          </Chip>
        ))}
      </div>
      {loading ? (
        <div className="flex justify-center py-8">
          <span className="loading loading-dots" />
        </div>
      ) : preview ? (
        <div className="pb-2">
          <SnapshotCards snapshot={preview} />
        </div>
      ) : null}
    </Sheet>
  );
}

function StickersSheet({ open, onClose, data, busy, run }: SheetProps & { data: MorePayload }) {
  const { initData } = useMiniApp();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Follow-up stickers"
      subtitle="Paste a sticker file_id, or send a sticker to the bot in DM"
    >
      <div className="flex flex-col gap-3 pb-2">
        {STICKER_COMMANDS.map((command) => {
          const rule = data.stickers[command];
          return (
            <div key={command} className="rounded-2xl bg-base-200 p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold">/{command}</span>
                <Toggle
                  checked={rule.enabled}
                  disabled={busy}
                  onChange={(next) =>
                    void run(
                      () => updateStickerAction(initData, { command, patch: { enabled: next } }),
                      `/${command} sticker ${next ? "on" : "off"}`,
                    )
                  }
                />
              </div>
              <input
                className="input mt-2 h-10 w-full rounded-xl border-0 bg-base-100 font-mono text-xs"
                placeholder="sticker file_id"
                defaultValue={rule.stickerId ?? ""}
                onBlur={(event) => {
                  const value = event.target.value.trim();
                  if (value === (rule.stickerId ?? "")) return;
                  void run(() =>
                    updateStickerAction(initData, { command, patch: { stickerId: value || null } }),
                  );
                }}
              />
              {(
                <label className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className="text-base-content/60">Only when net owed ≥</span>
                  <input
                    className="input h-10 w-24 rounded-xl border-0 bg-base-100 text-right"
                    inputMode="decimal"
                    defaultValue={rule.minNetOwed ?? ""}
                    onBlur={(event) => {
                      const raw = event.target.value.trim();
                      const next = raw === "" ? null : Number(raw);
                      if (next === (rule.minNetOwed ?? null)) return;
                      void run(() =>
                        updateStickerAction(initData, { command, patch: { minNetOwed: next } }),
                      );
                    }}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

function WordsSheet({ open, onClose, data, busy, run }: SheetProps & { data: MorePayload }) {
  const { initData, session } = useMiniApp();
  const [groupId, setGroupId] = useState("");
  const users = data.users.filter(
    (user) => user.telegram_user_id && user.telegram_user_id !== session?.user.id,
  );
  return (
    <Sheet open={open} onClose={onClose} title="Lesson recipients" subtitle="Who gets the 08:19 word">
      <Group>
        {users.length === 0 ? (
          <EmptyState>No linked users.</EmptyState>
        ) : (
          users.map((user) => {
            const id = user.telegram_user_id!;
            const selected = data.wordRecipients.userIds.includes(id);
            const name = [user.first_name, user.last_name].filter(Boolean).join(" ");
            return (
              <Row
                key={id}
                leading={<Avatar label={name || "?"} seed={user.shortcode ?? String(id)} size="sm" />}
                title={user.shortcode ? `${user.shortcode} · ${name}` : name}
                subtitle={user.telegram_username ? `@${user.telegram_username}` : undefined}
                trailing={
                  <Toggle
                    checked={selected}
                    disabled={busy}
                    onChange={() => void run(() => toggleWordUserAction(initData, id), null)}
                  />
                }
              />
            );
          })
        )}
      </Group>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-base-content/45">
        Group chats
      </p>
      <Group>
        {data.wordRecipients.groupIds.map((id) => (
          <Row
            key={id}
            title={<code className="text-sm">{id}</code>}
            trailing={
              <button
                type="button"
                className="btn btn-ghost btn-sm text-error"
                disabled={busy}
                onClick={() => void run(() => removeWordGroupAction(initData, id), "Chat removed")}
              >
                Remove
              </button>
            }
          />
        ))}
        <form
          className="mini-row"
          onSubmit={(event) => {
            event.preventDefault();
            const id = groupId.trim();
            if (!id) return;
            void run(() => addWordGroupAction(initData, id), "Chat added").then((ok) => {
              if (ok) setGroupId("");
            });
          }}
        >
          <input
            className="min-w-0 flex-1 bg-transparent font-mono outline-none"
            placeholder="-1001234567890"
            inputMode="numeric"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !groupId.trim()}>
            Add
          </button>
        </form>
      </Group>
      <div className="h-2" />
    </Sheet>
  );
}

function JobsSheet({ open, onClose, busy, run }: SheetProps) {
  const { initData } = useMiniApp();
  const [armed, setArmed] = useState<CronJob | null>(null);
  return (
    <Sheet
      open={open}
      onClose={() => {
        setArmed(null);
        onClose();
      }}
      title="Run a job now"
      subtitle="These send real Telegram messages"
    >
      <Group>
        {CRON_JOBS.map(([job, label, hint]) => (
          <Row
            key={job}
            title={label}
            subtitle={hint}
            trailing={
              armed === job ? (
                <button
                  type="button"
                  className="btn btn-warning btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    await run(() => runCronAction(initData, job), `${label} done`);
                    setArmed(null);
                  }}
                >
                  {busy ? "Running…" : "Confirm"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => setArmed(job)}
                >
                  Run
                </button>
              )
            }
          />
        ))}
      </Group>
      <div className="h-2" />
    </Sheet>
  );
}

function UsersSheet({ open, onClose, data, busy, run }: SheetProps & { data: MorePayload }) {
  const { initData } = useMiniApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  return (
    <Sheet open={open} onClose={onClose} title="Users & shortcodes" subtitle="Tap a shortcode to rename it">
      <Group>
        {data.users.map((user) => {
          const name = [user.first_name, user.last_name].filter(Boolean).join(" ");
          const key = `${user.shortcode}-${user.telegram_user_id}`;
          const isEditing = editing === user.shortcode && user.shortcode !== null;
          return isEditing ? (
            <form
              key={key}
              className="mini-row"
              onSubmit={async (event) => {
                event.preventDefault();
                const next = value.trim().toUpperCase();
                if (!next || next === user.shortcode) {
                  setEditing(null);
                  return;
                }
                const ok = await run(
                  () =>
                    updateUserAction(initData, {
                      shortcode: user.shortcode!,
                      field: "shortcode",
                      value: next,
                    }),
                  `${user.shortcode} → ${next}`,
                );
                if (ok) setEditing(null);
              }}
            >
              <input
                autoFocus
                className="input h-10 min-w-0 flex-1 rounded-xl border-0 bg-base-100 uppercase"
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                Save
              </button>
            </form>
          ) : (
            <Row
              key={key}
              onClick={
                user.shortcode
                  ? () => {
                      setEditing(user.shortcode);
                      setValue(user.shortcode ?? "");
                    }
                  : undefined
              }
              leading={<Avatar label={name || "?"} seed={user.shortcode ?? name} size="sm" />}
              title={
                <>
                  <span className="font-semibold">{user.shortcode ?? "—"}</span>
                  <span className="ml-1.5 text-base-content/55">{name}</span>
                </>
              }
              subtitle={user.telegram_username ? `@${user.telegram_username}` : "no username"}
              trailing={user.shortcode ? <span className="text-sm text-primary">Rename</span> : undefined}
            />
          );
        })}
      </Group>
      <div className="h-2" />
    </Sheet>
  );
}
