import { asc, eq, sql } from "drizzle-orm";
import { GrammyError, InputFile, type Api } from "grammy";
import { getDb } from "./db";
import { videoLinkGroups } from "./db/schema";
import { isHevc, readMp4VideoInfo, type Mp4VideoInfo } from "./mp4-info";
import { getConfigOptional, setConfig } from "./youtube-subscription";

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

// ── Private chats ─────────────────────────────────────────────────────────
// Anyone who messages Dino privately gets videos for their links, unless the
// owner turns that off. The owner's own private chat always works.

export const VIDEO_LINKS_DM_CONFIG_KEY = "video_links_dm_enabled";

/** Missing config means on. */
export function parseVideoLinksDmEnabled(raw: string | null): boolean {
  if (raw === null) return true;
  return raw.trim().toLowerCase() !== "false";
}

export async function isVideoLinksDmEnabled(): Promise<boolean> {
  return parseVideoLinksDmEnabled(await getConfigOptional(VIDEO_LINKS_DM_CONFIG_KEY));
}

export async function setVideoLinksDmEnabled(enabled: boolean): Promise<void> {
  await setConfig(VIDEO_LINKS_DM_CONFIG_KEY, enabled ? "true" : "false");
}

export function formatVideoLinksDmStatus(enabled: boolean): string {
  return enabled
    ? "💬 Private chats: ON. Anyone who sends me a TikTok or Facebook link in a private chat gets the video."
    : "💬 Private chats: OFF. Only you get videos in a private chat with me.";
}

/**
 * Whether Dino posts videos for links in this chat: groups the owner turned
 * on, the owner's private chat, and other private chats unless turned off.
 */
