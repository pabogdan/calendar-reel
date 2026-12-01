/** Runs a program with an argument array and collects its output. */
import { spawn } from "node:child_process";

export function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${command} failed: ${err.trim().split("\n").at(-1) || `exit ${code}`}`)));
  });
}
