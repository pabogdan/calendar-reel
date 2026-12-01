import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { State } from "../src/server/state";
import { createApi } from "../src/picker/api";
import { UnmatchedTray } from "../src/picker/UnmatchedTray";
import { EMPTY_PICKS } from "../src/shared/schema";
import { config, media } from "./helpers";

test("footage dated only by its file is flagged in the tray, so its date is not trusted silently", () => {
  const loose = media("2026-08-01T12:00:00+02:00", { timeSource: "file-date" });
  const sure = media("2026-08-02T12:00:00+02:00");
  const state = { config: config(), media: [loose, sure], matched: { byEvent: {}, unmatched: [loose.id, sure.id] }, picks: EMPTY_PICKS } as unknown as State;
  const html = renderToStaticMarkup(<UnmatchedTray state={state} api={createApi()} save={() => {}} />);
  expect(html.match(/date from file/g)).toHaveLength(1);
});
