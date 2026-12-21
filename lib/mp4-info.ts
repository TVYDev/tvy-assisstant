/**
 * Reads a video's display size and length from an MP4 file's header boxes.
 *
 * Telegram shows a bot-uploaded video as a square when sendVideo gets no
 * width/height, so Dino reads them from the file: the video track's `tkhd`
 * box holds the size (and a rotation matrix), and `mvhd` holds the length.
 */

export interface Mp4VideoInfo {
  width: number;
  height: number;
  /** Whole seconds, when the file says. */
  duration?: number;
  /** The video sample entry's four-character code, e.g. "avc1" (H.264) or "hvc1" (H.265). */
  codec?: string;
}

/** Sample entry codes for H.265/HEVC, which many Telegram apps can't play. */
const HEVC_CODECS = new Set(["hvc1", "hev1"]);

export function isHevc(info: Mp4VideoInfo | null): boolean {
  return Boolean(info?.codec && HEVC_CODECS.has(info.codec));
}

interface Box {
  type: string;
  /** Start of the box's payload (after its header). */
  start: number;
  end: number;
}

function* boxes(view: DataView, start: number, end: number): Generator<Box> {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) return;
      size = Number(view.getBigUint64(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) return;
    yield { type, start: offset + header, end: offset + size };
    offset += size;
  }
}

function findChild(view: DataView, parent: Box, type: string): Box | null {
  for (const box of boxes(view, parent.start, parent.end)) {
    if (box.type === type) return box;
  }
  return null;
}

/** 16.16 fixed point. */
function fixed(view: DataView, offset: number): number {
  return view.getInt32(offset) / 65536;
}

interface TrackSize {
  width: number;
  height: number;
}

function readTkhd(view: DataView, box: Box): TrackSize | null {
  const version = view.getUint8(box.start);
  // version/flags, then times, track id, reserved, duration: v1 uses 64-bit fields.
  const afterDuration = box.start + 4 + (version === 1 ? 32 : 20);
  // reserved(8) layer(2) alternate_group(2) volume(2) reserved(2) matrix(36)
  const matrix = afterDuration + 16;
  const sizeAt = matrix + 36;
  if (sizeAt + 8 > box.end) return null;

  let width = fixed(view, sizeAt);
  let height = fixed(view, sizeAt + 4);
  if (width <= 0 || height <= 0) return null;

  // Matrix a b u / c d v / x y w: a 90° or 270° turn has a = d = 0.
  const a = fixed(view, matrix);
  const b = fixed(view, matrix + 4);
  if (a === 0 && b !== 0) [width, height] = [height, width];
  return { width: Math.round(width), height: Math.round(height) };
}

function handlerType(view: DataView, trak: Box): string | null {
  const mdia = findChild(view, trak, "mdia");
  const hdlr = mdia && findChild(view, mdia, "hdlr");
  if (!hdlr || hdlr.start + 12 > hdlr.end) return null;
  // version/flags(4) pre_defined(4) handler_type(4)
  const at = hdlr.start + 8;
  return String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3),
  );
}

function readMvhdDuration(view: DataView, box: Box): number | undefined {
  const version = view.getUint8(box.start);
  const at = box.start + 4 + (version === 1 ? 16 : 8);
  if (at + (version === 1 ? 12 : 8) > box.end) return undefined;
  const timescale = view.getUint32(at);
  const duration =
    version === 1 ? Number(view.getBigUint64(at + 4)) : view.getUint32(at + 4);
  if (!timescale || !duration || duration === 0xffffffff) return undefined;
  return Math.round(duration / timescale);
}

/** mdia → minf → stbl → stsd: the first sample entry's type is the codec. */
function readCodec(view: DataView, trak: Box): string | undefined {
  let box: Box | null = trak;
  for (const type of ["mdia", "minf", "stbl", "stsd"]) {
    box = box && findChild(view, box, type);
  }
  // version/flags(4) entry_count(4), then the first entry box.
  const entry = box ? box.start + 8 : -1;
  if (!box || entry + 8 > box.end) return undefined;
  return String.fromCharCode(
    view.getUint8(entry + 4),
    view.getUint8(entry + 5),
    view.getUint8(entry + 6),
    view.getUint8(entry + 7),
  );
}

/** The video track's display size, or null when the file isn't a readable MP4. */
export function readMp4VideoInfo(bytes: Uint8Array): Mp4VideoInfo | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const root: Box = { type: "", start: 0, end: bytes.byteLength };
    const moov = findChild(view, root, "moov");
    if (!moov) return null;

    let size: TrackSize | null = null;
    let videoTrak: Box | null = null;
    for (const trak of boxes(view, moov.start, moov.end)) {
      if (trak.type !== "trak") continue;
      const tkhd = findChild(view, trak, "tkhd");
      const trackSize = tkhd && readTkhd(view, tkhd);
      if (!trackSize) continue;
      const handler = handlerType(view, trak);
      if (handler === "vide") {
        size = trackSize;
        videoTrak = trak;
        break;
      }
      // No handler box: take the first track with a size (audio has none).
      if (handler === null && !size) {
        size = trackSize;
        videoTrak = trak;
      }
    }
    if (!size || !videoTrak) return null;

    const info: Mp4VideoInfo = { ...size };
    const mvhd = findChild(view, moov, "mvhd");
    const duration = mvhd ? readMvhdDuration(view, mvhd) : undefined;
    if (duration) info.duration = duration;
    const codec = readCodec(view, videoTrak);
    if (codec) info.codec = codec;
    return info;
  } catch {
    return null;
  }
}
