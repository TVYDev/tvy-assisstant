import { describe, it, expect } from "vitest";
import { isHevc, readMp4VideoInfo } from "../mp4-info";
import { buildMp4 } from "./mp4-fixture";

describe("readMp4VideoInfo", () => {
  it("reads a portrait video's size and length", () => {
    expect(readMp4VideoInfo(buildMp4(1080, 1920, 15))).toEqual({
      width: 1080,
      height: 1920,
      duration: 15,
      codec: "avc1",
    });
  });

  it("finds the video track after the audio track", () => {
    expect(readMp4VideoInfo(buildMp4(1280, 720, 30, { audioFirst: true }))).toMatchObject({
      width: 1280,
      height: 720,
    });
  });

  it("swaps width and height for a rotated video", () => {
    expect(readMp4VideoInfo(buildMp4(1920, 1080, 5, { rotate: true }))).toMatchObject({
      width: 1080,
      height: 1920,
    });
  });

  it("returns null for something that isn't an MP4", () => {
    expect(readMp4VideoInfo(new TextEncoder().encode("<html>nope</html>"))).toBeNull();
    expect(readMp4VideoInfo(new Uint8Array(0))).toBeNull();
  });

  it("returns null for a cut-off file instead of throwing", () => {
    const mp4 = buildMp4(1080, 1920, 15);
    expect(readMp4VideoInfo(mp4.slice(0, 60))).toBeNull();
  });

  it("reads the video codec, so H.265 can be told apart", () => {
    const hevc = readMp4VideoInfo(buildMp4(720, 1280, 5, { codec: "hvc1", audioFirst: true }));
    expect(hevc?.codec).toBe("hvc1");
    expect(isHevc(hevc)).toBe(true);
    expect(isHevc(readMp4VideoInfo(buildMp4(720, 1280, 5, { codec: "hev1" })))).toBe(true);
    expect(isHevc(readMp4VideoInfo(buildMp4(720, 1280, 5)))).toBe(false);
    expect(isHevc(null)).toBe(false);
  });
});
