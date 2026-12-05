/**
 * The picker's large preview of turned footage. Turning the picture element itself would turn its black letterbox too,
 * and a quarter turn of a panel-wide box spills over the page. So the frame takes the turned picture's shape, and only
 * the picture inside it turns: sized with the frame's width and height swapped (container units), it fills the frame
 * exactly once turned.
 */
import type { CSSProperties } from "react";
import type { Turn } from "../shared/rotation";

/** `aspect`: the footage's width / height as stored; `maxHeight`: the tallest the frame may be, in px. */
export function turnedFrame(turn: Turn, aspect: number, maxHeight: number): { frame: CSSProperties; media: CSSProperties } {
  const quarter = turn === 90 || turn === 270;
  const frame: CSSProperties = {
    position: "relative", width: "100%", aspectRatio: String(Number((quarter ? 1 / aspect : aspect).toFixed(4))), maxHeight,
    containerType: "size", overflow: "hidden", background: "#000", borderRadius: 6,
  };
  const media: CSSProperties = quarter
    ? { position: "absolute", left: "50%", top: "50%", width: "100cqh", height: "100cqw", maxHeight: "none", objectFit: "contain",
        background: "transparent", borderRadius: 0, transform: `translate(-50%, -50%) rotate(${turn}deg)` }
    : { display: "block", width: "100%", height: "100%", maxHeight: "none", objectFit: "contain", background: "transparent",
        borderRadius: 0, transform: `rotate(${turn}deg)` };
  return { frame, media };
}
