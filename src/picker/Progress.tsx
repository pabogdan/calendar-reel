/** A thin bar saying what is going on and how far along it is; while the total is still being counted, it says so. */
type Props = { label: string; progress?: { done: number; total: number }; note?: string };

const count = (n: number) => n.toLocaleString("en-US");

export function Progress({ label, progress, note }: Props) {
  const known = !!progress && progress.total > 0;
  const share = known ? Math.min(100, Math.floor((progress.done / progress.total) * 100)) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? share : undefined}>
      <div className="progress-text">
        <span>{label}</span>
        <span className="muted">
          {known ? `${count(progress.done)} of ${count(progress.total)} · ${share}%` : "counting files…"}
          {note ? ` · ${note}` : ""}
        </span>
      </div>
      <div className="progress-track">
        <div className={known ? "progress-fill" : "progress-fill waiting"} style={known ? { width: `${share}%` } : undefined} />
      </div>
    </div>
  );
}
