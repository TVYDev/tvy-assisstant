import { asc, eq, sql } from "drizzle-orm";
import { InputFile, type Api } from "grammy";
import { getDb } from "./db";
import { videoLinkGroups } from "./db/schema";

/**
 * Video links: in groups the owner turned this on for, when someone posts a
 * TikTok or Facebook reel/video link, Dino downloads the video and replies
 * with it, so people without the app (or an account) can watch it in
 * Telegram.
 *
 * TikTok goes through the public tikwm.com API. Facebook is read from the
 * public video page. When COBALT_API_URL is set, a cobalt instance is tried
 * after either one fails.
 */

export type VideoPlatform = "tiktok" | "facebook";

export interface VideoLink {
  platform: VideoPlatform;
  url: string;
}

export const PLATFORM_LABEL: Record<VideoPlatform, string> = {
  tiktok: "TikTok",
  facebook: "Facebook",
};

/** Links handled per message, so a pasted list can't flood the group. */
export const MAX_LINKS_PER_MESSAGE = 3;

/** The Bot API's upload limit for bots. */
export const TELEGRAM_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;

/** Photos in one album (Telegram's limit for sendMediaGroup). */
const MAX_PHOTOS = 10;

const CAPTION_TITLE_LIMIT = 300;

// ── Finding links ──────────────────────────────────────────────────────────

const LINK_PATTERN =
  /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:tiktok\.com|facebook\.com|fb\.com|fb\.watch)(?:\/[^\s<>"']*)?/gi;

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Returns the platform when the URL points at a single video, else null. */
export function classifyVideoUrl(raw: string): VideoLink | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (hostIs(host, "tiktok.com")) {
    const short =
      ((host === "vm.tiktok.com" || host === "vt.tiktok.com") &&
        /^\/[A-Za-z0-9_-]+\/?$/.test(path)) ||
      /^\/t\/[A-Za-z0-9_-]+\/?$/.test(path);
    const full = /^\/@[^/]+\/(video|photo)\/\d+/.test(path) || /^\/v\/\d+/.test(path);
    return short || full ? { platform: "tiktok", url: url.toString() } : null;
  }

  if (hostIs(host, "fb.watch")) {
    return /^\/[A-Za-z0-9_-]+\/?$/.test(path)
      ? { platform: "facebook", url: url.toString() }
      : null;
  }

  if (hostIs(host, "facebook.com") || hostIs(host, "fb.com")) {
    const isVideo =
      /^\/reels?\/\d+/.test(path) ||
      /^\/share\/(r|v)\/[A-Za-z0-9_-]+/.test(path) ||
      /^\/[^/]+\/videos\/(?:[^/]+\/)?\d+/.test(path) ||
      (/^\/(?:watch\/?|video\.php)$/.test(path) && url.searchParams.has("v"));
    return isVideo ? { platform: "facebook", url: url.toString() } : null;
  }

  return null;
}

/**
 * TikTok and Facebook video links in a message, in order, without
 * duplicates. `extraUrls` are the targets of text links (words linked to a
 * URL), which don't appear in the text itself.
 */
export function findVideoLinks(
  text: string,
  extraUrls: string[] = [],
  max = MAX_LINKS_PER_MESSAGE,
): VideoLink[] {
  const candidates = [...(text.match(LINK_PATTERN) ?? []), ...extraUrls];
  const seen = new Set<string>();
  const links: VideoLink[] = [];
  for (const candidate of candidates) {
    // Trailing punctuation is usually the sentence, not the link.
    const link = classifyVideoUrl(candidate.replace(/[)\].,!?:;'"]+$/, ""));
    if (!link || seen.has(link.url)) continue;
    seen.add(link.url);
    links.push(link);
    if (links.length >= max) break;
  }
  return links;
}

interface MessageLike {
  text?: string;
  caption?: string;
  entities?: { type: string; url?: string }[];
  caption_entities?: { type: string; url?: string }[];
}

export function findVideoLinksInMessage(message: MessageLike): VideoLink[] {
  const text = message.text ?? message.caption ?? "";
  const entities = message.entities ?? message.caption_entities ?? [];
  const linked = entities
    .filter((e) => e.type === "text_link" && e.url)
    .map((e) => e.url as string);
  return findVideoLinks(text, linked);
}

// ── Which groups have it on ────────────────────────────────────────────────

export interface VideoLinkGroup {
  chatId: number;
  title: string | null;
}

export async function isVideoLinksEnabled(chatId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ chatId: videoLinkGroups.chatId })
    .from(videoLinkGroups)
    .where(eq(videoLinkGroups.chatId, chatId))
    .limit(1);
  return Boolean(row);
}

