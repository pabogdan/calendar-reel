/** The whole reel: the grid under a moving 3D camera, captions, the closing counts and the fades. */
import { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import type { ReelData } from "../server/state";
import { bedFootage, bedTiles, weekFootage } from "../shared/bed";
import { BASE, cameraAt, cameraTransform, clipBox, clipFill, closingTextBox, PITCH, projectRow, stripBox, visibleRows } from "../shared/camera";
import { itemsForDay } from "../shared/days";
import { clipVolume } from "../shared/sound";
import { loadFlagFont } from "../ui/flagFont";
import { Grid } from "../ui/Grid";
import { Backdrop } from "./Backdrop";
import { FootageBed } from "./FootageBed";
import { Caption, Closing, DiveTitle } from "./Overlays";
import { ClipMedia, SquareMedia } from "./SquareMedia";

export type ReelProps = { dataUrl: string; data?: ReelData };

const BACKGROUND = "#0d0d0d";
/** Empty squares are see-through in the reel, so the footage bed shows through the calendar. */
const EMPTY = "rgba(44, 44, 42, 0.45)";

export const Reel = ({ data, dataUrl }: ReelProps) => {
  const frame = useCurrentFrame();
  // Frames wait for the flag font, so no frame shows a flag as two letters.
  const [fontWait] = useState(() => delayRender("flag font"));
  useEffect(() => void loadFlagFont(new URL(dataUrl).origin).finally(() => continueRender(fontWait)), [dataUrl, fontWait]);
  const { width, height, fps } = useVideoConfig();
  // The owner's bed folders when they chose some, else the footage dated around each week.
  const footage = useMemo(() => !data ? []
    : data.bed ? bedFootage(Object.entries(data.bed).map(([id, b]) => ({ id, day: b.day })), data.cells, data.bedSeed, data.bedReach)
    : weekFootage(data.media, data.cells), [data]);
  if (!data) return <AbsoluteFill style={{ background: BACKGROUND }} />;

  const sb = data.storyboard;
  const cam = cameraAt(sb, frame);
  const flipped = cam.shot !== "strip";
  const [from, to] = visibleRows(cam, sb.rows);
  const byId = new Map(data.resolved.events.map((r) => [r.event.id, r]));
  const opening = data.resolved.opening;
  const openingDate = opening?.date;
  const inOpening = cam.shot === "opening" || cam.shot === "pullback";
  const strip = sb.shots.find((s) => s.type === "strip")!;
  const shot = sb.shots.find((s) => frame < s.start + s.frames) ?? sb.shots.at(-1)!;
  // During a dive its clip plays in its square, reaching its in point as the camera arrives.
  const dive = cam.shot === "dive" ? shot : undefined;
  // A background video takes the bed's place, unless the owner asked for the stills over it.
  const showBed = (cam.shot === "pullback" || cam.shot === "flyover" || cam.shot === "dive" || cam.shot === "fade") && (!data.backdrop || data.backdrop.bed);
  const gridWidth = 7 * PITCH - BASE.gapPx;
  // The clip filling the screen is heard (only the full-size copies carry sound); the squares never are.
  const volume = data.config.sound ? clipVolume(sb, frame) : undefined;
  // The opening's or a dive's clip grows from its square into the screen's shape as the camera comes in.
  const boxIn = (cell: { row: number; col: number }) => clipBox(cam, { width, height }, sb.rows, cell);

  return (
    <AbsoluteFill style={{ background: BACKGROUND, overflow: "hidden" }}>
      {data.backdrop && <Backdrop {...data.backdrop} />}
      <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transformStyle: "preserve-3d", transform: cameraTransform(cam, { width, height }, sb.rows, flipped) }}>
        {showBed && <FootageBed tiles={bedTiles(cam.row, sb.rows, footage, gridWidth)} thumbOf={(id) => data.bed?.[id]?.thumb ?? data.media[id].thumb}
          turnOf={(id) => (data.bed?.[id] ? 0 : data.media[id]?.turn ?? 0)} />}
        <Grid
          cells={data.cells}
          cellPx={BASE.cellPx}
          gapPx={BASE.gapPx}
          flipped={flipped}
          monthLabels
          emptyColour={EMPTY}
          renderSquare={(cell) => {
            if (inOpening && opening && cell.date === openingDate) return <ClipMedia item={opening} media={data.media} box={boxIn(cell)} letterbox={clipFill(cam)} volume={volume} />;
            if (dive?.clip && cell.date === dive.clip.date) {
              return (
                <Sequence from={dive.start} durationInFrames={dive.frames} layout="none">
                  <ClipMedia item={dive.clip} media={data.media} box={boxIn(cell)} letterbox={clipFill(cam)} lead={dive.keys[1].frame / fps} volume={volume} />
                </Sequence>
              );
            }
            if (cell.row < from || cell.row > to) return null;
            const r = cell.eventIds.map((id) => byId.get(id)).find((r) => r && (r.items.length || Object.keys(r.days).length));
            if (!r) return null;
            return <SquareMedia items={itemsForDay(r, cell.date, (id) => data.media[id]?.day)} media={data.media} frame={frame} seed={cell.date} />;
          }}
        />
      </div>
      {dive?.clip && <DiveTitle text={byId.get(dive.clip.eventId)?.event.name ?? ""} local={frame - dive.start} shot={dive} />}
      {cam.shot === "flyover" && <Caption captions={sb.captions} colours={data.config.kinds} frame={frame} place={(row) => projectRow(cam, { width, height }, sb.rows, row)} />}
      {cam.shot === "strip" && (
        <Closing text={data.closing} title={data.config.title} local={frame - strip.start}
          box={closingTextBox({ width, height }, stripBox(strip.keys[0].camera, { width, height }, sb.rows).left)} />
      )}
      <AbsoluteFill style={{ background: "#000", opacity: cam.fade }} />
    </AbsoluteFill>
  );
};
