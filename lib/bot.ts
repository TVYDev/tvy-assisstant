import { Bot, Keyboard, type Context } from "grammy";
import { after } from "next/server";
import { version } from "../package.json";
import { getMiniAppUrl } from "./mini-app/url";
import {
  addKnownUsersInGroup,
  buildMentionAllMessages,
  GroupCodeTakenError,
  deleteGroupCode,
  findKnownTelegramUser,
  forgetGroupMember,
  formatGroupList,
  formatMemberList,
  getGroupByChatId,
  getGroupByCode,
  isInChat,
  listGroups,
  normalizeGroupCode,
  parseSetGroupCodeArgs,
  setGroupCode,
  getGroupMembers,
  isGroupChatType,
  rememberGroupMembers,
  type TelegramUserLike,
} from "./group-members";
import {
  formatYtGroupAlertsStatus,
  isYtGroupAlertsEnabled,
  setYtGroupAlertsEnabled,
} from "./yt-group-alerts";
import {
  findVideoLinksInMessage,
  formatVideoLinkGroups,
  formatVideoLinksDmStatus,
  formatVideoLinksStatus,
  isVideoLinksDmEnabled,
  isVideoLinksEnabled,
  listVideoLinkGroups,
  sendVideosForLinks,
  setVideoLinksDmEnabled,
  setVideoLinksEnabled,
  videoLinksAllowed,
} from "./video-links";
import {
  NEXT_STEP,
  PUBLIC_NEXT_STEP_PREFIX,
  nextStepsMarkup,
  parsePublicNextStep,
  shortcodeNextStep,
} from "./next-steps";
import {
  PAYMENT_QR_CALLBACK_PREFIX,
  defaultPaymentQr,
  findPaymentQr,
  parsePaymentQrCallback,
  paymentQrFile,
  paymentQrKeyboard,
} from "./payment-qr";
import {
  upsertTelegramUser,
  markYouTubePaid,
  getYouTubeMonthsForShortcode,
  toggleYouTubeMonthPaid,
  bulkToggleYouTubeMonthsPaid,
  toggleAllYouTubeMonthsPaid,
  getTelegramUsernameByShortcode,
  updateTelegramUserField,
  getAllTelegramUsers,
} from "./youtube-subscription";
import {
  buildOweMessage,
  resolveDebtForTelegramUser,
  resolveNetOwedForTelegramUser,
  resolveSubscriptionMemberForTelegramUser,
} from "./owe-message";
import {
  addDebt,
  getDebtByShortcode,
  markAllPaid,
  cancelDebtItem,
  toggleDebtItemPaid,
  updateDebtItem,
} from "./debt";
import {
  startSession,
  getSession,
  cancelSession,
  advanceSession,
  submitQuickLog,
  splitFitCommandArgs,
  getLogHistory,
  formatLogHistory,
  FITNESS_HISTORY_GRID_WEEKS,
  isGymMotivationReminderEnabled,
  setGymMotivationReminderEnabled,
  formatGymMotivationReminderStatus,
  parseFitnessLogCallback,
  FITNESS_LOG_CALLBACK_PREFIX,
  type AdvanceSessionResult,
  type FitnessLogKeyboard,
} from "./fitness-log";
import {
  addDeposit,
  reduceDeposit,
  InsufficientDepositError,
  resolveDepositForTelegramUser,
} from "./deposit";
import {
  getUnpaidYoutubeOwing,
  addYoutubeFeeSchedule,
  formatFeeScheduleLine,
  isDateToken,
} from "./youtube-fee";
import {
  parsePaymentTail,
  settlePayment,
  formatPaymentSettlement,
  isMonthToken,
} from "./payment-settlement";
import {
  buildAlloweSummary,
  buildListUsersReply,
  buildYtFeesReply,
  sendYtReminderPreview,
  buildDebtsReply,
  buildDepositsReply,
  buildPreviewOweReply,
} from "./owner-replies";
import {
  registerBotCommands,
  ownerMainMenuKeyboard,
  ownerDebtMenuKeyboard,
  ownerDepositMenuKeyboard,
  ownerYtMenuKeyboard,
  ownerUserMenuKeyboard,
  ownerPreviewMenuKeyboard,
  ownerBackMenuKeyboard,
  OWNER_MENU_MAIN_TEXT,
  OWNER_MENU_DEBT_TEXT,
  OWNER_MENU_DEPOSIT_TEXT,
  OWNER_MENU_YT_TEXT,
  OWNER_MENU_USER_TEXT,
  OWNER_MENU_PREVIEW_TEXT,
  OWNER_MENU_HELP_TEXT,
  OWNER_MENU_FIT_TEXT,
  OWNER_MENU_CRONS_TEXT,
  OWNER_HELP_TEXT,
  PUBLIC_HELP_TEXT,
  splitTelegramText,
  ownerFitMenuKeyboard,
  ownerCronsMenuKeyboard,
  ownerWordRecipientsKeyboard,
  ownerTodosMenuKeyboard,
  OWNER_MENU_TODOS_TEXT,
} from "./owner-menu";
import {
  addWordGroup,
  formatWordLessonSentToOwnerStatus,
  getWordRecipients,
  isWordLessonSentToOwner,
  removeWordGroup,
  setWordLessonSentToOwner,
  toggleWordRecipientUser,
} from "./word-recipients";
import {
  formatCronJobReply,
  runFitnessReminderCron,
  runGymMotivationCron,
  runRandomWordCron,
  runReminderCron,
  runWordOfTheDayCron,
  runYoutubeReminderCron,
} from "./cron-jobs";
import {
  addTodo,
  cancelTodo,
  createList,
  deleteList,
  formatTodoLists,
  formatTodosReply,
  getTodos,
  listTodoLists,
  moveTodo,
  parseAddTodoCommand,
  parseTodoListFilter,
  searchTodos,
  formatSearchTodos,
  setTodoDone,
} from "./todos";
import {
  addReminder,
  cancelReminder,
  formatRemindersList,
  listPendingReminders,
  parseRemindCommand,
  parseTodoDoneCallback,
  REMINDER_DONE_CALLBACK_PREFIX,
  resolveTargetChatId,
} from "./reminders";
import {
  advanceTaskWizard,
  cancelTaskWizard,
  getTaskWizardSession,
  parseTaskWizardCallback,
  startTaskWizard,
  taskListFooterKeyboard,
  type AdvanceTaskWizardResult,
  type TaskWizardKeyboard,
} from "./task-wizard";
import {
  parseShortcodeFromMatch,
  promptShortcodePick,
  parseShortcodeCallbackData,
} from "./shortcode-prompt";
import {
  assignStickerToCommand,
  buildCommandStickerDetailText,
  buildCommandStickersOverviewText,
  clearStickerSetupPending,
  getCommandFollowupStickerConfig,
  getStickerSetupPending,
  maybeSendCommandFollowupSticker,
  ownerStickerCommandKeyboard,
  ownerStickersMenuKeyboard,
  parseConfigurableCommandKey,
  setStickerSetupPending,
  updateCommandFollowupStickerRule,
  type ConfigurableCommandKey,
} from "./command-followup-stickers";

const token = process.env.BOT_TOKEN;
if (!token) throw new Error("BOT_TOKEN environment variable is not set.");

async function refreshStickerCommandPanel(
  ctx: {
    editMessageText: (
      text: string,
      options?: {
        parse_mode?: "HTML";
        reply_markup?: ReturnType<typeof ownerStickerCommandKeyboard>;
      },
    ) => Promise<unknown>;
    reply: (
      text: string,
      options?: {
        parse_mode?: "HTML";
        reply_markup?: ReturnType<typeof ownerStickerCommandKeyboard>;
      },
    ) => Promise<unknown>;
  },
  command: ConfigurableCommandKey,
) {
  const [config, pending] = await Promise.all([
    getCommandFollowupStickerConfig(),
    getStickerSetupPending(),
  ]);
  const text = buildCommandStickerDetailText(
    command,
    config[command],
    pending === command,
  );
  const keyboard = ownerStickerCommandKeyboard(command);

  try {
    await ctx.editMessageText(text, {
      parse_mode: "HTML",
      reply_markup: keyboard,
    });
  } catch {
    await ctx.reply(text, { parse_mode: "HTML", reply_markup: keyboard });
  }
}

async function handleStickerMenuCallback(
  ctx: {
    editMessageText: (
      text: string,
      options?: {
        parse_mode?: "HTML";
        reply_markup?: ReturnType<typeof ownerStickerCommandKeyboard>;
      },
    ) => Promise<unknown>;
    reply: (
      text: string,
      options?: {
        parse_mode?: "HTML";
        reply_markup?: ReturnType<typeof ownerStickerCommandKeyboard>;
      },
    ) => Promise<unknown>;
  },
  data: string,
) {
  const parts = data.split(":");
  const command = parseConfigurableCommandKey(parts[2] ?? "");
  if (!command) return;

  const action = parts[3];

  if (!action) {
    await refreshStickerCommandPanel(ctx, command);
    return;
  }

  switch (action) {
    case "toggle": {
      const config = await getCommandFollowupStickerConfig();
      await updateCommandFollowupStickerRule(command, {
        enabled: !config[command].enabled,
      });
      await refreshStickerCommandPanel(ctx, command);
      return;
    }
    case "set":
      await setStickerSetupPending(command);
      await ctx.reply(
        `Send the sticker for <b>${command}</b> in our private chat.`,
        { parse_mode: "HTML" },
      );
      await refreshStickerCommandPanel(ctx, command);
      return;
    case "clear":
      await updateCommandFollowupStickerRule(command, { stickerId: null });
      await clearStickerSetupPending();
      await refreshStickerCommandPanel(ctx, command);
      return;
    case "min": {
      const raw = parts[4];
      const minNetOwed = raw === "none" ? null : Number.parseFloat(raw ?? "");
      if (raw !== "none" && Number.isNaN(minNetOwed)) return;
      await updateCommandFollowupStickerRule(command, { minNetOwed });
      await refreshStickerCommandPanel(ctx, command);
      return;
    }
  }
}

const OWNER_ID = parseInt(process.env.OWNER_TELEGRAM_ID ?? "0");

function isOwner(ctx: { from?: { id: number } }): boolean {
  return OWNER_ID > 0 && ctx.from?.id === OWNER_ID;
}

function isOwnerPrivateChat(ctx: {
  from?: { id: number };
  chat?: { type: string; id: number };
}): boolean {
  return (
    isOwner(ctx) && ctx.chat?.type === "private" && ctx.chat.id === OWNER_ID
  );
}

const NOT_BOSS_REPLIES = [
  "Excuse me?? 🦕 I only take orders from ONE boss, and it ain't you!",
  "Lol nice try. I have exactly one boss and you're not him. 🦖",
  "Who are you again? 🦕 My boss didn't mention anyone else.",
  "Sorry, I don't do that for strangers. Ask my actual boss. 🦖",
  "Bold of you to assume you're my boss. 🦕 Spoiler: you're not.",
  "Hmm... checking my list of bosses... nope, not you. 🦖",
  "access_denied.exe 🦕 (only Vannyou can run this command)",
  "🦖 Unauthorized. Dino's loyalty card only has one name on it: Vannyou.",
  "Nice try, impostor! 🦕 My boss would never type it like that. (Maybe.)",
  "🚫 Admin vibes detected. Boss badge not found. Try again never. 😂",
  "Dino squints at you... 🦕 Nope. Not the boss. Not even close.",
  "🔒 Command locked. Only Vannyou has the golden key. 🗝️",
];

function notBossReply(ctx: { reply: (msg: string) => unknown }) {
  const msg =
    NOT_BOSS_REPLIES[Math.floor(Math.random() * NOT_BOSS_REPLIES.length)];
  return ctx.reply(msg);
}

