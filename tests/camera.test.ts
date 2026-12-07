import { expect, test } from "vitest";
import { cameraAt, cameraTransform, clipBox, clipFill, CLOSING, closingCamera, closingTextBox, projectRow, stripBox, visibleRows } from "../src/shared/camera";
import { FLY_ROWS, OPEN_ROWS } from "../src/shared/storyboard";
import type { Storyboard } from "../src/shared/storyboard";

const cam = (row: number, tilt: number, rowsVisible = 9) => ({ row, col: 3.5, rowsVisible, tilt });

const sb: Storyboard = {
  fps: 30,
  totalFrames: 300,
  rows: 53,
  captions: [],
  shots: [
    { type: "flyover", start: 0, frames: 150, keys: [{ frame: 0, camera: cam(0.5, 65) }, { frame: 150, camera: cam(52.5, 65) }] },
    { type: "fade", start: 150, frames: 30, keys: [{ frame: 0, camera: cam(52.5, 65) }, { frame: 30, camera: cam(52.5, 65) }] },
    { type: "strip", start: 180, frames: 120, keys: [{ frame: 0, camera: cam(26.5, 0, 54) }, { frame: 120, camera: cam(26.5, 0, 54) }] },
  ],
};

test("the camera moves between keys and reports its shot", () => {
  expect(cameraAt(sb, 0)).toMatchObject({ row: 0.5, shot: "flyover" });
  expect(cameraAt(sb, 75).row).toBeCloseTo(26.5, 5);           // flyover segments are linear
  expect(cameraAt(sb, 200)).toMatchObject({ row: 26.5, tilt: 0, shot: "strip" });
  expect(cameraAt(sb, 999).shot).toBe("strip");                 // past the end holds the last frame
});

test("the fade is fully black at the end of the fade shot and clear 10 frames into the strip", () => {
  expect(cameraAt(sb, 150).fade).toBe(0);
  expect(cameraAt(sb, 179).fade).toBeGreaterThan(0.95);
  expect(cameraAt(sb, 180).fade).toBe(1);
  expect(cameraAt(sb, 190).fade).toBe(0);
});

test("a reel without an opening fades in from black", () => {
  expect(cameraAt(sb, 0).fade).toBe(1);
  expect(cameraAt(sb, 15).fade).toBe(0);
});

test("the transform tilts by the camera's angle and puts the vanishing point at the focus", () => {
  const t = cameraTransform(cam(10, 65), { width: 1080, height: 1920 }, 53, true);
  expect(t).toContain("rotateX(65deg)");
  expect(t.indexOf("perspective(")).toBeGreaterThan(t.indexOf("translate("));
  expect(cameraTransform(cam(10, 0), { width: 1080, height: 1920 }, 53, false)).toContain("rotateX(0deg)");
});

test("a camera on a cell's centre points at the middle of the square, not of its pitch", () => {
  // row 10: the square spans 1120..1220, centre 1170; col 3: 336..436, centre 386
  expect(cameraTransform(cam(10.5, 0), { width: 1080, height: 1920 }, 53, false)).toContain("translate(-386px, -1170px)");
  // flipped, row 10 of 53 sits at (53 - 1 - 10) * 112 = 4704, centre 4754
  expect(cameraTransform(cam(10.5, 65), { width: 1080, height: 1920 }, 53, true)).toContain("translate(-386px, -4754px)");
});

test("visible rows reach the bottom of the screen behind the focus when tilted, and far ahead", () => {
  const [from, to] = visibleRows(cam(20, 65), 53);
  expect(from).toBe(14);
  expect(to).toBeGreaterThan(30);
  expect(visibleRows(cam(26.5, 0, 54), 53)).toEqual([0, 52]);
});

test("the closing strip runs the whole height of the frame, less a margin, centred on the line two thirds across", () => {
  const box = stripBox(closingCamera(53, view), view, 53);
  expect(box.top).toBeCloseTo(CLOSING.margin, 6);
  expect(box.bottom).toBeCloseTo(1920 - CLOSING.margin, 6);
  expect((box.left + box.right) / 2).toBeCloseTo(720, 6);
  expect(visibleRows(closingCamera(53, view), 53)).toEqual([0, 52]);
});

test("the closing counts are centred on the line one third across, clear of the strip's month labels", () => {
  const strip = stripBox(closingCamera(53, view), view, 53);
  const text = closingTextBox(view, strip.left);
  expect(text.left + text.width / 2).toBeCloseTo(360, 6);
  expect(text.left + text.width).toBeLessThanOrEqual(strip.left - CLOSING.labelRoom);
  expect(text.left).toBeGreaterThanOrEqual(0);
  expect(text.width).toBeGreaterThan(300);   // room for "12 festival days" at the counts' size
});

const view = { width: 1080, height: 1920 };

test("the week under the focus projects to the vanishing point's height, centred", () => {
  const p = projectRow(cam(10.5, 65), view, 53, 10);
  expect(p.y).toBeCloseTo(1920 * 0.62, 3);
  expect(p.left + p.right).toBeCloseTo(1080, 3);
});

