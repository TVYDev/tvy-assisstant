/** Builds a tiny MP4 (header boxes only) for tests of the size reader. */

function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const size = 8 + payload.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, size);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  let offset = 8;
  for (const p of payload) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function bytes(length: number, fill: (view: DataView) => void = () => {}): Uint8Array {
  const out = new Uint8Array(length);
  fill(new DataView(out.buffer));
  return out;
}

function mvhd(timescale: number, durationSeconds: number): Uint8Array {
  // version 0: version/flags(4) created(4) modified(4) timescale(4) duration(4) …
  return box(
    "mvhd",
    bytes(100, (v) => {
      v.setUint32(12, timescale);
      v.setUint32(16, timescale * durationSeconds);
    }),
  );
}

/** Version 0 tkhd; `rotate` sets a 90° matrix. */
function tkhd(width: number, height: number, rotate: boolean): Uint8Array {
  return box(
    "tkhd",
    bytes(84, (v) => {
      const matrix = 40;
      const one = 0x10000;
      if (rotate) {
        v.setInt32(matrix + 4, one); // b
        v.setInt32(matrix + 12, -one); // c
      } else {
        v.setInt32(matrix, one); // a
        v.setInt32(matrix + 16, one); // d
      }
      v.setInt32(matrix + 32, 0x40000000); // w
      v.setInt32(76, width * one);
      v.setInt32(80, height * one);
    }),
  );
}

function hdlr(handler: string): Uint8Array {
  return box(
    "hdlr",
    bytes(25, (v) => {
      for (let i = 0; i < 4; i++) v.setUint8(8 + i, handler.charCodeAt(i));
    }),
  );
}

function stbl(codec: string): Uint8Array {
  // stsd: version/flags(4) entry_count(4), then one sample entry box.
  const stsd = box(
    "stsd",
    bytes(8, (v) => v.setUint32(4, 1)),
    box(codec, bytes(8)),
  );
  return box("minf", box("stbl", stsd));
}

function trak(
  handler: string,
  width: number,
  height: number,
  codec: string,
  rotate = false,
): Uint8Array {
  return box("trak", tkhd(width, height, rotate), box("mdia", hdlr(handler), stbl(codec)));
}

export function buildMp4(
  width: number,
  height: number,
  durationSeconds: number,
  options: { rotate?: boolean; audioFirst?: boolean; codec?: string } = {},
): Uint8Array<ArrayBuffer> {
  const video = trak("vide", width, height, options.codec ?? "avc1", options.rotate);
  const audio = trak("soun", 0, 0, "mp4a");
  const tracks = options.audioFirst ? [audio, video] : [video, audio];
  return new Uint8Array([
    ...box("ftyp", bytes(8)),
    ...box("moov", mvhd(1000, durationSeconds), ...tracks),
    ...box("mdat", bytes(32)),
  ]);
}
