# Footage bed and a flowing fly-over: design

Date: 2026-12-02. Status: draft for approval. Builds on `2026-12-01-calendar-reel-design.md`.

## Intent

The first render from real footage looked empty: during the fly-over most of the screen is near-black, and the camera stopping at every featured event felt slow. The owner wants the year's footage to be felt everywhere during the fly-over, not only inside event squares, and the flight to keep moving while event names come and go.

A throwaway spike (branch `spike/drum`, not merged) tried three shapes and settled the look with the owner through several renders. This design records what was decided; the spike code is a reference, not the implementation.

## Goals

- **A footage bed under the calendar.** A wide, shallow curved surface lying just under the calendar, tiled with the year's footage, grey and dim. It is seen *through* the calendar and beside it, so the fly-over is never an empty black field.
- **See-through empty squares.** Squares with nothing on them let the bed show through; event squares, trip tints and outlines stay on top.
- **A camera that never stops.** The fly-over runs at a constant speed from start to end; featured events no longer get a hold.
- **Names that come and go beside the calendar.** Each featured event's name fades in while its week is still well ahead, rides along level with that week on one side of the screen, and fades out just before the week reaches the camera.

## Non-goals

- The sky above the horizon stays plain background. (A tunnel arching over the calendar filled it, but the owner chose the bed under the calendar.)
- No change to the opening, the pull-back's path, the fade or the closing strip.
- No new picker controls for the bed in this round. It uses all ingested footage automatically.
- The closing counts stay as they are (days abroad counts every calendar day inside a trip, work trips included).

## Anti-goals

- A hard edge where the bed stops, or rows of footage popping in at the far end.
- The bed competing with event squares: it must stay clearly dimmer and colourless next to them.
- Names cut off at the screen edge, or two names printed over each other.

## Approaches considered

1. **A drum under the calendar** (a cylinder lying across the flight path). Even once it rendered correctly, the opaque calendar hid almost all of it; only slivers showed between squares. Rejected.
2. **A tunnel arching over the calendar.** Filled the black sky and sides, but read as a tunnel and fought the calendar for attention. Rejected.
3. **A shallow half-pipe under a see-through calendar** (chosen). Footage shows through the calendar itself and rises gently beside it. With a large radius it reads as a bed, not a tunnel.

## Decided design

**Bed geometry.** A segment of a cylinder whose axis runs along the flight, centred under the calendar's middle column. Spike values the owner approved: radius 2000 grid px (a cell plus gap is 112), lowest point 300 grid px under the calendar, 42° either side of the bottom, tiles 280 grid px square. Sides rise slightly past the calendar's level, which fills the dark wedges beside it.

**Extent and fading.** The bed is fixed in the year's space, so it streams past as the camera flies. It is visible from the start of the pull-back and stays through the fade. It reaches about 9000 grid px ahead of the camera's focus (well past the furthest week in view, and past the end of the year) and far enough behind to reach the bottom of the screen. Opacity is 1 near the camera, falls gently to about 0.5 with distance, and reaches 0 only over the last fifth of its reach. It also fades towards both rims. Fading uses opacity (blending into the background), not brightness.

**What each tile shows.** A tile shows footage from around its own week: the ingested items nearest in date to the week beside it, varied across the row so neighbours differ. Beyond the year's ends or in weeks without footage it uses the nearest footage there is. Tiles are stills (`thumb`), greyscale about 85% and brightness about 0.4.

**See-through squares.** Empty squares in the reel use the empty colour at about 45% opacity. The picker keeps opaque squares. Event squares are unchanged.

**Fly-over timing.** No holds: the camera moves at a constant rate from the start row to the end. A featured event's name starts about 110 frames (3.7 s at 30 fps) before its week passes the focus and is gone about 12 frames before. It fades in over about 28 frames and out over about 22. Names whose window would be shorter than about 1 s (the first weeks) are dropped, as in the spike.

**Name placement.** The name sits at the left or right screen edge (48 px margin), vertically level with its week's projected position, and wraps towards the middle within 55% of the screen width. The side follows the square's weekday: Monday to Wednesday left, Friday to Sunday right, Thursday alternating. If a name is on screen at the same time as the previous one and would take the same side, it switches sides. Text style as before, at about 46 px.

## Left to the builder

- Where the projection of a week to screen space lives. The spike built a `DOMMatrix` from the camera's CSS transform, which works in the render browser, but a pure function next to `cameraTransform` would be unit-testable.
- Precomputing each week's tile footage once per render, instead of sorting all media per tile per frame as the spike does.
- Whether all tunables (radius, depth, arc, reach, fade points, caption lead) live in `reel.config.json` or as constants. Constants are enough for now; `reel-style` should mention the main ones.
- Render time and memory with a full year of footage (several hundred tiles of stills per frame in the spike rendered at normal speed).

## Lessons from the spike

- `backface-visibility: hidden` culled every tile, because they faced away from the camera. The drum then rendered as a single hairline. Tiles must face the camera, or leave back faces visible.
- The bed must sit in the same `preserve-3d` context as the grid (the camera container needs `transform-style: preserve-3d`).
- The existing storyboard test that expects a 24-frame hold per featured event must change to the new timing.
