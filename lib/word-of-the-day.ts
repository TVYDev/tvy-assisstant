import {
  fetchCambridgeWordOfTheDay,
  type CambridgeWordOfTheDay,
} from "./cambridge-word";
import { fetchMerriamWordOfTheDay } from "./merriam-word";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/**
 * Cambridge first. It sometimes refuses requests from Vercel with a 403, so
 * Merriam-Webster's public feed is the backup. `note` says when it was used.
 */
export async function fetchWordOfTheDay(): Promise<{
  entry: CambridgeWordOfTheDay;
  note: string | null;
}> {
  let cambridgeError: string;
  try {
    return { entry: await fetchCambridgeWordOfTheDay(), note: null };
  } catch (error) {
    cambridgeError = errorMessage(error);
    console.warn("Cambridge word of the day failed:", cambridgeError);
  }

  try {
    return {
      entry: await fetchMerriamWordOfTheDay(),
      note: `From Merriam-Webster (${cambridgeError})`,
    };
  } catch (error) {
    throw new Error(`${cambridgeError}; ${errorMessage(error)}`);
  }
}
