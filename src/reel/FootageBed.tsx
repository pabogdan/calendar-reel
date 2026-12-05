/** The footage bed under the calendar: grey, dim stills of the year, laid out by bedTiles in the grid's 3D space. */
import { Img } from "remotion";
import { BED, type BedTile } from "../shared/bed";

/** `turnOf`: clockwise degrees a still is turned by (footage the owner turned in the picker). */
export function FootageBed({ tiles, thumbOf, turnOf = () => 0 }: { tiles: BedTile[]; thumbOf: (id: string) => string; turnOf?: (id: string) => number }) {
  return (
    <div style={{ position: "absolute", left: 0, top: 0, transformStyle: "preserve-3d" }}>
      {tiles.map((t) => (
        <Img key={t.key} src={thumbOf(t.media)} style={{ position: "absolute", left: t.left, top: t.top,
          width: BED.tile + 1, height: BED.tile + 1, objectFit: "cover", transform: turnOf(t.media) ? `${t.transform} rotate(${turnOf(t.media)}deg)` : t.transform, opacity: t.opacity,
          filter: "grayscale(0.85) brightness(0.4)" }} />
      ))}
    </div>
  );
}