export async function setVideoLinksEnabled(
  chatId: number,
  enabled: boolean,
  title: string | null = null,
): Promise<void> {
  const db = getDb();
  if (!enabled) {
    await db.delete(videoLinkGroups).where(eq(videoLinkGroups.chatId, chatId));
    return;
  }
  await db
    .insert(videoLinkGroups)
    .values({ chatId, title })
    .onConflictDoUpdate({
      target: videoLinkGroups.chatId,
      set: { title, updatedAt: sql`now()` },
    });
}

export async function listVideoLinkGroups(): Promise<VideoLinkGroup[]> {
  return getDb()
    .select({ chatId: videoLinkGroups.chatId, title: videoLinkGroups.title })
    .from(videoLinkGroups)
    .orderBy(asc(videoLinkGroups.title));
}

export function formatVideoLinksStatus(enabled: boolean): string {
  return enabled
    ? "🎬 Video links are ON here: when someone posts a TikTok or Facebook reel link, I'll send the video."
    : "🎬 Video links are OFF here. /videolinks on to turn them on.";
}

export function formatVideoLinkGroups(groups: VideoLinkGroup[]): string {
  if (groups.length === 0) {
    return "🎬 Video links are off in every group. In a group, send /videolinks on.";
  }
  const lines = groups.map((g) => `• ${g.title ?? "(no name)"} — ${g.chatId}`);
  return `🎬 Video links are on in ${groups.length} group${groups.length === 1 ? "" : "s"}:\n\n${lines.join("\n")}`;
}

// ── Resolving a link to a downloadable file ────────────────────────────────

export interface ResolvedVideo {
  kind: "video";
  url: string;
  /** Headers the file host wants (some CDNs check the referer). */
  headers?: Record<string, string>;
  title?: string;
  author?: string;
  width?: number;
  height?: number;
  duration?: number;
}

export interface ResolvedPhotos {
  kind: "photos";
  urls: string[];
  title?: string;
  author?: string;
}

export type ResolvedMedia = ResolvedVideo | ResolvedPhotos;

export class VideoLinkError extends Error {}

export class MediaTooLargeError extends VideoLinkError {
  constructor() {
    super("The video is bigger than Telegram lets bots upload (50 MB).");
  }
}

type FetchLike = typeof fetch;

const BROWSER_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "accept-language": "en-US,en;q=0.9",
};

const TIKWM_ORIGIN = "https://www.tikwm.com";

interface TikwmResponse {
  code?: number;
  msg?: string;
  data?: {
    title?: string;
    play?: string;
    hdplay?: string;
    size?: number;
    hd_size?: number;
    duration?: number;
    images?: string[];
    author?: { unique_id?: string; nickname?: string };
  };
}

function absoluteTikwmUrl(url: string): string {
  return url.startsWith("http") ? url : `${TIKWM_ORIGIN}${url.startsWith("/") ? "" : "/"}${url}`;
}

export async function resolveTikTok(
  url: string,
  fetchImpl: FetchLike = fetch,
): Promise<ResolvedMedia> {
  const res = await fetchImpl(
    `${TIKWM_ORIGIN}/api/?hd=1&url=${encodeURIComponent(url)}`,
    { headers: BROWSER_HEADERS },
  );
  if (!res.ok) throw new VideoLinkError(`tikwm answered ${res.status}`);
  const body = (await res.json()) as TikwmResponse;
  const data = body.data;
  if (body.code !== 0 || !data) {
    throw new VideoLinkError(`tikwm: ${body.msg ?? "no data"}`);
  }

  const author = data.author?.unique_id ? `@${data.author.unique_id}` : data.author?.nickname;
  const title = data.title?.trim() || undefined;

  if (data.images && data.images.length > 0) {
    return { kind: "photos", urls: data.images.slice(0, MAX_PHOTOS), title, author };
  }

  // Prefer HD unless it's too big to upload and the normal one isn't.
  const hdFits = !data.hd_size || data.hd_size <= TELEGRAM_UPLOAD_LIMIT_BYTES;
  const play = (hdFits && data.hdplay) || data.play || data.hdplay;
  if (!play) throw new VideoLinkError("tikwm returned no video");
  return {
    kind: "video",
    url: absoluteTikwmUrl(play),
    title,
    author,
    duration: data.duration || undefined,
  };
}

