import { InputFile } from "grammy";
import {
  insertCurrentMonthForAll,
  buildReminderMessage,
  REMINDER_PARSE_MODE,
} from "./youtube-subscription";
import { getAllDepositTotals } from "./deposit";
import {
  getYoutubeReminderOwings,
  resolveYoutubeFeeAnnouncement,
  markYoutubeFeeScheduleAnnounced,
} from "./youtube-fee";
import {
  buildMorningReminderMessage,
  buildGymMotivationMessage,
  getLogForDate,
  isGymMotivationReminderEnabled,
  isWeekdayInPhnomPenh,
  todayInPhnomPenh,
} from "./fitness-log";
import {
  claimDueReminders,
  formatReminderMessage,
  listDueReminders,
  reminderDoneKeyboard,
} from "./reminders";
import { and, eq, sql } from "drizzle-orm";
import {
  formatWordLesson,
  formatWordOfTheDayReport,
} from "./cambridge-word";
import { fetchWordOfTheDay } from "./word-of-the-day";
import { getTodaysLessonWord, pickRandomLessonWord } from "./daily-word";
import {
  lessonChatIds,
  getWordRecipients,
  isWordLessonSentToOwner,
} from "./word-recipients";
import { getDb } from "./db";
import { words } from "./db/schema";
import type { CronJobResult } from "./cron-job-result";
import {
  defaultPaymentQr,
  paymentQrFile,
  paymentQrKeyboard,
} from "./payment-qr";
import { NEXT_STEP, nextStepsMarkup } from "./next-steps";

export type { CronJobResult } from "./cron-job-result";
export { formatCronJobReply } from "./cron-job-result";

async function getBotApi() {
  const { bot } = await import("./bot");
  return bot.api;
}

export async function runYoutubeReminderCron(options: {
  dryRun?: boolean;
  chatIdOverride?: string;
} = {}): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  const groupChatId =
    options.chatIdOverride ?? process.env.YOUTUBE_GROUP_CHAT_ID;
  if (!groupChatId) {
    return { ok: false, error: "YOUTUBE_GROUP_CHAT_ID is not set" };
  }

  if (!dryRun) await insertCurrentMonthForAll();
  const [owings, depositTotals, feeAnnouncement] = await Promise.all([
    getYoutubeReminderOwings(),
    getAllDepositTotals(),
    resolveYoutubeFeeAnnouncement(),
  ]);

  const qr = defaultPaymentQr();
  const file = paymentQrFile(qr);
  const caption = buildReminderMessage(owings, depositTotals, {
    feeAnnouncement: feeAnnouncement.text ?? undefined,
  });

  const api = await getBotApi();
  await api.sendPhoto(groupChatId, file, {
    caption,
    parse_mode: REMINDER_PARSE_MODE,
    reply_markup: paymentQrKeyboard(qr.id),
  });

  if (!dryRun && feeAnnouncement.scheduleIdToMark !== null) {
    await markYoutubeFeeScheduleAnnounced(feeAnnouncement.scheduleIdToMark);
  }

  return { ok: true, dryRun, chatId: groupChatId };
}

export async function runFitnessReminderCron(options: {
  dryRun?: boolean;
  force?: boolean;
} = {}): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  const force = options.force ?? false;

  const ownerId = process.env.OWNER_TELEGRAM_ID;
  if (!ownerId) {
    return { ok: false, error: "OWNER_TELEGRAM_ID is not set" };
  }

  const logDate = todayInPhnomPenh();
  const existing = await getLogForDate(logDate);
  if (!force && existing) {
    return {
      ok: true,
      dryRun,
      skipped: true,
      reason: "already_logged",
      logDate,
    };
  }

  const message = buildMorningReminderMessage();
  if (!dryRun) {
    const api = await getBotApi();
    await api.sendMessage(
      ownerId,
      message,
      nextStepsMarkup([NEXT_STEP.logFitness]),
    );
  }

  return {
    ok: true,
    dryRun,
    skipped: false,
    logDate,
    chatId: ownerId,
  };
}

