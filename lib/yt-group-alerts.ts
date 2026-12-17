import { getConfigOptional, setConfig } from "./youtube-subscription";

/**
 * Whether marking someone's YouTube months paid or unpaid (bot or Mini App)
 * also posts a message in the YouTube group. The monthly reminder is not
 * affected.
 */
export const YT_GROUP_ALERTS_CONFIG_KEY = "yt_group_paid_alerts_enabled";

/** Missing config means on, matching the previous always-send behavior. */
export function parseYtGroupAlertsEnabled(raw: string | null): boolean {
  if (raw === null) return true;
  return raw.trim().toLowerCase() !== "false";
}

export async function isYtGroupAlertsEnabled(): Promise<boolean> {
  return parseYtGroupAlertsEnabled(
    await getConfigOptional(YT_GROUP_ALERTS_CONFIG_KEY),
  );
}

export async function setYtGroupAlertsEnabled(enabled: boolean): Promise<void> {
  await setConfig(YT_GROUP_ALERTS_CONFIG_KEY, enabled ? "true" : "false");
}

export function formatYtGroupAlertsStatus(enabled: boolean): string {
  return enabled
    ? "🔔 YouTube group alerts are ON: marking paid/unpaid posts in the group."
    : "🔕 YouTube group alerts are OFF: marking paid/unpaid stays quiet. The monthly reminder still posts.";
}
