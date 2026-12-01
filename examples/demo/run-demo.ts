/** npm run demo: invented events and generated clips, ingested and rendered, with no personal data involved. */
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runIngest } from "../../src/ingest/run";
import { createApp } from "../../src/server/app";
import { renderReel } from "../../src/server/render";
import { prepareDemoWorkspace } from "./make-media";

const root = join(dirname(fileURLToPath(import.meta.url)), "workspace");
if (!existsSync(join(root, "reel.config.json"))) {
  console.log("Making demo media...");
  await prepareDemoWorkspace(root);
}
const report = await runIngest({ root }, {});
console.log(`Ingest: added ${report.added}, kept ${report.kept}.`);

const server = createApp({ root }, { publicUrl: "http://127.0.0.1:0" }).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const publicUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
server.removeAllListeners("request");
server.on("request", createApp({ root }, { publicUrl }));

await fetch(`${publicUrl}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });   // full-size copy of the opening first
console.log("Rendering...");
let shown = -1;
const out = await renderReel({
  dataUrl: `${publicUrl}/api/reel`,
  outFile: join(root, "out", "demo-reel.mp4"),
  onProgress: (p) => {
    const pct = Math.floor(p * 4) * 25;
    if (pct !== shown) console.log(`${(shown = pct)}%`);
  },
});
server.close();
console.log(`Demo reel: ${out}`);
console.log(`Pick footage for it with: REEL_WORKSPACE="${root}" npm run picker`);
