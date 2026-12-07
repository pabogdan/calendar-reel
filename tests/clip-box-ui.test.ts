import { expect, test } from "vitest";
import { boxed } from "../src/reel/SquareMedia";

const box = { left: 0.25, top: 0.075, width: 0.5, height: 0.9 };

test("a clip's box sits where clipBox says inside its square, and clips what is outside it", () => {
  expect(boxed(box).frame).toMatchObject({ position: "absolute", left: "25%", top: "7.5%", width: "50%", height: "90%", overflow: "hidden" });
});

test("the box is laid out on a stage twenty times the square's size, scaled down, so its edges are not rounded to whole pixels", () => {
  // The camera blows a 100 px square up about twenty times: a box edge rounded to a whole pixel would leave a visible sliver.
  expect(boxed(box).stage).toMatchObject({ position: "absolute", left: 0, top: 0, width: "2000%", height: "2000%", transform: "scale(0.05)", transformOrigin: "0 0" });
});

test("an unturned clip covers its box", () => {
  expect(boxed(box).media).toMatchObject({ width: "100%", height: "100%", objectFit: "cover" });
});

test("a quarter-turned clip is sized with its box's sides swapped, so it covers the box once turned", () => {
  const { frame, media } = boxed(box, 90);
  expect(frame).toMatchObject({ containerType: "size" });
  expect(media).toMatchObject({ width: "100cqh", height: "100cqw", objectFit: "cover", transform: "translate(-50%, -50%) rotate(90deg)" });
});

test("a clip turned upside down covers its box, turned", () => {
  expect(boxed(box, 180).media).toMatchObject({ width: "100%", height: "100%", transform: "rotate(180deg)" });
});
