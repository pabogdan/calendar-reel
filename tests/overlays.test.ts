import { expect, test } from "vitest";
import { CAPTION_EDGE, CAPTION_MAX_WIDTH } from "../src/reel/Overlays";

test("a name on the left and a name on the right can never overlap, however long and however level", () => {
  const width = 1080;
  const leftEnds = CAPTION_EDGE + CAPTION_MAX_WIDTH * width;
  const rightStarts = width - CAPTION_EDGE - CAPTION_MAX_WIDTH * width;
  expect(leftEnds).toBeLessThan(rightStarts);
});