function formatStickerInfo(sticker: {
  file_id: string;
  file_unique_id: string;
  emoji?: string;
  set_name?: string;
  is_animated?: boolean;
  is_video?: boolean;
}): string {
  const lines = [
    "🏷️ Sticker file_id (tap to copy):",
    `<code>${sticker.file_id}</code>`,
    "",
    `Unique ID: <code>${sticker.file_unique_id}</code>`,
  ];
  if (sticker.emoji) lines.push(`Emoji: ${sticker.emoji}`);
  if (sticker.set_name) lines.push(`Set: ${sticker.set_name}`);
  const kind = sticker.is_video
    ? "video"
    : sticker.is_animated
      ? "animated"
      : "static";
  lines.push(`Type: ${kind}`);
  return lines.join("\n");
}

async function replyStickerInfo(
  ctx: {
    reply: (
      text: string,
      options?: { parse_mode?: "HTML" },
    ) => Promise<unknown>;
  },
  sticker: {
    file_id: string;
    file_unique_id: string;
    emoji?: string;
    set_name?: string;
    is_animated?: boolean;
    is_video?: boolean;
  },
) {
  return ctx.reply(formatStickerInfo(sticker), { parse_mode: "HTML" });
}

function fitnessLogReplyOptions(
  result: Pick<AdvanceSessionResult, "reply" | "keyboard">,
) {
  if (!result.keyboard) return undefined;
  return { reply_markup: { inline_keyboard: result.keyboard } };
}

async function replyFitnessLogResult(
  ctx: {
    reply: (
      text: string,
      options?: { reply_markup?: { inline_keyboard: FitnessLogKeyboard } },
    ) => Promise<unknown>;
  },
  result: Pick<AdvanceSessionResult, "reply" | "keyboard">,
) {
  await ctx.reply(result.reply, fitnessLogReplyOptions(result));
}

function taskWizardReplyOptions(result: AdvanceTaskWizardResult) {
  if (!result.keyboard) return undefined;
  return { reply_markup: { inline_keyboard: result.keyboard } };
}

async function replyTaskWizardResult(
  ctx: {
    reply: (
      text: string,
      options?: { reply_markup?: { inline_keyboard: TaskWizardKeyboard } },
    ) => Promise<unknown>;
  },
  result: AdvanceTaskWizardResult,
) {
  await ctx.reply(result.reply, taskWizardReplyOptions(result));
}

async function replyWithTaskFooter(
  ctx: {
    reply: (
      text: string,
      options?: { reply_markup?: { inline_keyboard: TaskWizardKeyboard } },
    ) => Promise<unknown>;
  },
  text: string,
) {
  await ctx.reply(text, {
    reply_markup: { inline_keyboard: taskListFooterKeyboard() },
  });
}

function taskWizardContext(ctx: {
  from?: { id: number };
  chat?: { id: number };
}) {
  return {
    ownerId: OWNER_ID,
    chatId: ctx.chat?.id ?? OWNER_ID,
  };
}

function ytGroupAlertsMarkup() {
  return {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "🔔 Alerts ON", callback_data: "om:run:ytalert:on" },
          { text: "🔕 Alerts OFF", callback_data: "om:run:ytalert:off" },
        ],
      ],
    },
  };
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

const QR_CAPTIONS = [
  "Time to pay up! 💸 Scan this KHQR to send money to Vannyou.\nDino is watching to make sure you actually do it. 🦕👀",
  "Here's your ticket to financial redemption! 🎟️ Scan and pay Vannyou before Dino comes for you. 🦕",
  "One scan away from being a good person! 😇 Do it. Pay Vannyou. 💸",
  "Scan it. Pay it. Don't make Dino chase you. 🦕💨",
  "KHQR loaded! 🔫 Aim your phone at it and shoot some money to Vannyou. 💸😂",
  "💳 Payment portal open! Scan, pay, become Dino's favorite human today. 🦕⭐",
  "🦖 The QR code is hungry. Feed it money for Vannyou. Dino is supervising.",
  "📲 Scan → Pay → Peace. It's that simple. Dino believes in you. 🦕",
];

const QR_NO_DEBT_CAPTIONS = [
  "Just browsing? 👀 No debts found — you're clean! Here's the QR anyway, just in case you feel generous. 😂",
  "Oh? You don't owe anything! 🎉 Dino approves. Here's the QR in case Vannyou's birthday is coming up. 🦕🎂",
  "No debts detected! 🧼 But hey, here's the QR code — maybe you just like scanning things. No judgment. 🦕",
  "Clean slate! ✨ You're all good with Vannyou. QR is here if you ever want to send a surprise. 💸😇",
  "Dino checked the ledger... you owe nothing! 🦕 Here's the QR anyway — feel free to tip the dino. 😂",
  "🏆 Debt-free champion! No payment needed, but the QR is here if you're feeling philanthropic. 🦖",
  "✨ Zero balance, full vibes. QR attached for optional generosity. Dino won't judge. 🦕",
  "🎁 Nothing owed — but if you want to gift Vannyou anyway, Dino won't stop you. 😏",
];

const NO_RECORD_REPLIES = [
  "Hmm, I got nothing on you 🤔 Either you're totally clean... or you just don't exist in my records yet!",
  "No records found! 👀 Either you owe nothing (nice!) or Vannyou forgot to add you 😆",
  "Clean slate! 🧼 Or maybe you're just not in the system yet. Ask Vannyou! 🦕",
  "Dino searched everywhere... nothing! 🦕 You're either debt-free or a ghost. 👻",
  "🔍 Zero hits in the database. New here? Ask Vannyou to add you! 🦖",
  "👻 Dino checked twice. No record. Either you're invisible or very lucky. 😂",
  "📭 Empty inbox! No debts, no YouTube, no deposit. Who ARE you? 🦕",
  "🦖 Dino shrugs. Nothing on file. Tell Vannyou to register you if this looks wrong.",
];

const YT_PAID_MSGS_ELDER = [
  (mention: string, month: string) =>
    `🙏 Thank you ${mention} bong for paying YouTube (${month})! You are the most reliable one here, as always! 🎉`,
  (mention: string, month: string) =>
    `✨ ${mention} bong came through again for ${month}! Consistent king/queen energy. We appreciate you! 🙌`,
  (mention: string, month: string) =>
    `💛 Thank you ${mention} bong! YouTube ${month} is settled — you never disappoint! 🙏`,
  (mention: string, month: string) =>
    `🌟 ${mention} bong paid for ${month}! As expected from the most dependable one in the group. Thank you! 🎊`,
  (mention: string, month: string) =>
    `🙏 ${mention} bong settled ${month} — the group is lucky to have you! 💛`,
  (mention: string, month: string) =>
    `✅ ${mention} bong paid YouTube ${month}! Reliable as always. Much appreciated! 🙌`,
];

const YT_PAID_MSGS = [
  (mention: string, month: string) =>
    `🚨 BREAKING NEWS: ${mention} paid for YouTube (${month})!! Is this real life?? Thank you!! 😂🎊`,
  (mention: string, month: string) =>
    `🎉 PLOT TWIST: ${mention} actually paid for ${month}!! The legend has arrived!! 🦕🙌`,
  (mention: string, month: string) =>
    `📢 ATTENTION: ${mention} just paid YouTube for ${month}! Mark this day in history! 🗓️😂`,
  (mention: string, month: string) =>
    `🏆 ${mention} paid for ${month}!! Dino would like to personally award you the "Actually Paid" trophy 🦕🏆`,
  (mention: string, month: string) =>
    `💸 Money received from ${mention} for ${month}! Vannyou is happy, Dino is happy, everyone is happy! 🥳`,
  (mention: string, month: string) =>
    `🦖 ${mention} just paid ${month}! Dino is updating the "people who actually pay" hall of fame. 🏛️`,
  (mention: string, month: string) =>
    `✅ YouTube ${month} — PAID by ${mention}! Dino did not see that coming. (Just kidding. Thank you!) 😂`,
  (mention: string, month: string) =>
    `🎊 ${mention} cleared ${month}! The subscription gods are pleased. Dino is pleased. 🦕`,
  (mention: string, month: string) =>
    `💸 Money in! ${mention} paid YouTube ${month}. Vannyou smiling, Dino smiling 🥳`,
];

const YT_UNPAID_MSGS_ELDER = [
  (mention: string, month: string) =>
    `😊 Hey ${mention} bong, just a gentle heads-up — YouTube for ${month} is showing unpaid. No rush, whenever you're free! 🙏`,
  (mention: string, month: string) =>
    `🙏 ${mention} bong, Dino just wanted to let you know YouTube ${month} is still pending. Take your time! 😊`,
  (mention: string, month: string) =>
    `💛 Just a friendly nudge for ${mention} bong — ${month} YouTube hasn't been settled yet. No worries, whenever suits you! 🙏`,
  (mention: string, month: string) =>
    `🌸 ${mention} bong, gentle reminder that ${month} YouTube is still open. No pressure at all! 🙏`,
  (mention: string, month: string) =>
    `😊 ${mention} bong — whenever you have a moment, ${month} YouTube is pending. Thank you! 💛`,
];

const YT_UNPAID_MSGS = [
  (mention: string, month: string) =>
    `👀 Hey ${mention}... Dino noticed your YouTube for ${month} is unpaid 🦕 The tab is still running! 😬`,
  (mention: string, month: string) =>
    `🦕 Psst ${mention}... your YouTube tab for ${month} is still open. Dino is taking notes. 👀`,
  (mention: string, month: string) =>
    `😅 Sooo ${mention}... about that YouTube payment for ${month}... it's not gonna pay itself! 💸`,
  (mention: string, month: string) =>
    `⏰ Tick tock ${mention}! YouTube ${month} is still unpaid. Dino has a long memory. 🦕📋`,
  (mention: string, month: string) =>
    `🔔 Reminder for ${mention}: YouTube ${month} = still unpaid. Just saying. No pressure. (There's pressure.) 😂`,
  (mention: string, month: string) =>
    `🦖 ${mention}, ${month} YouTube is still on the unpaid list. Dino is patient... for now. 👀`,
  (mention: string, month: string) =>
    `📺 ${mention} — ${month} YouTube payment still pending. Dino sends his regards. 🦕`,
  (mention: string, month: string) =>
    `💸 Friendly ping ${mention}: ${month} YouTube ain't paid yet. Dino is just the messenger! 😅`,
  (mention: string, month: string) =>
    `⏰ ${mention} — tick tock! ${month} YouTube still open. Dino remembers everything 🦖📋`,
];

export const bot = new Bot(token);

void registerBotCommands(bot.api, OWNER_ID).catch((err) => {
  console.error("Failed to register Telegram commands:", err);
});

const miniAppUrl = getMiniAppUrl();
if (miniAppUrl) {
  void bot.api
    .setChatMenuButton({
      menu_button: {
        type: "web_app",
        text: "Open Dino",
        web_app: { url: miniAppUrl },
      },
    })
    .catch((err) => {
      console.error("Failed to set Mini App menu button:", err);
    });
}

// Remember who is in each group so /all can mention them. The Bot API has no
// "list members" call, so this records senders, joiners and leavers as they
// show up. Without admin rights or privacy mode off, the bot only sees
// commands, replies to it, and join/leave messages.
bot.use(async (ctx, next) => {
  const chat = ctx.chat;
  const message = ctx.message;
  if (chat && message && isGroupChatType(chat.type)) {
    try {
      const seen: TelegramUserLike[] = [];
      if (message.from) seen.push(message.from);
      if (message.new_chat_members) seen.push(...message.new_chat_members);
      await rememberGroupMembers(chat.id, seen);
      if (message.left_chat_member) {
        await forgetGroupMember(chat.id, message.left_chat_member.id);
      }
    } catch (error) {
      console.error("Failed to track group members:", error);
    }
  }
  await next();
});

