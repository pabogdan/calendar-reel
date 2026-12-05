import { expect, test } from "vitest";
import { clearlyOtherYear, resolveTakenAt } from "../src/ingest/time";
import type { Trip } from "../src/shared/schema";

const AMS = "Europe/Amsterdam";
const d = new Date("2030-01-01T00:00:00Z");

test("EXIF time with its offset is used as is", () => {
  expect(resolveTakenAt({ exif: { DateTimeOriginal: "2026:07:04 21:30:15", OffsetTimeOriginal: "+02:00" }, fileName: "a.jpg", fileMtime: d }, AMS, []))
    .toEqual({ takenAt: "2026-07-04T21:30:15.000+02:00", timeSource: "exif" });
});

test("EXIF time without an offset is wall-clock time in the home zone", () => {
  expect(resolveTakenAt({ exif: { DateTimeOriginal: "2026:01:10 20:00:00" }, fileName: "a.jpg", fileMtime: d }, AMS, []))
    .toEqual({ takenAt: "2026-01-10T20:00:00.000+01:00", timeSource: "exif" });
});

test("video creation time is UTC and shown in the home zone", () => {
  expect(resolveTakenAt({ videoCreationTime: "2026-02-20T19:08:11.000000Z", fileName: "b.mp4", fileMtime: d }, AMS, []))
    .toEqual({ takenAt: "2026-02-20T20:08:11.000+01:00", timeSource: "video-meta" });
});

test("a timestamp in the file name is used when there is no metadata", () => {
  expect(resolveTakenAt({ fileName: "20260806_092830.jpg", fileMtime: d }, AMS, []))
    .toEqual({ takenAt: "2026-08-06T09:28:30.000+02:00", timeSource: "filename" });
  expect(resolveTakenAt({ fileName: "IMG_20200212_165407.jpg", fileMtime: d }, AMS, []).takenAt).toBe("2020-02-12T16:54:07.000+01:00");
  expect(resolveTakenAt({ fileName: "PXL_20260315_101112345.mp4", fileMtime: d }, AMS, []).takenAt).toBe("2026-03-15T10:11:12.000+01:00");
});

test("a video shot during a trip with its own time zone is shown in that zone", () => {
  const trip: Trip = { from: "2026-04-10", to: "2026-04-14", kind: "fun", timezone: "Asia/Tokyo" };
  expect(resolveTakenAt({ videoCreationTime: "2026-04-11T14:00:00Z", fileName: "c.mp4", fileMtime: d }, AMS, [trip]).takenAt)
    .toBe("2026-04-11T23:00:00.000+09:00");
});

test("a trip without a time zone changes nothing", () => {
  const trip: Trip = { from: "2026-04-10", to: "2026-04-14", kind: "fun" };
  expect(resolveTakenAt({ videoCreationTime: "2026-04-11T14:00:00Z", fileName: "c.mp4", fileMtime: d }, AMS, [trip]).takenAt)
    .toBe("2026-04-11T16:00:00.000+02:00");
});

test("a file with no usable date falls back to the file date and says so", () => {
  expect(resolveTakenAt({ fileName: "forwarded.jpg", fileMtime: new Date("2026-05-01T10:00:00Z") }, AMS, []))
    .toEqual({ takenAt: "2026-05-01T12:00:00.000+02:00", timeSource: "file-date" });
});

test("a zeroed or garbled EXIF date is ignored", () => {
  expect(resolveTakenAt({ exif: { DateTimeOriginal: "0000:00:00 00:00:00" }, fileName: "20260806_092830.jpg", fileMtime: d }, AMS, []).timeSource)
    .toBe("filename");
});

test("a video creation time of 1970 or 1904 (unset) is ignored", () => {
  expect(resolveTakenAt({ videoCreationTime: "1970-01-01T00:00:00Z", fileName: "x.mp4", fileMtime: new Date("2026-05-01T10:00:00Z") }, AMS, []).timeSource)
    .toBe("file-date");
});

test("a file whose name carries a date well inside another year is known to be from that year without opening it", () => {
  expect(clearlyOtherYear("IMG_20170612_101500.jpg", 2026)).toBe(2017);
  expect(clearlyOtherYear("VID_20250704_221000.mp4", 2026)).toBe(2025);
  expect(clearlyOtherYear("20260412_101500.jpg", 2026)).toBeUndefined();     // the reel's own year: it is read
  expect(clearlyOtherYear("IMG_20251231_233000.jpg", 2026)).toBeUndefined(); // New Year's Eve may count towards either year
  expect(clearlyOtherYear("IMG_20270101_003000.jpg", 2026)).toBeUndefined();
  expect(clearlyOtherYear("holiday.jpg", 2026)).toBeUndefined();
});
