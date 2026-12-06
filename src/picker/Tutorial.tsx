/**
 * The guide for a first visit: what the reel is, then the picker's parts in the order they are used, each named as it
 * appears on screen. It opens by itself once per browser (remembered in localStorage); Guide in the header opens it again.
 */
import { useState } from "react";

export const STEPS: { title: string; body: string }[] = [
  {
    title: "Your year, one square a day",
    body: "The reel is a calendar of your year: one square per day, each event's square a tiny window playing that day's " +
      "footage. It opens on one moment, pulls back, flies over the whole year, dives into the clips you choose, and ends " +
      "on the year from above beside its counts. This picker chooses what plays where.",
  },
  {
    title: "Pick a day",
    body: "Click a square in the grid. Coloured squares have events. Dimmed ones still play footage suggested by date: " +
      "open one and press Keep these suggestions if they are right, or choose your own. On a day without an event, " +
      "Make an event on this day gives it a square of its own.",
  },
  {
    title: "Choose what plays",
    body: "A square plays its list in order: photos for a second, clips for up to three. Click footage below the list to " +
      "add it; Remove takes it out of this square, Hide out of the whole reel. Trim a clip with its In and Out sliders, " +
      "turn a sideways photo or clip with ⟲ and ⟳, and choose the Cover the grid shows.",
  },
  {
    title: "Names in the fly-over",
    body: "Event names come up as the camera passes their week. The Names in the fly-over bar chooses them by kind (All, or " +
      "one kind at a time); for a single event, tick or untick Show its name in the fly-over in its panel.",
  },
  {
    title: "The opening and the dives",
    body: "Use as opening on a clip makes it the reel's first shot, full screen; its trim sets how long it plays (1 to 10 s). " +
      "Dive in here makes the fly-over stop and dive into that clip on its day, then fly on. A star marks the opening in " +
      "the grid, a blue arrow each dive. These are the only clips heard in the reel.",
  },
  {
    title: "A background",
    body: "On the right, below the day's panel, the Background section puts a video behind the whole reel: a colour swirl, a warped Hilbert curve, " +
      "or a clip of your own made into a loop. Choose how strongly it shows. Without one, stills of your footage drift " +
      "under the calendar instead.",
  },
  {
    title: "Check it, then render",
    body: "Closing screen shows the reel's last frame as the export will, in a few seconds. Render makes the MP4 in your " +
      "workspace's out folder; after the first one the button says about how long it takes, and Cancel stops it. Every " +
      "change saves at once, and Undo (Ctrl+Z) takes it back.",
  },
];

const KEY = "calendar-reel:guide-seen";
type Store = Pick<Storage, "getItem" | "setItem">;

export const tutorialSeen = (storage: Store) => storage.getItem(KEY) === "1";
export const markTutorialSeen = (storage: Store) => storage.setItem(KEY, "1");

export function Tutorial({ onClose, startAt = 0 }: { onClose: () => void; startAt?: number }) {
  const [step, setStep] = useState(startAt);
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  return (
    <div className="guide-backdrop">
      <div className="guide" role="dialog" aria-label="Guide">
        <p className="muted">{step + 1} of {STEPS.length}</p>
        <h2>{s.title}</h2>
        <p>{s.body}</p>
        <p className="row">
          {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
          <button className="primary" onClick={() => (last ? onClose() : setStep(step + 1))}>{last ? "Start picking" : "Next"}</button>
          {!last && <button className="link" onClick={onClose}>Skip the guide</button>}
        </p>
      </div>
    </div>
  );
}
