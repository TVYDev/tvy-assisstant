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

  it("says it got the link, shows progress, posts the video with its real size, then removes the status", async () => {
    const api = fakeApi();
    const video = buildMp4(1080, 1920, 15);
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { play: "https://cdn/v.mp4", author: { unique_id: "cat" } } }),
      )
      .mockResolvedValueOnce(new Response(video, { headers: { "content-length": String(video.length) } }));

    await sendVideosForLinks(
      api as never,
      -100,
      7,
      [{ platform: "tiktok", url: "https://vt.tiktok.com/A1" }],
      { fetchImpl, env: {}, progressIntervalMs: 0 },
    );

    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect(api.sendMessage.mock.calls[0][1]).toBe("📥 Got the TikTok link! Finding the video…");
    expect(api.sendMessage.mock.calls[0][2]).toMatchObject({ reply_parameters: { message_id: 7 } });

    const edits = api.editMessageText.mock.calls.map((c) => c[2]);
    expect(edits.some((t) => t.includes("100%"))).toBe(true);
    expect(edits.at(-1)).toBe("⬆️ Sending the TikTok video to the group…");

    const [chatId, , options] = api.sendVideo.mock.calls[0];
    expect(chatId).toBe(-100);
    expect(options).toMatchObject({
      caption: "🎬 TikTok · @cat",
      width: 1080,
      height: 1920,
      duration: 15,
      reply_parameters: { message_id: 7, allow_sending_without_reply: true },
    });
    expect(api.deleteMessage).toHaveBeenCalledWith(-100, 99);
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

  function tiktokFetch() {
    const video = buildMp4(720, 1280, 5);
    return vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { play: "https://cdn/v.mp4" } }))
      .mockResolvedValueOnce(new Response(video));
  }

  const tiktok = [{ platform: "tiktok" as const, url: "https://vt.tiktok.com/A1" }];

  it("stops an upload that runs past the time limit and says so", async () => {
    const api = fakeApi();
    api.sendVideo.mockImplementation(
      (_chat: number, _file: unknown, _opts: unknown, signal: AbortSignal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: tiktokFetch(),
      env: {},
      progressIntervalMs: 0,
      timeBudgetMs: 50,
      minTimePerLinkMs: 0,
    });

    expect(api.editMessageText.mock.calls.at(-1)?.[2]).toBe(
      "⏱ That TikTok video took too long to send, so I stopped. Try sending the link again.",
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

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: tiktokFetch(),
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

    await sendVideosForLinks(api as never, -100, 7, tiktok, {
      fetchImpl: tiktokFetch(),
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
      fetchImpl: tiktokFetch(),
      env: {},
      progressIntervalMs: 0,
    });

    expect(api.sendVideo).toHaveBeenCalledTimes(1);
    expect(api.editMessageText.mock.calls.at(-1)?.[2]).toBe("✅ Sent!");
  });

  function hdAndSdFetch(hd: Uint8Array<ArrayBuffer>, sd: Uint8Array<ArrayBuffer>) {
    return vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { hdplay: "https://cdn/hd.mp4", play: "https://cdn/sd.mp4" } }),
      )
      .mockResolvedValueOnce(new Response(hd))
      .mockResolvedValueOnce(new Response(sd));
  }

  it("sends the H.264 file when TikTok's HD file is H.265", async () => {
    const api = fakeApi();
    const fetchImpl = hdAndSdFetch(
      buildMp4(720, 1280, 133, { codec: "hvc1" }),
      buildMp4(576, 1024, 133, { codec: "avc1" }),
    );

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(fetchImpl.mock.calls.map((c) => c[0])).toContain("https://cdn/sd.mp4");
    expect(api.sendVideo.mock.calls[0][2]).toMatchObject({ width: 576, height: 1024 });
  });

  it("keeps the HD file when it's already H.264", async () => {
    const api = fakeApi();
    const fetchImpl = hdAndSdFetch(buildMp4(720, 1280, 5), buildMp4(576, 1024, 5));

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(api.sendVideo.mock.calls[0][2]).toMatchObject({ width: 720, height: 1280 });
  });

  it("sends the H.265 file when the H.264 download fails", async () => {
    const api = fakeApi();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { hdplay: "https://cdn/hd.mp4", play: "https://cdn/sd.mp4" } }),
      )
      .mockResolvedValueOnce(new Response(buildMp4(720, 1280, 5, { codec: "hvc1" })))
      .mockResolvedValueOnce(new Response("nope", { status: 500 }));

    await sendVideosForLinks(api as never, -100, 7, tiktok, { fetchImpl, env: {} });

    expect(api.sendVideo.mock.calls[0][2]).toMatchObject({ width: 720, height: 1280 });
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
