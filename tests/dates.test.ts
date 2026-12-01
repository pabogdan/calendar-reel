import { expect, test } from "vitest";
import { addDays, eachDay, localDate, nightDate } from "../src/shared/dates";

test("localDate reads the date in the timestamp's own offset", () => {
  expect(localDate("2026-03-14T23:30:00+01:00")).toBe("2026-03-14");
  expect(localDate("2026-03-14T23:30:00.000-05:00")).toBe("2026-03-14");
});

test("footage before the night ends belongs to the previous day", () => {
  expect(nightDate("2026-03-14T00:30:00+01:00", 6)).toBe("2026-03-13");
  expect(nightDate("2026-03-14T05:59:00+01:00", 6)).toBe("2026-03-13");
  expect(nightDate("2026-03-14T06:00:00+01:00", 6)).toBe("2026-03-14");
});

test("the night of New Year's Eve stays in the old year", () => {
  expect(nightDate("2026-01-01T02:00:00+01:00", 6)).toBe("2025-12-31");
});

test("day arithmetic crosses months, years and leap days", () => {
  expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  expect(eachDay("2026-07-02", "2026-07-05")).toEqual(["2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05"]);
  expect(eachDay("2026-07-02", "2026-07-02")).toHaveLength(1);
});
