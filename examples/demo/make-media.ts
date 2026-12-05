/** Generates invented sample media for the demo, so the repo works without anyone's own photos. */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../../src/ingest/exec";
import { writeJsonAtomic } from "../../src/shared/workspace";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Clips: [folder/file, UTC time recorded, hue]. Times are chosen to land on the events in events.json. */
const CLIPS: [string, string, number, boolean?][] = [
  ["Velvet Static/clip-01.mp4", "2026-01-24T20:15:00Z", 0],
  ["Neon Harbour/clip-02.mp4", "2026-03-21T21:40:00Z", 40],
  ["Neon Harbour/clip-03.mp4", "2026-03-21T23:30:00Z", 80],            // 00:30 local: still the night of the 21st
  ["Spring Circuit/rotated-pitlane.mp4", "2026-04-18T11:00:00Z", 120, true],
  ["Club Night/clip-05.mp4", "2026-05-09T22:30:00Z", 160],              // two events that day: the folder decides
  ["Northfield/clip-06.mp4", "2026-06-18T17:00:00Z", 200],
  ["Northfield/clip-07.mp4", "2026-06-19T19:30:00Z", 240],
  ["Northfield/clip-08.mp4", "2026-06-20T22:00:00Z", 280],
  ["Live, Ünïcode/clip-09.mp4", "2026-07-25T20:00:00Z", 320],
  ["Glass Lanterns/clip-10.mp4", "2026-10-17T19:45:00Z", 20],
  ["Testland/clip-11.mp4", "2026-08-12T12:00:00Z", 60],                 // on a trip, no event: unmatched
];

/** Stills named by local time, the way phones name them; they carry no EXIF. */
const STILLS: [string, number][] = [
  ["Velvet Static/20260124_213500.jpg", 10],
  ["Laugh Lab/20260214_203000.jpg", 100],
  ["Neon Harbour/20260321_220000.jpg", 190],
  ["Northfield/20260621_160000.jpg", 250],
  ["Live, Ünïcode/20260725_221500.jpg", 300],
  ["Cinema/20260905_210000.jpg", 140],
  ["Glass Lanterns/20261017_213000.jpg", 70],
];

const source = (hue: number) => ["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4", "-vf", `hue=h=${hue}`];
/** A clip: the same picture with a soft tone of its own, so the demo reel's opening and dives have sound. */
const clip = (hue: number) => ["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4", "-f", "lavfi", "-i", `sine=frequency=${220 + hue}:duration=4`,
  "-vf", `hue=h=${hue}`, "-af", "volume=0.3", "-c:a", "aac"];

export async function makeDemoMedia(dir: string): Promise<number> {
  for (const [file, utc, hue, rotated] of CLIPS) {
    const out = join(dir, file);
    mkdirSync(dirname(out), { recursive: true });
    const encoded = rotated ? `${out}.tmp.mp4` : out;
    await run("ffmpeg", ["-y", "-v", "error", ...clip(hue), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-metadata", `creation_time=${utc}`, encoded]);
    if (rotated) {
      // A phone clip stored landscape with a rotation flag; the flag only survives a stream copy. ffmpeg 6 and newer take
      // the flag as an input option; older ones only as a "rotate" tag.
      const tail = ["-c", "copy", "-metadata", `creation_time=${utc}`, out];
      await run("ffmpeg", ["-y", "-v", "error", "-display_rotation", "90", "-i", encoded, ...tail])
        .catch(() => run("ffmpeg", ["-y", "-v", "error", "-i", encoded, "-metadata:s:v:0", "rotate=90", ...tail]));
      rmSync(encoded);
    }
  }
  for (const [file, hue] of STILLS) {
    const out = join(dir, file);
    mkdirSync(dirname(out), { recursive: true });
    await run("ffmpeg", ["-y", "-v", "error", ...source(hue), "-frames:v", "1", "-q:v", "3", out]);
  }
  // A portrait photo the way phones store it: landscape pixels plus EXIF Orientation 6 ("turn 90° clockwise to view").
  const portrait = join(dir, "Velvet Static", "portrait-20260124_214500.jpg");
  await run("ffmpeg", ["-y", "-v", "error", ...source(200), "-frames:v", "1", "-q:v", "3", portrait]);
  writeFileSync(portrait, withOrientation(readFileSync(portrait), 6));
  return CLIPS.length + STILLS.length + 1;
}

/** Inserts a minimal EXIF segment holding only the Orientation tag right after the JPEG's start marker. */
function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write("II", 0, "ascii");                 // little-endian TIFF header
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);                     // first IFD right after the header
  tiff.writeUInt16LE(1, 8);                     // one entry
  tiff.writeUInt16LE(0x0112, 10);               // Orientation
  tiff.writeUInt16LE(3, 12);                    // SHORT
  tiff.writeUInt32LE(1, 14);                    // count 1
  tiff.writeUInt16LE(orientation, 18);
  tiff.writeUInt32LE(0, 22);                    // no next IFD
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const marker = Buffer.alloc(4);
  marker.writeUInt16BE(0xffe1, 0);
  marker.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), marker, payload, jpeg.subarray(2)]);
}

/** A complete demo workspace in `root`: media, events, trips and a config pointing at the media. Returns the file count. */
export async function prepareDemoWorkspace(root: string): Promise<number> {
  mkdirSync(root, { recursive: true });
  const count = await makeDemoMedia(join(root, "media"));
  for (const name of ["events.json", "trips.json"]) copyFileSync(join(HERE, name), join(root, name));
  const config = JSON.parse(readFileSync(join(HERE, "reel.config.json"), "utf8"));
  writeJsonAtomic({ root }, "reel.config.json", { ...config, media: [join(root, "media")] });
  return count;
}
