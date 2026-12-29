"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { cancelTodoAction, setTodoDoneAction } from "@/app/actions/mini";
import { miniGetBlob } from "@/components/mini/api";
import { SnapshotCards } from "@/components/mini/snapshot-cards";
import { Money } from "@/components/mini/money";
import { TodoItem } from "@/components/mini/todo-item";
import { AddDebtSheet } from "@/components/mini/ledger-sheets";
import {
  Avatar,
  ErrorBanner,
  Group,
  IconPlus,
  LoadingBlock,
  PageHeader,
  Row,
  SectionTitle,
} from "@/components/mini/ui";
import { useOwnerAction } from "@/components/mini/use-owner-action";
import { useMiniApp } from "@/components/mini/provider";
import { useMiniGet } from "@/components/mini/use-mini-get";
import {
  applyTodoDone,
  formatHeadingDate,
  formatReminderGlance,
  removeTodo,
} from "@/lib/mini-app/todo-display";
import type { getHomePayload } from "@/lib/mini-app/queries";
import type { TodoRecord } from "@/lib/todos";

type HomePayload = Awaited<ReturnType<typeof getHomePayload>>;

const HOME_OPEN_CAP = 6;
const HOME_PEOPLE_CAP = 4;

export default function HomePage() {
  const { data, error, loading, reload, setData } = useMiniGet<HomePayload>(
    "/api/mini/home",
  );

  if (loading || !data) {
    return (
      <>
        <PageHeader title="Dino" subtitle="Your tab with Vannyou" />
        {error ? <ErrorBanner message={error} /> : <LoadingBlock />}
      </>
    );
  }

  if (data.kind === "user") {
    return (
      <>
        <PageHeader
          title={`Hey ${data.snapshot.name || "there"}`}
          subtitle="Here's your current tab"
        />
        {error ? <ErrorBanner message={error} /> : null}
        <SnapshotCards snapshot={data.snapshot} />
        {data.snapshot.netOwed > 0 ? (
          <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] mt-4">
            <Link href="/pay" className="btn btn-primary h-12 w-full rounded-xl text-base shadow-lg">
              Pay with KHQR
            </Link>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <OwnerHome
      data={data}
      error={error}
      setData={setData}
      reload={reload}
    />
  );
}

function OwnerHome({
  data,
  error,
  setData,
  reload,
}: {
  data: Extract<HomePayload, { kind: "owner" }>;
  error: string | null;
  setData: Dispatch<SetStateAction<HomePayload | null>>;
  reload: (opts?: { silent?: boolean }) => Promise<void>;
}) {
  const router = useRouter();
  const { initData, haptic, session } = useMiniApp();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [debtOpen, setDebtOpen] = useState(false);
  const { busy, run } = useOwnerAction(reload);

  async function toggleTodo(todo: TodoRecord) {
    const nextDone = !todo.done;
    setBusyId(todo.id);
    setData((current) => {
      if (!current || current.kind !== "owner") return current;
      return {
        ...current,
        todayTodos: applyTodoDone(current.todayTodos, todo.id, nextDone),
      };
    });
    const result = await setTodoDoneAction(initData, todo.id, nextDone);
    setBusyId(null);
    if (!result.ok) {
      haptic("error");
      await reload({ silent: true });
      return;
    }
    haptic("success");
  }

  async function deleteTodo(todo: TodoRecord) {
    setData((current) => {
      if (!current || current.kind !== "owner") return current;
      return {
        ...current,
        todayTodos: removeTodo(current.todayTodos, todo.id),
      };
    });
    const result = await cancelTodoAction(initData, todo.id);
    if (!result.ok) {
      haptic("error");
      await reload({ silent: true });
      return;
    }
    haptic("success");
  }

  const { open, doneToday } = data.todayTodos;
  const visibleOpen = open.slice(0, HOME_OPEN_CAP);
  const hiddenOpen = open.length - visibleOpen.length;
  const topOwing = data.allowe.rows.slice(0, HOME_PEOPLE_CAP);
  const fitness = data.fitness;

  return (
    <>
      {error ? <ErrorBanner message={error} onRetry={() => void reload()} /> : null}

      <header className="mb-4">
        <p className="text-sm text-base-content/50">{formatHeadingDate()}</p>
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">
          {greeting()}
          {session?.user.firstName ? `, ${session.user.firstName}` : ""}
        </h1>
      </header>

      <div className="mb-6 grid grid-cols-4 gap-2">
        <QuickAction label="Debt" tone="bg-error/10 text-error" onClick={() => setDebtOpen(true)}>
          <IconPlus />
        </QuickAction>
        <QuickAction label="To-do" tone="bg-primary/10 text-primary" href="/tasks?new=1">
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="8.5" />
            <path d="m8.5 12 2.5 2.5 4.5-5" />
          </svg>
        </QuickAction>
        <QuickAction label="Remind" tone="bg-warning/15 text-warning" href="/tasks?view=reminders">
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" />
            <path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
        </QuickAction>
        <QuickAction label="Weight" tone="bg-success/10 text-success" href="/fitness">
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 8v8M18 8v8M9 12h6M4 10v4M20 10v4" />
          </svg>
        </QuickAction>
      </div>

      <section className="mb-6">
        <div className="mb-1 flex items-end justify-between gap-3 px-1">
          <h2 className="text-xl font-semibold tracking-tight">Today</h2>
          <Link href="/tasks" className="text-sm text-primary">
            {open.length > 0 ? `${open.length} open` : "Open tasks"}
          </Link>
        </div>

        {open.length === 0 ? (
          <Link href="/tasks?new=1" className="block rounded-2xl bg-base-200 px-4 py-4 text-sm text-base-content/55">
            {doneToday.length > 0
              ? `✓ ${doneToday.length} done today. Add the next one →`
              : "Nothing due today. Add a to-do →"}
          </Link>
        ) : (
          <ul>
            {visibleOpen.map((todo) => (
              <TodoItem
                key={todo.id}
                todo={todo}
                lists={[]}
                expanded={false}
                busy={busyId === todo.id}
                onToggle={() => void toggleTodo(todo)}
                onExpand={() => router.push("/tasks")}
                onSwipeDelete={() => void deleteTodo(todo)}
              />
            ))}
          </ul>
        )}

        {hiddenOpen > 0 || (open.length > 0 && doneToday.length > 0) ? (
          <Link href="/tasks" className="mt-2 inline-block px-1 text-sm text-base-content/50">
            {hiddenOpen > 0 ? `+${hiddenOpen} more` : null}
            {hiddenOpen > 0 && doneToday.length > 0 ? " · " : null}
            {doneToday.length > 0 ? `${doneToday.length} done` : null}
          </Link>
        ) : null}
      </section>

      <div className="mb-6 grid grid-cols-2 gap-2">
        <Link href="/people" className="pressable rounded-2xl bg-base-200 px-4 py-3">
          <p className="text-xs font-medium text-base-content/50">Owed to you</p>
          <p className="tabular text-xl font-semibold text-error">
            <Money amount={data.allowe.grandTotal} />
          </p>
          <p className="text-xs text-base-content/45">
            {data.allowe.rows.length} {data.allowe.rows.length === 1 ? "person" : "people"}
          </p>
        </Link>
        <Link href="/fitness" className="pressable rounded-2xl bg-base-200 px-4 py-3">
          <p className="text-xs font-medium text-base-content/50">Weight today</p>
          <p className="tabular text-xl font-semibold">
            {fitness ? `${fitness.weight_kg.toFixed(1)} kg` : <span className="text-primary">Log it →</span>}
          </p>
          <p className="text-xs text-base-content/45">
            {fitness ? `gym: ${fitness.gym_status}` : "not logged yet"}
          </p>
        </Link>
      </div>

      {topOwing.length > 0 ? (
        <>
          <SectionTitle
            action={
              <Link href="/people" className="text-sm text-primary">
                All
              </Link>
            }
          >
            Who owes you
          </SectionTitle>
          <Group className="mb-6">
            {topOwing.map((row) => (
              <Row
                key={row.shortcode}
                href={`/people/${row.shortcode}`}
                leading={<Avatar label={row.name || row.shortcode} seed={row.shortcode} size="sm" />}
                title={
                  <>
                    <span className="font-semibold">{row.shortcode}</span>
                    <span className="ml-1.5 text-base-content/55">{row.name}</span>
                  </>
                }
                trailing={<Money amount={row.netTotal} className="tabular font-semibold text-error" />}
                chevron
              />
            ))}
          </Group>
        </>
      ) : null}

      {data.remindersDueSoon.length > 0 ? (
        <>
          <SectionTitle
            action={
              <Link href="/tasks?view=reminders" className="text-sm text-primary">
                {data.reminderCount > data.remindersDueSoon.length ? `All ${data.reminderCount}` : "Manage"}
              </Link>
            }
          >
            Coming up
          </SectionTitle>
          <Group className="mb-6">
            {data.remindersDueSoon.map((reminder) => (
              <Row
                key={reminder.id}
                href="/tasks?view=reminders"
                title={reminder.title}
                trailing={
                  <span className="text-sm text-base-content/50">
                    {formatReminderGlance(reminder.remind_at)}
                  </span>
                }
              />
            ))}
          </Group>
        </>
      ) : null}

      {data.wordOfTheDay ? (
        <>
          <SectionTitle>Word of the day</SectionTitle>
          <section className="mb-4 rounded-2xl bg-base-200 px-4 py-3">
            <p className="text-xl font-semibold">{data.wordOfTheDay.word}</p>
            {data.wordOfTheDay.pronounciationRegion || data.wordOfTheDay.pronounciation ? (
              <p className="text-sm text-base-content/60">
                {[data.wordOfTheDay.pronounciationRegion, data.wordOfTheDay.pronounciation]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            ) : null}
            <p className="mt-1 text-sm">{data.wordOfTheDay.definition}</p>
            {data.wordOfTheDay.hasAudio ? <WordAudio initData={initData} /> : null}
          </section>
        </>
      ) : null}

      <AddDebtSheet open={debtOpen} onClose={() => setDebtOpen(false)} busy={busy} run={run} />
    </>
  );
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Asia/Phnom_Penh",
    }).format(new Date()),
  );
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function QuickAction({
  label,
  tone,
  href,
  onClick,
  children,
}: {
  label: string;
  tone: string;
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const inner = (
    <>
      <span className={`flex size-12 items-center justify-center rounded-2xl ${tone}`}>
        {children}
      </span>
      <span className="text-xs font-medium text-base-content/70">{label}</span>
    </>
  );
  const cls = "pressable flex flex-col items-center gap-1.5";
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}

function WordAudio({ initData }: { initData: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    void miniGetBlob("/api/mini/word-audio", initData)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [initData]);

  if (!src) return null;
  return <audio controls preload="none" src={src} className="mt-3 h-9 w-full" />;
}
