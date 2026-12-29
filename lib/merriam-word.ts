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

/** The newest word's own page, from the feed's first item. */
function parsePageUrl(xml: string): string | null {
  return (
    xml.match(
      /<item>[\s\S]*?<link>\s*<!\[CDATA\[\s*(https:\/\/www\.merriam-webster\.com\/word-of-the-day\/[^\s\]]+)/,
    )?.[1] ?? null
  );
}

/** Reads the recording behind the page's pronunciation button. */
export function parseMerriamAudioUrl(html: string): string | null {
  const button = html.match(/<mw-pronunciation-button\b[^>]*>/)?.[0];
  return (
    button?.match(
      /\bsrc="(https:\/\/media\.merriam-webster\.com\/[^"]+\.mp3)"/,
    )?.[1] ?? null
  );
}

async function findMerriamAudioUrl(pageUrl: string): Promise<string | null> {
  const response = await fetch(pageUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.ok ? parseMerriamAudioUrl(await response.text()) : null;
}

async function findDictionaryApiAudioUrl(word: string): Promise<string | null> {
  const response = await fetch(
    `${DICTIONARY_API_URL}/${encodeURIComponent(word)}`,
    { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) },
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
  return urls.find((url) => url.endsWith("-us.mp3")) ?? urls[0] ?? null;
}

/**
 * The feed's own audio is a two-minute podcast, so the spoken word comes from
 * the word's page. dictionaryapi.dev is the backup, but it has no recording
 * for many words. Audio is optional: any failure means no audio.
 */
async function fetchWordAudio(
  word: string,
  pageUrl: string | null,
): Promise<{ audioUrl: string; audio: Buffer } | null> {
  const sources = [
    async () => (pageUrl ? findMerriamAudioUrl(pageUrl) : null),
    () => findDictionaryApiAudioUrl(word),
  ];
  for (const findUrl of sources) {
    try {
      const audioUrl = await findUrl();
      if (!audioUrl) continue;
      const file = await fetch(audioUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!file.ok) {
        console.warn(`Word audio returned ${file.status}: ${audioUrl}`);
        continue;
      }
      const audio = Buffer.from(await file.arrayBuffer());
      if (audio.length > 0) return { audioUrl, audio };
    } catch (error) {
      console.warn(`Word audio failed for "${word}":`, error);
    }
  }
  return null;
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
  const xml = await response.text();
  const parsed = parseMerriamWordOfTheDay(xml);
  if (!parsed) {
    throw new Error("Merriam-Webster word of the day was not found in the feed.");
  }
  return {
    ...parsed,
    ...(await fetchWordAudio(parsed.word, parsePageUrl(xml))),
  };
}
