/** A line around each trip, through the gaps between cells. Coordinates are in cell units: a cell spans [col, col+1] × [row, row+1]. */
import { addDays } from "./dates";
import type { GridCell } from "./cells";
import type { Trip } from "./schema";

export function outlineSegments(cells: GridCell[]): { kind: Trip["kind"]; d: string }[] {
  const byDate = new Map(cells.map((c) => [c.date, c]));
  const paths = new Map<string, { kind: Trip["kind"]; d: string }>();
  for (const c of cells) {
    if (!c.trip) continue;
    const same = (date: string) => byDate.get(date)?.trip?.key === c.trip!.key;
    const { row: y, col: x } = c;
    const sides = [
      [!same(addDays(c.date, -7)), `M${x} ${y}H${x + 1}`],
      [!same(addDays(c.date, 7)), `M${x} ${y + 1}H${x + 1}`],
      [x === 0 || !same(addDays(c.date, -1)), `M${x} ${y}V${y + 1}`],
      [x === 6 || !same(addDays(c.date, 1)), `M${x + 1} ${y}V${y + 1}`],
    ] as const;
    const path = paths.get(c.trip.key) ?? { kind: c.trip.kind, d: "" };
    for (const [draw, seg] of sides) if (draw) path.d += seg;
    paths.set(c.trip.key, path);
  }
  return [...paths.values()];
}
