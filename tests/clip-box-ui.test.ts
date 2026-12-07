import { expect, test } from "vitest";
import { boxed } from "../src/reel/SquareMedia";

// A box shaped like the screen (9:16) inside its square, as clipBox gives it all the way in.
const box = { left: 0.25, top: 0.05, width: 0.45, height: 0.8 };
const tall = 9 / 16;
const wide = 16 / 9;
const pct = (s: unknown) => Number(String(s).replace("%", ""));

test("a clip's box sits where clipBox says inside its square, and clips what is outside it", () => {
  expect(boxed(box, { aspect: tall }).frame).toMatchObject({ position: "absolute", left: "25%", top: "5%", width: "45%", height: "80%", overflow: "hidden" });
});

test("the box is laid out on a stage twenty times the square's size, scaled down, so its edges are not rounded to whole pixels", () => {
  // The camera blows a 100 px square up about twenty times: a box edge rounded to a whole pixel would leave a visible sliver.
  expect(boxed(box, { aspect: tall }).stage).toMatchObject({ position: "absolute", left: 0, top: 0, width: "2000%", height: "2000%", transform: "scale(0.05)", transformOrigin: "0 0" });
});

test("a clip shaped like its box fills it exactly, centred", () => {
  const { media, blur } = boxed(box, { aspect: tall }, 1);
  expect(pct(media.width)).toBeCloseTo(100, 2);
  expect(pct(media.height)).toBeCloseTo(100, 2);
  expect(media).toMatchObject({ position: "absolute", left: "50%", top: "50%", objectFit: "cover", transform: "translate(-50%, -50%)" });
  expect(blur).toBeUndefined();
});

test("from afar a landscape clip covers its box, cropped, with nothing behind it", () => {
  const { media, blur } = boxed(box, { aspect: wide }, 0);
  expect(pct(media.height)).toBeCloseTo(100, 2);
  expect(pct(media.width)).toBeCloseTo(100 * (wide / tall), 2);
  expect(blur).toBeUndefined();
});

test("all the way in a landscape clip shows whole across the box, over a blurred copy of itself", () => {
  const { media, blur } = boxed(box, { aspect: wide }, 1);
  expect(pct(media.width)).toBeCloseTo(100, 2);
  expect(pct(media.height)).toBeCloseTo(100 * (tall / wide), 2);
  // The copy covers the box with room to spare, so its blurred edges fall outside the box.
  expect(pct(blur!.width)).toBeGreaterThan(100 * (wide / tall));
  expect(String(blur!.filter)).toMatch(/blur\(/);
});

test("on the way in a landscape clip shrinks smoothly from covering its box to fitting across it", () => {
  const widths = [0, 0.25, 0.5, 0.75, 1].map((t) => pct(boxed(box, { aspect: wide }, t).media.width));
  for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeLessThan(widths[i - 1]);
});

test("a portrait clip is never letterboxed", () => {
  const { media, blur } = boxed(box, { aspect: 3 / 4 }, 1);
  expect(pct(media.width)).toBeGreaterThanOrEqual(100 - 1e-6);
  expect(pct(media.height)).toBeGreaterThanOrEqual(100 - 1e-6);
  expect(blur).toBeUndefined();
});

test("a landscape clip turned a quarter is portrait: it fills its box, sized before the turn", () => {
  const { media, blur } = boxed(box, { aspect: wide, turn: 90 }, 1);
  // Before turning it is as wide as the box is tall, and as tall as the box is wide.
  const b = box.width / box.height;
  expect(pct(media.width)).toBeCloseTo(100 / b, 2);
  expect(pct(media.height)).toBeCloseTo(100 * b, 2);
  expect(media.transform).toBe("translate(-50%, -50%) rotate(90deg)");
  expect(blur).toBeUndefined();
});

test("a portrait clip turned a quarter is landscape, so it is letterboxed all the way in", () => {
  expect(boxed(box, { aspect: tall, turn: 270 }, 1).blur).toBeDefined();
});

test("a clip turned upside down is only turned", () => {
  expect(boxed(box, { aspect: tall, turn: 180 }, 1).media.transform).toBe("translate(-50%, -50%) rotate(180deg)");
});
