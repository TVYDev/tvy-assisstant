import { decodeHtml, type CambridgeWordOfTheDay } from "./cambridge-word";

const FEED_URL = "https://www.merriam-webster.com/wotd/feed/rss2";
const DICTIONARY_API_URL = "https://api.dictionaryapi.dev/api/v2/entries/en";
const TIMEOUT_MS = 10_000;
/** The size of the `words.definition` column. */
const MAX_DEFINITION_LENGTH = 500;

function plainText(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, ""));
}

/** Reads the newest word in Merriam-Webster's word-of-the-day RSS feed. */
export function parseMerriamWordOfTheDay(
  xml: string,
): CambridgeWordOfTheDay | null {
  const item = xml.match(/<item>([\s\S]*?)<\/item>/)?.[1];
  if (!item) return null;

  const cdata = (tag: string) =>
    item.match(
      new RegExp(`<${tag}>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`),
    )?.[1] ?? "";

  const description = cdata("description");
  const word = plainText(cdata("title"));
  const full = plainText(
    description.match(/<br\s*\/?>\s*<p>([\s\S]*?)<\/p>/)?.[1] ?? "",
  );
  const short = plainText(cdata("merriam:shortdef"));
  const definition =
    full && full.length <= MAX_DEFINITION_LENGTH
      ? full
      : (short || full).slice(0, MAX_DEFINITION_LENGTH);
  if (!word || !definition) return null;

  const spoken = description.match(/\\([^\\<]+)\\/)?.[1];
  return {
    word,
    definition,
    pronounciationRegion: spoken ? "US" : null,
    pronounciation: spoken ? `\\${decodeHtml(spoken)}\\` : null,
    audioUrl: null,
    audio: null,
  };
}

/**
 * The feed's own audio is a two-minute podcast, so the spoken word comes from
 * dictionaryapi.dev. Audio is optional: any failure means no audio.
 */
async function fetchWordAudio(
  word: string,
): Promise<{ audioUrl: string; audio: Buffer } | null> {
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetch(
      `${DICTIONARY_API_URL}/${encodeURIComponent(word)}`,
      { cache: "no-store", signal },
    );
    if (!response.ok) return null;
    const entries = (await response.json()) as {
      phonetics?: { audio?: string }[];
    }[];
    const urls = entries
      .flatMap((entry) => entry.phonetics ?? [])
      .map((phonetic) => phonetic.audio)
      .filter((url): url is string => !!url && url.endsWith(".mp3"));
    // The feed's pronunciation is American, so prefer a matching recording.
    const audioUrl = urls.find((url) => url.endsWith("-us.mp3")) ?? urls[0];
    if (!audioUrl) return null;

    const file = await fetch(audioUrl, { cache: "no-store", signal });
    if (!file.ok) return null;
    const audio = Buffer.from(await file.arrayBuffer());
    return audio.length > 0 ? { audioUrl, audio } : null;
  } catch {
    return null;
  }
}

export async function fetchMerriamWordOfTheDay(): Promise<CambridgeWordOfTheDay> {
  const response = await fetch(FEED_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      `Merriam-Webster returned ${response.status} ${response.statusText}`,
    );
  }
  const parsed = parseMerriamWordOfTheDay(await response.text());
  if (!parsed) {
    throw new Error("Merriam-Webster word of the day was not found in the feed.");
  }
  return { ...parsed, ...(await fetchWordAudio(parsed.word)) };
}