/**
 * Runs slow work after the webhook has answered Telegram, so a video download
 * can't hit the webhook timeout (Telegram would then send the update again).
 * Outside a Next.js request (tests, scripts) it just runs in the background.
 */
function runAfterResponse(task: () => Promise<void>): void {
  const safeTask = () =>
    task().catch((error) => console.error("Background task failed:", error));
  try {
    after(safeTask);
  } catch {
    void safeTask();
  }
}

// Video links: reply to TikTok and Facebook reel links with the video itself,
// in groups the owner turned on with /videolinks and in private chats.
bot.on("message", async (ctx, next) => {
  const chat = ctx.chat;
  const message = ctx.message;
  if (!message.from?.is_bot) {
    const links = findVideoLinksInMessage(message);
    if (links.length > 0) {
      try {
        const allowed = await videoLinksAllowed({
          chatType: chat.type,
          chatId: chat.id,
          fromId: message.from?.id,
          ownerId: OWNER_ID,
        });
        if (allowed) {
          const api = ctx.api;
          runAfterResponse(() =>
            sendVideosForLinks(api, chat.id, message.message_id, links),
          );
        }
      } catch (error) {
        console.error("Failed to check video links setting:", error);
      }
    }
  }
  await next();
});

bot.command(
  [
    "start",
    "tvy",
    "hey_tvy",
    "hi_tvy",
    "hello_tvy",
    "dino",
    "hey_dino",
    "hi_dino",
    "hello_dino",
  ],
  async (ctx) => {
    if (ctx.from) {
      try {
        await upsertTelegramUser({
          telegram_user_id: ctx.from.id,
          telegram_username: ctx.from.username,
          first_name: ctx.from.first_name,
          last_name: ctx.from.last_name,
        });
      } catch (error) {
        console.error("Failed to save telegram user on start:", error);
      }
    }

    await ctx.reply(
      "👋 Hey hey! I'm Dino 🦕 (aka Nailong) — the round-bellied, silly-faced dino you never knew you needed!\n" +
        "Vannyou's loyal little assistant, doing his dirty work so he doesn't have to. 😂\n" +
        "\n" +
        "Here's what I can do for you:\n" +
        "/owe — check how much you owe Vannyou (or if he owes you, lucky you 👀)\n" +
        "/qr — get the KHQR code to pay Vannyou 💸\n" +
        "/about — learn all about me, my responsibilities & current version 🦕\n" +
        "\n" +
        "What I do behind the scenes:\n" +
        "📋 Track who owes Vannyou money and remind them (gently... or not 😈)\n" +
        "📺 Monitor YouTube subscription payments every month\n" +
        '⏰ Send monthly reminders so nobody conveniently "forgets" to pay\n' +
        "🧾 Keep a detailed debt ledger so Vannyou never loses track\n" +
        "\n" +
        "I may have a round belly and a silly face, but my memory for unpaid debts is SHARP. 🦕🔪",
      miniAppUrl
        ? {
            reply_markup: new Keyboard()
              .webApp("Open Dino", miniAppUrl)
              .resized(),
          }
        : undefined,
    );
    await maybeSendCommandFollowupSticker(ctx, "start");
  },
);

bot.command("about", async (ctx) => {
  await ctx.reply(
    `🦕 *About Dino (aka Nailong)* — v${version}\n` +
      "\n" +
      "Meet *Dino* — aka Nailong, the lovable dino with a round belly, silly expressions, and a big heart! 🫶\n" +
      "Originally a cheerful plush character beloved across the internet, Dino brings\n" +
      "comfort, laughter, and a joyful presence to any space.\n" +
      "\n" +
      "In this chat, Dino moonlights as Vannyou's personal assistant. 😂\n" +
      "Tiny? Yes. Round-bellied? Absolutely. Underpaid? Definitely. Reliable? ...mostly.\n" +
      "\n" +
      "*What Dino does for a living:*\n" +
      "📋 Track who owes Vannyou money (and gently shame them)\n" +
      "💰 Keep prepaid deposits on file and factor them into balances\n" +
      "📺 Monitor YouTube subscription payments (so Vannyou doesn't have to)\n" +
      "💸 Show you how deep in the red you are via /owe\n" +
      "🔲 Provide the KHQR code for paying up via /qr\n" +
      '⏰ Fire monthly reminders when people "forget" to pay (shocker, they always do)\n' +
      "\n" +
      "*Fun facts about Dino:*\n" +
      "🦕 Round belly. Silly face. Zero chill about unpaid debts.\n" +
      "🤖 Powered by pure Nailong energy\n" +
      "😤 Dino has exactly ONE boss and it's not you (unless you're Vannyou)\n" +
      "🫶 True purpose: bring joy — the debt chasing is just a side hustle\n" +
      "\n" +
      `🔖 Version: ${version} | Built with 🦕 by Vannyou`,
    { parse_mode: "Markdown" },
  );
  await maybeSendCommandFollowupSticker(ctx, "about");
});

async function sendPaymentQr(ctx: Context) {
  const userId = ctx.from?.id ?? 0;
  const username = ctx.from?.username ?? "";
  const firstName = ctx.from?.first_name ?? "friend";

  const net = await resolveNetOwedForTelegramUser(userId, username);

  const qr = defaultPaymentQr();
  const file = paymentQrFile(qr);
  const reply_markup = paymentQrKeyboard(qr.id);

  if (net > 0) {
    const oweMessage = await buildOweMessage(userId, username, firstName);
    const caption = `${pick(QR_CAPTIONS)}${oweMessage ? `\n\n${oweMessage}` : ""}`;
    await ctx.replyWithPhoto(file, { caption, reply_markup });
  } else {
    await ctx.replyWithPhoto(file, {
      caption: pick(QR_NO_DEBT_CAPTIONS),
      reply_markup,
    });
  }

  await maybeSendCommandFollowupSticker(ctx, "qr", { netOwed: net });
}

bot.command("qr", (ctx) => sendPaymentQr(ctx));

// Public next-step buttons (e.g. "Pay with QR" under /owe): anyone can tap,
// and the reply is for whoever tapped.
bot.callbackQuery(new RegExp(`^${PUBLIC_NEXT_STEP_PREFIX}:`), async (ctx) => {
  const step = parsePublicNextStep(ctx.callbackQuery.data);
  if (!step) {
    await ctx.answerCallbackQuery({ text: "Unknown action" });
    return;
  }
  await ctx.answerCallbackQuery();
  if (step === "qr") await sendPaymentQr(ctx);
});

// Anyone can switch the QR shown on a /qr reply or a YouTube reminder.
// The caption (and its formatting) is kept; only the image changes.
bot.callbackQuery(new RegExp(`^${PAYMENT_QR_CALLBACK_PREFIX}:`), async (ctx) => {
  const id = parsePaymentQrCallback(ctx.callbackQuery.data);
  const qr = id ? findPaymentQr(id) : undefined;
  if (!qr) {
    await ctx.answerCallbackQuery({ text: "This QR is no longer available." });
    return;
  }

  const message = ctx.callbackQuery.message;
  await ctx.answerCallbackQuery({ text: qr.label });
  try {
    await ctx.editMessageMedia(
      {
        type: "photo",
        media: paymentQrFile(qr),
        caption: message?.caption,
        caption_entities: message?.caption_entities,
      },
      { reply_markup: paymentQrKeyboard(qr.id) },
    );
  } catch (err) {
    console.error("Failed to switch payment QR:", err);
  }
});

bot.command("owe", async (ctx) => {
  const username = ctx.from?.username ?? "";
  const firstName = ctx.from?.first_name ?? "friend";
  const userId = ctx.from!.id;

  // Keep telegram_users table up to date
  await upsertTelegramUser({
    telegram_user_id: userId,
    telegram_username: ctx.from!.username,
    first_name: ctx.from!.first_name,
    last_name: ctx.from!.last_name,
  });

  const message = await buildOweMessage(userId, username, firstName);
  if (!message) return ctx.reply(pick(NO_RECORD_REPLIES));

  const net = await resolveNetOwedForTelegramUser(userId, username);
  await ctx.reply(
    message,
    net > 0 ? nextStepsMarkup([NEXT_STEP.payQr]) : undefined,
  );
  await maybeSendCommandFollowupSticker(ctx, "owe", { netOwed: net });
});

// Owner-only: /adddebt <shortcode> <amount> <description>
// Example: /adddebt BSR 15.50 Lunch at restaurant
bot.command("adddebt", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  const parts = args.match(/^(\S+)\s+([\d.]+)\s+(.+)$/);

  if (!parts) {
    return ctx.reply(
      "Usage: /adddebt <shortcode> <amount> <description>\nExample: /adddebt BSR 15.50 Lunch at restaurant",
    );
  }

  const [, shortcode, amountStr, description] = parts;
  const amount = parseFloat(amountStr);

  if (isNaN(amount) || amount <= 0) {
    return ctx.reply("Amount must be a positive number.");
  }

  await addDebt(shortcode, amount, description);
  return ctx.reply(
    `📝 Got it boss! Added $${amount.toFixed(2)} to ${shortcode.toUpperCase()}'s tab.\nReason: ${description} 😈`,
    nextStepsMarkup([
      shortcodeNextStep("debts", shortcode),
      shortcodeNextStep("previewowe", shortcode),
    ]),
  );
});

// Owner-only: /adddeposit <shortcode> <amount>
// Example: /adddeposit BSR 20
bot.command("adddeposit", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  const parts = args.match(/^(\S+)\s+([\d.]+)$/);

  if (!parts) {
    return ctx.reply(
      "Usage: /adddeposit <shortcode> <amount>\nExample: /adddeposit BSR 20",
    );
  }

  const [, shortcode, amountStr] = parts;
  const amount = parseFloat(amountStr);

  if (isNaN(amount) || amount <= 0) {
    return ctx.reply("Amount must be a positive number.");
  }

  const totalDeposit = await addDeposit(shortcode, amount);
  return ctx.reply(
    `💰 Deposit added! ${shortcode.toUpperCase()} balance is now $${totalDeposit.toFixed(2)}.`,
    nextStepsMarkup([shortcodeNextStep("deposits", shortcode)]),
  );
});

// Owner-only: /reducedeposit <shortcode> <amount> [note]
// Example: /reducedeposit BSR 15 Applied to lunch debt
bot.command("reducedeposit", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  const parts = args.match(/^(\S+)\s+([\d.]+)(?:\s+(.+))?$/);

  if (!parts) {
    return ctx.reply(
      "Usage: /reducedeposit <shortcode> <amount> [note]\nExample: /reducedeposit BSR 15 Applied to lunch debt",
    );
  }

  const [, shortcode, amountStr, note] = parts;
  const amount = parseFloat(amountStr);

  if (isNaN(amount) || amount <= 0) {
    return ctx.reply("Amount must be a positive number.");
  }

  try {
    const balance = await reduceDeposit(shortcode, amount, note?.trim());
    const noteLine = note?.trim() ? `\nNote: ${note.trim()}` : "";
    return ctx.reply(
      `📉 Deposit reduced by $${amount.toFixed(2)} for ${shortcode.toUpperCase()}.${noteLine}\nRemaining balance: $${balance.toFixed(2)}`,
      nextStepsMarkup([shortcodeNextStep("deposits", shortcode)]),
    );
  } catch (err) {
    if (err instanceof InsufficientDepositError) {
      return ctx.reply(`❌ ${err.message}`);
    }
    throw err;
  }
});

// Owner-only: /deposits <shortcode>
bot.command("deposits", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const shortcode = parseShortcodeFromMatch(ctx.match);
  if (!shortcode) {
    return promptShortcodePick(ctx, "deposits");
  }

  return ctx.reply(await buildDepositsReply(shortcode));
});

