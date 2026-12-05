import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { createApi } from "../src/picker/api";
import { ClosingPreview } from "../src/picker/ClosingPreview";
import { createApp, type StillFn } from "../src/server/app";

async function serve(still?: StillFn) {
  const root = mkdtempSync(join(tmpdir(), "reel-preview-"));
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  const server = createApp({ root }, { publicUrl: "http://127.0.0.1:0", today: "2026-12-01", still }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

test("the closing screen can be seen as a still of the reel's last frame, rendered the way the export is", async () => {
  const calls: { dataUrl: string; frame: string }[] = [];
  const still: StillFn = async ({ dataUrl, frame, outFile }) => {
    calls.push({ dataUrl, frame });
    await new Promise((r) => setTimeout(r, 50));
    writeFileSync(outFile, "PNG bytes");
  };
  const { server, base } = await serve(still);
  try {
    const [a, b] = await Promise.all([fetch(`${base}/api/preview/closing.png`), fetch(`${base}/api/preview/closing.png`)]);
    expect(a.status).toBe(200);
    expect(a.headers.get("content-type")).toBe("image/png");
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(await a.text()).toBe("PNG bytes");
    expect(await b.text()).toBe("PNG bytes");
    expect(calls).toEqual([{ dataUrl: "http://127.0.0.1:0/api/reel", frame: "last" }]);   // asked together: rendered once
    await fetch(`${base}/api/preview/closing.png`);
    expect(calls).toHaveLength(2);   // asked again later: rendered again, with any picks changed since
  } finally {
    server.close();
  }
});

test("the picker gets the still as a picture to show, or the server's reason it could not be made", async () => {
  const ok = await serve(async ({ outFile }) => writeFileSync(outFile, "PNG bytes"));
  try {
    const url = await createApi(ok.base).closingPreview();
    expect(url).toMatch(/^blob:/);
    URL.revokeObjectURL(url);
  } finally {
    ok.server.close();
  }
  const failing = await serve(async () => { throw new Error("no browser"); });
  try {
    await expect(createApi(failing.base).closingPreview()).rejects.toThrow("no browser");
  } finally {
    failing.server.close();
  }
});

test("the preview panel says it is rendering until the still arrives, and can render it again", () => {
  const html = renderToStaticMarkup(createElement(ClosingPreview, { api: createApi(), onClose: () => {} }));
  expect(html).toContain("Rendering the closing screen");
  expect(html).toContain("Render again");
  expect(html).toContain("Close");
});

test("a failed preview says why, and a server without a renderer says it has none", async () => {
  const { server, base } = await serve(async () => { throw new Error("Only 0.5 GB free on C:\\"); });
  try {
    const res = await fetch(`${base}/api/preview/closing.png`);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/0.5 GB free/);
  } finally {
    server.close();
  }
  const none = await serve();
  try {
    expect((await fetch(`${none.base}/api/preview/closing.png`)).status).toBe(501);
  } finally {
    none.server.close();
  }
});
