/**
 * "Next step" buttons attached under bot replies, so the command you most
 * likely want next is one tap away.
 *
 * Owner buttons reuse the owner-menu runners (`om:run:*`) and the shortcode
 * actions (`sc:<action>:<CODE>`), so they are owner-only and need no new
 * handler. Public buttons use `pub:*`, handled in `lib/bot.ts` for anyone.
 */

export type NextStepButton = { text: string; callback_data: string };
export type NextStepKeyboard = NextStepButton[][];

export const PUBLIC_NEXT_STEP_PREFIX = "pub";

export const NEXT_STEP = {
  logFitness: { text: "📝 Log fitness", callback_data: "om:run:fit" },
  fitnessHistory: { text: "📊 Fitness history", callback_data: "om:run:fithistory" },
  cancelFitness: { text: "❌ Cancel", callback_data: "om:run:cancelfit" },
  openTodos: { text: "📋 Open todos", callback_data: "om:run:todos" },
  addTodo: { text: "➕ Add todo", callback_data: "om:run:todo" },
  reminders: { text: "⏰ Reminders", callback_data: "om:run:reminders" },
  addReminder: { text: "➕ Add reminder", callback_data: "om:run:remind" },
  payQr: { text: "💳 Pay with QR", callback_data: `${PUBLIC_NEXT_STEP_PREFIX}:qr` },
} as const satisfies Record<string, NextStepButton>;

export type PublicNextStep = "qr";

export function parsePublicNextStep(data: string): PublicNextStep | null {
  return data === `${PUBLIC_NEXT_STEP_PREFIX}:qr` ? "qr" : null;
}

/** Owner buttons for one person, by shortcode. */
export function shortcodeNextStep(
  action: "debts" | "deposits" | "previewowe",
  shortcode: string,
): NextStepButton {
  const code = shortcode.toUpperCase();
  const text = {
    debts: `📋 ${code} debts`,
    deposits: `💰 ${code} deposits`,
    previewowe: `👀 Preview ${code} owe`,
  }[action];
  return { text, callback_data: `sc:${action}:${code}` };
}

/** Lay buttons out in rows of `perRow`. */
export function nextStepsKeyboard(
  buttons: readonly NextStepButton[],
  perRow = 2,
): NextStepKeyboard {
  const rows: NextStepKeyboard = [];
  for (let i = 0; i < buttons.length; i += perRow) {
    rows.push(buttons.slice(i, i + perRow).map((b) => ({ ...b })));
  }
  return rows;
}

/** Reply options carrying the buttons, ready to spread into `ctx.reply`. */
export function nextStepsMarkup(
  buttons: readonly NextStepButton[],
  perRow = 2,
): { reply_markup: { inline_keyboard: NextStepKeyboard } } {
  return { reply_markup: { inline_keyboard: nextStepsKeyboard(buttons, perRow) } };
}