// Owner-only: /debts <shortcode>
bot.command("debts", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const shortcode = parseShortcodeFromMatch(ctx.match);
  if (!shortcode) {
    return promptShortcodePick(ctx, "debts");
  }

  return ctx.reply(await buildDebtsReply(shortcode));
});

// Owner-only: /paid <shortcode> — clear all debts + YouTube subscription
bot.command("paid", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const parts = (ctx.match?.trim() ?? "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return promptShortcodePick(ctx, "paid");
  }

  const shortcode = parts[0].toUpperCase();
  return runPaid(ctx, shortcode, parts.slice(1));
});

async function runPaid(
  ctx: {
    reply: (
      msg: string,
      options?: ReturnType<typeof nextStepsMarkup>,
    ) => unknown;
  },
  shortcode: string,
  tailParts: string[] = [],
): Promise<unknown> {
  const { tail } = parsePaymentTail(tailParts);

  const [record, ytOwing] = await Promise.all([
    getDebtByShortcode(shortcode),
    getUnpaidYoutubeOwing(shortcode),
  ]);

  const unpaidDebt = record
    ? record.items.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0)
    : 0;
  const paymentTotal = unpaidDebt + ytOwing.total;

  await Promise.all([markAllPaid(shortcode), markYouTubePaid(shortcode)]);

  try {
    const settlement = await settlePayment(
      shortcode,
      paymentTotal,
      tail,
      `Paid: cleared all debts and YouTube for ${shortcode}`,
    );
    return ctx.reply(
      `🧹 All wiped! ${shortcode} is clean now — fresh start! 🎉${formatPaymentSettlement(settlement.added, settlement.applied, settlement.balance)}`,
      nextStepsMarkup([
        shortcodeNextStep("debts", shortcode),
        shortcodeNextStep("deposits", shortcode),
      ]),
    );
  } catch (err) {
    return ctx.reply(
      `🧹 All wiped for ${shortcode}, but deposit step failed: ${(err as Error).message}`,
    );
  }
}

// Owner-only: /updatedebt <item_id> <new_amount> <new_description> — correct a debt entry
bot.command("updatedebt", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  const parts = args.match(/^(\d+)\s+([\d.]+)\s+(.+)$/);

  if (!parts) {
    return ctx.reply(
      "Usage: /updatedebt <item_id> <new_amount> <new_description>\nExample: /updatedebt 12 20.00 Dinner at restaurant",
    );
  }

  const [, itemIdStr, amountStr, description] = parts;
  const itemId = parseInt(itemIdStr);
  const amount = parseFloat(amountStr);

  if (isNaN(amount) || amount <= 0) {
    return ctx.reply("Amount must be a positive number.");
  }

  const result = await updateDebtItem(itemId, amount, description);
  if (!result) return ctx.reply(`No debt item found with ID #${itemId}.`);

  return ctx.reply(
    `✏️ Updated! Debt #${itemId} for ${result.shortcode}: $${result.oldAmount.toFixed(2)} → $${result.newAmount.toFixed(2)}\nDescription: ${description}`,
  );
});

// Owner-only: /canceldebt <item_id> — remove a single debt item
bot.command("canceldebt", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const itemId = parseInt(ctx.match?.trim() ?? "");
  if (isNaN(itemId))
    return ctx.reply("Usage: /canceldebt <item_id>\nExample: /canceldebt 12");

  const result = await cancelDebtItem(itemId);
  if (!result) return ctx.reply(`No debt item found with ID #${itemId}.`);

  return ctx.reply(
    `🗑️ Poof! Debt #${itemId} ($${result.amount.toFixed(2)}) for ${result.shortcode} — gone! Never happened. 😅`,
  );
});

// Owner-only: /debtpaid <item_id> — mark a debt item as paid
bot.command("debtpaid", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const parts = (ctx.match?.trim() ?? "").split(/\s+/);
  const itemId = parseInt(parts[0] ?? "");
  if (isNaN(itemId)) {
    return ctx.reply(
      "Usage: /debtpaid <item_id> [amount|deposit]\n" +
        "  /debtpaid 5 — mark paid, deposit unchanged\n" +
        "  /debtpaid 5 25 — record $25 received, then settle debt\n" +
        "  /debtpaid 5 deposit — settle from deposit only",
    );
  }

  const { tail } = parsePaymentTail(parts.slice(1));
  const result = await toggleDebtItemPaid(itemId, true);
  if (!result) return ctx.reply(`No debt item found with ID #${itemId}.`);

  let settlementSuffix = "";
  if (result.newlyPaid) {
    try {
      const settlement = await settlePayment(
        result.shortcode,
        result.amount,
        tail,
        `Debt #${itemId} paid`,
      );
      settlementSuffix = formatPaymentSettlement(
        settlement.added,
        settlement.applied,
        settlement.balance,
      );
    } catch (err) {
      settlementSuffix = `\n⚠️ Marked paid, but deposit step failed: ${(err as Error).message}`;
    }
  }

  return ctx.reply(
    `✅ Marked #${itemId} ($${result.amount.toFixed(2)}) as paid for ${result.shortcode}. They came through! 🙌${settlementSuffix}`,
  );
});

// Owner-only: /debtunpaid <item_id> — mark a debt item as unpaid
bot.command("debtunpaid", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const itemId = parseInt(ctx.match?.trim() ?? "");
  if (isNaN(itemId))
    return ctx.reply("Usage: /debtunpaid <item_id>\nExample: /debtunpaid 5");
  const result = await toggleDebtItemPaid(itemId, false);
  if (!result) return ctx.reply(`No debt item found with ID #${itemId}.`);
  return ctx.reply(
    `⏳ Marked #${itemId} ($${result.amount.toFixed(2)}) as unpaid for ${result.shortcode}. Back on the list! 😈`,
  );
});

const YOUTUBE_GROUP_CHAT_ID = process.env.YOUTUBE_GROUP_CHAT_ID
  ? parseInt(process.env.YOUTUBE_GROUP_CHAT_ID)
  : null;

async function notifyYtGroup(
  shortcode: string,
  month: string,
  paid: boolean,
): Promise<void> {
  if (!YOUTUBE_GROUP_CHAT_ID) return;
  if (!(await isYtGroupAlertsEnabled())) return;
  const handle = await getTelegramUsernameByShortcode(shortcode);
  const mention = handle ? `@${handle}` : shortcode;
  const msg = paid
    ? shortcode.startsWith("B")
      ? pick(YT_PAID_MSGS_ELDER)(mention, month)
      : pick(YT_PAID_MSGS)(mention, month)
    : shortcode.startsWith("B")
      ? pick(YT_UNPAID_MSGS_ELDER)(mention, month)
      : pick(YT_UNPAID_MSGS)(mention, month);
  await bot.api.sendMessage(YOUTUBE_GROUP_CHAT_ID, msg);
}

async function notifyYtGroupBulk(
  shortcode: string,
  months: string[],
  paid: boolean,
): Promise<void> {
  if (!YOUTUBE_GROUP_CHAT_ID || !months.length) return;
  if (!(await isYtGroupAlertsEnabled())) return;
  const handle = await getTelegramUsernameByShortcode(shortcode);
  const mention = handle ? `@${handle}` : shortcode;
  const monthList = months.join(", ");
  const msg = paid
    ? shortcode.startsWith("B")
      ? pick(YT_PAID_MSGS_ELDER)(mention, monthList)
      : pick(YT_PAID_MSGS)(mention, monthList)
    : shortcode.startsWith("B")
      ? pick(YT_UNPAID_MSGS_ELDER)(mention, monthList)
      : pick(YT_UNPAID_MSGS)(mention, monthList);
  await bot.api.sendMessage(YOUTUBE_GROUP_CHAT_ID, msg);
}

// Owner-only: /ytpaid <shortcode> <YYYY-MM> [YYYY-MM ...] — mark one or more YouTube months as paid
bot.command("ytpaid", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const parts = (ctx.match?.trim() ?? "").split(/\s+/);
  if (parts.length < 2) {
    return ctx.reply(
      "Usage: /ytpaid <shortcode> <YYYY-MM> [YYYY-MM ...] [amount|deposit]\n" +
        "  /ytpaid BSR 2026-04 — mark paid, deposit unchanged\n" +
        "  /ytpaid BSR 2026-04 1.19 — record $1.19 received, then settle month\n" +
        "  /ytpaid BSR 2026-04 deposit — settle from deposit only",
    );
  }

  const [shortcode, ...rest] = parts;
  const code = shortcode.toUpperCase();
  const { leading: months, tail } = parsePaymentTail(rest);

  if (months.length === 0) {
    return ctx.reply("Provide at least one month (YYYY-MM).");
  }
  if (!months.every(isMonthToken)) {
    return ctx.reply("Month values must be YYYY-MM (e.g. 2026-04).");
  }

  const ytOwing = await getUnpaidYoutubeOwing(code, months);
  const paymentTotal = ytOwing.total;
  const settlementNote =
    months.length === 1
      ? `YouTube ${months[0]}`
      : `YouTube ${months.join(", ")}`;

  if (months.length === 1) {
    const result = await toggleYouTubeMonthPaid(shortcode, months[0], true);
    if (!result) {
      return ctx.reply(`No YouTube month found for ${code} ${months[0]}.`);
    }

    let settlementSuffix = "";
    try {
      const settlement = await settlePayment(
        code,
        paymentTotal,
        tail,
        settlementNote,
      );
      settlementSuffix = formatPaymentSettlement(
        settlement.added,
        settlement.applied,
        settlement.balance,
      );
    } catch (err) {
      settlementSuffix = `\n⚠️ Marked paid, but deposit step failed: ${(err as Error).message}`;
    }

    await ctx.reply(
      `✅ ${result.shortcode} ${result.month.slice(0, 7)} marked as paid.${settlementSuffix}`,
    );
    await notifyYtGroup(result.shortcode, result.month.slice(0, 7), true);
    return;
  }

  const results = await bulkToggleYouTubeMonthsPaid(shortcode, months, true);
  if (!results.length) {
    return ctx.reply(`No matching months found for ${code}.`);
  }

  let settlementSuffix = "";
  try {
    const settlement = await settlePayment(
      code,
      paymentTotal,
      tail,
      settlementNote,
    );
    settlementSuffix = formatPaymentSettlement(
      settlement.added,
      settlement.applied,
      settlement.balance,
    );
  } catch (err) {
    settlementSuffix = `\n⚠️ Marked paid, but deposit step failed: ${(err as Error).message}`;
  }

  const updated = results.map((r) => r.month.slice(0, 7)).join(", ");
  await ctx.reply(
    `✅ Marked ${results.length} month(s) as paid for ${code}:\n${updated}${settlementSuffix}`,
  );
  await notifyYtGroupBulk(
    results[0].shortcode,
    results.map((r) => r.month.slice(0, 7)),
    true,
  );
  return;
});

// Owner-only: /ytunpaid <shortcode> <YYYY-MM> [YYYY-MM ...] — mark one or more YouTube months as unpaid
bot.command("ytunpaid", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const parts = (ctx.match?.trim() ?? "").split(/\s+/);
  if (parts.length < 2)
    return ctx.reply(
      "Usage: /ytunpaid <shortcode> <YYYY-MM> [YYYY-MM ...]\nExample: /ytunpaid PVS 2026-04\nExample: /ytunpaid PVS 2026-01 2026-02 2026-03",
    );
  const [shortcode, ...months] = parts;

  if (months.length === 1) {
    const result = await toggleYouTubeMonthPaid(shortcode, months[0], false);
    if (!result)
      return ctx.reply(
        `No YouTube month found for ${shortcode.toUpperCase()} ${months[0]}.`,
      );
    await ctx.reply(
      `⏳ ${result.shortcode} ${result.month.slice(0, 7)} marked as unpaid.`,
    );
    await notifyYtGroup(result.shortcode, result.month.slice(0, 7), false);
    return;
  }

  // Multiple months
  const results = await bulkToggleYouTubeMonthsPaid(shortcode, months, false);
  if (!results.length)
    return ctx.reply(
      `No matching months found for ${shortcode.toUpperCase()}.`,
    );
  const updated = results.map((r) => r.month.slice(0, 7)).join(", ");
  await ctx.reply(
    `⏳ Marked ${results.length} month(s) as unpaid for ${shortcode.toUpperCase()}:\n${updated}`,
  );
  await notifyYtGroupBulk(
    results[0].shortcode,
    results.map((r) => r.month.slice(0, 7)),
    false,
  );
  return;
});

