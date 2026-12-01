import { expect, test } from "vitest";
import { buildCells } from "../src/shared/cells";
import { outlineSegments } from "../src/shared/outline";
import type { Trip } from "../src/shared/schema";
import { config } from "./helpers";

const sides = (trips: Trip[]) =>
  outlineSegments(buildCells(2026, { events: [], warnings: [] }, trips, config(), "2026-12-01"))
    .map((o) => ({ kind: o.kind, n: o.d.split("M").length - 1 }));

test("three days inside one week (Mon to Wed) have 8 outside sides", () => {
  expect(sides([{ from: "2026-03-02", to: "2026-03-04", kind: "work" }])).toEqual([{ kind: "work", n: 8 }]);
});

test("a single day is a closed square", () => {
  expect(sides([{ from: "2026-06-01", to: "2026-06-01", kind: "other" }])).toEqual([{ kind: "other", n: 4 }]);
});

test("a trip over a weekend into the next week is outlined as one shape", () => {
  // Sat 7 and Sun 8 March, then Mon 9 March in the next row
  expect(sides([{ from: "2026-03-07", to: "2026-03-09", kind: "fun" }])).toEqual([{ kind: "fun", n: 10 }]);
});

test("two trips side by side each draw the side between them", () => {
  expect(sides([
    { from: "2026-03-02", to: "2026-03-03", kind: "work" },
    { from: "2026-03-04", to: "2026-03-04", kind: "fun" },
  ])).toEqual([{ kind: "work", n: 6 }, { kind: "fun", n: 4 }]);
});
