/** The picker's calls to the local server. */
import type { State } from "../server/state";
import type { IngestProgress } from "../shared/ingestProgress";
import type { BackdropSource, BedItem, MediaItem, Picks } from "../shared/schema";

/** See the server's Job: `secondsLeft` while running, `estimate` of a whole render otherwise, when known. */
export type RenderStatus = {
  state: "idle" | "running" | "done" | "failed" | "cancelled"; progress: number; stage?: "preparing" | "rendering";
  secondsLeft?: number; estimate?: number; tookSeconds?: number; output?: string; error?: string;
};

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
    cancelRender: () => call<RenderStatus>("/api/render/cancel", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    /** The closing screen as the export would show it, rendered now: an object URL for an <img> (revoke it when done). */
    closingPreview: async () => {
      const res = await fetch(`${base}/api/preview/closing.png`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `${res.status} ${res.statusText}`);
      return URL.createObjectURL(await res.blob());
    },
    getBed: () => call<{ items: BedItem[]; missing: string[]; scanning: boolean; progress?: { done: number; total: number } }>("/api/bed"),
    getIngest: () => call<{ progress?: IngestProgress; stale?: boolean }>("/api/ingest"),
    /** The clips on screen, most likely played first: the server makes their playable copies next. */
    warm: (ids: string[]) =>
      call<{ queued: number }>("/api/warm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) }),
    /** Makes the background video from a pattern or the owner's clip, or finds the one made before; waits until it is ready. */
    makeBackdrop: (from: BackdropSource) =>
      call<{ file: string; duration: number; from: BackdropSource }>("/api/backdrop", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(from),
      }),
    backdropUrl: (file: string) => `${base}/backdrop/${encodeURIComponent(file)}`,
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
