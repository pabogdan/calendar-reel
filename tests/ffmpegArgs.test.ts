import { expect, test } from "vitest";
import { imageArgs, posterArgs, thumbArgs, videoProxyArgs } from "../src/ingest/ffmpegArgs";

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
  expect(imageArgs("p.jpg", "o.jpg", 1080, 90).join(" ")).toContain("transpose=1");
  expect(imageArgs("p.jpg", "o.jpg", 1080, 270).join(" ")).toContain("transpose=2");
  expect(imageArgs("p.jpg", "o.jpg", 1080, 0).join(" ")).not.toContain("transpose");
});

test("thumbnails are square crops", () => {
  expect(thumbArgs("p.jpg", "t.jpg", 256).join(" ")).toContain("crop=256:256");
});

test("posters are spread over the clip", () => {
  const args = posterArgs("v.mp4", "poster-%d.jpg", 3, 12);
  expect(args.join(" ")).toContain("fps=0.25");
  expect(args).toContain("3");
});
