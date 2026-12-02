# Footage Bed and Flowing Fly-over Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** During the fly-over, show the year's footage as a dim grey bed under a see-through calendar, keep the camera moving without stops, and show event names beside the calendar while their week approaches.

**Architecture:** Pure layout lives in `src/shared/` and is unit-tested: the storyboard decides caption timing and side, `camera.ts` gains a projection of a week to screen space, and a new `bed.ts` lays out the bed's tiles. The Remotion layer (`src/reel/`) only draws what those functions return. The grid gets an optional empty-square colour, so the picker is unchanged.

**Tech Stack:** TypeScript, React, Remotion 4 (CSS 3D transforms in headless Chrome), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-footage-bed-design.md`. The throwaway spike on branch `spike/drum` (commit `c84f2e2`) shows a working version of every part; read it for reference, do not merge or copy it wholesale.

## Global Constraints

- Run tests from PowerShell in `G:\calendar-reel` (`npx vitest run`). Under Git Bash every suite fails with "Vitest failed to find the current suite", which is an environment problem, not a code one.
- No personal data in code, tests, docs or commit messages: invented events only (`tests/helpers.ts`). See the `reel-privacy` skill.
- Output stays 1080x1920, 30 fps. Times are given in seconds in the spec and converted with the reel's fps.
- One cell plus gap (`PITCH`) is 112 grid px; columns are Monday (0) to Sunday (6).
- The picker's grid must look exactly as before: opaque empty squares.

## Review Focus

- **A workspace with no footage at all** (a new user, or the demo before ingest): the bed draws nothing and nothing throws. Test in Task 3.
- **Footage on only a few days of the year:** every tile still shows something, the nearest footage there is. Test in Task 3.
- **A featured event in the first weeks of January:** its name would only flash for a moment, so it is dropped rather than shown for a few frames. Test in Task 1.
- **Two featured events a week apart on the same weekday side:** they must not print over each other; the second takes the other side. Test in Task 1.
- **The picker after this change:** empty squares stay opaque. Test in Task 4.

---

### Task 1: The fly-over never stops; captions carry their week, timing and side

**Files:**
- Modify: `src/shared/storyboard.ts`
- Test: `tests/storyboard.test.ts` (replace the test "each featured event gets a 24-frame hold and a caption"; keep the others)

**Interfaces:**
- Produces: `export type Caption = { start: number; frames: number; text: string; row: number; side: "left" | "right" }`. `start` is an absolute frame and `row` is the week of the event's square. Task 4 draws captions from this.
- Produces: flyover `Shot.keys` are exactly two keys, `{frame: 0, camera: flyStart}` and `{frame: frames, camera: {...flyStart, row: rows - 0.5}}`.

- [ ] **Step 1: Write the failing tests** in `tests/storyboard.test.ts`, using the existing `board(n)` helper (events on the 15th of each month; flyover starts at frame 135 and lasts 780 frames, from row 3.5 to 52.5)

```ts
test("the camera never stops: the flyover is one constant move", () => {
  const fly = board(3).shots[2];
  expect(fly.keys).toHaveLength(2);
  expect(fly.keys[1]).toMatchObject({ frame: fly.frames, camera: { row: 52.5 } });
});

test("a name comes up 3.7 s before its week passes and is gone 0.4 s before", () => {
  // 15 March 2026 is a Sunday in row 10: the camera passes row 10.5 at 135 + round(780 * 7 / 49) = 246
  const c = board(3).captions.find((c) => c.text === "E2")!;
  expect(c).toMatchObject({ start: 246 - 111, row: 10 });
  expect(c.start + c.frames).toBe(246 - 12);
});

test("a name in the first weeks is dropped rather than flashed", () => {
  // E0 (15 January) is passed at the very start; E1 (15 February, row 6) still gets 36 frames
  const caps = board(3).captions;
  expect(caps.map((c) => c.text)).toEqual(["E1", "E2"]);
  expect(caps[0]).toMatchObject({ start: 135, frames: 36 });
});

