import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { buildCells } from "../src/shared/cells";
import { Grid } from "../src/ui/Grid";
import { config } from "./helpers";

const cells = buildCells(2026, { events: [], warnings: [] }, [{ from: "2026-03-02", to: "2026-03-04", kind: "work" }], config(), "2026-12-01");

test("the grid draws every day, one today ring and the trip outline", () => {
  const html = renderToStaticMarkup(<Grid cells={cells} cellPx={10} gapPx={2} renderSquare={() => null} />);
  expect(html.match(/data-date=/g)).toHaveLength(365);
  expect(html.match(/class="today"/g)).toHaveLength(1);
  expect(html).toContain("<path");
});

test("square content comes from renderSquare", () => {
  const html = renderToStaticMarkup(
    <Grid cells={cells} cellPx={10} gapPx={2} renderSquare={(c) => (c.date === "2026-01-01" ? <i>first</i> : null)} />,
  );
  expect(html).toContain("<i>first</i>");
});