/** Turns a JSON string body (without its quotes) into the plain string. */
function decodeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw.replace(/\\\//g, "/");
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Best-first: the HD file, then SD. Older pages use hd_src/sd_src. */
const FACEBOOK_VIDEO_KEYS = [
  "browser_native_hd_url",
  "playable_url_quality_hd",
  "hd_src",
  "browser_native_sd_url",
  "playable_url",
  "sd_src",
];

/** Finds the video file URL in a Facebook video page's HTML. */
export function extractFacebookVideoUrl(html: string): string | null {
  for (const key of FACEBOOK_VIDEO_KEYS) {
    const match = html.match(new RegExp(`"?${key}"?\\s*:\\s*"((?:[^"\\\\]|\\\\.)+)"`));
    if (match) return decodeJsonString(match[1]);
  }
  return null;
}

function extractMetaContent(html: string, property: string): string | undefined {
  const match =
    html.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`)) ??
    html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${property}"`));
  const value = match ? decodeHtmlEntities(match[1]).trim() : "";
  return value || undefined;
}

export async function resolveFacebook(
  url: string,
  fetchImpl: FetchLike = fetch,
): Promise<ResolvedMedia> {
  const res = await fetchImpl(url, {
    headers: {
      ...BROWSER_HEADERS,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "sec-fetch-mode": "navigate",
    },
    redirect: "follow",
  });
  if (!res.ok) throw new VideoLinkError(`facebook answered ${res.status}`);
  const html = await res.text();
  const videoUrl = extractFacebookVideoUrl(html);
  if (!videoUrl) {
    throw new VideoLinkError("no video on the page (private, or Facebook asked to log in)");
  }
  return {
    kind: "video",
    url: videoUrl,
    headers: { ...BROWSER_HEADERS, referer: "https://www.facebook.com/" },
    title: extractMetaContent(html, "og:title"),
  };
}

interface CobaltResponse {
  status?: string;
  url?: string;
  picker?: { type?: string; url?: string }[];
  error?: { code?: string };
}

/** A self-hosted cobalt (github.com/imputnet/cobalt), when configured. */
export async function resolveWithCobalt(
  url: string,
  fetchImpl: FetchLike = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<ResolvedMedia> {
  const apiUrl = env.COBALT_API_URL?.trim();
  if (!apiUrl) throw new VideoLinkError("COBALT_API_URL is not set");
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
  };
  if (env.COBALT_API_KEY) headers.authorization = `Api-Key ${env.COBALT_API_KEY}`;

  const res = await fetchImpl(apiUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({ url, videoQuality: "720" }),
  });
  const body = (await res.json().catch(() => ({}))) as CobaltResponse;

  if ((body.status === "tunnel" || body.status === "redirect") && body.url) {
    return { kind: "video", url: body.url };
  }
  if (body.status === "picker" && body.picker?.length) {
    const video = body.picker.find((p) => p.type === "video" && p.url);
    if (video?.url) return { kind: "video", url: video.url };
    const photos = body.picker
      .filter((p) => p.type === "photo" && p.url)
      .map((p) => p.url as string);
    if (photos.length > 0) return { kind: "photos", urls: photos.slice(0, MAX_PHOTOS) };
  }
  throw new VideoLinkError(`cobalt: ${body.error?.code ?? body.status ?? res.status}`);
}

const RESOLVERS: Record<VideoPlatform, typeof resolveTikTok> = {
  tiktok: resolveTikTok,
  facebook: resolveFacebook,
};

