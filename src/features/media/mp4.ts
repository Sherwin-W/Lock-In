// Reads the facts out of an MP4/MOV file: length, size, codecs, when it was
// recorded and whether it says where. Looks only at the index, never at the
// pictures, so the server can check an upload with a few small requests.

export type Source = { size: number; read: (start: number, end: number) => Promise<Uint8Array> };
export type Mp4Info = {
  /** From the video track's own sample table, not from a label anyone can edit. */
  durationMs: number; width: number; height: number;
  videoCodec: string; audioCodec: string | null; fps: number;
  recordedAt: Date | null; hasLocation: boolean; fragmented: boolean;
};

const MAX_INDEX = 2 * 1024 * 1024;
const MAC_EPOCH = Date.UTC(1904, 0, 1);

type Box = { type: string; start: number; body: number; end: number };
const code = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u64 = (b: Uint8Array, at: number) => u32(b, at) * 2 ** 32 + u32(b, at + 4);

function boxes(b: Uint8Array, start: number, end: number): Box[] {
  const out: Box[] = [];
  for (let at = start; at + 8 <= end; ) {
    let size = u32(b, at), head = 8;
    if (size === 1 && at + 16 <= end) { size = u64(b, at + 8); head = 16; } else if (size === 0) size = end - at;
    if (size < head || at + size > end) break;
    out.push({ type: code(b, at + 4), start: at, body: at + head, end: at + size });
    at += size;
  }
  return out;
}
const child = (b: Uint8Array, box: Box | undefined, type: string) => box && boxes(b, box.body, box.end).find((x) => x.type === type);

/** Where the index is, by hopping over the top-level boxes. */
async function findIndex(file: Source): Promise<{ start: number; end: number } | null> {
  const first = await file.read(0, Math.min(16, file.size));
  if (first.length < 16 || !["ftyp", "wide", "moov", "mdat"].includes(code(first, 4))) return null;
  for (let at = 0, hops = 0; at + 8 <= file.size && hops < 40; hops++) {
    const h = at === 0 ? first : await file.read(at, Math.min(file.size, at + 16));
    let size = u32(h, 0);
    if (size === 1) size = u64(h, 8); else if (size === 0) size = file.size - at;
    if (size < 8 || at + size > file.size) return null;
    if (code(h, 4) === "moov") return size > MAX_INDEX ? null : { start: at, end: at + size };
    at += size;
  }
  return null;
}

/** The clock a box carries: ticks per second, length and creation time. */
function clock(b: Uint8Array, box: Box) {
  const long = b[box.body] === 1, at = box.body + 4;
  return long ? { made: u64(b, at), scale: u32(b, at + 16), length: u64(b, at + 20) } : { made: u32(b, at), scale: u32(b, at + 8), length: u32(b, at + 12) };
}

const LOCATION = [[0xa9, 0x78, 0x79, 0x7a], [...("loci")].map((c) => c.charCodeAt(0)), [...("location.ISO6709")].map((c) => c.charCodeAt(0))];
function mentions(b: Uint8Array, words: number[][]) {
  return words.some((w) => { for (let i = b.indexOf(w[0]); i >= 0; i = b.indexOf(w[0], i + 1)) if (w.every((c, k) => b[i + k] === c)) return true; return false; });
}

/** Null when this isn't an MP4/MOV with a picture track we can make sense of. */
export async function readMp4(file: Source): Promise<Mp4Info | null> {
  const where = await findIndex(file);
  if (!where) return null;
  const b = await file.read(where.start, where.end);
  if (b.length !== where.end - where.start) return null;
  const moov = boxes(b, 0, b.length)[0];
  const parts = boxes(b, moov.body, moov.end);
  const mvhd = parts.find((x) => x.type === "mvhd");
  if (!mvhd) return null;
  const movie = clock(b, mvhd);
  let video: Pick<Mp4Info, "durationMs" | "width" | "height" | "videoCodec" | "fps"> | null = null;
  let audioCodec: string | null = null;
  for (const trak of parts.filter((x) => x.type === "trak")) {
    const mdia = child(b, trak, "mdia"), mdhd = child(b, mdia, "mdhd"), hdlr = child(b, mdia, "hdlr");
    const stbl = child(b, child(b, mdia, "minf"), "stbl"), stsd = child(b, stbl, "stsd"), stts = child(b, stbl, "stts");
    if (!mdhd || !hdlr || !stsd || !stts || stsd.body + 16 > stsd.end) continue;
    const kind = code(b, hdlr.body + 8), codec = code(b, stsd.body + 12);
    if (kind === "soun") audioCodec ??= codec;
    if (kind !== "vide" || video) continue;
    const { scale } = clock(b, mdhd);
    let ticks = 0, frames = 0;
    for (let i = 0, at = stts.body + 8, n = u32(b, stts.body + 4); i < n && at + 8 <= stts.end; i++, at += 8) { frames += u32(b, at); ticks += u32(b, at) * u32(b, at + 4); }
    const tkhd = child(b, trak, "tkhd");
    if (!tkhd || !scale) return null;
    // Rotated phone videos are stored lying down; the matrix says to turn them.
    const turned = u32(b, tkhd.end - 44) === 0 && u32(b, tkhd.end - 40) !== 0;
    const w = u32(b, tkhd.end - 8) >>> 16, h = u32(b, tkhd.end - 4) >>> 16;
    const seconds = ticks / scale;
    video = { durationMs: Math.round(seconds * 1000), width: turned ? h : w, height: turned ? w : h, videoCodec: codec, fps: seconds ? frames / seconds : 0 };
  }
  if (!video) return null;
  const made = movie.made ? new Date(MAC_EPOCH + movie.made * 1000) : null;
  return { ...video, audioCodec, fragmented: parts.some((x) => x.type === "mvex"), hasLocation: mentions(b, LOCATION),
    recordedAt: made && made.getTime() > Date.UTC(2000, 0, 1) ? made : null };
}

/** A copy without the phone's notes about where and with what it was recorded. Everything else stays byte for byte in place. */
export async function withoutNotes(file: Blob): Promise<Blob | null> {
  const where = await findIndex(blobSource(file));
  if (!where) return null;
  const b = new Uint8Array(await file.slice(where.start, where.end).arrayBuffer());
  const blank = (list: Box[]) => { for (const x of list) if (["udta", "meta", "uuid"].includes(x.type)) { b.set([0x66, 0x72, 0x65, 0x65], x.start + 4); b.fill(0, x.body, x.end); } };
  const parts = boxes(b, 0, b.length).flatMap((m) => boxes(b, m.body, m.end));
  blank(parts);
  for (const t of parts) if (t.type === "trak") blank(boxes(b, t.body, t.end));
  return new Blob([file.slice(0, where.start), b, file.slice(where.end)], { type: "video/mp4" });
}

export const blobSource = (file: Blob): Source => ({
  size: file.size, read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()),
});
