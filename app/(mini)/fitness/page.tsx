"use client";

import { useMemo, useState } from "react";
import { logFitnessAction, setGymReminderAction } from "@/app/actions/mini";
import { OwnerGuard } from "@/components/mini/owner-guard";
import {
  Chip,
  EmptyState,
  ErrorBanner,
  Group,
  LoadingBlock,
  PageHeader,
  Row,
  SectionTitle,
  Segmented,
  Toggle,
} from "@/components/mini/ui";
import { useMiniApp } from "@/components/mini/provider";
import { useMiniGet } from "@/components/mini/use-mini-get";
import { useOwnerAction } from "@/components/mini/use-owner-action";
import type { GymStatus } from "@/lib/fitness-log";
import type { getFitnessPayload } from "@/lib/mini-app/queries";

type FitnessPayload = Awaited<ReturnType<typeof getFitnessPayload>>;

const GYM_SESSIONS = [
  "chest",
  "shoulder",
  "back",
  "triceps",
  "biceps",
  "legs",
  "chest & triceps",
  "back & biceps",
  "cardio",
] as const;

const MINUTE_PRESETS = [30, 45, 60, 90];

const STATUS_LABEL: Record<GymStatus, string> = {
  gym: "💪 Gym",
  rest: "😴 Rest",
  skip: "⏭ Skip",
};

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function cellClass(status: string | undefined, future: boolean) {
  if (future) return "bg-transparent";
  if (status === "gym") return "bg-success";
  if (status === "rest") return "bg-base-content/20";
  if (status === "skip") return "bg-warning";
  return "bg-base-content/5";
}

