/** npm run picker | studio | render: start the local server, then the picker, Remotion Studio, or a render. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";
import { findWorkspace } from "../shared/workspace";
import { createApp } from "./app";
import { ENTRY, renderReel } from "./render";

const command = process.argv[2] ?? "picker";
const port = Number(process.env.REEL_PORT ?? 5170);
const publicUrl = `http://127.0.0.1:${port}`;
const ws = findWorkspace(process.cwd());
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

function start(): Promise<Server> {
  const server = createApp(ws, { publicUrl, render: renderReel }).listen(port, "127.0.0.1");
  return new Promise((resolve, reject) => {
    server.once("listening", () => resolve(server));
    server.once("error", (err: NodeJS.ErrnoException) =>
      reject(err.code === "EADDRINUSE" ? new Error(`Port ${port} is in use. Close the other picker or set REEL_PORT.`) : err));
  });
}

function open(url: string) {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
}

if (command === "picker") {
  if (!existsSync(join("dist", "picker", "index.html"))) {
    console.log("Building the picker...");
    spawnSync(npx, ["vite", "build"], { stdio: "inherit", shell: process.platform === "win32" });
  }
  await start();
  console.log(`Picker running at ${publicUrl} (workspace ${ws.root}). Press Ctrl+C to stop.`);
  open(publicUrl);
} else if (command === "studio") {
  await start();
  const props = JSON.stringify({ dataUrl: `${publicUrl}/api/reel` });
  spawn(npx, ["remotion", "studio", ENTRY, `--props=${props}`], { stdio: "inherit", shell: process.platform === "win32" });
} else if (command === "render") {
  const server = await start();
  await fetch(`${publicUrl}/api/prepare`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });   // full-size copy of the opening first
  console.log("Rendering...");
  let last = -1;
  const out = await renderReel({
    dataUrl: `${publicUrl}/api/reel`,
    outFile: join(ws.root, "out", `reel-${new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}.mp4`),
    onProgress: (p) => {
      const pct = Math.floor(p * 10) * 10;
      if (pct !== last) console.log(`${(last = pct)}%`);
    },
  });
  console.log(`Done: ${out}`);
  server.close();
} else {
  console.error(`Unknown command ${command}. Use picker, studio or render.`);
  process.exit(1);
}
