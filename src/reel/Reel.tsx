/** The whole reel: the grid under a moving 3D camera, captions, the closing counts and the fades. */
import { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { ReelData, ReelMedia } from "../server/state";
import { bedTiles, weekFootage } from "../shared/bed";
import { BASE, cameraAt, cameraTransform, PITCH, projectRow, visibleRows } from "../shared/camera";
import type { ResolvedEvent } from "../shared/resolve";
import { Grid } from "../ui/Grid";
import { FootageBed } from "./FootageBed";
import { Caption, Closing } from "./Overlays";
import { OpeningMedia, SquareMedia } from "./SquareMedia";

export type ReelProps = { dataUrl: string; data?: ReelData };

const BACKGROUND = "#0d0d0d";
/** Empty squares are see-through in the reel, so the footage bed shows through the calendar. */
const EMPTY = "rgba(44, 44, 42, 0.45)";

/** A festival's square plays what was taken that day, or all of the event's footage if nothing was. */
function itemsForDay(r: ResolvedEvent, day: string, media: Record<string, ReelMedia>) {
  const today = r.items.filter((i) => media[i.media]?.day === day);
  return today.length ? today : r.items;
}

export const Reel = ({ data }: ReelProps) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const footage = useMemo(() => (data ? weekFootage(data.media, data.cells) : []), [data]);
  if (!data) return <AbsoluteFill style={{ background: BACKGROUND }} />;

  const sb = data.storyboard;
  const cam = cameraAt(sb, frame);
  const flipped = cam.shot !== "strip";
  const [from, to] = visibleRows(cam, sb.rows);
  const byId = new Map(data.resolved.events.map((r) => [r.event.id, r]));
  const opening = data.resolved.opening;
  const openingDate = opening ? byId.get(opening.eventId)?.event.date : undefined;
  const inOpening = cam.shot === "opening" || cam.shot === "pullback";
  const strip = sb.shots.find((s) => s.type === "strip")!;
  const showBed = cam.shot === "pullback" || cam.shot === "flyover" || cam.shot === "fade";
  const gridWidth = 7 * PITCH - BASE.gapPx;

  return (
    <AbsoluteFill style={{ background: BACKGROUND, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transformStyle: "preserve-3d", transform: cameraTransform(cam, { width, height }, sb.rows, flipped) }}>
        {showBed && <FootageBed tiles={bedTiles(cam.row, sb.rows, footage, gridWidth)} media={data.media} />}
        <Grid
          cells={data.cells}
          cellPx={BASE.cellPx}
          gapPx={BASE.gapPx}
          flipped={flipped}
          monthLabels
          emptyColour={EMPTY}
          renderSquare={(cell) => {
            if (inOpening && opening && cell.date === openingDate) return <OpeningMedia item={opening} media={data.media} />;
            if (cell.row < from || cell.row > to) return null;
            const r = cell.eventIds.map((id) => byId.get(id)).find((r) => r && r.items.length);
            if (!r) return null;
            return <SquareMedia items={itemsForDay(r, cell.date, data.media)} media={data.media} frame={frame} seed={cell.date} />;
          }}
        />
      </div>
      {cam.shot === "flyover" && <Caption captions={sb.captions} frame={frame} place={(row) => projectRow(cam, { width, height }, sb.rows, row)} />}
      {cam.shot === "strip" && (
        <Closing text={data.closing} title={data.config.title} local={frame - strip.start}
          stripWidth={(7 * PITCH * (height - 600)) / (strip.keys[0].camera.rowsVisible * PITCH)} />
      )}
      <AbsoluteFill style={{ background: "#000", opacity: cam.fade }} />
    </AbsoluteFill>
  );
};
