import { webhookCallback } from "grammy";
import { bot } from "@/lib/bot";

// Video links download and upload after the webhook answers (see `after` in
// lib/bot.ts); this gives that work time to finish.
export const maxDuration = 60;

export const POST = webhookCallback(bot, "std/http");