test("names sit on their weekday's side, and a name on screen with the previous one takes the other side", () => {
  // E1 and E2 are both Sundays (right) and overlap in time, so E2 moves left
  expect(board(3).captions.map((c) => c.side)).toEqual(["right", "left"]);
});
```

Add one more test for the weekday rule without overlap: build a `Resolved` by hand (like `board`) with featured events on Monday 2 March 2026 (col 0), Thursday 4 June 2026 (col 3) and Saturday 5 September 2026 (col 5), far enough apart not to overlap. Expect sides `["left", "right", "right"]`: the Thursday is caption index 1, and a Thursday takes left when its index in the caption list is even, right when odd.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/storyboard.test.ts`
Expected: the five new tests FAIL (keys longer than 2, captions lack `row`/`side`, timing differs).

- [ ] **Step 3: Implement in `src/shared/storyboard.ts`**

Remove `hold` from `SECONDS` and the hold logic from `flyoverKeys`. The flyover becomes the two keys above, and the function can shrink to the caption pass. Add `captionLead: 3.7`, `captionClear: 0.4`, `captionMin: 1` to `SECONDS`. For each featured event (first one per row, as now), with `at = max(FLY_START_ROW, row + 0.5)` and `pass = shotStart + round(frames * (at - FLY_START_ROW) / (rows - 0.5 - FLY_START_ROW))`:
- `start = max(shotStart, pass - f(captionLead))`, `end = pass - f(captionClear)`; keep the caption only if `end - start >= f(captionMin)`.
- side: col 0–2 `left`, col 4–6 `right`, col 3 `left` when its index among kept captions is even. Then, if this caption starts before the previous one ends and has the same side, flip it.

`captions: false` still yields `[]`.

- [ ] **Step 4: Run the whole suite**

Run: `npx vitest run`
Expected: all tests PASS. The old 24-frame-hold test is gone; "thirty featured events still fit in the length" and the beat-snapping tests still pass unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/shared/storyboard.ts tests/storyboard.test.ts
git commit -m "feat: the fly-over never stops; names come up ahead of their week, on their weekday's side"
```

### Task 2: Project a week to screen space

**Files:**
- Modify: `src/shared/camera.ts`
- Test: `tests/camera.test.ts`

**Interfaces:**
- Produces: `export function projectRow(cam: Camera, view: { width: number; height: number }, rows: number, row: number): { y: number; left: number; right: number }`. This is the screen y of the week's square centres, and the screen x of the calendar's left and right outer edges at that week, for the flipped (tilted) layout. Task 4 uses it to place captions.

- [ ] **Step 1: Write the failing tests**

```ts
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
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/camera.test.ts`
Expected: FAIL, "projectRow is not a function" (or an import error).

- [ ] **Step 3: Implement `projectRow` in `src/shared/camera.ts`**

It must agree exactly with `cameraTransform(cam, view, rows, true)`. Share its scale, `x`, `y` and `cy` computations by extracting a small helper instead of copying them. For a grid point `(px, py)` (week centre `py = (rows - 1 - row) * PITCH + BASE.cellPx / 2`; edges `px = 0` and `px = 7 * PITCH - BASE.gapPx`):

```
X = scale * (px - x);  Y = scale * (py - y);  a = tilt in radians
yr = Y * cos(a);  zr = Y * sin(a);  w = 1 - zr / PERSPECTIVE
screen = (view.width / 2 + X / w,  cy + yr / w)
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/camera.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/camera.ts tests/camera.test.ts
git commit -m "feat: project a week of the tilted calendar to screen space"
```

### Task 3: Lay out the footage bed

**Files:**
- Create: `src/shared/bed.ts`
- Test: `tests/bed.test.ts`

**Interfaces:**
- Produces: `export const BED = { radius: 2000, depth: 300, arcDeg: 42, tile: 280, ahead: 9000, behind: 1300 } as const` (grid px and degrees, from the spec).
- Produces: `export function weekFootage(media: Record<string, { day: string }>, cells: GridCell[]): string[][]`. Index is the week row (0 to rows−1); each entry holds up to 12 media ids nearest in date to that week (distance in rows; ties keep media order). It is computed once per render.
- Produces: `export type BedTile = { key: string /* `${k}:${a}`: tile row, then position round the curve */; media: string; left: number; top: number; transform: string; opacity: number }`.
- Produces: `export function bedTiles(camRow: number, rows: number, table: string[][], gridWidth: number): BedTile[]`. These are the tiles to draw at this camera position, in grid px of the flipped layout, with opacity already applied. Tiles with opacity 0 are left out.

- [ ] **Step 1: Write the failing tests** in `tests/bed.test.ts`, building `cells` with `buildCells` and `media` as `{ id: { day } }` records

```ts
test("with no footage there is no bed", () => {
  expect(bedTiles(20, 53, weekFootage({}, cells), 772)).toEqual([]);
});

