"use client";

import { useMemo, useState } from "react";
import { AddDebtSheet } from "@/components/mini/ledger-sheets";
import { Money } from "@/components/mini/money";
import { OwnerGuard } from "@/components/mini/owner-guard";
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  Group,
  IconPlus,
  IconSearch,
  LoadingBlock,
  PageHeader,
  Row,
  Segmented,
  SectionTitle,
} from "@/components/mini/ui";
import { useMiniGet } from "@/components/mini/use-mini-get";
import { useOwnerAction } from "@/components/mini/use-owner-action";
import { formatMoney } from "@/lib/mini-app/format";
import type { getPeoplePayload } from "@/lib/mini-app/queries";

type PeoplePayload = Awaited<ReturnType<typeof getPeoplePayload>>;
type Person = PeoplePayload["people"][number];

function displayName(person: Person): string {
  return [person.first_name, person.last_name].filter(Boolean).join(" ");
}

function detail(person: Person): string {
  const parts: string[] = [];
  const ledger = person.ledger;
  if (ledger?.unpaidDebt) parts.push(`debts ${formatMoney(ledger.unpaidDebt)}`);
  if (ledger?.youtubeUnpaidMonths) {
    parts.push(`${ledger.youtubeUnpaidMonths} YT month${ledger.youtubeUnpaidMonths > 1 ? "s" : ""}`);
  }
  if (ledger?.deposit) parts.push(`deposit ${formatMoney(ledger.deposit)}`);
  if (parts.length === 0 && person.telegram_username) parts.push(`@${person.telegram_username}`);
  return parts.join(" · ");
}

export default function PeoplePage() {
  const { data, error, loading, reload } = useMiniGet<PeoplePayload>(
    "/api/mini/owner/people",
  );
  const { busy, run } = useOwnerAction(reload);
  const [filter, setFilter] = useState<"owing" | "all">("owing");
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const { owing, others, unlinked, total } = useMemo(() => {
    const people = data?.people ?? [];
    const q = query.trim().toLowerCase();
    const match = (person: Person) =>
      !q ||
      [person.shortcode, person.first_name, person.last_name, person.telegram_username]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    const linked = people.filter((person) => person.shortcode);
    return {
      owing: linked.filter((person) => (person.ledger?.netTotal ?? 0) > 0 && match(person)),
      others: linked.filter((person) => (person.ledger?.netTotal ?? 0) <= 0 && match(person)),
      unlinked: people.filter((person) => !person.shortcode && match(person)),
      total: linked.reduce((sum, person) => sum + Math.max(0, person.ledger?.netTotal ?? 0), 0),
    };
  }, [data, query]);

  const owingCount = (data?.people ?? []).filter((person) => (person.ledger?.netTotal ?? 0) > 0).length;

  return (
    <OwnerGuard>
      <PageHeader
        title="People"
        subtitle={
          data ? (
            <>
              <Money amount={total} className="tabular font-semibold text-error" /> owed by{" "}
              {owingCount} {owingCount === 1 ? "person" : "people"}
            </>
          ) : (
            " "
          )
        }
        action={
          <button
            type="button"
            className="btn btn-primary btn-circle"
            aria-label="Add debt"
            onClick={() => setAddOpen(true)}
          >
            <IconPlus />
          </button>
        }
      />
      {error && !data ? <ErrorBanner message={error} onRetry={() => void reload()} /> : null}

      <div className="sticky top-0 z-10 -mx-3 mb-3 flex flex-col gap-2 bg-base-100/90 px-3 pb-2 pt-1 backdrop-blur">
        <label className="flex h-11 items-center gap-2 rounded-xl bg-base-200 px-3">
          <IconSearch className="size-4 text-base-content/40" />
          <input
            className="w-full bg-transparent outline-none"
            placeholder="Search name, code, @username"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button type="button" className="text-sm text-base-content/50" onClick={() => setQuery("")}>
              Clear
            </button>
          ) : null}
        </label>
        <Segmented
          size="sm"
          options={[
            ["owing", `Owing (${owingCount})`],
            ["all", "Everyone"],
          ]}
          value={query ? "all" : filter}
          onChange={setFilter}
        />
      </div>

      {loading || !data ? (
        <LoadingBlock />
      ) : (
        <>
          <Group>
            {owing.length === 0 ? (
              <EmptyState>{query ? "No one owing matches." : "Nobody owes you. 🎉"}</EmptyState>
            ) : (
              owing.map((person) => (
                <PersonRow key={person.shortcode} person={person} />
              ))
            )}
          </Group>

          {filter === "all" || query ? (
            <>
              {others.length > 0 ? (
                <>
                  <SectionTitle>Settled</SectionTitle>
                  <Group>
                    {others.map((person) => (
                      <PersonRow key={person.shortcode} person={person} />
                    ))}
                  </Group>
                </>
              ) : null}
              {unlinked.length > 0 ? (
                <>
                  <SectionTitle>No shortcode</SectionTitle>
                  <Group>
                    {unlinked.map((person) => (
                      <Row
                        key={`u-${person.telegram_user_id}`}
                        leading={<Avatar label={displayName(person) || "?"} size="sm" />}
                        title={displayName(person) || "Unlinked user"}
                        subtitle={person.telegram_username ? `@${person.telegram_username}` : undefined}
                      />
                    ))}
                  </Group>
                </>
              ) : null}
            </>
          ) : null}
          <div className="h-4" />
        </>
      )}

      <AddDebtSheet open={addOpen} onClose={() => setAddOpen(false)} busy={busy} run={run} />
    </OwnerGuard>
  );
}

function PersonRow({ person }: { person: Person }) {
  const net = person.ledger?.netTotal ?? 0;
  const name = displayName(person);
  return (
    <Row
      href={`/people/${person.shortcode}`}
      leading={<Avatar label={name || person.shortcode!} seed={person.shortcode!} />}
      title={
        <>
          <span className="font-semibold">{person.shortcode}</span>
          {name ? <span className="ml-1.5 text-base-content/55">{name}</span> : null}
        </>
      }
      subtitle={detail(person) || undefined}
      trailing={
        <Money
          amount={net}
          className={`tabular font-semibold ${net > 0 ? "text-error" : net < 0 ? "text-success" : "text-base-content/40"}`}
        />
      }
      chevron
    />
  );
}
