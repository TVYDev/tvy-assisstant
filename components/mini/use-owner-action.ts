"use client";

import { useCallback, useState } from "react";
import { useMiniApp } from "./provider";
import { useToast } from "./toast";

type ActionResult = { ok: true; data: unknown } | { ok: false; error: string };

/**
 * Runs a server action with busy state, haptics and a toast, then refreshes
 * the page data silently. Resolves to true on success so callers can close
 * sheets or reset forms.
 */
export function useOwnerAction(reload?: (opts?: { silent?: boolean }) => Promise<void>) {
  const { haptic } = useMiniApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<ActionResult>, success: string | null = "Saved") => {
      setBusy(true);
      try {
        const result = await action();
        if (!result.ok) {
          haptic("error");
          toast(result.error, "error");
          return false;
        }
        haptic("success");
        const text = typeof result.data === "string" && result.data ? result.data : success;
        if (text) toast(text, "success");
        if (reload) await reload({ silent: true });
        return true;
      } catch (err) {
        haptic("error");
        toast(err instanceof Error ? err.message : "Something went wrong", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [haptic, toast, reload],
  );

  return { busy, run };
}
