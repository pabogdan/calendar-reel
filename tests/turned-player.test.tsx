import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Trimmer } from "../src/picker/Trimmer";
import { turnedFrame } from "../src/picker/turned";

test("a quarter-turned picture gets a frame of its turned shape, and fills it turned, with width and height swapped", () => {
  const { frame, media } = turnedFrame(90, 4 / 3, 420);
  expect(frame).toMatchObject({ aspectRatio: "0.75", maxHeight: 420, containerType: "size", overflow: "hidden", position: "relative" });
  expect(media).toMatchObject({ position: "absolute", left: "50%", top: "50%", width: "100cqh", height: "100cqw", maxHeight: "none",
    objectFit: "contain", transform: "translate(-50%, -50%) rotate(90deg)" });
});

test("upside down keeps the picture's own shape and just fills the frame", () => {
  const { frame, media } = turnedFrame(180, 4 / 3, 420);
  expect(frame.aspectRatio).toBe("1.3333");
  expect(media).toMatchObject({ width: "100%", height: "100%", transform: "rotate(180deg)" });
});

test("a turned clip plays from a button, since the video's own controls would be turned too", () => {
  const props = { src: "/v.mp4", duration: 10, value: [0, 10] as [number, number], onChange: () => {} };
  const plain = renderToStaticMarkup(createElement(Trimmer, props));
  expect(plain).toContain("controls");
  expect(plain).not.toContain("Play");
  const turned = renderToStaticMarkup(createElement(Trimmer, { ...props, turn: 270, aspect: 16 / 9 }));
  expect(turned).not.toContain("controls");
  expect(turned).toContain("Play");
  expect(turned).toContain("container-type:size");
  expect(turned).toContain("rotate(270deg)");
});
