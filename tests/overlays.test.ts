import { expect, test } from "vitest";
import { CAPTION_EDGE, CAPTION_MAX_WIDTH, captionOpacity } from "../src/reel/Overlays";

test("a name on the left and a name on the right can never overlap, however long and however level", () => {
  const width = 1080;
  const leftEnds = CAPTION_EDGE + CAPTION_MAX_WIDTH * width;
  const rightStarts = width - CAPTION_EDGE - CAPTION_MAX_WIDTH * width;
  expect(leftEnds).toBeLessThan(rightStarts);
});

test("a name on screen for only 30 to 42 frames still fades in and out, without breaking the render", () => {
  for (let frames = 30; frames <= 42; frames++) {
    const seen = Array.from({ length: frames + 1 }, (_, local) => captionOpacity(local, frames, 30));
    expect(seen[0]).toBe(0);
    expect(seen[frames]).toBe(0);
    expect(Math.max(...seen)).toBeGreaterThan(0.95);
  }
});
