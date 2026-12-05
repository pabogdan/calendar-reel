/**
 * A thin bar saying what is going on and how far along it is; while the total is still being counted, it says so. `share`
 * (0 to 1) fills the bar when the count of things is not the measure of the work, such as videos of different lengths.
 */
type Props = { label: string; progress?: { done: number; total: number }; note?: string; share?: number };

const count = (n: number) => n.toLocaleString("en-US");

export function Progress({ label, progress, note, share: given }: Props) {
  const known = !!progress && progress.total > 0;
  const share = !known ? 0 : Math.min(100, Math.floor((given ?? progress.done / progress.total) * 100));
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
