/** The picker's calls to the local server. */
import type { State } from "../server/state";
import type { IngestProgress } from "../shared/ingestProgress";
import type { BedItem, MediaItem, Picks } from "../shared/schema";

export type RenderStatus = { state: "idle" | "running" | "done" | "failed"; progress: number; output?: string; error?: string };

export function createApi(base = "") {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${base}${path}`, init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
    return body as T;
  }
  return {
    getState: () => call<State>("/api/state"),
    savePicks: (picks: Picks) =>
      call<State>("/api/picks", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(picks) }),
    startRender: () => call<RenderStatus>("/api/render", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    renderStatus: () => call<RenderStatus>("/api/render"),
    getBed: () => call<{ items: BedItem[]; missing: string[]; scanning: boolean; progress?: { done: number; total: number } }>("/api/bed"),
    getIngest: () => call<{ progress?: IngestProgress; stale?: boolean }>("/api/ingest"),
    bedUrl: (id: string) => `${base}/bed/${encodeURIComponent(id)}/thumb`,
    /** A pasted or dropped file for one event's day: stored, imported, and returned as media. */
    upload: (file: Blob, name: string, event: string, day: string) =>
      call<{ media: MediaItem }>(`/api/upload?${new URLSearchParams({ event, day, name })}`, {
        method: "POST", headers: { "content-type": "application/octet-stream" }, body: file,
      }),
    mediaUrl: (id: string, variant: "thumb" | "small" | "large" | "hq" | `poster-${number}`) =>
      `${base}/media/${encodeURIComponent(id)}/${variant}`,
  };
}

export type Api = ReturnType<typeof createApi>;
