/** The year grid as plain DOM, shared by the picker and the reel. Seven columns, one row per week. */
import type { ReactNode } from "react";
import type { GridCell } from "../shared/cells";
import { FLAG_FONT, flagEmoji, tripFlags } from "../shared/flags";
import { outlineSegments } from "../shared/outline";

export const GRID_COLOURS = {
  empty: "#2c2c2a",
  ring: "#d9d7d0",
  trip: { work: "#4f86c6", fun: "#c07a35", other: "#7a786f" },
} as const;

export type GridProps = {
  cells: GridCell[];
  cellPx: number;
  gapPx: number;
  renderSquare: (cell: GridCell, sizePx: number) => ReactNode;
  outlines?: boolean;
  onSelect?: (cell: GridCell) => void;
  selected?: string;
  /** Weeks run upwards (January at the bottom), used while the camera is tilted. */
  flipped?: boolean;
  monthLabels?: boolean;
  /** Colour of squares with nothing on them; the reel makes them see-through so the footage bed shows. */
  emptyColour?: string;
  /** A flag for each country a trip's label names, on the corner where the trip starts. */
  flags?: boolean;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function Grid({ cells, cellPx, gapPx, renderSquare, outlines = true, onSelect, selected, flipped = false, monthLabels = false, emptyColour = GRID_COLOURS.empty, flags = true }: GridProps) {
  const pitch = cellPx + gapPx;
  const rows = Math.max(...cells.map((c) => c.row)) + 1;
  const y = (row: number) => (flipped ? rows - 1 - row : row) * pitch;
  const radius = Math.max(1, cellPx * 0.18);
  const line = Math.max(1, gapPx * 0.6);
  return (
    <div style={{ position: "relative", width: 7 * pitch - gapPx, height: rows * pitch - gapPx, fontFamily: '"Segoe UI", "Helvetica Neue", Arial, sans-serif' }}>
      {cells.map((c) => {
        const content = renderSquare(c, cellPx);
        const tint = c.trip ? GRID_COLOURS.trip[c.trip.kind] : undefined;
        return (
          <div
            key={c.date}
            data-date={c.date}
            onClick={onSelect ? () => onSelect(c) : undefined}
            style={{
              position: "absolute",
              left: c.col * pitch,
              top: y(c.row),
              width: cellPx,
              height: cellPx,
              borderRadius: radius,
              overflow: "hidden",
              cursor: onSelect ? "pointer" : undefined,
              background: c.color ?? (tint ? `color-mix(in srgb, ${tint} 40%, transparent)` : emptyColour),
              outline: selected === c.date ? `${line * 1.5}px solid #fff` : undefined,
            }}
          >
            {content}
          </div>
        );
      })}
      {outlines && (
        <svg
          style={{ position: "absolute", left: -gapPx / 2, top: -gapPx / 2, overflow: "visible", pointerEvents: "none" }}
          width={7 * pitch}
          height={rows * pitch}
        >
          {outlineSegments(cells).map((o, i) => (
            <path
              key={i}
              d={o.d}
              transform={flipped ? `translate(0 ${rows * pitch}) scale(${pitch} ${-pitch})` : `scale(${pitch})`}
              fill="none"
              stroke={GRID_COLOURS.trip[o.kind]}
              strokeWidth={line}
              strokeLinecap="square"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      )}
      {flags &&
        tripFlags(cells).map((t) => {
          // On the outline's corner at the trip's first day: its top left, or its bottom left when weeks run upwards.
          const size = cellPx * 0.38;
          const cornerY = flipped ? y(t.row) + cellPx + gapPx / 2 : y(t.row) - gapPx / 2;
          return (
            <div
              key={`flag-${t.date}`}
              className="flag"
              style={{
                position: "absolute",
                left: t.col * pitch - gapPx / 2 - size * 0.6,
                top: cornerY,
                transform: "translateY(-50%)",
                fontSize: size,
                lineHeight: 1,
                letterSpacing: size * 0.12,
                whiteSpace: "nowrap",
                // Without the flag font, Windows shows a flag's two letters in Segoe UI (its emoji font draws nothing).
                fontFamily: `"${FLAG_FONT}", "Apple Color Emoji", "Noto Color Emoji", "Segoe UI", sans-serif`,
                fontWeight: 700,
                color: "#f0efec",
                filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85))",
                pointerEvents: "none",
              }}
            >
              {t.flags.map(flagEmoji).join("")}
            </div>
          );
        })}
      {monthLabels &&
        cells
          .filter((c) => c.date.endsWith("-01"))
          .map((c) => (
            <div
              key={c.date}
              className="month"
              style={{
                position: "absolute",
                right: 7 * pitch + gapPx,
                top: y(c.row),
                height: cellPx,
                lineHeight: `${cellPx}px`,
                fontSize: cellPx * 0.5,
                fontWeight: 600,
                color: "#898781",
                whiteSpace: "nowrap",
              }}
            >
              {MONTHS[Number(c.date.slice(5, 7)) - 1]}
            </div>
          ))}
      {cells
        .filter((c) => c.today)
        .map((c) => (
          <div
            key="today"
            className="today"
            style={{
              position: "absolute",
              left: c.col * pitch - gapPx / 2,
              top: y(c.row) - gapPx / 2,
              width: cellPx + gapPx,
              height: cellPx + gapPx,
              borderRadius: radius + gapPx / 2,
              boxSizing: "border-box",
              border: `${line}px solid ${GRID_COLOURS.ring}`,
              pointerEvents: "none",
            }}
          />
        ))}
    </div>
  );
}