export async function runGymMotivationCron(options: {
  dryRun?: boolean;
  force?: boolean;
} = {}): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  const force = options.force ?? false;

  const ownerId = process.env.OWNER_TELEGRAM_ID;
  if (!ownerId) {
    return { ok: false, error: "OWNER_TELEGRAM_ID is not set" };
  }

  if (!force && !isWeekdayInPhnomPenh()) {
    return { ok: true, dryRun, skipped: true, reason: "weekend" };
  }

  const enabled = await isGymMotivationReminderEnabled();
  if (!force && !enabled) {
    return { ok: true, dryRun, skipped: true, reason: "disabled" };
  }

  const message = buildGymMotivationMessage();
  if (!dryRun) {
    const api = await getBotApi();
    await api.sendMessage(ownerId, message);
  }

  return { ok: true, dryRun, skipped: false, chatId: ownerId };
}

function formatWordSummary(entry: {
  word: string;
  pronounciationRegion: string | null;
  pronounciation: string | null;
  definition: string;
}): string {
  const spoken = [entry.pronounciationRegion, entry.pronounciation]
    .filter(Boolean)
    .join(" ");
  const pronunciation = spoken ? ` [${spoken}]` : "";
  return `${entry.word}${pronunciation} — ${entry.definition}`;
}

