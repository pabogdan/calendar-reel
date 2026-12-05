/** The reel's closing screen as a still, rendered by the server the way the export renders it, to check before exporting. */
import { useEffect, useState } from "react";
import type { Api } from "./api";

type Shot = { url?: string; error?: string; busy: boolean };

export function ClosingPreview({ api, onClose }: { api: Api; onClose: () => void }) {
  const [shot, setShot] = useState<Shot>({ busy: true });
  const take = () => {
    setShot((s) => ({ ...s, busy: true, error: undefined }));
    api.closingPreview().then(
      (url) => setShot((s) => (s.url && URL.revokeObjectURL(s.url), { url, busy: false })),
      (e: Error) => setShot((s) => ({ ...s, busy: false, error: e.message })),
    );
  };
  useEffect(take, []);
  useEffect(() => () => void (shot.url && URL.revokeObjectURL(shot.url)), [shot.url]);

  return (
    <div className="closing-preview" role="dialog" aria-label="Closing screen">
      <p className="row">
        <strong>Closing screen</strong>
        <span className="muted">{shot.busy ? "Rendering the closing screen…" : "The reel's last frame, as the export shows it"}</span>
        <button disabled={shot.busy} onClick={take} title="After changing picks or the config">Render again</button>
        <button onClick={onClose}>Close</button>
      </p>
      {shot.error && <p className="notice error">Could not render it: {shot.error}</p>}
      {shot.url && <img src={shot.url} alt="The closing screen" style={{ opacity: shot.busy ? 0.5 : 1 }} />}
    </div>
  );
}
