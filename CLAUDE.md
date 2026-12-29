# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

A personal Telegram assistant ("Dino") built on Next.js 16 (App Router) and deployed to Vercel. It has three parts:

- a grammY bot that handles webhooks,
- a Telegram Mini App, which is the Next.js UI under `app/(mini)`,
- Vercel cron jobs.

It tracks debts and deposits, YouTube-subscription fee sharing, fitness logs, todos and reminders, and daily English words. The data lives in Neon Postgres and is accessed through Drizzle.

## Commands

The package manager is pnpm. CI uses pnpm 10 on Node 22.

- `pnpm dev`: start the dev server. Open `http://localhost:3000` to preview the Mini App as a mocked owner, or add `?as=user` to preview it as a public user.
- `pnpm test`: run all tests once with Vitest. These are the only checks CI runs.
- `pnpm vitest run lib/__tests__/todos.test.ts`: run a single test file. Add `-t "name"` to run a single test.
- `pnpm lint`: run ESLint.
- `pnpm build`: build the app.
- `pnpm db:apply-schema`: run every `drizzle/*.sql` file in order against `DATABASE_URL` from `.env.local`.
- `pnpm db:generate`: generate SQL with drizzle-kit.
- `pnpm db:studio`: open Drizzle Studio.

A push to `main` runs the tests and then deploys to Vercel production through GitHub Actions.

## Architecture

**Everything goes through `lib/`.** The route handlers in `app/api` are thin. They authenticate the request and then call a function in `lib/`. The bot, the cron routes and the Mini App share the same domain modules, for example `debt.ts`, `deposit.ts`, `youtube-fee.ts`, `fitness-log.ts`, `todos.ts` and `reminders.ts`.

**Bot (`lib/bot.ts`).** One large file builds the grammY `Bot` when it is imported. On import it also registers the command list and the Mini App menu button. `app/api/telegram/route.ts` only wraps the bot in `webhookCallback`. Owner-only features check `OWNER_TELEGRAM_ID`. Multi-step flows, such as the task wizard (`task-wizard.ts`) and fitness logging, are DB-backed session state machines. A single `message:text` handler routes the owner's free text to them. Inline buttons use callback-data prefixes, such as `om:` for the owner menu (`owner-menu.ts`), `sc:`, `tk:`, and the reminder-done prefix.

**Crons.** `vercel.json` sets the schedules. The times are in UTC, but the domain logic works in `Asia/Phnom_Penh` time. Each `app/api/cron/*/route.ts` checks `Authorization: Bearer $CRON_SECRET` (when that variable is set), accepts `?dry_run=true`, and calls a `run*Cron` function in `lib/cron-jobs.ts` that returns a `CronJobResult`. The owner can also start the same runners from the bot. For that reason, `cron-jobs.ts` loads `./bot` with a dynamic `import()`, which avoids a circular import. Keep it that way.

**Mini App.** The pages in `app/(mini)` are client components. They get `initData` from the Telegram WebApp SDK (types are in `types/telegram-web-app.d.ts`) and send it in two ways:
- reads go through `fetch` to `app/api/mini/**` with the header `Authorization: tma <initData>` (see `components/mini/api.ts` and `use-mini-get.ts`);
- writes go through the server actions in `app/actions/mini.ts`, which take `initData` as their first argument.

`lib/mini-app/auth.ts` checks the initData HMAC against `BOT_TOKEN`. Outside production it also accepts the mock values `dev`, `dev:owner` and `dev:user`. Owner routes live under `api/mini/owner/*` and call `ownerSessionFromRequest`; owner server actions call `runOwner` → `requireMiniOwner`. Reads are in `lib/mini-app/queries.ts` and writes are in `lib/mini-app/mutations.ts`. The UI uses Tailwind v4 and daisyUI 5.

**Database.** `lib/db/index.ts` exposes a lazy `getDb()` that returns a Drizzle client on the neon-http driver, with the schema in `lib/db/schema.ts`. Balance changes that must be atomic go through Postgres functions, called from `lib/db/rpc.ts` (`increment_owes_me`, `increment_deposit_balance`, and others). Those functions are defined in the SQL migrations.

**Migrations.** The real migrations are the hand-written files in `drizzle/NNNN_*.sql`. They must be idempotent (`IF NOT EXISTS` and similar), because `db:apply-schema` runs all of them every time. `supabase/migrations/` is history from before the move to Neon. The `db:copy-supabase` and `db:verify` scripts were for the one-time Supabase → Neon copy.

**Tests.** They live in `lib/__tests__/` and run in the node environment with globals enabled. A test that touches the DB mocks `../db` through `vi.hoisted` and `vi.mock`, so no test hits a real database.

## Notes

- The env vars are listed in `.env.example`: `BOT_TOKEN`, `WEBHOOK_URL` (the HTTPS origin of the Mini App, without `/api/telegram`), `OWNER_TELEGRAM_ID`, `YOUTUBE_GROUP_CHAT_ID`, `CRON_SECRET` and `DATABASE_URL`.
- Payment QR images live in `data/` and are listed in `PAYMENT_QRS` in `lib/payment-qr.ts`. The first entry is the default, which `/qr`, the YouTube reminder and the Mini App use. When there is more than one, `qr:<id>` buttons swap the image in place.
- Video links (`lib/video-links.ts`): in groups turned on with `/videolinks on`, and in private chats with Dino, TikTok and Facebook reel links get the video posted back. Private chats are on for everyone by default; `/videolinks dm off` (config key `video_links_dm_enabled`) limits them to the owner. `videoLinksAllowed` decides. TikTok goes through tikwm.com, Facebook through the public page HTML, and the optional `COBALT_API_URL`/`COBALT_API_KEY` cobalt instance is the fallback for both. The download runs in `after()` so the webhook answers first. Each link gets a status reply (received → download % → sending) that is deleted once the video is posted, or turned into the error. All of one message's links share a 50 s budget (`VIDEO_LINK_TIME_BUDGET_MS`), under the webhook route's `maxDuration = 60`: fetches and the Telegram upload are aborted at the deadline so the status can still say it timed out. The video's width and height come from its MP4 header (`lib/mp4-info.ts`); without them Telegram shows it as a square. TikTok's HD file is often H.265, which many Telegram apps can't play; when the MP4's codec (`stsd`) is `hvc1`/`hev1`, Dino sends tikwm's H.264 `play` file instead. The codec, size and shape come from a Range request for the file's first 512 KB (`probeVideo`), so nothing is downloaded twice. Videos up to 20 MB are sent to Telegram as a URL, which Telegram fetches itself; bigger files, files whose header isn't at the start, or a URL Telegram refuses are downloaded and uploaded instead. The log and the timeout message list how long each step took. The bot must have privacy mode off, or be a group admin, to see the links.
- Word of the day (`lib/word-of-the-day.ts`): Cambridge first (`cambridge-word.ts`, scraped HTML). Cambridge can answer Vercel with a 403, so any Cambridge failure falls back to Merriam-Webster's public RSS feed (`merriam-word.ts`), with audio from the word's Merriam-Webster page, or from dictionaryapi.dev when that fails. The owner's report says when the backup was used.
- The README mentions `data/debts.json`, but that file is out of date. Debts are stored in Postgres.