/** Tries the platform's own resolver, then cobalt when it's configured. */
export async function resolveVideoLink(
  link: VideoLink,
  fetchImpl: FetchLike = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<ResolvedMedia> {
  try {
    return await RESOLVERS[link.platform](link.url, fetchImpl);
  } catch (error) {
    if (!env.COBALT_API_URL?.trim()) throw error;
    console.warn(`Video link: ${link.platform} resolver failed, trying cobalt:`, error);
    return resolveWithCobalt(link.url, fetchImpl, env);
  }
}

/**
 * Downloads a file into memory, stopping as soon as it passes `maxBytes`, so
 * a huge video never fills the function's memory.
 */
export async function downloadMedia(
  url: string,
  options: {
    headers?: Record<string, string>;
    maxBytes?: number;
    fetchImpl?: FetchLike;
  } = {},
): Promise<Uint8Array> {
  const maxBytes = options.maxBytes ?? TELEGRAM_UPLOAD_LIMIT_BYTES;
  const res = await (options.fetchImpl ?? fetch)(url, {
    headers: options.headers ?? BROWSER_HEADERS,
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw new VideoLinkError(`download answered ${res.status}`);

  const declared = Number(res.headers.get("content-length"));
  if (declared > maxBytes) {
    await res.body.cancel().catch(() => {});
    throw new MediaTooLargeError();
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new MediaTooLargeError();
    }
    chunks.push(value);
  }
  if (total === 0) throw new VideoLinkError("download was empty");

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// ── Posting the video back ─────────────────────────────────────────────────

export function buildVideoCaption(
  platform: VideoPlatform,
  media: { title?: string; author?: string },
): string {
  const header = `🎬 ${PLATFORM_LABEL[platform]}${media.author ? ` · ${media.author}` : ""}`;
  let title = media.title?.trim() ?? "";
  if (title.length > CAPTION_TITLE_LIMIT) {
    title = `${title.slice(0, CAPTION_TITLE_LIMIT - 1).trimEnd()}…`;
  }
  return title ? `${header}\n${title}` : header;
}

export interface SendVideoLinksDeps {
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}

/**
 * Resolves, downloads and posts each link's video (or TikTok photo
 * slideshow) as a reply to the message that had it. A link that fails gets a
 * short note instead, so people know to open it themselves.
 */
export async function sendVideosForLinks(
  api: Api,
  chatId: number,
  replyToMessageId: number,
  links: VideoLink[],
  deps: SendVideoLinksDeps = {},
): Promise<void> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const reply_parameters = {
    message_id: replyToMessageId,
    allow_sending_without_reply: true,
  };

  for (const link of links) {
    try {
      await api.sendChatAction(chatId, "upload_video").catch(() => {});
      const media = await resolveVideoLink(link, fetchImpl, deps.env ?? process.env);
      const caption = buildVideoCaption(link.platform, media);

      if (media.kind === "video") {
        const bytes = await downloadMedia(media.url, { headers: media.headers, fetchImpl });
        await api.sendVideo(chatId, new InputFile(bytes, `${link.platform}.mp4`), {
          caption,
          supports_streaming: true,
          duration: media.duration,
          width: media.width,
          height: media.height,
          reply_parameters,
        });
        continue;
      }

      const photos = await Promise.all(
        media.urls.map((url) => downloadMedia(url, { fetchImpl })),
      );
      await api.sendMediaGroup(
        chatId,
        photos.map((bytes, i) => ({
          type: "photo" as const,
          media: new InputFile(bytes, `${link.platform}-${i + 1}.jpg`),
          caption: i === 0 ? caption : undefined,
        })),
        { reply_parameters },
      );
    } catch (error) {
      console.error(`Video link failed for ${link.url}:`, error);
      const why =
        error instanceof MediaTooLargeError
          ? "it's over 50 MB, too big for me to send"
          : "it may be private, or the site blocked me";
      await api
        .sendMessage(
          chatId,
          `🦕 I couldn't grab that ${PLATFORM_LABEL[link.platform]} video: ${why}.`,
          { reply_parameters },
        )
        .catch(() => {});
    }
  }
}