export default function FitnessPage() {
  const { initData } = useMiniApp();
  const { data, error, loading, reload } = useMiniGet<FitnessPayload>(
    "/api/mini/owner/fitness",
  );
  const { busy, run } = useOwnerAction(reload);

  const [logDate, setLogDate] = useState<string | null>(null);
  const [weight, setWeight] = useState<string | null>(null);
  const [status, setStatus] = useState<GymStatus | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const today = data?.today ?? "";
  const dateValue = logDate ?? today;
  // Prefill from the log for the chosen date, else the latest weight.
  const existing = data?.history.find((log) => log.log_date === dateValue) ?? null;
  const latest = data?.history[0] ?? null;
  const weightValue = weight ?? (existing ? String(existing.weight_kg) : latest ? String(latest.weight_kg) : "");
  const statusValue: GymStatus = status ?? existing?.gym_status ?? "gym";
  const sessionValue = session ?? existing?.gym_session ?? "chest";
  const minutesValue = minutes ?? (existing?.gym_minutes ? String(existing.gym_minutes) : "45");

  const stats = useMemo(() => {
    if (!data || data.history.length === 0) return null;
    const sorted = [...data.history].sort((a, b) => b.log_date.localeCompare(a.log_date));
    const current = sorted[0];
    const weekAgo = sorted.find((log) => log.log_date <= addDays(current.log_date, -7));
    const since28 = addDays(data.today, -28);
    const gymDays = sorted.filter((log) => log.log_date > since28 && log.gym_status === "gym").length;
    return {
      current: current.weight_kg,
      weekDelta: weekAgo ? current.weight_kg - weekAgo.weight_kg : null,
      gymDays,
    };
  }, [data]);

  const activityMap = new Map<string, GymStatus>();
  if (data) {
    for (const log of data.history) {
      activityMap.set(addDays(log.log_date, -1), log.gym_status);
    }
  }
  const weeks = data?.weeks ?? 12;
  const gridStart = data
    ? (() => {
        const [y, m, d] = data.today.split("-").map(Number);
        const date = new Date(Date.UTC(y, m - 1, d));
        const sundayZero = date.getUTCDay();
        const mondayZero = sundayZero === 0 ? 6 : sundayZero - 1;
        return addDays(data.today, -mondayZero - (weeks - 1) * 7);
      })()
    : null;
  const activityEnd = data ? addDays(data.today, -1) : null;

  function nudgeWeight(delta: number) {
    const current = Number(weightValue) || 0;
    setWeight((Math.round((current + delta) * 10) / 10).toFixed(1));
  }

  async function save() {
    const ok = await run(
      () =>
        logFitnessAction(initData, {
          logDate: dateValue,
          weightKg: Number(weightValue),
          gymStatus: statusValue,
          gymSession: sessionValue,
          gymMinutes: Number(minutesValue),
        }),
      `Logged ${dayLabel(dateValue, today).toLowerCase()}`,
    );
    if (ok) {
      setWeight(null);
      setStatus(null);
      setSession(null);
      setMinutes(null);
    }
  }

  const todayLog = data?.log ?? null;

  return (
    <OwnerGuard>
      <PageHeader
        title="Fitness"
        subtitle={
          todayLog
            ? `Today logged · ${todayLog.weight_kg.toFixed(1)} kg`
            : "Not logged today yet"
        }
      />
      {error && !data ? <ErrorBanner message={error} onRetry={() => void reload()} /> : null}
      {loading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          {stats ? (
            <div className="mb-5 grid grid-cols-3 gap-2">
              <Stat label="Weight" value={`${stats.current.toFixed(1)}`} unit="kg" />
              <Stat
                label="7-day"
                value={
                  stats.weekDelta === null
                    ? "—"
                    : `${stats.weekDelta > 0 ? "+" : stats.weekDelta < 0 ? "−" : ""}${Math.abs(stats.weekDelta).toFixed(1)}`
                }
                unit={stats.weekDelta === null ? "" : "kg"}
              />
              <Stat label="Gym · 4 wk" value={String(stats.gymDays)} unit="days" />
            </div>
          ) : null}

          <section className="rounded-3xl bg-base-200 p-4">
            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
              <Chip active={dateValue === today} onClick={() => { setLogDate(null); setShowDatePicker(false); }}>
                Today
              </Chip>
              <Chip
                active={dateValue === addDays(today, -1)}
                onClick={() => { setLogDate(addDays(today, -1)); setShowDatePicker(false); }}
              >
                Yesterday
              </Chip>
              <Chip
                active={showDatePicker || (dateValue !== today && dateValue !== addDays(today, -1))}
                onClick={() => setShowDatePicker(true)}
              >
                {dateValue !== today && dateValue !== addDays(today, -1)
                  ? dayLabel(dateValue, today)
                  : "Other day…"}
              </Chip>
            </div>
            {showDatePicker ? (
              <input
                className="input mt-2 h-11 w-full rounded-xl border-0 bg-base-100"
                type="date"
                max={today}
                value={dateValue}
                onChange={(event) => setLogDate(event.target.value || null)}
              />
            ) : null}

            <p className="mb-1 mt-4 text-xs font-medium text-base-content/55">Weight</p>
            <div className="flex items-center gap-2">
              <StepButton label="−" onClick={() => nudgeWeight(-0.1)} />
              <label className="flex flex-1 items-baseline justify-center gap-1 rounded-2xl bg-base-100 px-3 py-2">
                <input
                  className="tabular w-24 bg-transparent text-center text-3xl font-semibold outline-none"
                  style={{ fontSize: "1.875rem" }}
                  inputMode="decimal"
                  placeholder="0.0"
                  value={weightValue}
                  onChange={(event) => setWeight(event.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))}
                />
                <span className="text-base-content/45">kg</span>
              </label>
              <StepButton label="+" onClick={() => nudgeWeight(0.1)} />
            </div>

            <p className="mb-1 mt-4 text-xs font-medium text-base-content/55">
              {dateValue === today ? "Yesterday's gym" : "Gym the day before"}
            </p>
            <Segmented
              options={(["gym", "rest", "skip"] as const).map((key) => [key, STATUS_LABEL[key]] as const)}
              value={statusValue}
              onChange={setStatus}
            />

            {statusValue === "gym" ? (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {GYM_SESSIONS.map((name) => (
                    <Chip key={name} active={sessionValue === name} onClick={() => setSession(name)}>
                      {name}
                    </Chip>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {MINUTE_PRESETS.map((value) => (
                    <Chip
                      key={value}
                      active={minutesValue === String(value)}
                      onClick={() => setMinutes(String(value))}
                    >
                      {value}m
                    </Chip>
                  ))}
                  <input
                    className="input h-10 w-20 rounded-full border-0 bg-base-100 text-center"
                    inputMode="numeric"
                    aria-label="Minutes"
                    value={minutesValue}
                    onChange={(event) => setMinutes(event.target.value.replace(/[^0-9]/g, ""))}
                  />
                </div>
              </>
            ) : null}

            <button
              type="button"
              className="btn btn-primary mt-5 h-12 w-full rounded-xl text-base"
              disabled={busy || !(Number(weightValue) > 0)}
              onClick={() => void save()}
            >
              {busy ? "Saving…" : existing ? `Update ${dayLabel(dateValue, today).toLowerCase()}` : `Log ${dayLabel(dateValue, today).toLowerCase()}`}
            </button>
          </section>

          {gridStart && activityEnd ? (
            <>
              <SectionTitle>Last {weeks} weeks</SectionTitle>
              <div className="rounded-2xl bg-base-200 p-3">
                <div className="flex justify-between gap-[3px]">
                  {Array.from({ length: weeks }).map((_, week) => {
                    const weekStart = addDays(gridStart, week * 7);
                    return (
                      <div key={weekStart} className="flex flex-1 flex-col gap-[3px]">
                        {Array.from({ length: 7 }).map((__, dow) => {
                          const date = addDays(weekStart, dow);
                          const future = date > activityEnd;
                          return (
                            <div
                              key={date}
                              title={`${date} · ${activityMap.get(date) ?? "no log"}`}
                              className={`aspect-square w-full rounded-[3px] ${cellClass(activityMap.get(date), future)}`}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex gap-4 text-xs text-base-content/55">
                  <Legend className="bg-success" label="Gym" />
                  <Legend className="bg-base-content/20" label="Rest" />
                  <Legend className="bg-warning" label="Skip" />
                  <Legend className="bg-base-content/5" label="No log" />
                </div>
              </div>
            </>
          ) : null}

          <SectionTitle>History</SectionTitle>
          <Group>
            {data.history.length === 0 ? (
              <EmptyState>No logs yet.</EmptyState>
            ) : (
              data.history.slice(0, 10).map((log) => (
                <Row
                  key={log.id}
                  onClick={() => {
                    setLogDate(log.log_date === today ? null : log.log_date);
                    setShowDatePicker(log.log_date !== today && log.log_date !== addDays(today, -1));
                    setWeight(null);
                    setStatus(null);
                    setSession(null);
                    setMinutes(null);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  title={dayLabel(log.log_date, today)}
                  subtitle={`${STATUS_LABEL[log.gym_status]}${log.gym_session ? ` · ${log.gym_session}` : ""}${log.gym_minutes ? ` · ${log.gym_minutes}m` : ""}`}
                  trailing={<span className="tabular font-semibold">{log.weight_kg.toFixed(1)} kg</span>}
                />
              ))
            )}
          </Group>

          <SectionTitle>Settings</SectionTitle>
          <Group className="mb-4">
            <Row
              title="Weekday gym motivation"
              subtitle="Dino DMs you a nudge on weekdays"
              trailing={
                <Toggle
                  checked={data.gymReminderEnabled}
                  disabled={busy}
                  onChange={(next) =>
                    void run(
                      () => setGymReminderAction(initData, next),
                      next ? "Gym nudges on" : "Gym nudges off",
                    )
                  }
                />
              }
            />
          </Group>
        </>
      )}
    </OwnerGuard>
  );
}

function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  tone?: string;
}) {
  return (
    <div className="rounded-2xl bg-base-200 px-3 py-2.5">
      <p className="text-xs text-base-content/50">{label}</p>
      <p className={`tabular text-lg font-semibold ${tone ?? ""}`}>
        {value}
        {unit ? <span className="ml-0.5 text-xs font-normal text-base-content/45">{unit}</span> : null}
      </p>
    </div>
  );
}

function StepButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pressable flex size-14 shrink-0 items-center justify-center rounded-2xl bg-base-100 text-2xl font-semibold"
      aria-label={label === "+" ? "Add 0.1 kg" : "Subtract 0.1 kg"}
    >
      {label}
    </button>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`size-2.5 rounded-[2px] ${className}`} />
      {label}
    </span>
  );
}
