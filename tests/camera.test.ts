import { expect, test } from "vitest";
import { cameraAt, cameraTransform, CLOSING, closingCamera, closingTextBox, projectRow, stripBox, visibleRows } from "../src/shared/camera";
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
