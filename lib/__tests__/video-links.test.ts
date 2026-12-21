import { describe, it, expect, vi, beforeEach } from "vitest";
import { GrammyError } from "grammy";

const { mockGetDb, mockGetConfigOptional, mockSetConfig } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockGetConfigOptional: vi.fn(),
  mockSetConfig: vi.fn(),
}));
vi.mock("../db", () => ({ getDb: mockGetDb }));
vi.mock("../youtube-subscription", () => ({
  getConfigOptional: mockGetConfigOptional,
  setConfig: mockSetConfig,
}));

import {
  MediaTooLargeError,
  buildVideoCaption,
  classifyVideoUrl,
  downloadMedia,
  extractFacebookVideoUrl,
  formatDownloadProgress,
  formatVideoLinkError,
  findVideoLinks,
  findVideoLinksInMessage,
  resolveFacebook,
  resolveTikTok,
  resolveVideoLink,
  sendVideosForLinks,
  VIDEO_LINKS_DM_CONFIG_KEY,
  parseVideoLinksDmEnabled,
  setVideoLinksDmEnabled,
  videoLinksAllowed,
} from "../video-links";
import { buildMp4 } from "./mp4-fixture";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bytesResponse(size: number, headers: Record<string, string> = {}): Response {
  return new Response(new Uint8Array(size), { status: 200, headers });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("videoLinksAllowed", () => {
  const OWNER = 42;

  /** getDb() whose select(...).limit() resolves to `rows`. */
  function dbWithRows(rows: unknown[]) {
    const chain = {
      select: () => chain,
      from: () => chain,
      where: () => chain,
      limit: () => Promise.resolve(rows),
    };
    mockGetDb.mockReturnValue(chain);
  }

  it("always allows the owner's private chat, even when private chats are off", async () => {
    mockGetConfigOptional.mockResolvedValue("false");
    await expect(
      videoLinksAllowed({ chatType: "private", chatId: OWNER, fromId: OWNER, ownerId: OWNER }),
    ).resolves.toBe(true);
    expect(mockGetConfigOptional).not.toHaveBeenCalled();
  });

  it("allows other people's private chats by default", async () => {
    mockGetConfigOptional.mockResolvedValue(null);
    await expect(
      videoLinksAllowed({ chatType: "private", chatId: 7, fromId: 7, ownerId: OWNER }),
    ).resolves.toBe(true);
    expect(mockGetConfigOptional).toHaveBeenCalledWith(VIDEO_LINKS_DM_CONFIG_KEY);
  });

  it("refuses other people's private chats when turned off", async () => {
    mockGetConfigOptional.mockResolvedValue("false");
    await expect(
      videoLinksAllowed({ chatType: "private", chatId: 7, fromId: 7, ownerId: OWNER }),
    ).resolves.toBe(false);
  });

  it("allows a group only when it was turned on", async () => {
    dbWithRows([{ chatId: -100 }]);
    await expect(
      videoLinksAllowed({ chatType: "supergroup", chatId: -100, fromId: 7, ownerId: OWNER }),
    ).resolves.toBe(true);
    dbWithRows([]);
    await expect(
      videoLinksAllowed({ chatType: "group", chatId: -100, fromId: OWNER, ownerId: OWNER }),
    ).resolves.toBe(false);
  });

  it("ignores channels", async () => {
    await expect(
      videoLinksAllowed({ chatType: "channel", chatId: -100, fromId: undefined, ownerId: OWNER }),
    ).resolves.toBe(false);
  });

  it("stores the private-chat switch", async () => {
    await setVideoLinksDmEnabled(false);
    expect(mockSetConfig).toHaveBeenCalledWith(VIDEO_LINKS_DM_CONFIG_KEY, "false");
    expect(parseVideoLinksDmEnabled(" FALSE ")).toBe(false);
    expect(parseVideoLinksDmEnabled("true")).toBe(true);
  });
});

describe("classifyVideoUrl", () => {
  it.each([
    "https://www.tiktok.com/@someone/video/7312345678901234567",
    "https://www.tiktok.com/@someone/photo/7312345678901234567?lang=en",
    "https://vm.tiktok.com/ZMabc123/",
    "https://vt.tiktok.com/ZSabc123",
    "https://www.tiktok.com/t/ZTabc123/",
    "https://m.tiktok.com/v/7312345678901234567.html",
  ])("accepts TikTok video link %s", (url) => {
    expect(classifyVideoUrl(url)?.platform).toBe("tiktok");
  });

  it.each([
    "https://www.facebook.com/reel/1234567890",
    "https://facebook.com/reels/1234567890/",
    "https://www.facebook.com/share/r/1AbCdEf/",
    "https://www.facebook.com/share/v/1AbCdEf/",
    "https://fb.watch/abcDEF123/",
    "https://www.facebook.com/watch/?v=1234567890",
    "https://m.facebook.com/watch?v=1234567890",
    "https://web.facebook.com/somepage/videos/1234567890/",
    "https://www.facebook.com/somepage/videos/a-title/1234567890",
  ])("accepts Facebook video link %s", (url) => {
    expect(classifyVideoUrl(url)?.platform).toBe("facebook");
  });

  it.each([
    "https://www.tiktok.com/@someone",
    "https://www.tiktok.com/",
    "https://www.facebook.com/somepage",
    "https://www.facebook.com/watch",
    "https://www.facebook.com/photo/?fbid=123",
    "https://www.youtube.com/watch?v=abc",
    "https://nottiktok.com/@a/video/1",
  ])("ignores %s", (url) => {
    expect(classifyVideoUrl(url)).toBeNull();
  });

  it("adds https to links typed without it", () => {
    expect(classifyVideoUrl("vt.tiktok.com/ZSabc123")).toEqual({
      platform: "tiktok",
      url: "https://vt.tiktok.com/ZSabc123",
    });
  });
});

describe("findVideoLinks", () => {
  it("finds links inside a sentence and drops trailing punctuation", () => {
    expect(
      findVideoLinks("lol look https://vt.tiktok.com/ZSabc123/, and fb.watch/xyz!"),
    ).toEqual([
      { platform: "tiktok", url: "https://vt.tiktok.com/ZSabc123/" },
      { platform: "facebook", url: "https://fb.watch/xyz" },
    ]);
  });

  it("skips duplicates and caps how many it returns", () => {
    const text = [
      "https://vt.tiktok.com/A1",
      "https://vt.tiktok.com/A1",
      "https://vt.tiktok.com/B2",
      "https://vt.tiktok.com/C3",
      "https://vt.tiktok.com/D4",
    ].join(" ");
    expect(findVideoLinks(text).map((l) => l.url)).toEqual([
      "https://vt.tiktok.com/A1",
      "https://vt.tiktok.com/B2",
      "https://vt.tiktok.com/C3",
    ]);
  });

  it("returns nothing for ordinary chat", () => {
    expect(findVideoLinks("see you at 7, bring snacks")).toEqual([]);
  });

  it("reads text links and captions from a message", () => {
    expect(
      findVideoLinksInMessage({
        caption: "watch this",
        caption_entities: [
          { type: "text_link", url: "https://www.facebook.com/reel/42" },
          { type: "bold" },
        ],
      }),
    ).toEqual([{ platform: "facebook", url: "https://www.facebook.com/reel/42" }]);
  });
});

describe("resolveTikTok", () => {
  it("returns the HD video and author from tikwm", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        code: 0,
        msg: "success",
        data: {
          title: "funny cat",
          play: "https://cdn.example/sd.mp4",
          hdplay: "/video/media/hdplay/1.mp4",
          hd_size: 1000,
          duration: 12,
          author: { unique_id: "catlover" },
        },
      }),
    );
    const media = await resolveTikTok("https://vt.tiktok.com/A1", fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toContain(
      encodeURIComponent("https://vt.tiktok.com/A1"),
    );
    expect(media).toEqual({
      kind: "video",
      url: "https://www.tikwm.com/video/media/hdplay/1.mp4",
      fallbackUrl: "https://cdn.example/sd.mp4",
      title: "funny cat",
      author: "@catlover",
      duration: 12,
    });
  });

  it("falls back to SD when HD is over the upload limit", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        code: 0,
        data: { play: "https://cdn.example/sd.mp4", hdplay: "https://cdn.example/hd.mp4", hd_size: 80 * 1024 * 1024 },
      }),
    );
    const media = await resolveTikTok("https://vt.tiktok.com/A1", fetchImpl);
    expect(media.kind === "video" && media.url).toBe("https://cdn.example/sd.mp4");
  });

  it("returns photos for a slideshow", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ code: 0, data: { images: ["https://i/1.jpg", "https://i/2.jpg"] } }),
    );
    const media = await resolveTikTok("https://vt.tiktok.com/A1", fetchImpl);
    expect(media).toMatchObject({ kind: "photos", urls: ["https://i/1.jpg", "https://i/2.jpg"] });
  });

  it("throws when tikwm can't find the video", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ code: -1, msg: "Url parsing is failed!" }));
    await expect(resolveTikTok("https://vt.tiktok.com/A1", fetchImpl)).rejects.toThrow(
      "Url parsing is failed!",
    );
  });
});

