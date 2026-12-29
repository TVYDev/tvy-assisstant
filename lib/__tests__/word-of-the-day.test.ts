import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatWordOfTheDayReport } from "../cambridge-word";
import { parseMerriamWordOfTheDay } from "../merriam-word";
import { fetchWordOfTheDay } from "../word-of-the-day";

function feed(definition: string) {
  return `<rss><channel><title>Merriam-Webster's Word of the Day</title>
<item><title><![CDATA[propitiate]]></title><link><![CDATA[https://www.merriam-webster.com/word-of-the-day/propitiate-2026-12-21]]></link><description><![CDATA[<font>
  <p><strong><font color="#000066">Merriam-Webster's Word of the Day for December 21, 2026 is:</font></strong></p>
  <p>
    <strong>propitiate</strong> &#149; \\proh-PISH-ee-ayt\\&nbsp; &#149; <em>verb</em><br />
    <p>${definition}</p>
<p>// Fans wondered how to <em>propitiate</em> the football gods.</p>
  </p></font>]]></description><merriam:shortdef><![CDATA[to appease]]></merriam:shortdef></item>
<item><title><![CDATA[repartee]]></title></item></channel></rss>`;
}

const xml = feed("To <em>propitiate</em> someone is to gain favor &amp; goodwill.");
const cambridgeHtml = `<p>Word of the Day</p>
<p class="wotd-hw"><a href="/x">equinox</a></p>
<div class="hoh lp-20"><p>when day and night are equal</p></div>`;

describe("parseMerriamWordOfTheDay", () => {
  it("reads the newest word, pronunciation and definition", () => {
    expect(parseMerriamWordOfTheDay(xml)).toEqual({
      word: "propitiate",
      definition: "To propitiate someone is to gain favor & goodwill.",
      pronounciationRegion: "US",
      pronounciation: "\\proh-PISH-ee-ayt\\",
      sourceUrl:
        "https://www.merriam-webster.com/word-of-the-day/propitiate-2026-12-21",
      audioUrl: null,
      audio: null,
    });
  });

  it("uses the short definition when the full one does not fit the column", () => {
    expect(parseMerriamWordOfTheDay(feed("x".repeat(501)))?.definition).toBe(
      "to appease",
    );
  });

  it("returns null when the feed has no items", () => {
    expect(parseMerriamWordOfTheDay("<rss></rss>")).toBeNull();
  });
});

describe("fetchWordOfTheDay", () => {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const forbidden = () =>
    new Response("", { status: 403, statusText: "Forbidden" });

  it("uses only Cambridge when it answers", async () => {
    fetchMock.mockResolvedValue(new Response(cambridgeHtml));
    const { entry, note } = await fetchWordOfTheDay();
    expect(entry.word).toBe("equinox");
    expect(note).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  const pageHtml = `<mw-pronunciation-button
    src="https://media.merriam-webster.com/audio/prons/en/us/mp3/p/propit01.mp3"
    word="propitiate"
></mw-pronunciation-button>`;

  it("takes the audio from the word's Merriam-Webster page", async () => {
    fetchMock.mockImplementation(async (url) => {
      if (url.includes("cambridge")) return forbidden();
      if (url.endsWith("/rss2")) return new Response(xml);
      if (url.endsWith("/propitiate-2026-12-21")) return new Response(pageHtml);
      if (url.endsWith("/propit01.mp3")) return new Response("mw mp3");
      throw new Error(`unexpected ${url}`);
    });
    const { entry } = await fetchWordOfTheDay();
    expect(entry.audioUrl).toContain("media.merriam-webster.com");
    expect(entry.audio?.toString()).toBe("mw mp3");
  });

  it("uses dictionaryapi.dev when Merriam-Webster refuses the audio file", async () => {
    fetchMock.mockImplementation(async (url) => {
      if (url.includes("cambridge")) return forbidden();
      if (url.endsWith("/rss2")) return new Response(xml);
      if (url.includes("www.merriam")) return new Response(pageHtml);
      if (url.includes("media.merriam")) return forbidden();
      if (url.endsWith("-us.mp3")) return new Response("mp3");
      return Response.json([
        {
          phonetics: [
            { audio: "" },
            { audio: "https://a.test/w-uk.mp3" },
            { audio: "https://a.test/w-us.mp3" },
          ],
        },
      ]);
    });
    const { entry, note } = await fetchWordOfTheDay();
    expect(entry.word).toBe("propitiate");
    expect(entry.audio?.toString()).toBe("mp3");
    expect(note).toContain("403 Forbidden");
    expect(formatWordOfTheDayReport({ ok: true, entry, note })).toContain(
      "ℹ️ From Merriam-Webster",
    );
  });

  it("still returns the word when the audio lookup fails", async () => {
    fetchMock.mockImplementation(async (url) => {
      if (url.includes("cambridge")) return forbidden();
      if (url.endsWith("/rss2")) return new Response(xml);
      throw new Error("network down");
    });
    const { entry } = await fetchWordOfTheDay();
    expect(entry.word).toBe("propitiate");
    expect(entry.audio).toBeNull();
  });

  it("reports both errors when both sources fail", async () => {
    fetchMock.mockImplementation(async () => forbidden());
    await expect(fetchWordOfTheDay()).rejects.toThrow(
      /Cambridge Dictionary returned 403.*Merriam-Webster returned 403/,
    );
  });
});
