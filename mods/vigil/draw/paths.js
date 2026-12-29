// Shapes on the hex grid, as paths in percent of the drawn box: built once, right at any zoom.
import { div, PathBuilder } from "gpui-kit";
import { paint } from "./ui.js";
import * as G from "../model/geo.js";

// Paths are built in percentages of the world container, so a zoom only resizes the container: nothing is
// built again until the data changes or a stroke width steps. Building a path crosses into native code
// once per polygon; the elements around the paths are cheap and made each render.
export const pctOf = (b) => {
  const bw = b.x1 - b.x0,
    bh = b.y1 - b.y0;
  return (x, y) => [`${(((x - b.x0) / bw) * 100).toFixed(3)}%`, `${(((y - b.y0) / bh) * 100).toFixed(3)}%`];
};
export const hexPct = (P, x, y, rad) => G.hexPoints(x, y, rad).map(([a, c]) => P(a, c));
export const geoKey = (m) =>
  [m.bounds.x0, m.bounds.y0, m.bounds.x1, m.bounds.y1].map((n) => n.toFixed(2)).join(",") +
  "|" +
  m.provs.map((p) => p.id + p.cells.length).join(",");
export const full = (path, color, W, H) => paint(path, color).absolute().left(0).top(0).w(W).h(H);
export const hexRing = (cx, cy, rad, width, color) => {
  let pb = PathBuilder.stroke(width);
  pb = pb.add_polygon(G.hexPoints(rad + 4, rad + 4, rad), true);
  return paint(pb.build(), color)
    .absolute()
    .left(cx - rad - 4)
    .top(cy - rad - 4)
    .w(2 * rad + 8)
    .h(2 * rad + 8);
};
export const hexGlow = (cx, cy, rad, color) => {
  const P = G.hexPoints(rad + 6, rad + 6, rad),
    at = (el) =>
      el
        .absolute()
        .left(0)
        .top(0)
        .w(2 * rad + 12)
        .h(2 * rad + 12);
  return div()
    .absolute()
    .left(cx - rad - 6)
    .top(cy - rad - 6)
    .w(2 * rad + 12)
    .h(2 * rad + 12)
    .child(at(paint(PathBuilder.fill().add_polygon(P, true).build(), color + "2e")))
    .child(
      at(
        paint(
          PathBuilder.stroke(Math.max(6, rad * 0.1))
            .add_polygon(G.hexPoints(rad + 6, rad + 6, rad * 0.95), true)
            .build(),
          color + "4d",
        ),
      ),
    )
    .child(
      at(
        paint(
          PathBuilder.stroke(Math.max(2, rad * 0.035))
            .add_polygon(P, true)
            .build(),
          color,
        ),
      ),
    );
};