describe("Facebook", () => {
  it("prefers the HD URL and unescapes it", () => {
    const html =
      '..."browser_native_sd_url":"https:\\/\\/video.fb\\/sd.mp4?a=1\\u0026b=2",' +
      '"browser_native_hd_url":"https:\\/\\/video.fb\\/hd.mp4?a=1\\u0026b=2"...';
    expect(extractFacebookVideoUrl(html)).toBe("https://video.fb/hd.mp4?a=1&b=2");
  });

  it("reads the older hd_src format", () => {
    expect(extractFacebookVideoUrl('{hd_src:"https:\\/\\/video.fb\\/old.mp4"}')).toBe(
      "https://video.fb/old.mp4",
    );
  });

  it("returns null when the page has no video (login wall)", () => {
    expect(extractFacebookVideoUrl("<html>Log in to Facebook</html>")).toBeNull();
  });

  it("resolves a reel page with its title", async () => {
    const html =
      '<meta property="og:title" content="Tom &amp; Jerry" />' +
      '"playable_url":"https:\\/\\/video.fb\\/sd.mp4"';
    const fetchImpl = vi.fn().mockResolvedValue(new Response(html, { status: 200 }));
    await expect(
      resolveFacebook("https://www.facebook.com/reel/42", fetchImpl),
    ).resolves.toMatchObject({ kind: "video", url: "https://video.fb/sd.mp4", title: "Tom & Jerry" });
  });
});