// Owner-only: /ytpaidall <shortcode> — mark ALL YouTube months as paid
bot.command("ytpaidall", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const parts = (ctx.match?.trim() ?? "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return promptShortcodePick(ctx, "ytpaidall");
  }

  const shortcode = parts[0].toUpperCase();
  return runYtpaidall(ctx, shortcode, parts.slice(1));
});

async function runYtpaidall(
  ctx: { reply: (msg: string) => unknown },
  shortcode: string,
  tailParts: string[] = [],
): Promise<unknown> {
  const { tail } = parsePaymentTail(tailParts);

  const [ytOwing] = await Promise.all([getUnpaidYoutubeOwing(shortcode)]);

  if (ytOwing.months.length === 0) {
    const allMonths = await getYouTubeMonthsForShortcode(shortcode);
    if (!allMonths.length) {
      return ctx.reply(`No YouTube months found for ${shortcode}.`);
    }
    return ctx.reply(`✅ ${shortcode} YouTube is already all paid!`);
  }

  const results = await toggleAllYouTubeMonthsPaid(shortcode, true);

  let settlementSuffix = "";
  try {
    const settlement = await settlePayment(
      shortcode,
      ytOwing.total,
      tail,
      `YouTube all months for ${shortcode}`,
    );
    settlementSuffix = formatPaymentSettlement(
      settlement.added,
      settlement.applied,
      settlement.balance,
    );
  } catch (err) {
    settlementSuffix = `\n⚠️ Marked paid, but deposit step failed: ${(err as Error).message}`;
  }

  await ctx.reply(
    `✅ ${results.length} unpaid month(s) for ${shortcode} marked as paid! 🎉${settlementSuffix}`,
  );
  await notifyYtGroupBulk(
    results[0].shortcode,
    results.map((r) => r.month.slice(0, 7)),
    true,
  );
  return;
}

// Owner-only: /ytunpaidall <shortcode> — mark ALL YouTube months as unpaid
bot.command("ytunpaidall", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }
  const shortcode = parseShortcodeFromMatch(ctx.match);
  if (!shortcode) {
    return promptShortcodePick(ctx, "ytunpaidall");
  }

  return runYtunpaidall(ctx, shortcode);
});

async function runYtunpaidall(
  ctx: { reply: (msg: string) => unknown },
  shortcode: string,
): Promise<unknown> {
  const allMonths = await getYouTubeMonthsForShortcode(shortcode);
  if (!allMonths.length) {
    return ctx.reply(`No YouTube months found for ${shortcode}.`);
  }
  const paidCount = allMonths.filter((m) => m.paid).length;
  if (paidCount === 0) {
    return ctx.reply(`⏳ ${shortcode} YouTube is already all unpaid.`);
  }

  const results = await toggleAllYouTubeMonthsPaid(shortcode, false);
  if (!results.length) {
    return ctx.reply(`No YouTube months found for ${shortcode}.`);
  }
  await ctx.reply(
    `⏳ ${results.length} paid month(s) for ${shortcode} marked as unpaid. Back to square one! 😈`,
  );
  await notifyYtGroupBulk(
    results[0].shortcode,
    results.map((r) => r.month.slice(0, 7)),
    false,
  );
  return;
}

// Owner-only: /ytfees — list YouTube fee schedules
bot.command("ytfees", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return ctx.reply(await buildYtFeesReply());
});

// Owner-only: /addytfee <amount> <from YYYY-MM-DD> [to YYYY-MM-DD]
bot.command("addytfee", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const parts = (ctx.match?.trim() ?? "").split(/\s+/);
  if (parts.length < 2) {
    return ctx.reply(
      "Usage: /addytfee <amount> <from YYYY-MM-DD> [to YYYY-MM-DD]\n" +
        "  /addytfee 1.49 2026-06-15 — new rate from 15 Jun 2026\n" +
        "  /addytfee 1.19 2020-01-01 2026-05-31 — fixed period\n" +
        "  (YYYY-MM also works — treated as the 1st of that month)",
    );
  }

  const fee = parseFloat(parts[0]);
  const from = parts[1];
  const to = parts[2] ?? null;

  if (Number.isNaN(fee) || fee < 0) {
    return ctx.reply("Amount must be a non-negative number.");
  }
  if (!isDateToken(from) || (to && !isDateToken(to))) {
    return ctx.reply("Dates must be YYYY-MM-DD or YYYY-MM (e.g. 2026-06-15).");
  }

  try {
    const schedule = await addYoutubeFeeSchedule(fee, from, to);
    return ctx.reply(
      `✅ Added YouTube fee schedule:\n${formatFeeScheduleLine(schedule)}`,
    );
  } catch (err) {
    return ctx.reply(`❌ ${(err as Error).message}`);
  }
});

// Owner-only: /menu — tap-to-run admin panel
bot.command("menu", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return ctx.reply(OWNER_MENU_MAIN_TEXT, {
    parse_mode: "HTML",
    reply_markup: ownerMainMenuKeyboard(),
  });
});

async function wordRecipientsView() {
  const [users, recipients, sendToOwner] = await Promise.all([
    getAllTelegramUsers(),
    getWordRecipients(),
    isWordLessonSentToOwner(),
  ]);
  const choices = users.flatMap((user) => {
    if (!user.telegram_user_id || user.telegram_user_id === OWNER_ID) return [];
    const name = user.telegram_username ? `@${user.telegram_username}` : user.first_name;
    const label = (user.shortcode ? `${user.shortcode} ${name}` : name).slice(0, 40);
    return [
      {
        id: user.telegram_user_id,
        label,
        selected: recipients.userIds.includes(user.telegram_user_id),
      },
    ];
  });
  const groups = recipients.groupIds.length
    ? recipients.groupIds.map((id) => `<code>${id}</code>`).join(", ")
    : "none";
  const text =
    "🎲 <b>Word lesson recipients</b>\n\n" +
    `${formatWordLessonSentToOwnerStatus(sendToOwner)}\n` +
    "Toggle with the button below or /wordme on|off.\n" +
    "Tap a saved user to add or remove them.\n" +
    `Extra chats: ${groups}\n\n` +
    "<code>/wordgroup -1001234567890</code> — add a group or chat\n" +
    "<code>/wordgroup remove -1001234567890</code> — remove it";
  return {
    text,
    keyboard: ownerWordRecipientsKeyboard({
      users: choices,
      groupIds: recipients.groupIds,
      sendToOwner,
    }),
  };
}

