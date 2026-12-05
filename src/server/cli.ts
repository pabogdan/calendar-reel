/** npm run picker | studio | render: start the local server, then the picker, Remotion Studio, or a render. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";
import { findWorkspace } from "../shared/workspace";
import { createApp } from "./app";
import { pastedDir } from "./pasted";
import { pickerStale, studioCommand, viteBuildCommand } from "./commands";
import { ENTRY, renderReel, renderReelStill } from "./render";

const command = process.argv[2] ?? "picker";
const port = Number(process.env.REEL_PORT ?? 5170);
const publicUrl = `http://127.0.0.1:${port}`;
const ws = findWorkspace(process.cwd());

function start(): Promise<Server> {
  // The picker and Studio make the reel's video copies ahead, while idle; a render makes what it needs first anyway.
  const background = command !== "render";
  const server = createApp(ws, { publicUrl, render: renderReel, still: renderReelStill, pastedDir: pastedDir(process.cwd(), ws), background }).listen(port, "127.0.0.1");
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
  // Built again whenever its code, or the shared code it uses, changed since the last build.
  if (pickerStale(join("dist", "picker", "index.html"), [join("src", "picker"), join("src", "shared"), join("src", "ui")])) {
    console.log("Building the picker...");
    const [cmd, args] = viteBuildCommand();
    spawnSync(cmd, args, { stdio: "inherit" });
  }
  await start();
  console.log(`Picker running at ${publicUrl} (workspace ${ws.root}). Press Ctrl+C to stop.`);
  open(publicUrl);
} else if (command === "studio") {
  await start();
  if (port !== 5170) console.log("Studio reads its data from port 5170; with another REEL_PORT, change defaultProps in src/reel/Root.tsx.");
  const [cmd, args] = studioCommand(ENTRY);
  spawn(cmd, args, { stdio: "inherit" });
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
