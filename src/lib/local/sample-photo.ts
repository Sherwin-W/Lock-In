import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** A visibly labeled test fixture, with a fresh UTC EXIF capture time.
 * No production bypass: the browser and database validate it like any photo. */
export async function samplePhoto() {
  const jpeg = await readFile(join(process.cwd(), "src/lib/local/sample-photo.jpg"));
  const date = new Date().toISOString().slice(0, 19).replaceAll("-", ":").replace("T", " ");
  // Little-endian TIFF: IFD0 -> ExifIFD -> DateTimeOriginal / OffsetTimeOriginal.
  const tiff = Buffer.alloc(8 + 18 + 30 + 20 + 7);
  tiff.write("II"); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8769, 10); tiff.writeUInt16LE(4, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(26, 18);
  tiff.writeUInt16LE(2, 26);
  tiff.writeUInt16LE(0x9003, 28); tiff.writeUInt16LE(2, 30); tiff.writeUInt32LE(20, 32); tiff.writeUInt32LE(56, 36);
  tiff.writeUInt16LE(0x9011, 40); tiff.writeUInt16LE(2, 42); tiff.writeUInt32LE(7, 44); tiff.writeUInt32LE(76, 48);
  tiff.write(date, 56); tiff.write("+00:00", 76);
  const exif = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
  const header = Buffer.alloc(4); header.writeUInt16BE(0xffe1); header.writeUInt16BE(exif.length + 2, 2);
  const comment = Buffer.from("Local test fixture " + randomUUID());
  const marker = Buffer.alloc(4); marker.writeUInt16BE(0xfffe); marker.writeUInt16BE(comment.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, exif, marker, comment, jpeg.subarray(2)]);
}
