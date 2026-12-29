// The minimap (bottom right): regions, dots, what the window shows.
import { div, PathBuilder, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { HOT } from "./cinders.js";
import { LAP, pic } from "./pic.js";
import { ART, C, island, LAY, paint, stop } from "./ui.js";
import * as G from "../model/geo.js";
import * as Land from "../model/land.js";
import { bannerOf } from "../model/scene.js";

const MINI = { key: null, paths: new Map(), water: null }; // each region's shape, traced when first drawn
export function minimap(v, m) {
  const L = LAY,
    cw = L.miniW - 18,
    ch = L.miniH - 44,
    b = m.bounds,
    bw = b.x1 - b.x0,
    bh = b.y1 - b.y0; // the whole world: your land and the other players' islands
  const k = Math.min(cw / bw, ch / bh),
    ox = (cw - bw * k) / 2,
    oy = (ch - bh * k) / 2;
  v.mini = { k, ox, oy, x: v.size.width - L.m - L.miniW + 9, y: v.size.height - L.m - L.miniH + 35, w: cw, h: ch };
  const X = (x) => ox + (x - b.x0) * k,
    Y = (y) => oy + (y - b.y0) * k;
  const canvas = div()
    .id("mini-canvas")
    .relative()
    .w(cw)
    .h(ch)
    .rounded(8)
    .bg(v.land ? "#12466a" : C.ink)
    .overflow_hidden()
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      v.miniPress(e, cx);
    });
  const mk = [k.toFixed(4), b.x0.toFixed(3), b.y0.toFixed(3), m.landKey].join("|");
  if (MINI.key !== mk) Object.assign(MINI, { key: mk, paths: new Map(), water: null });
  const region = (p, color, opacity) => {
    if (!MINI.paths.has(p.id)) {
      let pb = PathBuilder.fill();
      for (const c of p.cells) pb = pb.add_polygon(G.hexPoints(X(c.x), Y(c.y), k * 1.02), true);
      MINI.paths.set(p.id, pb.build());
    }
    canvas.child(paint(MINI.paths.get(p.id), color).absolute().left(0).top(0).w(cw).h(ch).opacity(opacity));
  };
  const man = v.land?.man,
    focus = m.provOf[v.prov];
  if (man)
    for (const c of man.chunks) {
      if (c.level === man.levels - 1)
        canvas.child(
          pic(
            v.land.dir + c.file,
            X(c.x),
            Y(c.y),
            c.size * k + LAP,
            c.size * k + LAP,
            (man.ppu * c.size) / 2 ** c.level,
          ),
        );
    }
  if (man && focus) region(focus, bannerOf(focus), 0.45); // the land's own picture shows the rest
  if (!man) {
    for (const p of m.provs) region(p, p.color, p.id === v.prov ? 1 : 0.8);
    if (!MINI.water) {
      // lakes, faint
      let wb = PathBuilder.fill();
      for (const poly of m.lakes)
        wb = wb.add_polygon(
          poly.map(([x, y]) => [X(x), Y(y)]),
          true,
        );
      MINI.water = wb.build();
    }
    canvas.child(
      paint(MINI.water, Land.WATER + "b3")
        .absolute()
        .left(0)
        .top(0)
        .w(cw)
        .h(ch),
    );
  }
  const dots = (list, r, color, stroke) => {
    if (!list.length) return;
    let pb = stroke ? PathBuilder.stroke(1.6) : PathBuilder.fill();
    for (const e of list) pb = pb.add_polygon(G.hexPoints(X(e.x), Y(e.y), r), true);
    canvas.child(paint(pb.build(), color).absolute().left(0).top(0).w(cw).h(ch));
  };
  dots(
    m.ents.filter((e) => e.state !== "needs" || e.rests || e.remote),
    1.9,
    man ? "#ffffffcc" : "#9fb0bcb3",
  ); // amber is your own: another player's light is theirs
  dots(
    m.ents.filter((e) => e.state === "needs" && !e.rests && !e.lit && !e.remote),
    2.6,
    C.amber,
    true,
  );
  dots(
    m.ents.filter((e) => e.lit && !e.remote),
    3.2,
    C.amber,
  );
  const w = m.wilds,
    beasts = w ? w.monsters : [];
  dots(
    beasts.filter((b) => !(b.mover && b.mover <= 5)),
    1.5,
    "#d98a78",
  );
  dots(
    beasts.filter((b) => b.mover && b.mover <= 5),
    2.6,
    HOT,
  );
  const sel = m.byId[v.sel] || w?.byId[v.monster];
  if (sel) dots([sel], 4.6, "#ffffff", true);
  {
    // what the window shows now (the map's part of it: right of the rail); clipped to the canvas
    const s = v.k,
      vw = v.size.width - L.rail - 2 * L.m,
      vh = v.size.height,
      c = v.cam;
    const cl = (n, hi) => Math.max(1, Math.min(hi - 1, n));
    const rx = cl(X(c.x - vw / 2 / s), cw),
      ry = cl(Y(c.y - vh / 2 / s), ch),
      rx1 = cl(X(c.x + vw / 2 / s), cw),
      ry1 = cl(Y(c.y + vh / 2 / s), ch);
    canvas.child(
      paint(
        PathBuilder.stroke(1.5)
          .add_polygon(
            [
              [rx, ry],
              [rx1, ry],
              [rx1, ry1],
              [rx, ry1],
            ],
            true,
          )
          .build(),
        "#ffffffcc",
      )
        .absolute()
        .left(0)
        .top(0)
        .w(cw)
        .h(ch),
    );
  }
  const btn = (id, icon, on, click) =>
    div()
      .id(id)
      .w(24)
      .h(20)
      .rounded(6)
      .bg(on ? C.amber : C.raise)
      .flex()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .hover((st) => st.bg(on ? "#ffc875" : "#24384a"))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => click(cx))
      .child(
        svg(ART + icon)
          .size(13)
          .flex_none()
          .text_color(on ? "#1a1204" : C.text),
      );
  return island("minimap")
    .right(L.m)
    .bottom(L.m)
    .w(L.miniW)
    .h(L.miniH)
    .p(8)
    .child(
      v_flex()
        .gap(6)
        .child(
          h_flex()
            .items_center()
            .gap(4)
            .pl(4)
            .child(
              div()
                .flex_1()
                .text_size(10.5)
                .font_weight(600)
                .text_color(C.mut)
                .child(["FAR", "MID", "NEAR"][v.band] + (v.isle ? " · " + v.isle.toUpperCase() : "")),
            )
            .child(
              btn("mini-tactic", "tactic.svg", v.tactic, (cx) => v.toggleTactic(cx)).tooltip(
                v.tactic ? "Back to the landscape (t)" : "Tactical view: who needs what (t)",
              ),
            )
            .child(btn("mini-help", "help.svg", v.showHelp, (cx) => v.toggleHelp(cx)).tooltip("Help (?)"))
            .child(btn("mini-out", "minus.svg", false, (cx) => v.zoomStep(-1, cx)))
            .child(btn("mini-in", "plus.svg", false, (cx) => v.zoomStep(1, cx))),
        )
        .child(canvas),
    );
}
