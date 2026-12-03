import { expect, test } from "vitest";
import { countryCodes, flagEmoji, tripFlags } from "../src/shared/flags";
import { buildCells } from "../src/shared/cells";
import { config } from "./helpers";

test("a trip's label names its countries, in English, joined by commas and 'and'", () => {
  expect(countryCodes("Norway")).toEqual(["NO"]);
  expect(countryCodes("Chile, Peru and the Bahamas")).toEqual(["CL", "PE", "BS"]);
  expect(countryCodes("New Zealand")).toEqual(["NZ"]);
  expect(countryCodes("Germany & Austria")).toEqual(["DE", "AT"]);
});

test("common short names are understood, and the same country is not repeated", () => {
  expect(countryCodes("USA")).toEqual(["US"]);
  expect(countryCodes("UK")).toEqual(["GB"]);
  expect(countryCodes("England and Scotland")).toEqual(["GB"]);
  expect(countryCodes("the Netherlands")).toEqual(["NL"]);
});

test("a label that is not a country gives no flag", () => {
  expect(countryCodes("Abroad")).toEqual([]);
  expect(countryCodes("Lisbon, Portugal")).toEqual(["PT"]);
  expect(countryCodes(undefined)).toEqual([]);
});

test("a flag is the two regional indicator letters of its code", () => {
  expect(flagEmoji("RO")).toBe("\u{1F1F7}\u{1F1F4}");
});

test("each trip's flags sit on its first day in the grid", () => {
  const trips = [
    { from: "2026-04-08", to: "2026-04-10", label: "USA", kind: "work" as const },
    { from: "2026-09-14", to: "2026-09-18", label: "Abroad", kind: "fun" as const },
  ];
  const cells = buildCells(2026, { events: [], warnings: [] }, trips, config(), "2026-12-01");
  expect(tripFlags(cells)).toEqual([{ date: "2026-04-08", row: cells.find((c) => c.date === "2026-04-08")!.row, col: 2, flags: ["US"] }]);
});