describe("resolveVideoLink with cobalt", () => {
  const link = { platform: "facebook" as const, url: "https://www.facebook.com/reel/42" };

  it("tries cobalt when the platform resolver fails and cobalt is set", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("<html>Log in</html>", { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ status: "tunnel", url: "https://cobalt/t/1" }));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const media = await resolveVideoLink(link, fetchImpl, {
      COBALT_API_URL: "https://cobalt.example/",
      COBALT_API_KEY: "k",
    });
    expect(media).toEqual({ kind: "video", url: "https://cobalt/t/1" });
    const [url, init] = fetchImpl.mock.calls[1];
    expect(url).toBe("https://cobalt.example/");
    expect(init.headers.authorization).toBe("Api-Key k");
    expect(JSON.parse(init.body).url).toBe(link.url);
  });

  it("rethrows the platform error when cobalt isn't set", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>Log in</html>"));
    await expect(resolveVideoLink(link, fetchImpl, {})).rejects.toThrow(/no video/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("downloadMedia", () => {
  it("returns the bytes", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(bytesResponse(10));
    await expect(downloadMedia("https://x", { fetchImpl })).resolves.toHaveLength(10);
  });

  it("refuses a file whose content-length is over the limit", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(bytesResponse(1, { "content-length": "100" }));
    await expect(downloadMedia("https://x", { fetchImpl, maxBytes: 50 })).rejects.toBeInstanceOf(
      MediaTooLargeError,
    );
  });

  it("stops reading once the body passes the limit", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(bytesResponse(100));
    await expect(downloadMedia("https://x", { fetchImpl, maxBytes: 50 })).rejects.toBeInstanceOf(
      MediaTooLargeError,
    );
  });
});

describe("buildVideoCaption", () => {
  it("shows platform, author and a trimmed title", () => {
    const caption = buildVideoCaption("tiktok", { author: "@cat", title: "x".repeat(400) });
    expect(caption.startsWith("🎬 TikTok · @cat\n")).toBe(true);
    expect(caption.endsWith("…")).toBe(true);
    expect(caption.length).toBeLessThan(330);
  });

  it("is just the platform when nothing else is known", () => {
    expect(buildVideoCaption("facebook", {})).toBe("🎬 Facebook");
  });
});

