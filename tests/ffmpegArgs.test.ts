import { expect, test } from "vitest";
import { photoArgs, thumbArgs, videoCopiesArgs, videoProxyArgs, videoThumbArgs } from "../src/ingest/ffmpegArgs";

const awkward = "C:/Photos/Concerts, festivals/Týr/clip 1.mp4";

test("ffmpeg arguments keep a path with spaces, commas and accents as one argument", () => {
  const args = videoProxyArgs(awkward, "out.mp4", 240);
  expect(args).toContain(awkward);
  expect(args.at(-1)).toBe("out.mp4");
});

test("video proxies have no audio, are H.264 and scale the long side", () => {
  const args = videoProxyArgs("in.mov", "out.mp4", 720);
  expect(args).toContain("-an");
  expect(args.join(" ")).toContain("libx264");
  expect(args.join(" ")).toContain("yuv420p");
  expect(args.join(" ")).toContain("720");
  expect(args.join(" ")).toContain("+faststart");
});

test("a proxy of a window reads only that part of the clip", () => {
  const args = videoProxyArgs("in.mov", "out.mp4", 1920, { start: 2.5, end: 6 });
  expect(args.slice(args.indexOf("-ss"), args.indexOf("-i"))).toEqual(["-ss", "2.5", "-to", "6"]);
});

test("a photo is turned upright from its EXIF rotation, since ffmpeg does not do it for JPEG", () => {
  expect(photoArgs("p.jpg", "o.jpg", "t.jpg", 1080, 256, 90).join(" ")).toContain("transpose=1");
  expect(photoArgs("p.jpg", "o.jpg", "t.jpg", 1080, 256, 270).join(" ")).toContain("transpose=2");
  expect(photoArgs("p.jpg", "o.jpg", "t.jpg", 1080, 256, 0).join(" ")).not.toContain("transpose");
});

test("thumbnails are square crops", () => {
  expect(thumbArgs("p.jpg", "t.jpg", 256).join(" ")).toContain("crop=256:256");
});

test("a photo's large copy and thumbnail come from one read of the original", () => {
  const args = photoArgs("p.jpg", "large.jpg", "thumb.jpg", 1920);
  expect(args.filter((a) => a === "-i")).toHaveLength(1);
  expect(args).toContain("large.jpg");
  expect(args.at(-1)).toBe("thumb.jpg");
  // No named input: ffmpeg's own choice is the whole picture, which for an iPhone HEIC means its tiles put together.
  expect(args[args.indexOf("-filter_complex") + 1]).not.toMatch(/^\[/);
});

test("a video's thumbnail seeks before reading, so only a frame's worth of the original is read", () => {
  const args = videoThumbArgs("v.mov", "t.jpg", 256, 1);
  expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
  expect(args.join(" ")).toContain("crop=256:256");
  expect(videoThumbArgs("v.mov", "t.jpg", 256, 1, true).join(" ")).toContain("tonemap");
});

test("a video's small and large copies come from one read, tone-mapped once when HDR", () => {
  const args = videoCopiesArgs("v.mov", "small.mp4", "large.mp4", 240, 720, true);
  expect(args.filter((a) => a === "-i")).toHaveLength(1);
  expect(args.join(" ").match(/tonemap=hable/g)).toHaveLength(1);
  expect(args.at(-1)).toBe("small.mp4");
  expect(args).toContain("large.mp4");
  expect(videoCopiesArgs("v.mov", "s.mp4", "l.mp4", 240, 720).join(" ")).not.toContain("tonemap");
});

test("an HDR clip is tone-mapped to normal colour; other clips are left as they are", () => {
  const vf = (args: string[]) => args[args.indexOf("-vf") + 1];
  const hdr = vf(videoProxyArgs("in.mp4", "out.mp4", 240, undefined, true));
  expect(hdr).toMatch(/zscale=t=linear.*tonemap=tonemap=hable.*zscale=t=bt709:m=bt709:r=tv,format=yuv420p$/);
  expect(hdr.startsWith("scale='if(gte(iw,ih),240,-2)':'if(gte(iw,ih),-2,240)',")).toBe(true);
  expect(vf(videoProxyArgs("in.mp4", "out.mp4", 240))).not.toContain("tonemap");
});

test("an HDR clip is scaled down before it is tone-mapped, so the costly colour work runs on the small picture", () => {
  const vf = videoProxyArgs("in.mov", "out.mp4", 240, undefined, true).join(" ");
  expect(vf.indexOf("scale=")).toBeGreaterThan(-1);
  expect(vf.indexOf("scale=")).toBeLessThan(vf.indexOf("tonemap"));
});