async function sendWordOfTheDayReport(text: string): Promise<string | null> {
  const ownerId = process.env.OWNER_TELEGRAM_ID;
  if (!ownerId) return "OWNER_TELEGRAM_ID is not set";
  try {
    const api = await getBotApi();
    await api.sendMessage(ownerId, text, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Failed to message you";
  }
}

function withReportError(message: string, reportError: string | null): string {
  return reportError ? `${message} (could not message you: ${reportError})` : message;
}

export async function notifyOwnerWordOfTheDayFailure(message: string): Promise<void> {
  await sendWordOfTheDayReport(formatWordOfTheDayReport({ ok: false, error: message }));
}

export async function runWordOfTheDayCron(
  options: { dryRun?: boolean } = {},
): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  const ownerId = process.env.OWNER_TELEGRAM_ID;

  let entry;
  let note: string | null;
  try {
    ({ entry, note } = await fetchWordOfTheDay());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const reportError = dryRun
      ? null
      : await sendWordOfTheDayReport(
          formatWordOfTheDayReport({ ok: false, error: message }),
        );
    return {
      ok: false,
      dryRun,
      error: withReportError(message, reportError),
      chatId: ownerId,
    };
  }

  const summary = formatWordSummary(entry);

  let existing: { id: number } | undefined;
  try {
    const db = getDb();
    [existing] = await db
      .select({ id: words.id })
      .from(words)
      .where(
        and(
          eq(words.word, entry.word),
          sql`((${words.createdAt} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Phnom_Penh')::date = (NOW() AT TIME ZONE 'Asia/Phnom_Penh')::date`,
        ),
      )
      .limit(1);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const reportError = dryRun
      ? null
      : await sendWordOfTheDayReport(
          formatWordOfTheDayReport({ ok: false, entry, error: message }),
        );
    return {
      ok: false,
      dryRun,
      error: withReportError(message, reportError),
      summary,
      chatId: ownerId,
    };
  }

  const db = getDb();

  if (existing) {
    const reportError = dryRun
      ? null
      : await sendWordOfTheDayReport(
          formatWordOfTheDayReport({ ok: true, skipped: true, entry, note }),
        );
    if (reportError) {
      return { ok: false, dryRun, error: reportError, summary, chatId: ownerId };
    }
    return {
      ok: true,
      dryRun,
      skipped: true,
      reason: "already_saved",
      summary,
      chatId: ownerId,
    };
  }

  if (!dryRun) {
    try {
      await db.insert(words).values({
        word: entry.word,
        definition: entry.definition,
        pronounciationRegion: entry.pronounciationRegion,
        pronounciation: entry.pronounciation,
        pronounciationAudio: entry.audio,
        sourceUrl: entry.sourceUrl,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      const reportError = await sendWordOfTheDayReport(
        formatWordOfTheDayReport({ ok: false, entry, error: message }),
      );
      return {
        ok: false,
        dryRun,
        error: withReportError(message, reportError),
        summary,
        chatId: ownerId,
      };
    }

    const reportError = await sendWordOfTheDayReport(
      formatWordOfTheDayReport({ ok: true, entry, note }),
    );
    if (reportError) {
      return { ok: false, dryRun, error: reportError, summary, chatId: ownerId };
    }
  }

  return { ok: true, dryRun, skipped: false, summary, chatId: ownerId };
}

export async function runRandomWordCron(
  options: { dryRun?: boolean; random?: boolean } = {},
): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  const random = options.random ?? false;
  const ownerId = process.env.OWNER_TELEGRAM_ID;
  if (!ownerId) {
    return { ok: false, error: "OWNER_TELEGRAM_ID is not set" };
  }

  const entry = random ? await pickRandomLessonWord() : await getTodaysLessonWord();

  if (!entry) {
    return {
      ok: true,
      dryRun,
      skipped: true,
      reason: random ? "no_words" : "no_word_today",
    };
  }

  const summary = formatWordSummary(entry);
  const chatIds = lessonChatIds(
    ownerId,
    await getWordRecipients(),
    await isWordLessonSentToOwner(),
  );
  if (chatIds.length === 0) {
    return { ok: true, dryRun, skipped: true, reason: "owner_off", summary };
  }

  if (!dryRun) {
    const api = await getBotApi();
    const lesson = formatWordLesson({ ...entry, audioUrl: null, audio: null });
    const filename = `${entry.word.replace(/[^\w.-]+/g, "_")}.mp3`;
    const failures: string[] = [];
    for (const chatId of chatIds) {
      try {
        if (entry.pronounciationAudio && entry.pronounciationAudio.length > 0) {
          await api.sendAudio(chatId, new InputFile(entry.pronounciationAudio, filename), {
            caption: lesson,
            parse_mode: "HTML",
            title: entry.word,
          });
        } else {
          await api.sendMessage(chatId, lesson, {
            parse_mode: "HTML",
            link_preview_options: { is_disabled: true },
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "send failed";
        failures.push(`${chatId}: ${message}`);
      }
    }
    if (failures.length === chatIds.length) {
      return { ok: false, error: failures.join("; ") };
    }
    const sentSummary = failures.length
      ? `${summary}\nSent to ${chatIds.length - failures.length} of ${chatIds.length}`
      : summary;
    return {
      ok: true,
      dryRun,
      skipped: false,
      summary: sentSummary,
      chatId: chatIds.join(", "),
    };
  }

  return { ok: true, dryRun, skipped: false, summary, chatId: chatIds.join(", ") };
}

export async function runReminderCron(
  options: {
    dryRun?: boolean;
  } = {},
): Promise<CronJobResult> {
  const dryRun = options.dryRun ?? false;
  if (dryRun) {
    const due = await listDueReminders();
    if (due.length === 0) {
      return { ok: true, dryRun, skipped: true, reason: "none_due", sentCount: 0 };
    }
    return { ok: true, dryRun, skipped: false, sentCount: due.length };
  }

  const claimed = await claimDueReminders();

  if (claimed.length === 0) {
    return { ok: true, dryRun, skipped: true, reason: "none_due", sentCount: 0 };
  }

  if (!dryRun) {
    const api = await getBotApi();
    for (const reminder of claimed) {
      const keyboard = reminderDoneKeyboard(reminder);
      await api.sendMessage(
        reminder.target_chat_id,
        formatReminderMessage(reminder),
        {
          parse_mode: "HTML",
          ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
        },
      );
    }
  }

  return {
    ok: true,
    dryRun,
    skipped: false,
    sentCount: claimed.length,
  };
}