describe("progress text", () => {
  it("shows percent and a bar when the size is known", () => {
    expect(formatDownloadProgress("tiktok", 4.5 * 1024 * 1024, 9 * 1024 * 1024)).toBe(
      "⬇️ Downloading the TikTok video… 50%\n▓▓▓▓▓░░░░░ 4.5 / 9.0 MB",
    );
  });

  it("shows MB so far when the size is unknown", () => {
    expect(formatDownloadProgress("facebook", 2 * 1024 * 1024, null)).toBe(
      "⬇️ Downloading the Facebook video… 2.0 MB",
    );
  });

  it("says why it failed", () => {
    expect(formatVideoLinkError("tiktok", "download", new MediaTooLargeError())).toContain(
      "over 50 MB",
    );
    expect(formatVideoLinkError("facebook", "resolve", new Error("x"))).toContain(
      "private or deleted",
    );
    expect(formatVideoLinkError("tiktok", "upload", new Error("x"))).toContain(
      "Telegram didn't accept",
    );
  });
});

describe("downloadMedia progress", () => {
  it("reports bytes received and the total", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(bytesResponse(10, { "content-length": "10" }));
    const onProgress = vi.fn();
    await downloadMedia("https://x", { fetchImpl, onProgress });
    expect(onProgress).toHaveBeenLastCalledWith(10, 10);
  });
});