test("a tile shows footage from around its own week", () => {
  const table = weekFootage({ a: { day: "2026-03-04" }, b: { day: "2026-09-02" } }, cells);
  expect(table[9][0]).toBe("a");    // the week of 2 March
  expect(table[35][0]).toBe("b");   // the week of 31 August
});

test("with footage on a single day, every tile still shows it", () => {
  const tiles = bedTiles(20, 53, weekFootage({ only: { day: "2026-06-10" } }, cells), 772);
  expect(tiles.length).toBeGreaterThan(50);
  expect(new Set(tiles.map((t) => t.media))).toEqual(new Set(["only"]));
});

test("the bed is at full strength under the camera, about half far ahead, and gone at the end of its reach", () => {
  const tiles = bedTiles(20, 53, table, 772);
  const yFocus = (53 - 20) * 112;
  const at = (d: number) => tiles.filter((t) => t.key.endsWith(":0")).sort((p, q) => Math.abs(yFocus - p.top - d) - Math.abs(yFocus - q.top - d))[0];
  expect(at(0).opacity).toBeCloseTo(1, 1);
  expect(at(0.8 * BED.ahead).opacity).toBeGreaterThan(0.4);
  expect(at(0.8 * BED.ahead).opacity).toBeLessThan(0.6);
  expect(Math.min(...tiles.map((t) => t.top))).toBeGreaterThan(yFocus - BED.ahead - BED.tile);
});

test("tiles fade towards both rims, and the bed curves around an axis under the calendar", () => {
  const k = Math.round((53 - 20) * 112 / BED.tile);           // the tile row at the focus
  const row = bedTiles(20, 53, table, 772).filter((t) => t.key.startsWith(`${k}:`));
  const op = (a: number) => row.find((t) => t.key === `${k}:${a}`)?.opacity ?? 0;
  expect(op(0)).toBeGreaterThan(op(3));
  expect(op(3)).toBeGreaterThan(op(4));
  expect(op(-3)).toBeCloseTo(op(3), 6);
  expect(row.find((t) => t.key === `${k}:0`)!.transform).toContain(`translateZ(${BED.radius - BED.depth}px)`);
});
```

(`table` is a `weekFootage` built from a handful of invented days. With the spec's values, `around` is 5, so `a` runs from −5 to 5.)

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/bed.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/shared/bed.ts`**

`weekFootage`: map each media's `day` to its cell's row (skip days not in `cells`). For each week row, sort by row distance and keep 12.

`bedTiles`, with `yFocus = (rows - camRow) * PITCH`, `step = (tile / radius)` in degrees, `around = floor(arcDeg / step)`. Lay out rows of tiles `k` from `floor((yFocus - ahead) / tile)` to `ceil((yFocus + behind) / tile)`, with `top = k * tile`. The week beside tile row `k` is `rows - (top + tile / 2) / PITCH`, clamped into `0..rows-1` and rounded. For each `a` in `-around..around`:
- `media = list[((a + around) * 5 + mod(k, 9) * 3) % list.length]`, so neighbours differ.
- `left = gridWidth / 2 - tile / 2`.
- `transform = translateZ(${radius - depth}px) rotateY(${180 + a * step}deg) translateZ(${radius}px) rotateY(180deg)`. Tiles face the camera; never rely on `backface-visibility: hidden`, which culled every tile in the spike.
- `dist = max(0, yFocus - top) / ahead`, `far = (1 - 0.5 * smooth(0, 0.8, dist)) * (1 - smooth(0.8, 1, dist))`, `rim = 1 - smooth(0.3, 0.95, |a| / around)`, `opacity = far * rim`, where `smooth` is the usual smoothstep.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/bed.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/bed.ts tests/bed.test.ts
git commit -m "feat: lay out a bed of the year's footage under the calendar"
```

### Task 4: Draw it: bed, see-through squares, names beside the calendar

**Files:**
- Create: `src/reel/FootageBed.tsx`
- Modify: `src/ui/Grid.tsx` (optional `emptyColour` prop), `src/reel/Reel.tsx`, `src/reel/Overlays.tsx` (`Caption`), `.claude/skills/reel-style/SKILL.md`
- Test: `tests/grid-ui.test.tsx`

**Interfaces:**
- Consumes: `Caption` (Task 1), `projectRow` (Task 2), `weekFootage`, `bedTiles`, `BED` (Task 3).
- Produces: `GridProps.emptyColour?: string`, defaulting to `GRID_COLOURS.empty`.

- [ ] **Step 1: Write the failing tests** in `tests/grid-ui.test.tsx`

```ts
test("empty squares are opaque by default, as the picker shows them", () => {
  const html = renderToStaticMarkup(<Grid cells={cells} cellPx={10} gapPx={2} renderSquare={() => null} />);
  expect(html).toContain(`background:${GRID_COLOURS.empty}`);
});