bot.callbackQuery(/^om:/, async (ctx) => {
  if (!isOwner(ctx)) {
    await ctx.answerCallbackQuery({ text: "Boss only!", show_alert: true });
    return;
  }

  const data = ctx.callbackQuery.data;
  await ctx.answerCallbackQuery();

  if (data.startsWith("om:sticker:")) {
    await handleStickerMenuCallback(ctx, data);
    return;
  }

  const editSection = async (
    text: string,
    keyboard: ReturnType<typeof ownerMainMenuKeyboard>,
  ) => {
    try {
      await ctx.editMessageText(text, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      });
    } catch {
      await ctx.reply(text, { parse_mode: "HTML", reply_markup: keyboard });
    }
  };

  if (data === "om:wordto" || data.startsWith("om:wordto:")) {
    if (data === "om:wordto:me") {
      const enabled = await isWordLessonSentToOwner();
      await setWordLessonSentToOwner(!enabled);
    } else if (data.startsWith("om:wordto:u:")) {
      await toggleWordRecipientUser(Number(data.slice("om:wordto:u:".length)));
    } else if (data.startsWith("om:wordto:g:")) {
      await removeWordGroup(data.slice("om:wordto:g:".length));
    }
    const view = await wordRecipientsView();
    await editSection(view.text, view.keyboard);
    return;
  }

  switch (data) {
    case "om:main":
      await editSection(OWNER_MENU_MAIN_TEXT, ownerMainMenuKeyboard());
      break;
    case "om:debt":
      await editSection(OWNER_MENU_DEBT_TEXT, ownerDebtMenuKeyboard());
      break;
    case "om:dep":
      await editSection(OWNER_MENU_DEPOSIT_TEXT, ownerDepositMenuKeyboard());
      break;
    case "om:yt":
      await editSection(OWNER_MENU_YT_TEXT, ownerYtMenuKeyboard());
      break;
    case "om:user":
      await editSection(OWNER_MENU_USER_TEXT, ownerUserMenuKeyboard());
      break;
    case "om:prev":
      await editSection(OWNER_MENU_PREVIEW_TEXT, ownerPreviewMenuKeyboard());
      break;
    case "om:help":
      await editSection(OWNER_MENU_HELP_TEXT, ownerBackMenuKeyboard());
      break;
    case "om:stickers": {
      const config = await getCommandFollowupStickerConfig();
      await editSection(
        buildCommandStickersOverviewText(config),
        ownerStickersMenuKeyboard(),
      );
      break;
    }
    case "om:fit":
      await editSection(OWNER_MENU_FIT_TEXT, ownerFitMenuKeyboard());
      break;
    case "om:todo": {
      const lists = await listTodoLists();
      await editSection(OWNER_MENU_TODOS_TEXT, ownerTodosMenuKeyboard(lists));
      break;
    }
    case "om:cron":
      await editSection(OWNER_MENU_CRONS_TEXT, ownerCronsMenuKeyboard());
      break;
    case "om:pick:debts":
      await promptShortcodePick(ctx, "debts");
      break;
    case "om:pick:deposits":
      await promptShortcodePick(ctx, "deposits");
      break;
    case "om:pick:previewowe":
      await promptShortcodePick(ctx, "previewowe");
      break;
    case "om:run:allowe":
      await ctx.reply(await buildAlloweSummary());
      break;
    case "om:run:listusers":
      await ctx.reply(await buildListUsersReply());
      break;
    case "om:run:ytfees":
      await ctx.reply(await buildYtFeesReply());
      break;
    case "om:run:previewytreminder":
      await sendYtReminderPreview(ctx);
      break;
    case "om:run:fit":
      await replyFitnessLogResult(ctx, await startSession(ctx.from!.id));
      break;
    case "om:run:fithistory": {
      const logs = await getLogHistory(FITNESS_HISTORY_GRID_WEEKS);
      await ctx.reply(formatLogHistory(logs), {
        parse_mode: "HTML",
        ...nextStepsMarkup([NEXT_STEP.logFitness]),
      });
      break;
    }
    case "om:run:ytalert":
      await ctx.reply(
        formatYtGroupAlertsStatus(await isYtGroupAlertsEnabled()),
        ytGroupAlertsMarkup(),
      );
      break;
    case "om:run:ytalert:on":
    case "om:run:ytalert:off": {
      const enabled = data === "om:run:ytalert:on";
      await setYtGroupAlertsEnabled(enabled);
      await ctx.reply(formatYtGroupAlertsStatus(enabled), ytGroupAlertsMarkup());
      break;
    }
    case "om:run:gymreminder": {
      const enabled = await isGymMotivationReminderEnabled();
      await ctx.reply(
        `${formatGymMotivationReminderStatus(enabled)}\n\n` +
          "Toggle with the buttons below or /gymreminder on|off",
      );
      break;
    }
    case "om:run:gymreminder:on":
      await setGymMotivationReminderEnabled(true);
      await ctx.reply("✅ " + formatGymMotivationReminderStatus(true) + " 🦕");
      break;
    case "om:run:gymreminder:off":
      await setGymMotivationReminderEnabled(false);
      await ctx.reply("✅ " + formatGymMotivationReminderStatus(false) + " 🦕");
      break;
    case "om:run:cancelfit": {
      const session = await getSession(ctx.from!.id);
      if (!session) {
        await ctx.reply("No active log session to cancel.");
        break;
      }
      await cancelSession(ctx.from!.id);
      await ctx.reply("Log session cancelled.");
      break;
    }
    case "om:run:cron:youtube": {
      try {
        const result = await runYoutubeReminderCron();
        await ctx.reply(formatCronJobReply("YouTube reminder", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ YouTube reminder failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:cron:fitness": {
      try {
        const result = await runFitnessReminderCron({ force: true });
        await ctx.reply(formatCronJobReply("Fitness reminder", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ Fitness reminder failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:cron:gym": {
      try {
        const result = await runGymMotivationCron({ force: true });
        await ctx.reply(formatCronJobReply("Gym motivation", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ Gym motivation failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:cron:reminders": {
      try {
        const result = await runReminderCron();
        await ctx.reply(formatCronJobReply("Due reminders", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ Due reminders failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:cron:word": {
      try {
        const result = await runWordOfTheDayCron();
        await ctx.reply(formatCronJobReply("Word of the day", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ Word of the day failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:cron:random-word": {
      try {
        const result = await runRandomWordCron({ random: true });
        await ctx.reply(formatCronJobReply("Random word", result), {
          parse_mode: "HTML",
        });
      } catch (err) {
        await ctx.reply(`❌ Random word failed: ${(err as Error).message}`);
      }
      break;
    }
    case "om:run:todo": {
      const result = await startTaskWizard(ctx.from!.id, "todo");
      await replyTaskWizardResult(ctx, result);
      break;
    }
    case "om:run:remind": {
      const result = await startTaskWizard(ctx.from!.id, "reminder");
      await replyTaskWizardResult(ctx, result);
      break;
    }
    case "om:run:todos": {
      const listed = await getTodos("open");
      await replyWithTaskFooter(ctx, formatTodosReply("open", listed));
      break;
    }
    case "om:run:todos:all": {
      const listed = await getTodos("all");
      await replyWithTaskFooter(ctx, formatTodosReply("all", listed));
      break;
    }
    case "om:run:todos:today": {
      const listed = await getTodos("today");
      await replyWithTaskFooter(ctx, formatTodosReply("today", listed));
      break;
    }
    case "om:run:reminders": {
      await replyWithTaskFooter(ctx, formatRemindersList(await listPendingReminders()));
      break;
    }
    case "om:run:canceltask": {
      const session = await getTaskWizardSession(ctx.from!.id);
      if (!session) {
        await ctx.reply("No add wizard to cancel.");
        break;
      }
      await cancelTaskWizard(ctx.from!.id);
      await ctx.reply("Add wizard cancelled.");
      break;
    }
    default: {
      if (data.startsWith("om:run:todos:list:")) {
        const slug = data.slice("om:run:todos:list:".length);
        const filter = parseTodoListFilter(slug);
        const listed = await getTodos(filter);
        await replyWithTaskFooter(ctx, formatTodosReply(filter, listed));
      }
      break;
    }
  }
});

bot.callbackQuery(/^sc:/, async (ctx) => {
  if (!isOwner(ctx)) {
    await ctx.answerCallbackQuery({ text: "Boss only!", show_alert: true });
    return;
  }

  const parsed = parseShortcodeCallbackData(ctx.callbackQuery.data);
  if (!parsed) {
    await ctx.answerCallbackQuery({ text: "Unknown action", show_alert: true });
    return;
  }

  await ctx.answerCallbackQuery();
  const { action, shortcode } = parsed;

  switch (action) {
    case "debts":
      await ctx.reply(await buildDebtsReply(shortcode));
      break;
    case "deposits":
      await ctx.reply(await buildDepositsReply(shortcode));
      break;
    case "previewowe": {
      const message = await buildPreviewOweReply(shortcode);
      await ctx.reply(message ?? `No records found for ${shortcode}.`);
      break;
    }
    case "paid":
      await runPaid(ctx, shortcode);
      break;
    case "ytpaidall":
      await runYtpaidall(ctx, shortcode);
      break;
    case "ytunpaidall":
      await runYtunpaidall(ctx, shortcode);
      break;
    default:
      await ctx.reply(`Unknown action: ${action}`);
  }
});

// Owner-only: /previewowe <shortcode> — preview /owe for a user by shortcode
bot.command("previewowe", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const shortcode = parseShortcodeFromMatch(ctx.match);
  if (!shortcode) {
    return promptShortcodePick(ctx, "previewowe");
  }

  const message = await buildPreviewOweReply(shortcode);
  if (!message) {
    return ctx.reply(`No records found for ${shortcode}.`);
  }

  return ctx.reply(message);
});

// Owner-only (private DM): /stickerid — show Telegram sticker file_id
bot.command("stickerid", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  if (!isOwnerPrivateChat(ctx)) {
    return ctx.reply("🦕 /stickerid only works in our private chat.");
  }

  const sticker = ctx.message?.reply_to_message?.sticker ?? null;
  if (!sticker) {
    return ctx.reply(
      "Send me a sticker here, or reply to one with /stickerid.\n\n" +
        "I'll reply with the file_id you can paste into bot code.",
    );
  }

  return replyStickerInfo(ctx, sticker);
});

bot.on("message:sticker", async (ctx, next) => {
  if (!isOwnerPrivateChat(ctx)) return next();

  const pending = await getStickerSetupPending();
  if (pending) {
    await assignStickerToCommand(pending, ctx.message.sticker.file_id);
    await clearStickerSetupPending();
    await ctx.reply(
      `✅ Saved follow-up sticker for <b>${pending}</b> and turned it ON.`,
      { parse_mode: "HTML" },
    );
    return;
  }

  await replyStickerInfo(ctx, ctx.message.sticker);
});

// Owner-only: /previewytreminder — preview monthly YouTube reminder in this chat
bot.command("previewytreminder", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return sendYtReminderPreview(ctx);
});

// Owner-only: /allowe — summary of everyone who owes anything
bot.command("allowe", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return ctx.reply(await buildAlloweSummary());
});

// Owner-only: /updateuser <shortcode> <field> <value>
// field: first_name | last_name | shortcode | telegram_username | telegram_user_id
// Example: /updateuser BSR first_name Sophia
bot.command("updateuser", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = (ctx.match?.trim() ?? "").match(
    /^(\S+)\s+(first_name|last_name|shortcode|telegram_username|telegram_user_id)\s+(.+)$/,
  );
  if (!args) {
    return ctx.reply(
      "Usage: /updateuser <shortcode> <field> <value>\n" +
        "Fields: first_name | last_name | shortcode | telegram_username | telegram_user_id\n" +
        "telegram_user_id: positive integer, or null/none/clear to unlink\n" +
        "Example: /updateuser BSR telegram_username johndoe\n" +
        "Example: /updateuser BSR telegram_user_id 123456789",
    );
  }

  const [, shortcode, field, value] = args as [
    string,
    string,
    (
      | "first_name"
      | "last_name"
      | "shortcode"
      | "telegram_username"
      | "telegram_user_id"
    ),
    string,
  ];

  try {
    await updateTelegramUserField(shortcode, field, value);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return ctx.reply(`❌ Update failed: ${msg}`);
  }

  const code = shortcode.toUpperCase();
  if (field === "shortcode") {
    return ctx.reply(
      `✅ Shortcode updated: ${code} → ${value.toUpperCase()}\nAll related records cascade-updated! 🔄`,
    );
  }
  if (field === "telegram_user_id") {
    const lowered = value.trim().toLowerCase();
    const cleared = ["", "null", "none", "clear"].includes(lowered);
    return ctx.reply(
      cleared
        ? `✅ Cleared telegram_user_id for ${code}.`
        : `✅ Updated telegram_user_id for ${code} to ${parseInt(value.trim(), 10)}.`,
    );
  }
  return ctx.reply(`✅ Updated ${field} for ${code} to "${value}".`);
});

// Owner-only: /listusers — show all telegram_users
bot.command("listusers", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return ctx.reply(await buildListUsersReply());
});

// Owner-only: /help — list all commands
bot.command("fit", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  if (!args) {
    return replyFitnessLogResult(ctx, await startSession(ctx.from.id));
  }

  const split = splitFitCommandArgs(args);
  if (!split.ok) {
    return ctx.reply(split.error);
  }

  if (!split.rest) {
    return replyFitnessLogResult(
      ctx,
      await startSession(ctx.from.id, split.logDate),
    );
  }

  return replyFitnessLogResult(ctx, await submitQuickLog(ctx.from.id, args));
});

bot.command("cancelfit", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const session = await getSession(ctx.from.id);
  if (!session) {
    return ctx.reply("No active log session to cancel.");
  }

  await cancelSession(ctx.from.id);
  return ctx.reply("Log session cancelled.");
});

bot.command("fithistory", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const args = ctx.match?.trim() ?? "";
  const weeks = args ? parseInt(args, 10) : FITNESS_HISTORY_GRID_WEEKS;
  if (args && (Number.isNaN(weeks) || weeks <= 0)) {
    return ctx.reply("Usage: /fithistory [weeks]\nExample: /fithistory 12");
  }

  const logs = await getLogHistory(weeks);
  return ctx.reply(formatLogHistory(logs, weeks), {
    parse_mode: "HTML",
    ...nextStepsMarkup([NEXT_STEP.logFitness]),
  });
});

bot.command("wordme", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const arg = (ctx.match?.trim() ?? "").toLowerCase();

  if (!arg) {
    const enabled = await isWordLessonSentToOwner();
    return ctx.reply(
      `${formatWordLessonSentToOwnerStatus(enabled)}\n\n` +
        "Toggle with:\n" +
        "/wordme on\n" +
        "/wordme off",
    );
  }

  if (arg === "on") {
    await setWordLessonSentToOwner(true);
    return ctx.reply("✅ " + formatWordLessonSentToOwnerStatus(true));
  }

  if (arg === "off") {
    await setWordLessonSentToOwner(false);
    return ctx.reply("✅ " + formatWordLessonSentToOwnerStatus(false));
  }

  return ctx.reply("Usage:\n/wordme — show status\n/wordme on\n/wordme off");
});

bot.command("wordgroup", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const arg = ctx.match?.trim() ?? "";
  const remove = arg.toLowerCase().startsWith("remove ");
  const raw = remove ? arg.slice("remove ".length).trim() : arg;
  if (!raw) {
    const view = await wordRecipientsView();
    return ctx.reply(view.text, { parse_mode: "HTML" });
  }

  try {
    if (remove) await removeWordGroup(raw);
    else await addWordGroup(raw);
  } catch (error) {
    return ctx.reply(error instanceof Error ? error.message : "Could not update recipients.");
  }

  const view = await wordRecipientsView();
  return ctx.reply(remove ? `Removed ${raw}.\n\n${view.text}` : `Added ${raw}.\n\n${view.text}`, {
    parse_mode: "HTML",
  });
});

bot.command("ytalert", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);

  const arg = (ctx.match?.trim() ?? "").toLowerCase();
  if (arg === "on" || arg === "off") {
    const enabled = arg === "on";
    await setYtGroupAlertsEnabled(enabled);
    return ctx.reply(formatYtGroupAlertsStatus(enabled), ytGroupAlertsMarkup());
  }
  if (arg) {
    return ctx.reply("Usage:\n/ytalert — show status\n/ytalert on\n/ytalert off");
  }

  return ctx.reply(
    formatYtGroupAlertsStatus(await isYtGroupAlertsEnabled()),
    ytGroupAlertsMarkup(),
  );
});

bot.command("gymreminder", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return notBossReply(ctx);
  }

  const arg = (ctx.match?.trim() ?? "").toLowerCase();

  if (!arg) {
    const enabled = await isGymMotivationReminderEnabled();
    return ctx.reply(
      `${formatGymMotivationReminderStatus(enabled)}\n\n` +
        "Toggle with:\n" +
        "/gymreminder on\n" +
        "/gymreminder off",
    );
  }

  if (arg === "on") {
    await setGymMotivationReminderEnabled(true);
    return ctx.reply("✅ " + formatGymMotivationReminderStatus(true) + " 🦕");
  }

  if (arg === "off") {
    await setGymMotivationReminderEnabled(false);
    return ctx.reply("✅ " + formatGymMotivationReminderStatus(false) + " 🦕");
  }

  return ctx.reply(
    "Usage:\n/gymreminder — show status\n/gymreminder on\n/gymreminder off",
  );
});