describe("sendVideosForLinks", () => {
  function fakeApi() {
    return {
      sendChatAction: vi.fn().mockResolvedValue(true),
      sendVideo: vi.fn().mockResolvedValue({}),
      sendMediaGroup: vi.fn().mockResolvedValue([]),
      sendMessage: vi.fn().mockResolvedValue({ message_id: 99 }),
      editMessageText: vi.fn().mockResolvedValue({}),
      deleteMessage: vi.fn().mockResolvedValue(true),
    };
  }

  interface CdnFile {
    data: Uint8Array<ArrayBuffer>;
    /** Size the server claims, to stand in for big files. */
    size?: number;
  }

  /**
   * A fake fetch: tikwm answers with `hdplay`/`play` for the given files, and
   * each file URL serves its bytes, honouring Range requests like the real
   * TikTok CDN. A file set to a number answers with that HTTP status.
   */
  function fakeCdn(files: { hd?: CdnFile | number; sd?: CdnFile | number }) {
    return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://www.tikwm.com/api/")) {
        return jsonResponse({
          code: 0,
          data: {
            ...(files.hd !== undefined ? { hdplay: "https://cdn/hd.mp4" } : {}),
            ...(files.sd !== undefined ? { play: "https://cdn/sd.mp4" } : {}),
            author: { unique_id: "cat" },
          },
        });
      }
      const file = url === "https://cdn/hd.mp4" ? files.hd : files.sd;
      if (file === undefined) throw new Error(`unexpected fetch ${url}`);
      if (typeof file === "number") return new Response("nope", { status: file });
      const size = file.size ?? file.data.length;
      const range = (init?.headers as Record<string, string> | undefined)?.range;
      const match = range?.match(/bytes=(\d+)-(\d+)/);
      if (match) {
        const part = file.data.slice(Number(match[1]), Number(match[2]) + 1);
        return new Response(part, {
          status: 206,
          headers: { "content-range": `bytes ${match[1]}-${match[2]}/${size}` },
        });
      }
      return new Response(file.data, { headers: { "content-length": String(size) } });
    });
  }

  /** Full downloads (not header reads) the fake CDN served. */
  function fullDownloads(fetchImpl: ReturnType<typeof fakeCdn>): string[] {
    return fetchImpl.mock.calls
      .filter(([url, init]) => String(url).startsWith("https://cdn/") && !(init?.headers as Record<string, string>)?.range)
      .map(([url]) => String(url));
  }

  const tiktok = [{ platform: "tiktok" as const, url: "https://vt.tiktok.com/A1" }];
  const h264 = (w: number, h: number) => ({ data: buildMp4(w, h, 15, { codec: "avc1" }) });
  const h265 = (w: number, h: number) => ({ data: buildMp4(w, h, 15, { codec: "hvc1" }) });

  it("lets Telegram fetch a small video by its link, with the real size, and removes the status", async () => {
    const api = fakeApi();
    const fetchImpl = fakeCdn({ hd: h264(1080, 1920) });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {}, progressIntervalMs: 0 });

    expect(api.sendMessage.mock.calls[0][1]).toBe("📥 Got the TikTok link! Finding the video…");
    expect(api.sendMessage.mock.calls[0][2]).toMatchObject({ reply_parameters: { message_id: 7 } });
    expect(api.sendVideo).toHaveBeenCalledTimes(1);
    const [chatId, video, options] = api.sendVideo.mock.calls[0];
    expect(chatId).toBe(-100);
    expect(video).toBe("https://cdn/hd.mp4");
    expect(options).toMatchObject({
      caption: "🎬 TikTok · @cat",
      width: 1080,
      height: 1920,
      duration: 15,
      reply_parameters: { message_id: 7, allow_sending_without_reply: true },
    });
    expect(fullDownloads(fetchImpl)).toEqual([]);
    expect(api.deleteMessage).toHaveBeenCalledWith(-100, 99);
  });

  it("downloads and uploads, with progress, when Telegram can't fetch the link", async () => {
    const api = fakeApi();
    api.sendVideo
      .mockRejectedValueOnce(new Error("Bad Request: failed to get HTTP URL content"))
      .mockResolvedValueOnce({});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = fakeCdn({ hd: h264(720, 1280) });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {}, progressIntervalMs: 0 });

    expect(fullDownloads(fetchImpl)).toEqual(["https://cdn/hd.mp4"]);
    const edits = api.editMessageText.mock.calls.map((c) => c[2]);
    expect(edits.some((t) => t.includes("100%"))).toBe(true);
    const [, video, options] = api.sendVideo.mock.calls[1];
    expect(typeof video).not.toBe("string");
    expect(options).toMatchObject({ width: 720, height: 1280 });
    expect(api.deleteMessage).toHaveBeenCalledWith(-100, 99);
  });

  it("uploads a file too big for Telegram to fetch by link", async () => {
    const api = fakeApi();
    const fetchImpl = fakeCdn({ hd: { data: buildMp4(720, 1280, 15), size: 25 * 1024 * 1024 } });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {}, progressIntervalMs: 0 });

    expect(api.sendVideo).toHaveBeenCalledTimes(1);
    expect(typeof api.sendVideo.mock.calls[0][1]).not.toBe("string");
    expect(fullDownloads(fetchImpl)).toEqual(["https://cdn/hd.mp4"]);
  });

  it("uploads when the file's header isn't at its start", async () => {
    const api = fakeApi();
    const fetchImpl = fakeCdn({ hd: { data: new Uint8Array(64) } });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {}, progressIntervalMs: 0 });

    expect(typeof api.sendVideo.mock.calls[0][1]).not.toBe("string");
  });

  it("sends the H.264 file when TikTok's HD file is H.265, reading only their headers", async () => {
    const api = fakeApi();
    const fetchImpl = fakeCdn({ hd: h265(720, 1280), sd: h264(576, 1024) });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(api.sendVideo.mock.calls[0][1]).toBe("https://cdn/sd.mp4");
    expect(api.sendVideo.mock.calls[0][2]).toMatchObject({ width: 576, height: 1024 });
    expect(fullDownloads(fetchImpl)).toEqual([]);
  });

  it("keeps the HD file when it's already H.264", async () => {
    const api = fakeApi();
    const fetchImpl = fakeCdn({ hd: h264(720, 1280), sd: h264(576, 1024) });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(api.sendVideo.mock.calls[0][1]).toBe("https://cdn/hd.mp4");
  });

  it("keeps the H.265 file when the H.264 one can't be read", async () => {
    const api = fakeApi();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = fakeCdn({ hd: h265(720, 1280), sd: 500 });

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(api.sendVideo.mock.calls[0][1]).toBe("https://cdn/hd.mp4");
  });

  it("turns the status message into the error when a video can't be found", async () => {
    const api = fakeApi();
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>Log in</html>"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(
      api as never,
      -100,
      7,
      [{ platform: "facebook", url: "https://www.facebook.com/reel/42" }],
      { fetchImpl, env: {}, progressIntervalMs: 0 },
    );

    expect(api.sendVideo).not.toHaveBeenCalled();
    expect(api.deleteMessage).not.toHaveBeenCalled();
    expect(api.editMessageText.mock.calls.at(-1)?.[2]).toContain(
      "couldn't find that Facebook video",
    );
  });

  it("replies with the error when the status message couldn't be sent", async () => {
    const api = fakeApi();
    api.sendMessage.mockRejectedValueOnce(new Error("flood")).mockResolvedValue({ message_id: 1 });
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>Log in</html>"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(
      api as never,
      -100,
      7,
      [{ platform: "facebook", url: "https://www.facebook.com/reel/42" }],
      { fetchImpl, env: {} },
    );

    expect(api.sendMessage.mock.calls.at(-1)?.[1]).toContain("couldn't find that Facebook video");
  });

  it("stops a send that runs past the time limit and says how long each step took", async () => {
    const api = fakeApi();
    api.sendVideo.mockImplementation(
      (_chat: number, _file: unknown, _opts: unknown, signal: AbortSignal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: fakeCdn({ hd: h264(720, 1280) }),
      env: {},
      progressIntervalMs: 0,
      timeBudgetMs: 50,
      minTimePerLinkMs: 0,
    });

    const last = api.editMessageText.mock.calls.at(-1)?.[2] as string;
    expect(last).toMatch(
      /^⏱ That TikTok video took too long to send, so I stopped \(find [\d.]+s · check [\d.]+s · send \(stopped\) [\d.]+s\)\. Try sending the link again\.$/,
    );
    expect(api.deleteMessage).not.toHaveBeenCalled();
  });

  it("doesn't start a link when too little time is left", async () => {
    const api = fakeApi();
    const fetchImpl = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl,
      env: {},
      timeBudgetMs: 1000,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(api.sendMessage.mock.calls[0][1]).toContain("took too long");
  });

  it("waits and retries when Telegram rate-limits the error edit", async () => {
    const api = fakeApi();
    api.sendVideo.mockRejectedValue(new Error("Request Entity Too Large"));
    api.editMessageText.mockImplementation((_c: number, _m: number, text: string) =>
      text.startsWith("❌") && api.editMessageText.mock.calls.filter((c) => c[2] === text).length === 1
        ? Promise.reject(rateLimited(0))
        : Promise.resolve({}),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: fakeCdn({ hd: h264(720, 1280) }),
      env: {},
      progressIntervalMs: 0,
    });

    const errorEdits = api.editMessageText.mock.calls.filter((c) => c[2].startsWith("❌"));
    expect(errorEdits).toHaveLength(2);
    expect(errorEdits[0][2]).toBe("❌ Telegram didn't accept the TikTok video.");
  });

  it("sends the error as a new reply when the status can't be edited", async () => {
    const api = fakeApi();
    api.sendVideo.mockRejectedValue(new Error("Request Entity Too Large"));
    api.editMessageText.mockImplementation((_c: number, _m: number, text: string) =>
      text.startsWith("❌") ? Promise.reject(new Error("message to edit not found")) : Promise.resolve({}),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: fakeCdn({ hd: h264(720, 1280) }),
      env: {},
      progressIntervalMs: 0,
    });

    expect(api.deleteMessage).toHaveBeenCalledWith(-100, 99);
    expect(api.sendMessage.mock.calls.at(-1)?.[1]).toBe(
      "❌ Telegram didn't accept the TikTok video.",
    );
  });

  it("marks the status sent when it can't be deleted", async () => {
    const api = fakeApi();
    api.deleteMessage.mockRejectedValue(new Error("message can't be deleted"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: fakeCdn({ hd: h264(720, 1280) }),
      env: {},
      progressIntervalMs: 0,
    });

    expect(api.sendVideo).toHaveBeenCalledTimes(1);
    expect(api.editMessageText.mock.calls.at(-1)?.[2]).toBe("✅ Sent!");
  });
});

function rateLimited(retryAfter: number): GrammyError {
  return new GrammyError(
    "Too Many Requests",
    { ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: retryAfter } },
    "editMessageText",
    {},
  );
}
