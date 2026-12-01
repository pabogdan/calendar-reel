import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApi } from "../src/picker/api";
import { createApp } from "../src/server/app";
import { EMPTY_PICKS } from "../src/shared/schema";

const root = mkdtempSync(join(tmpdir(), "reel-api-"));
let close: () => void;
let api: ReturnType<typeof createApi>;

beforeAll(async () => {
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), JSON.stringify([{ date: "2026-03-13", name: "Alpha", kind: "concert" }]));
  const server = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  api = createApi(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  close = () => server.close();
});
afterAll(() => close());

test("saving picks returns the new state", async () => {
  const state = await api.savePicks({ ...EMPTY_PICKS, events: { "2026-03-13-alpha": { items: [], feature: true } } });
  expect(state.resolved.events[0]).toMatchObject({ reviewed: true, feature: true });
  expect((await api.getState()).picks.events["2026-03-13-alpha"].feature).toBe(true);
});

test("a refused save throws the server's message", async () => {
  await expect(api.savePicks({ ...EMPTY_PICKS, hidden: "x" } as never)).rejects.toThrow(/hidden/);
});

test("media URLs are built by id", () => {
  expect(api.mediaUrl("ab12", "thumb")).toMatch(/\/media\/ab12\/thumb$/);
});

test("render status starts idle", async () => {
  expect((await api.renderStatus()).state).toBe("idle");
});