bot.command("addlist", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const slug = ctx.match?.trim() ?? "";
  if (!slug) {
    return ctx.reply("Usage: /addlist shopping");
  }
  try {
    const list = await createList(slug);
    return ctx.reply(`✅ List #${list.slug} created.`);
  } catch (err) {
    return ctx.reply(`❌ ${(err as Error).message}`);
  }
});

bot.command("todolists", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return replyWithTaskFooter(ctx, formatTodoLists(await listTodoLists()));
});

bot.command("cancellist", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const slug = ctx.match?.trim() ?? "";
  if (!slug) {
    return ctx.reply("Usage: /cancellist shopping");
  }
  try {
    const list = await deleteList(slug);
    return ctx.reply(`🗑️ Deleted empty list #${list.slug}.`);
  } catch (err) {
    return ctx.reply(`❌ ${(err as Error).message}`);
  }
});

bot.command("addtodo", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const args = ctx.match?.trim() ?? "";
  if (!args) {
    return replyTaskWizardResult(ctx, await startTaskWizard(ctx.from!.id, "todo"));
  }

  const parsed = parseAddTodoCommand(args);
  if (!parsed.ok) {
    return ctx.reply(parsed.error);
  }

  const todo = await addTodo({
    title: parsed.value.title,
    listSlug: parsed.value.listSlug,
    dueAt: parsed.value.dueAt,
    remindChatId: OWNER_ID,
  });
  const due = todo.due_at
    ? `\nDue reminder set.`
    : "";
  return ctx.reply(
    `✅ Added #${todo.id} to #${todo.list_slug}: ${todo.title}${due}`,
    nextStepsMarkup([NEXT_STEP.openTodos, NEXT_STEP.addTodo]),
  );
});

bot.command("todos", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const filter = parseTodoListFilter(ctx.match);
  const listed = await getTodos(filter);
  return replyWithTaskFooter(ctx, formatTodosReply(filter, listed));
});

bot.command("todosearch", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const query = ctx.match?.trim() ?? "";
  if (!query) {
    return ctx.reply("Usage: /todosearch milk");
  }
  const items = await searchTodos(query);
  return replyWithTaskFooter(ctx, formatSearchTodos(query, items));
});

bot.command("tododone", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const id = parseInt(ctx.match?.trim() ?? "", 10);
  if (Number.isNaN(id)) return ctx.reply("Usage: /tododone <id>");
  const todo = await setTodoDone(id, true);
  if (!todo) return ctx.reply(`No todo #${id}.`);
  return ctx.reply(
    `✅ #${todo.id} done.`,
    nextStepsMarkup([NEXT_STEP.openTodos]),
  );
});

bot.command("todoundone", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const id = parseInt(ctx.match?.trim() ?? "", 10);
  if (Number.isNaN(id)) return ctx.reply("Usage: /todoundone <id>");
  const todo = await setTodoDone(id, false);
  if (!todo) return ctx.reply(`No todo #${id}.`);
  return ctx.reply(
    `⏳ #${todo.id} is open again.`,
    nextStepsMarkup([NEXT_STEP.openTodos]),
  );
});

bot.command("canceltodo", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const id = parseInt(ctx.match?.trim() ?? "", 10);
  if (Number.isNaN(id)) return ctx.reply("Usage: /canceltodo <id>");
  const todo = await cancelTodo(id);
  if (!todo) return ctx.reply(`No todo #${id}.`);
  return ctx.reply(
    `🗑️ Deleted #${todo.id} ${todo.title}.`,
    nextStepsMarkup([NEXT_STEP.openTodos]),
  );
});

bot.command("todomove", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const parts = (ctx.match?.trim() ?? "").split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return ctx.reply("Usage: /todomove <id> shopping");
  }
  const id = parseInt(parts[0], 10);
  if (Number.isNaN(id)) return ctx.reply("Usage: /todomove <id> shopping");
  const todo = await moveTodo(id, parts[1]);
  if (!todo) return ctx.reply(`No todo #${id}.`);
  return ctx.reply(
    `📦 Moved #${todo.id} to #${todo.list_slug}.`,
    nextStepsMarkup([NEXT_STEP.openTodos]),
  );
});

bot.command("remind", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const args = ctx.match?.trim() ?? "";
  if (!args) {
    return replyTaskWizardResult(
      ctx,
      await startTaskWizard(ctx.from!.id, "reminder"),
    );
  }

  const parsed = parseRemindCommand(args);
  if (!parsed.ok) {
    return ctx.reply(parsed.error);
  }

  const target = await resolveTargetChatId({
    token: parsed.value.targetToken,
    ownerId: OWNER_ID,
    currentChatId: ctx.chat?.id ?? OWNER_ID,
  });
  if (!target.ok) {
    return ctx.reply(`❌ ${target.error}`);
  }

  const reminder = await addReminder({
    title: parsed.value.title,
    remindAt: parsed.value.at,
    recurrence: parsed.value.recurrence,
    targetChatId: target.chatId,
  });
  return ctx.reply(
    `✅ Reminder #${reminder.id}: ${reminder.title}` +
      (reminder.recurrence ? ` · ${reminder.recurrence}` : ""),
    nextStepsMarkup([NEXT_STEP.reminders, NEXT_STEP.addReminder]),
  );
});

bot.command("reminders", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return replyWithTaskFooter(ctx, formatRemindersList(await listPendingReminders()));
});

bot.command("cancelremind", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const id = parseInt(ctx.match?.trim() ?? "", 10);
  if (Number.isNaN(id)) return ctx.reply("Usage: /cancelremind <id>");
  const reminder = await cancelReminder(id);
  if (!reminder) return ctx.reply(`No pending reminder #${id}.`);
  return ctx.reply(
    `🗑️ Cancelled reminder #${reminder.id}.`,
    nextStepsMarkup([NEXT_STEP.reminders]),
  );
});

bot.command("canceltask", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const session = await getTaskWizardSession(ctx.from!.id);
  if (!session) {
    return ctx.reply("No add wizard to cancel.");
  }
  await cancelTaskWizard(ctx.from!.id);
  return ctx.reply("Add wizard cancelled.");
});

bot.on("message:text", async (ctx, next) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return next();
  }

  const text = ctx.message.text.trim();
  if (text.startsWith("/")) {
    return next();
  }

  const taskSession = await getTaskWizardSession(ctx.from.id);
  if (taskSession) {
    const result = await advanceTaskWizard(
      ctx.from.id,
      text,
      taskWizardContext(ctx),
    );
    await replyTaskWizardResult(ctx, result);
    return;
  }

  const session = await getSession(ctx.from.id);
  if (!session) {
    return next();
  }

  const result = await advanceSession(ctx.from.id, text);
  await replyFitnessLogResult(ctx, result);
});

bot.callbackQuery(/^tk:/, async (ctx) => {
  if (!isOwner(ctx)) {
    await ctx.answerCallbackQuery({ text: "Boss only!", show_alert: true });
    return;
  }

  const input = parseTaskWizardCallback(ctx.callbackQuery.data);
  if (!input) {
    await ctx.answerCallbackQuery({ text: "Invalid button." });
    return;
  }

  await ctx.answerCallbackQuery();
  const result = await advanceTaskWizard(
    ctx.from!.id,
    input,
    taskWizardContext(ctx),
  );
  await replyTaskWizardResult(ctx, result);
});

bot.callbackQuery(new RegExp(`^${REMINDER_DONE_CALLBACK_PREFIX}:`), async (ctx) => {
  if (!isOwner(ctx)) {
    await ctx.answerCallbackQuery({ text: "Boss only!", show_alert: true });
    return;
  }

  const todoId = parseTodoDoneCallback(ctx.callbackQuery.data);
  if (!todoId) {
    await ctx.answerCallbackQuery({ text: "Invalid button." });
    return;
  }

  const todo = await setTodoDone(todoId, true);
  await ctx.answerCallbackQuery({
    text: todo ? "Marked done" : "Todo not found",
  });
  if (todo) {
    await ctx.reply(`✅ #${todo.id} done.`);
  }
});

bot.on("callback_query:data", async (ctx, next) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return next();
  }

  const data = ctx.callbackQuery.data;
  if (!data.startsWith(`${FITNESS_LOG_CALLBACK_PREFIX}:`)) {
    return next();
  }

  const input = parseFitnessLogCallback(data);
  if (!input) {
    await ctx.answerCallbackQuery({ text: "Invalid button." });
    return;
  }

  const session = await getSession(ctx.from.id);
  if (!session) {
    await ctx.answerCallbackQuery({
      text: "Session expired. Send /fit to start.",
    });
    return;
  }

  const result = await advanceSession(ctx.from.id, input);
  await ctx.answerCallbackQuery();
  await replyFitnessLogResult(ctx, result);
});

bot.command(["all", "everyone"], async (ctx) => {
  const chat = ctx.chat;
  if (!isGroupChatType(chat.type)) {
    return ctx.reply("/all only works in a group. 🦕");
  }

  // Admins are the one member list the Bot API gives out, so add them too.
  try {
    const admins = await ctx.api.getChatAdministrators(chat.id);
    await rememberGroupMembers(
      chat.id,
      admins.map((a) => a.user),
    );
  } catch (error) {
    console.error("Failed to load group admins for /all:", error);
  }

  let members = await getGroupMembers(chat.id);

  // Users in telegram_users who are in this group but haven't been seen here
  // yet: ask Telegram whether each one is a member, and add those who are.
  try {
    const known = await getAllTelegramUsers();
    const added = await addKnownUsersInGroup(
      chat.id,
      known.map((u) => u.telegram_user_id),
      new Set(members.map((m) => m.telegramUserId)),
      (userId) => ctx.api.getChatMember(chat.id, userId),
    );
    if (added > 0) members = await getGroupMembers(chat.id);
  } catch (error) {
    console.error("Failed to add known users for /all:", error);
  }

  const messages = buildMentionAllMessages(members, {
    excludeUserId: ctx.from?.id,
    note: typeof ctx.match === "string" ? ctx.match : undefined,
  });
  if (messages.length === 0) {
    return ctx.reply(
      "I don't know anyone else here yet. 🦕 I can only mention people I've seen send a message or join the group.",
    );
  }

  for (const text of messages) {
    await ctx.reply(text, { parse_mode: "HTML" });
  }
});

const MEMBER_COMMANDS_USAGE =
  "In a group:\n" +
  "/setgroupcode <code> — name this group so you can manage it from DM\n" +
  "  (or in DM: /setgroupcode <group_chat_id> <code>)\n" +
  "/addmember <shortcode|@username|user_id> [...] — add from your users list\n" +
  "/addmember all — add everyone from your users list who is in the group\n" +
  "/addmember (as a reply) — add the person you replied to\n" +
  "/removemember <shortcode|@username|user_id> [...] or as a reply\n" +
  "/members — show the group's /all list\n" +
  "\n" +
  "In DM with Dino, put the group code first:\n" +
  "/addmember <group_code> <shortcode|@username|user_id|all> [...]\n" +
  "/removemember <group_code> <shortcode|@username|user_id> [...]\n" +
  "/members <group_code>\n" +
  "/groups — list group codes\n" +
  "/delgroupcode <group_code> — forget a code";