export async function videoLinksAllowed(params: {
  chatType: string;
  chatId: number;
  fromId: number | undefined;
  ownerId: number;
}): Promise<boolean> {
  const { chatType, chatId, fromId, ownerId } = params;
  if (chatType === "group" || chatType === "supergroup") {
    return isVideoLinksEnabled(chatId);
  }
  if (chatType === "private") {
    if (ownerId > 0 && fromId === ownerId) return true;
    return isVideoLinksDmEnabled();
  }
  return false;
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
  /**
   * Another file of the same video in H.264, used when `url` turns out to be
   * H.265, which many Telegram apps can't play (TikTok's HD often is).
   */
  fallbackUrl?: string;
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
  const other = play === data.hdplay ? data.play : undefined;
  return {
    kind: "video",
    url: absoluteTikwmUrl(play),
    ...(other && other !== play ? { fallbackUrl: absoluteTikwmUrl(other) } : {}),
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
    /** Called as bytes arrive; `total` is null when the size isn't known. */
    onProgress?: (received: number, total: number | null) => void;
  } = {},
): Promise<Uint8Array> {
  const maxBytes = options.maxBytes ?? TELEGRAM_UPLOAD_LIMIT_BYTES;
  const res = await (options.fetchImpl ?? fetch)(url, {
    headers: options.headers ?? BROWSER_HEADERS,
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw new VideoLinkError(`download answered ${res.status}`);

  const declared = Number(res.headers.get("content-length")) || 0;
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
    options.onProgress?.(total, declared > 0 ? declared : null);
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

/** Telegram fetches a video sent as a URL itself, up to this size. */
export const TELEGRAM_URL_SEND_LIMIT_BYTES = 20 * 1024 * 1024;

/** Enough of the file's start to hold the MP4 header (moov) of most videos. */
const PROBE_BYTES = 512 * 1024;

export interface ProbedVideo {
  url: string;
  /** Size, codec and length from the header; null when it isn't at the start. */
  info: Mp4VideoInfo | null;
  /** The whole file's size, when the server says. */
  size: number | null;
}

/**
 * Reads only the start of a video file (a Range request) to learn its size,
 * shape and codec without downloading all of it.
 */
export async function probeVideo(
  url: string,
  options: { headers?: Record<string, string>; fetchImpl?: FetchLike } = {},
): Promise<ProbedVideo> {
  const res = await (options.fetchImpl ?? fetch)(url, {
    headers: { ...(options.headers ?? BROWSER_HEADERS), range: `bytes=0-${PROBE_BYTES - 1}` },
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw new VideoLinkError(`probe answered ${res.status}`);

  // 206: "bytes 0-524287/15303069". 200 (no Range support): Content-Length.
  const contentRange = res.headers.get("content-range");
  const total = contentRange
    ? Number(contentRange.split("/")[1])
    : Number(res.headers.get("content-length"));

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (received < PROBE_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
  }
  await reader.cancel().catch(() => {});

  const head = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    head.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    url,
    info: readMp4VideoInfo(head),
    size: Number.isFinite(total) && total > 0 ? total : null,
  };
}

/**
 * The file to send: the resolved one, or its H.264 fallback when the
 * resolved one is H.265 (many Telegram apps can't play that). Only file
 * headers are read, so this costs two small requests at most.
 */
export async function pickVideoFile(
  media: ResolvedVideo,
  fetchImpl: FetchLike,
): Promise<ProbedVideo> {
  let main: ProbedVideo;
  try {
    main = await probeVideo(media.url, { headers: media.headers, fetchImpl });
  } catch (error) {
    console.warn("Video link: couldn't read the video header:", error);
    return { url: media.url, info: null, size: null };
  }
  if (!isHevc(main.info) || !media.fallbackUrl) return main;
  try {
    const fallback = await probeVideo(media.fallbackUrl, { headers: media.headers, fetchImpl });
    return isHevc(fallback.info) ? main : fallback;
  } catch (error) {
    console.warn("Video link: couldn't read the H.264 file's header, keeping H.265:", error);
    return main;
  }
}

/** Telegram can fetch it itself when it's small enough and its shape is known. */
export function canSendByUrl(file: ProbedVideo, media: ResolvedVideo): boolean {
  return (
    file.info !== null &&
    file.size !== null &&
    file.size <= TELEGRAM_URL_SEND_LIMIT_BYTES &&
    !media.headers
  );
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
  /** Minimum gap between progress edits; Telegram rate-limits edits in groups. */
  progressIntervalMs?: number;
  now?: () => number;
  /** Time for all the links of one message; see VIDEO_LINK_TIME_BUDGET_MS. */
  timeBudgetMs?: number;
  /** Below this much time left, a link isn't started at all. */
  minTimePerLinkMs?: number;
}

/**
 * How long one message's links may take in all. The webhook route's
 * maxDuration is 60 s and Vercel stops the function without warning after
 * that, so Dino gives up a little earlier and still has time to say so.
 */
export const VIDEO_LINK_TIME_BUDGET_MS = 50_000;

/** Below this much time left, a link isn't started at all. */
export const MIN_TIME_PER_LINK_MS = 8_000;

export class VideoLinkTimeoutError extends VideoLinkError {
  constructor() {
    super("Ran out of time");
  }
}

/** Gap between progress edits of the status message. */
export const PROGRESS_EDIT_INTERVAL_MS = 2500;

const PROGRESS_BAR_SLOTS = 10;

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/** "⬇️ Downloading the TikTok video… 45%" with a bar, or MB when the size is unknown. */
export function formatDownloadProgress(
  platform: VideoPlatform,
  received: number,
  total: number | null,
): string {
  const label = `⬇️ Downloading the ${PLATFORM_LABEL[platform]} video…`;
  if (!total) return `${label} ${formatMb(received)} MB`;
  const percent = Math.min(100, Math.floor((received / total) * 100));
  const filled = Math.round((percent / 100) * PROGRESS_BAR_SLOTS);
  const bar = "▓".repeat(filled) + "░".repeat(PROGRESS_BAR_SLOTS - filled);
  return `${label} ${percent}%\n${bar} ${formatMb(received)} / ${formatMb(total)} MB`;
}

type FailedStage = "resolve" | "download" | "upload";

export function formatVideoLinkError(
  platform: VideoPlatform,
  stage: FailedStage,
  error: unknown,
  timing?: string,
): string {
  const name = PLATFORM_LABEL[platform];
  if (error instanceof MediaTooLargeError) {
    return `❌ That ${name} video is over 50 MB, too big for me to send.`;
  }
  if (error instanceof VideoLinkTimeoutError) {
    const took = timing ? ` (${timing})` : "";
    return `⏱ That ${name} video took too long to ${stage === "upload" ? "send" : "download"}, so I stopped${took}. Try sending the link again.`;
  }
  switch (stage) {
    case "resolve":
      return `❌ I couldn't find that ${name} video. It may be private or deleted, or ${name} blocked me.`;
    case "download":
      return `❌ The ${name} download failed. Try sending the link again later.`;
    case "upload":
      return `❌ Telegram didn't accept the ${name} video.`;
  }
}

/**
 * The "working on it" message for one link. Edits are throttled and queued so
 * progress never floods the group or slows the download.
 */
class StatusMessage {
  private messageId: number | null = null;
  private lastText = "";
  private lastEditAt = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly api: Api,
    private readonly chatId: number,
    private readonly replyParameters: { message_id: number; allow_sending_without_reply: boolean },
    private readonly intervalMs: number,
    private readonly now: () => number,
  ) {}

  async start(text: string): Promise<void> {
    try {
      const sent = await this.api.sendMessage(this.chatId, text, {
        reply_parameters: this.replyParameters,
      });
      this.messageId = sent.message_id;
      this.lastText = text;
      this.lastEditAt = this.now();
    } catch (error) {
      console.error("Video link: couldn't send the status message:", error);
    }
  }

  /** Edits the message unless it changed too recently (`force` skips that). */
  update(text: string, force = false): void {
    const messageId = this.messageId;
    if (messageId === null || text === this.lastText) return;
    if (!force && this.now() - this.lastEditAt < this.intervalMs) return;
    this.lastText = text;
    this.lastEditAt = this.now();
    this.queue = this.queue.then(() =>
      this.api.editMessageText(this.chatId, messageId, text).catch(() => {}),
    );
  }

  /**
   * Turns the status message into the error. If that edit fails (Telegram
   * rate limits, or the status was never sent), the error goes out as a new
   * reply, so a status can't be left saying "Sending…".
   */
  async fail(text: string): Promise<void> {
    await this.queue;
    const messageId = this.messageId;
    if (messageId !== null) {
      const edited = await withRateLimitRetry(() =>
        this.api.editMessageText(this.chatId, messageId, text),
      );
      if (edited) return;
      await this.api.deleteMessage(this.chatId, messageId).catch(() => {});
    }
    const sent = await withRateLimitRetry(() =>
      this.api.sendMessage(this.chatId, text, { reply_parameters: this.replyParameters }),
    );
    if (!sent) console.error("Video link: couldn't report the error either:", text);
  }

  /** The video is the result, so the status message goes away. */
  async remove(): Promise<void> {
    await this.queue;
    const messageId = this.messageId;
    if (messageId === null) return;
    const deleted = await withRateLimitRetry(() =>
      this.api.deleteMessage(this.chatId, messageId),
    );
    // Can't delete it: at least don't leave it saying "Sending…".
    if (!deleted) {
      await this.api.editMessageText(this.chatId, messageId, "✅ Sent!").catch(() => {});
    }
  }
}

/**
 * grammY types its signal parameter with the old abort-controller package's
 * AbortSignal; at runtime it takes Node's built-in one.
 */
function telegramSignal(signal: AbortSignal): Parameters<Api["sendVideo"]>[3] {
  return signal as unknown as Parameters<Api["sendVideo"]>[3];
}

/** Longest Telegram "retry after" wait worth sitting through. */
const MAX_RETRY_AFTER_SECONDS = 10;

/** Seconds Telegram asked to wait (429 Too Many Requests), or null. */
function retryAfterSeconds(error: unknown): number | null {
  if (error instanceof GrammyError && error.error_code === 429) {
    return error.parameters.retry_after ?? 1;
  }
  return null;
}

/** Runs a Telegram call, waiting once if rate-limited. True when it worked. */
async function withRateLimitRetry(call: () => Promise<unknown>): Promise<boolean> {
  try {
    await call();
    return true;
  } catch (error) {
    const wait = retryAfterSeconds(error);
    if (wait === null || wait > MAX_RETRY_AFTER_SECONDS) {
      console.error("Video link: Telegram call failed:", error);
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    try {
      await call();
      return true;
    } catch (retryError) {
      console.error("Video link: Telegram call failed after waiting:", retryError);
      return false;
    }
  }
}

const STAGE_LABEL: Record<FailedStage, string> = {
  resolve: "find",
  download: "download",
  upload: "send",
};

/** How long each step took, e.g. "find 2s · download 41s · send 7s". */
class StageTimer {
  private readonly parts: string[] = [];
  private startedAt: number;

  constructor(private readonly now: () => number) {
    this.startedAt = now();
  }

  mark(label: string): void {
    const seconds = (this.now() - this.startedAt) / 1000;
    this.parts.push(`${label} ${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`);
    this.startedAt = this.now();
  }

  summary(): string {
    return this.parts.join(" · ");
  }
}

/**
 * Resolves, downloads and posts each link's video (or TikTok photo
 * slideshow) as a reply to the message that had it. A status reply says the
 * link was received, shows download progress, and is removed once the video
 * is posted; when something fails it says what went wrong instead.
 */
export async function sendVideosForLinks(
  api: Api,
  chatId: number,
  replyToMessageId: number,
  links: VideoLink[],
  deps: SendVideoLinksDeps = {},
): Promise<void> {
  const now = deps.now ?? Date.now;
  const deadline = now() + (deps.timeBudgetMs ?? VIDEO_LINK_TIME_BUDGET_MS);
  const reply_parameters = {
    message_id: replyToMessageId,
    allow_sending_without_reply: true,
  };

  for (const link of links) {
    // Everything for this link stops at the deadline, downloads and the
    // upload to Telegram included, so there is time left to say what happened.
    const timeLeft = deadline - now();
    const signal = AbortSignal.timeout(Math.max(0, timeLeft));
    const baseFetch = deps.fetchImpl ?? fetch;
    const fetchImpl: FetchLike = (input, init) => baseFetch(input, { ...init, signal });

    const name = PLATFORM_LABEL[link.platform];
    const status = new StatusMessage(
      api,
      chatId,
      reply_parameters,
      deps.progressIntervalMs ?? PROGRESS_EDIT_INTERVAL_MS,
      now,
    );
    let stage: FailedStage = "resolve";
    const timer = new StageTimer(now);

    try {
      if (timeLeft < (deps.minTimePerLinkMs ?? MIN_TIME_PER_LINK_MS)) {
        throw new VideoLinkTimeoutError();
      }
      await status.start(`📥 Got the ${name} link! Finding the video…`);
      const media = await resolveVideoLink(link, fetchImpl, deps.env ?? process.env);
      const caption = buildVideoCaption(link.platform, media);

      timer.mark("find");
      if (media.kind === "video") {
        const file = await pickVideoFile(media, fetchImpl);
        timer.mark("check");
        const videoOptions = (info: Mp4VideoInfo | null) => ({
          caption,
          supports_streaming: true,
          duration: media.duration ?? info?.duration,
          width: info?.width ?? media.width,
          height: info?.height ?? media.height,
          reply_parameters,
        });

        // Fastest: Telegram downloads the file itself, so nothing goes
        // through Vercel. If Telegram refuses, upload it the slow way.
        let sent = false;
        if (canSendByUrl(file, media)) {
          stage = "upload";
          status.update(`⬆️ Sending the ${name} video to the group…`, true);
          await api.sendChatAction(chatId, "upload_video").catch(() => {});
          try {
            await api.sendVideo(chatId, file.url, videoOptions(file.info), telegramSignal(signal));
            sent = true;
            timer.mark("send by link");
          } catch (error) {
            if (signal.aborted) throw error;
            console.warn("Video link: Telegram couldn't fetch the link, uploading:", error);
            timer.mark("send by link (failed)");
          }
        }

        if (!sent) {
          stage = "download";
          status.update(formatDownloadProgress(link.platform, 0, file.size), true);
          const bytes = await downloadMedia(file.url, {
            headers: media.headers,
            fetchImpl,
            onProgress: (received, total) =>
              status.update(formatDownloadProgress(link.platform, received, total)),
          });
          timer.mark("download");

          stage = "upload";
          status.update(`⬆️ Sending the ${name} video to the group…`, true);
          await api.sendChatAction(chatId, "upload_video").catch(() => {});
          await api.sendVideo(
            chatId,
            new InputFile(bytes, `${link.platform}.mp4`),
            videoOptions(readMp4VideoInfo(bytes) ?? file.info),
            telegramSignal(signal),
          );
          timer.mark("upload");
        }
      } else {
        stage = "download";
        const photos: Uint8Array[] = [];
        for (const url of media.urls) {
          status.update(
            `⬇️ Downloading the ${name} photos… ${photos.length + 1}/${media.urls.length}`,
          );
          photos.push(await downloadMedia(url, { fetchImpl }));
        }

        stage = "upload";
        status.update(`⬆️ Sending the ${name} photos to the group…`, true);
        await api.sendChatAction(chatId, "upload_photo").catch(() => {});
        await api.sendMediaGroup(
          chatId,
          photos.map((bytes, i) => ({
            type: "photo" as const,
            media: new InputFile(bytes, `${link.platform}-${i + 1}.jpg`),
            caption: i === 0 ? caption : undefined,
          })),
          { reply_parameters },
          telegramSignal(signal),
        );
        timer.mark("photos");
      }
      await status.remove();
      console.log(`Video link sent for ${link.url}: ${timer.summary()}`);
    } catch (caught) {
      const error = signal.aborted ? new VideoLinkTimeoutError() : caught;
      timer.mark(`${STAGE_LABEL[stage]} (stopped)`);
      console.error(`Video link failed at ${stage} for ${link.url} (${timer.summary()}):`, caught);
      await status.fail(formatVideoLinkError(link.platform, stage, error, timer.summary()));
    }
  }
}
