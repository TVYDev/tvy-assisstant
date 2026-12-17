import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock("../db", () => ({ getDb: mockGetDb }));

import {
  MediaTooLargeError,
  buildVideoCaption,
  classifyVideoUrl,
  downloadMedia,
  extractFacebookVideoUrl,
  findVideoLinks,
  findVideoLinksInMessage,
  resolveFacebook,
  resolveTikTok,
  resolveVideoLink,
  sendVideosForLinks,
} from "../video-links";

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

describe("sendVideosForLinks", () => {
  function fakeApi() {
    return {
      sendChatAction: vi.fn().mockResolvedValue(true),
      sendVideo: vi.fn().mockResolvedValue({}),
      sendMediaGroup: vi.fn().mockResolvedValue([]),
      sendMessage: vi.fn().mockResolvedValue({}),
    };
  }

  it("replies to the message with the downloaded video", async () => {
    const api = fakeApi();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { play: "https://cdn/v.mp4", author: { unique_id: "cat" } } }),
      )
      .mockResolvedValueOnce(bytesResponse(5));

    await sendVideosForLinks(
      api as never,
      -100,
      7,
      [{ platform: "tiktok", url: "https://vt.tiktok.com/A1" }],
      { fetchImpl, env: {} },
    );

    expect(api.sendVideo).toHaveBeenCalledTimes(1);
    const [chatId, , options] = api.sendVideo.mock.calls[0];
    expect(chatId).toBe(-100);
    expect(options).toMatchObject({
      caption: "🎬 TikTok · @cat",
      reply_parameters: { message_id: 7, allow_sending_without_reply: true },
    });
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it("posts a short note when a video can't be fetched", async () => {
    const api = fakeApi();
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>Log in</html>"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendVideosForLinks(
      api as never,
      -100,
      7,
      [{ platform: "facebook", url: "https://www.facebook.com/reel/42" }],
      { fetchImpl, env: {} },
    );

    expect(api.sendVideo).not.toHaveBeenCalled();
    expect(api.sendMessage.mock.calls[0][1]).toContain("couldn't grab that Facebook video");
  });
});