test("the reel can make empty squares see-through", () => {
  const html = renderToStaticMarkup(<Grid cells={cells} cellPx={10} gapPx={2} renderSquare={() => null} emptyColour="rgba(44, 44, 42, 0.45)" />);
  expect(html).toContain("rgba(44, 44, 42, 0.45)");
  expect(html).not.toContain(`background:${GRID_COLOURS.empty}`);
});
```

(Check how `renderToStaticMarkup` serialises the style, and adjust the `background:` string to match.)

- [ ] **Step 2: Run them and see the second fail**

Run: `npx vitest run tests/grid-ui.test.tsx`
Expected: "the reel can make empty squares see-through" FAILS.

- [ ] **Step 3: Implement**

- `Grid.tsx`: use the `emptyColour` prop in place of `GRID_COLOURS.empty` for squares with no colour and no trip.
- `FootageBed.tsx`: `FootageBed({ tiles, media }: { tiles: BedTile[]; media: Record<string, ReelMedia> })` draws one absolutely positioned Remotion `<Img src={media[t.media].thumb}>` per tile, sized `BED.tile + 1` square, `objectFit: "cover"`, with the tile's `transform` and `opacity`, `filter: "grayscale(0.85) brightness(0.4)"`, inside a `transformStyle: "preserve-3d"` wrapper.
- `Reel.tsx`: compute `weekFootage(data.media, data.cells)` once (`useMemo`). Give the camera container `transformStyle: "preserve-3d"`. During `pullback`, `flyover` and `fade`, render `<FootageBed>` as the first child of the camera container, before `<Grid>`. Pass `emptyColour="rgba(44, 44, 42, 0.45)"` to the grid.
- `Overlays.tsx` `Caption`: takes `{ captions, frame, place }`, where `place(row) => projectRow(cameraAt(sb, frame), view, sb.rows, row)`. Each caption on screen is drawn with `top: y`, `transform: translateY(-50%)`, `left: 48` or `right: 48` by its `side`, text aligned to that side, `maxWidth: 55%` of the width, font size 46. Opacity fades in over 0.9 s and out over 0.7 s, converted with `useVideoConfig().fps`. Every caption whose window contains the frame is drawn, not just the first.
- `reel-style` SKILL.md: replace the row about captions or fly-over holds. Add one row: "Footage bed: strength, reach, curve → `BED` in `src/shared/bed.ts`; see-through empty squares → `emptyColour` in `src/reel/Reel.tsx`". Mention the caption timings in `SECONDS` in `src/shared/storyboard.ts`.

- [ ] **Step 4: Run the suite and type-check**

Run: `npx vitest run; npx tsc -p .`
Expected: all tests PASS, no type errors.

- [ ] **Step 5: Check it on screen**

Run: `npm run demo`, then extract frames at 5 s, 15 s and 25 s with `ffmpeg -ss <t> -i <demo mp4> -frames:v 1 <png>` and look at them.
Expected: the demo renders at 1080x1920, 30 fps, 35 s. Grey footage shows through empty squares and beside the grid from the pull-back on, fades out towards the horizon with no visible edge, and names appear at the screen edges level with their week. If the owner's workspace is available, render it too and look at the same moments. Do not commit any frame or render.

- [ ] **Step 6: Commit**

```bash
git add src/ui/Grid.tsx src/reel/FootageBed.tsx src/reel/Reel.tsx src/reel/Overlays.tsx .claude/skills/reel-style/SKILL.md tests/grid-ui.test.tsx
git commit -m "feat: footage bed under a see-through calendar; names ride beside their week"
```