test("weeks ahead sit higher on screen and look narrower", () => {
  const near = projectRow(cam(10.5, 65), view, 53, 10);
  const far = projectRow(cam(10.5, 65), view, 53, 16);
  expect(far.y).toBeLessThan(near.y);
  expect(far.right - far.left).toBeLessThan(near.right - near.left);
});

test("seen from straight above, the calendar's width is its grid width times the camera's scale", () => {
  const p = projectRow(cam(10.5, 0), view, 53, 10);
  const scale = (1920 - 250 - 350) / (9 * 112);
  expect(p.right - p.left).toBeCloseTo((7 * 112 - 12) * scale, 3);
});

const reel = { width: 1080, height: 1920 };
// A one-week calendar whose clip is in the third square; the camera looks at that square's centre, or `off` columns aside.
const cell = { row: 0, col: 2 };
const into = (rowsVisible: number, off = 0, tilt = 0) => ({ row: 0.5, col: 2.5 + off, rowsVisible, tilt });
/** The clip's box and its square on screen, in px, from the camera's own projection of the calendar (flat cameras only). */
function onScreen(cam: ReturnType<typeof into>) {
  const box = clipBox(cam, reel, 1, cell);
  const grid = stripBox(cam, reel, 1);
  const px = (grid.bottom - grid.top) / 100;
  const sq = { left: grid.left + 2 * 112 * px, top: grid.top };
  return {
    box: { left: sq.left + box.left * 100 * px, right: sq.left + (box.left + box.width) * 100 * px, top: sq.top + box.top * 100 * px, bottom: sq.top + (box.top + box.height) * 100 * px },
    square: { ...sq, right: sq.left + 100 * px, bottom: sq.top + 100 * px },
  };
}

test("all the way in on its square, a clip's box is the screen and a few px past its edges, so a 9:16 clip shows whole", () => {
  const { box } = onScreen(into(OPEN_ROWS));
  // Past the edges by a hair, so the square's colour cannot bleed into the frame's outermost pixels.
  for (const [edge, at, outward] of [[box.top, 0, -1], [box.bottom, reel.height, 1], [box.left, 0, -1], [box.right, reel.width, 1]] as const) {
    expect((edge - at) * outward).toBeGreaterThan(2);
    expect((edge - at) * outward).toBeLessThan(10);
  }
});

test("from afar a clip fills its whole square, and its box grows into the screen's shape as the camera comes in", () => {
  expect(clipBox(into(FLY_ROWS), reel, 1, cell)).toEqual({ left: 0, top: 0, width: 1, height: 1 });
  expect(clipBox(into(FLY_ROWS, 0, 55), reel, 1, cell)).toEqual({ left: 0, top: 0, width: 1, height: 1 });
  const widths = [1.1, 0.9, 0.7, OPEN_ROWS].map((r) => clipBox(into(r), reel, 1, cell).width);
  expect(widths[0]).toBe(1);
  expect(widths[1]).toBeLessThan(1);
  expect(widths[2]).toBeLessThan(widths[1]);
  expect(widths[3]).toBeLessThan(widths[2]);
});

test("how far a clip has grown into the screen: nothing from afar, all of it all the way in, more the closer", () => {
  expect(clipFill(into(FLY_ROWS))).toBe(0);
  expect(clipFill(into(1.1))).toBe(0);
  expect(clipFill(into(OPEN_ROWS))).toBe(1);
  expect(clipFill(into(0.8))).toBeGreaterThan(0);
  expect(clipFill(into(0.65))).toBeGreaterThan(clipFill(into(0.8)));
});

test("on the way in, a clip covers every part of its square on screen, so the square's colour never shows round it", () => {
  for (const r of [1, 0.8, 0.65, OPEN_ROWS]) {
    for (const off of [0, 0.3, -0.45]) {
      const { box, square } = onScreen(into(r, off));
      expect(box.left).toBeLessThanOrEqual(Math.max(0, square.left) + 1e-6);
      expect(box.right).toBeGreaterThanOrEqual(Math.min(reel.width, square.right) - 1e-6);
      expect(box.top).toBeLessThanOrEqual(Math.max(0, square.top) + 1e-6);
      expect(box.bottom).toBeGreaterThanOrEqual(Math.min(reel.height, square.bottom) - 1e-6);
    }
  }
});

test("a tilted camera on the way in still leaves the clip covering what is on screen of its square", () => {
  // Tilted, the screen's top edge looks further along the calendar: the box must reach at least as far as when flat.
  const flat = clipBox(into(0.8), reel, 1, cell);
  const tilted = clipBox(into(0.8, 0, 12), reel, 1, cell);
  expect(tilted.top).toBeLessThanOrEqual(flat.top + 1e-6);
  expect(tilted.left).toBeLessThanOrEqual(flat.left + 1e-6);
  expect(tilted.left + tilted.width).toBeGreaterThanOrEqual(flat.left + flat.width - 1e-6);
});
