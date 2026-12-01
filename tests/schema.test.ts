import { expect, test } from "vitest";
import { Config, ItemRef, parseEvents, Trip } from "../src/shared/schema";

test("an event drops fields the schema does not know, such as prices", () => {
  const [e] = parseEvents([{ date: "2026-03-14", name: "Test Band", kind: "concert", ticket_cost: 40 }]);
  expect(e).not.toHaveProperty("ticket_cost");
  expect(e.id).toBe("2026-03-14-test-band");
});

test("an event keeps an id it was given", () => {
  const [e] = parseEvents([{ id: "mine", date: "2026-03-14", name: "Test Band", kind: "concert" }]);
  expect(e.id).toBe("mine");
});

test("event ids are slugs without accents or punctuation", () => {
  const [e] = parseEvents([{ date: "2026-05-02", name: "Ëxample & Friends: Live!", kind: "concert" }]);
  expect(e.id).toBe("2026-05-02-example-friends-live");
});

test("config fills defaults", () => {
  const c = Config.parse({ media: ["x"], timezone: "Europe/Amsterdam", year: 2026 });
  expect(c.nightEndsAt).toBe(6);
  expect(c.maxSeconds).toBe(35);
  expect(c.captions).toBe(true);
  expect(c.output).toEqual({ width: 1080, height: 1920, fps: 30 });
  expect(c.kinds.other).toBe("#c98500");
});

test("a trip with an unknown kind is rejected", () => {
  expect(Trip.safeParse({ from: "2026-04-01", to: "2026-04-02", kind: "holiday" }).success).toBe(false);
});

test("a negative trim is rejected", () => {
  expect(ItemRef.safeParse({ media: "a", in: -1 }).success).toBe(false);
});

test("a malformed date is rejected", () => {
  expect(() => parseEvents([{ date: "14-03-2026", name: "X", kind: "concert" }])).toThrow();
});
