import { describe, it, expect } from "vitest";
import {
  NEXT_STEP,
  nextStepsKeyboard,
  nextStepsMarkup,
  parsePublicNextStep,
  shortcodeNextStep,
} from "../next-steps";
import { parseShortcodeCallbackData } from "../shortcode-prompt";

describe("NEXT_STEP buttons", () => {
  it("keeps callback data within Telegram's 64-byte limit", () => {
    for (const button of Object.values(NEXT_STEP)) {
      expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64);
    }
  });

  it("routes fitness buttons to the owner-menu runners", () => {
    expect(NEXT_STEP.logFitness.callback_data).toBe("om:run:fit");
    expect(NEXT_STEP.fitnessHistory.callback_data).toBe("om:run:fithistory");
  });
});

describe("shortcodeNextStep", () => {
  it("builds sc: data that the shortcode handler parses", () => {
    const button = shortcodeNextStep("debts", "bsr");
    expect(button.text).toBe("📋 BSR debts");
    expect(parseShortcodeCallbackData(button.callback_data)).toEqual({
      action: "debts",
      shortcode: "BSR",
    });
  });
});

describe("parsePublicNextStep", () => {
  it("recognises the pay-with-QR button", () => {
    expect(parsePublicNextStep(NEXT_STEP.payQr.callback_data)).toBe("qr");
  });

  it("rejects anything else", () => {
    expect(parsePublicNextStep("pub:nope")).toBeNull();
    expect(parsePublicNextStep("om:run:fit")).toBeNull();
  });
});

describe("nextStepsKeyboard", () => {
  it("lays buttons out two per row by default", () => {
    const keyboard = nextStepsKeyboard([
      NEXT_STEP.openTodos,
      NEXT_STEP.addTodo,
      NEXT_STEP.reminders,
    ]);
    expect(keyboard.map((row) => row.map((b) => b.callback_data))).toEqual([
      ["om:run:todos", "om:run:todo"],
      ["om:run:reminders"],
    ]);
  });

  it("wraps the keyboard as reply options", () => {
    expect(nextStepsMarkup([NEXT_STEP.logFitness])).toEqual({
      reply_markup: {
        inline_keyboard: [[{ text: "📝 Log fitness", callback_data: "om:run:fit" }]],
      },
    });
  });
});