function commandArgs(ctx: Context): string[] {
  return typeof ctx.match === "string"
    ? ctx.match.split(/[\s,]+/).filter(Boolean)
    : [];
}

interface MemberCommandTarget {
  chatId: number;
  /** Shown in replies when the command came from DM. */
  label: string | null;
  args: string[];
}

/**
 * Owner-only. In a group, the target is that group. In DM, the first
 * argument is a group code set with /setgroupcode.
 */
async function memberCommandTarget(
  ctx: Context,
): Promise<MemberCommandTarget | null> {
  if (!isOwner(ctx)) {
    await notBossReply(ctx);
    return null;
  }
  const args = commandArgs(ctx);
  if (ctx.chat && isGroupChatType(ctx.chat.type)) {
    return { chatId: ctx.chat.id, label: null, args };
  }

  const [code, ...rest] = args;
  if (!code) {
    await ctx.reply(MEMBER_COMMANDS_USAGE);
    return null;
  }
  const group = await getGroupByCode(code);
  if (!group) {
    await ctx.reply(`Unknown group code "${code}". /groups lists them.`);
    return null;
  }
  return { chatId: group.chatId, label: group.title ?? group.code, args: rest };
}

function inGroup(label: string | null): string {
  return label ? ` (${label})` : "";
}

const SET_GROUP_CODE_USAGE =
  "Usage:\n" +
  "In DM: /setgroupcode <group_chat_id> <code>\n" +
  "  e.g. /setgroupcode -1001234567890 family\n" +
  "In the group: /setgroupcode <code>\n" +
  "Codes are 1–32 letters, numbers, _ or -. Send /setgroupcode in a group to see its chat id.";

async function saveGroupCode(
  ctx: Context,
  code: string,
  chatId: number,
  title: string | null,
): Promise<boolean> {
  try {
    await setGroupCode(code, chatId, title);
    return true;
  } catch (error) {
    if (error instanceof GroupCodeTakenError) {
      await ctx.reply(`"${code}" is already used by another group. Pick another code.`);
      return false;
    }
    throw error;
  }
}

bot.command("setgroupcode", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const chat = ctx.chat;
  const args = commandArgs(ctx);

  // In DM: /setgroupcode <group_chat_id> <code>
  if (!isGroupChatType(chat.type)) {
    const parsed = parseSetGroupCodeArgs(args);
    if (!parsed.ok) {
      if (parsed.error === "chat_id") {
        return ctx.reply(
          "Group chat ids are negative, e.g. -1001234567890. Send /setgroupcode in the group to see its id.",
        );
      }
      return ctx.reply(SET_GROUP_CODE_USAGE);
    }

    // Make sure the group exists and Dino is in it, and get its name.
    let title: string | null = null;
    try {
      const group = await ctx.api.getChat(parsed.chatId);
      if (!isGroupChatType(group.type)) {
        return ctx.reply(`${parsed.chatId} isn't a group.`);
      }
      title = ("title" in group ? group.title : undefined) ?? null;
    } catch {
      return ctx.reply(
        `I can't reach group ${parsed.chatId}. Check the id, and add me to the group first.`,
      );
    }

    if (!(await saveGroupCode(ctx, parsed.code, parsed.chatId, title))) return;
    return ctx.reply(
      `🏷 ${title ?? parsed.chatId} now has the code "${parsed.code}".\n` +
        `Try /addmember ${parsed.code} all`,
    );
  }

  // In the group: /setgroupcode <code>
  const raw = args[0];
  if (!raw) {
    const current = await getGroupByChatId(chat.id);
    return ctx.reply(
      `This group's chat id is ${chat.id}.\n` +
        (current
          ? `Its code is "${current.code}". /setgroupcode <code> to change it.`
          : "It has no code yet. /setgroupcode <code> to set one."),
    );
  }
  const code = normalizeGroupCode(raw);
  if (!code) return ctx.reply(SET_GROUP_CODE_USAGE);

  const title = ("title" in chat ? chat.title : undefined) ?? null;
  if (!(await saveGroupCode(ctx, code, chat.id, title))) return;
  return ctx.reply(
    `🏷 This group's code is now "${code}". In DM with me: /addmember ${code} <shortcode>`,
  );
});

const VIDEO_LINKS_USAGE =
  "Usage:\n" +
  "In a group: /videolinks — status, /videolinks on, /videolinks off\n" +
  "In DM: /videolinks — list groups where it's on, and the private-chat setting\n" +
  "  /videolinks <group_code> on|off\n" +
  "  /videolinks dm on|off — videos for everyone who messages me privately (you always get them)";

function parseOnOff(value: string | undefined): boolean | null {
  const v = value?.toLowerCase();
  if (v === "on") return true;
  if (v === "off") return false;
  return null;
}

bot.command("videolinks", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const chat = ctx.chat;
  const args = commandArgs(ctx);

  if (isGroupChatType(chat.type)) {
    if (args.length === 0) {
      return ctx.reply(formatVideoLinksStatus(await isVideoLinksEnabled(chat.id)));
    }
    const enabled = parseOnOff(args[0]);
    if (enabled === null) return ctx.reply(VIDEO_LINKS_USAGE);
    const title = ("title" in chat ? chat.title : undefined) ?? null;
    await setVideoLinksEnabled(chat.id, enabled, title);
    let text = formatVideoLinksStatus(enabled);
    if (enabled && !ctx.me.can_read_all_group_messages) {
      text +=
        "\n\n⚠️ My privacy mode is on, so I only see links if I'm an admin here. " +
        "Make me an admin, or in @BotFather: /setprivacy → Disable, then remove and re-add me.";
    }
    return ctx.reply(text);
  }

  // In DM: list, /videolinks dm on|off, or /videolinks <group_code> on|off
  if (args.length === 0) {
    const [groups, dmEnabled] = await Promise.all([
      listVideoLinkGroups(),
      isVideoLinksDmEnabled(),
    ]);
    return ctx.reply(
      `${formatVideoLinkGroups(groups)}\n\n${formatVideoLinksDmStatus(dmEnabled)}`,
    );
  }
  if (args[0].toLowerCase() === "dm") {
    if (args.length === 1) {
      return ctx.reply(formatVideoLinksDmStatus(await isVideoLinksDmEnabled()));
    }
    const dmEnabled = parseOnOff(args[1]);
    if (args.length !== 2 || dmEnabled === null) return ctx.reply(VIDEO_LINKS_USAGE);
    await setVideoLinksDmEnabled(dmEnabled);
    return ctx.reply(formatVideoLinksDmStatus(dmEnabled));
  }
  const enabled = parseOnOff(args[1]);
  if (args.length !== 2 || enabled === null) return ctx.reply(VIDEO_LINKS_USAGE);
  const group = await getGroupByCode(args[0]);
  if (!group) {
    return ctx.reply(`Unknown group code "${args[0]}". /groups lists them.`);
  }
  await setVideoLinksEnabled(group.chatId, enabled, group.title);
  return ctx.reply(
    `${enabled ? "🎬 On" : "🎬 Off"}: video links in ${group.title ?? group.code}.`,
  );
});

bot.command("groups", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  return ctx.reply(formatGroupList(await listGroups()), { parse_mode: "HTML" });
});

bot.command("delgroupcode", async (ctx) => {
  if (!isOwner(ctx)) return notBossReply(ctx);
  const code = commandArgs(ctx)[0];
  if (!code) return ctx.reply("Usage: /delgroupcode <group_code>");
  return ctx.reply(
    (await deleteGroupCode(code))
      ? `🗑 Forgot group code "${code}". The group's /all list is kept.`
      : `Unknown group code "${code}". /groups lists them.`,
  );
});

bot.command("addmember", async (ctx) => {
  const target = await memberCommandTarget(ctx);
  if (!target) return;
  const { chatId, label, args } = target;
  const repliedTo = label === null ? ctx.message?.reply_to_message?.from : undefined;

  if (args.length === 1 && args[0].toLowerCase() === "all") {
    const known = await getAllTelegramUsers();
    const listed = await getGroupMembers(chatId);
    const added = await addKnownUsersInGroup(
      chatId,
      known.map((u) => u.telegram_user_id),
      new Set(listed.map((m) => m.telegramUserId)),
      (userId) => ctx.api.getChatMember(chatId, userId),
    );
    return ctx.reply(
      added > 0
        ? `✅ Added ${added} ${added === 1 ? "person" : "people"} from your users list${inGroup(label)}.`
        : `Nobody new${inGroup(label)}: everyone from your users list who is in the group is already on the list.`,
    );
  }

  if (args.length === 0) {
    if (!repliedTo) return ctx.reply(MEMBER_COMMANDS_USAGE);
    if (repliedTo.is_bot) return ctx.reply("That's a bot, so I'll leave it out. 🦕");
    await rememberGroupMembers(chatId, [repliedTo]);
    return ctx.reply(`✅ Added ${repliedTo.first_name} to this group's /all list.`);
  }

  const lines: string[] = label ? [`👥 ${label}`] : [];
  for (const arg of args) {
    const user = await findKnownTelegramUser(arg);
    if (!user) {
      lines.push(`❓ ${arg}: not in your users list, or has no Telegram user id`);
      continue;
    }
    try {
      const member = await ctx.api.getChatMember(chatId, user.telegramUserId);
      if (!isInChat(member)) {
        lines.push(`🚫 ${arg}: ${user.firstName} isn't in the group`);
        continue;
      }
      await rememberGroupMembers(chatId, [member.user]);
      lines.push(`✅ ${arg}: added ${member.user.first_name}`);
    } catch {
      lines.push(`🚫 ${arg}: ${user.firstName} isn't in the group`);
    }
  }
  return ctx.reply(lines.join("\n"));
});

bot.command("removemember", async (ctx) => {
  const target = await memberCommandTarget(ctx);
  if (!target) return;
  const { chatId, label, args } = target;
  const repliedTo = label === null ? ctx.message?.reply_to_message?.from : undefined;

  if (args.length === 0) {
    if (!repliedTo) return ctx.reply(MEMBER_COMMANDS_USAGE);
    await forgetGroupMember(chatId, repliedTo.id);
    return ctx.reply(`🗑 Removed ${repliedTo.first_name} from this group's /all list.`);
  }

  const lines: string[] = label ? [`👥 ${label}`] : [];
  for (const arg of args) {
    const user = await findKnownTelegramUser(arg);
    if (!user) {
      lines.push(`❓ ${arg}: not in your users list, or has no Telegram user id`);
      continue;
    }
    await forgetGroupMember(chatId, user.telegramUserId);
    lines.push(`🗑 ${arg}: removed ${user.firstName}`);
  }
  return ctx.reply(lines.join("\n"));
});

bot.command("members", async (ctx) => {
  const target = await memberCommandTarget(ctx);
  if (!target) return;

  const list = formatMemberList(await getGroupMembers(target.chatId));
  const text = target.label ? `${list}\n\nGroup: ${target.label}` : list;
  for (const chunk of splitTelegramText(text)) {
    await ctx.reply(chunk, { parse_mode: "HTML" });
  }
});

bot.command("help", async (ctx) => {
  if (!OWNER_ID || ctx.from?.id !== OWNER_ID) {
    return ctx.reply(PUBLIC_HELP_TEXT);
  }

  for (const chunk of splitTelegramText(OWNER_HELP_TEXT)) {
    await ctx.reply(chunk);
  }
});
