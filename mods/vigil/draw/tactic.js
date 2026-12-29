// The tactical view (T, or the button on the minimap): the same map as a flat board. No landscape, and nothing moves but a gear and the edge of who calls: a hex's colour is its session's
// state, and in it stand the person, the name and, close enough, what it wants or is doing.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as G from "../model/geo.js";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";
import { isDrawn, person } from "./people.js";
import { box } from "./pic.js";
import { lookOf, nameLines, plain, signOf, words as firstWords } from "./units.js";
import { cinderTiles } from "./cinders.js";

const MONO = "JetBrains Mono";
export const SEA = "#0c1722";
export const HEX = 0.962,
  ROUND = 0.13; // a hex on the board against its cell, and how round its corners are
// A tile per kind of state (units.js lookOf): its ground, edge, and the text on it. Who sleeps has none: only
// the name on the region's own ground.
const TILE = {
  call: { fill: "#ffb84d", edge: "#ffe7b8", name: "#1a1003", text: "#4a3210" },
  seen: { fill: "#43351d", edge: "#d99a3f", name: "#fff1d8", text: "#dfc08a" },
  merge: { fill: "#1d6845", edge: "#6fe0a5", name: "#f2fff8", text: "#bfeed5" },
  work: { fill: "#114855", edge: "#4cc3d0", name: "#f0fdff", text: "#a3dbe3" },
  rest: { fill: "#3a4b59", edge: "#8597a5", name: "#f0f5f8", text: "#b6c4ce" },
  shell: { fill: "#1f2a34", edge: "#4a5a67", name: "#b3c0c9", text: "#7f909c" },
  sleep: { name: "#a3b3be", text: "#7b8c98" },
};
const paint = (path, color) => globalThis.window.paint_path(path, color);

// The board under the tiles: the sea, and on it the regions' ground and borders (under.js).
export function board(v, under) {
  const { left, top } = v.worldOrigin();
  return [box(div(), -left - 900, -top - 900, v.size.width + 1800, v.size.height + 1800).bg(SEA), under];
}

const wants = (e, L) =>
  L.kind === "sleep"
    ? ""
    : e.shell
      ? e.runs
        ? ">_ " + e.runs
        : ""
      : e.remote
        ? Words.stateWords(e)
        : plain(Words.wantsLine(e));

// Every tile is the same few shapes at one zoom, each built once.
const SHAPES = { s: 0, map: new Map() };
function shape(s, k, stroke) {
  if (SHAPES.s !== s) Object.assign(SHAPES, { s, map: new Map() });
  const id = k + "|" + (stroke || 0);
  if (!SHAPES.map.has(id))
    SHAPES.map.set(
      id,
      (stroke ? PathBuilder.stroke(stroke) : PathBuilder.fill())
        .add_polygon(G.softened(G.hexPoints(s, s, s * k), ROUND), true)
        .build(),
    );
  return SHAPES.map.get(id);
}
// How wide a hex is between two heights (px from its middle, down): text there must fit.
const roomAt = (s, ...ys) =>
  2 *
    s *
    HEX *
    Math.min(...ys.map((y) => Math.min(G.SQ3 / 2, (G.SQ3 * (G.TILT * HEX * s - Math.abs(y))) / (G.TILT * HEX * s)))) -
  s * 0.16;

// One session's hex. hex: its width in px.
function tile(e, cx, cy, s, hex, o) {
  const L = lookOf(e),
    T = TILE[L.kind],
    quiet = L.kind === "sleep",
    out = [];
  const at = (path, color) => box(paint(path, color), cx - s, cy - s, s * 2, s * 2);
  const body = box(div(), 0, 0, 1, 1).opacity(o.opacity * (e.asleep ? 0.55 : 1)),
    line = hex < 44 ? 1.25 : hex < 104 ? 1.5 : 2;
  if (L.kind === "call")
    out.push(at(shape(s, 0.99, Math.max(2, s * 0.045)), "#ffb84d").loop("opacity", { from: 0, to: 1, period: 1500 }));
  if (T.fill) body.child(at(shape(s, HEX), T.fill)).child(at(shape(s, HEX - (line * 0.6) / s, line), T.edge));
  if (o.sel || o.hov) body.child(at(shape(s, HEX - 1.2 / s, o.sel ? 3 : 2), o.sel ? "#ffffff" : "#ffffff8c"));
  const wait =
    e.wait != null &&
    (L.kind === "call" || L.kind === "seen" || L.kind === "merge" || (L.kind === "rest" && e.n)) &&
    !e.remote
      ? Words.ago(e.wait)
      : null;
  const signed = L.sign || L.film || L.mark,
    calm = quiet || e.shell,
    age = (px) =>
      div()
        .text_size(px)
        .line_height(1)
        .font_family(MONO)
        .font_weight(700)
        .text_color(T.text)
        .whitespace_nowrap()
        .child(wait);
  const row = (n, fs) =>
    div()
      .text_size(fs)
      .line_height(1.18)
      .font_weight(calm ? 500 : 650)
      .text_color(T.name)
      .whitespace_nowrap()
      .child(n);
  const col = (top, h) => box(v_flex().items_center(), cx - s, top, s * 2, h);
  if (hex < 44) {
    // far: the state's sign alone
    const px = signed ? Math.max(11, s * 1.05) : Math.max(2.5, s * 0.22);
    body.child(
      signed
        ? box(signOf(L, px), cx - px / 2, cy - px / 2, px, px)
        : box(div(), cx - px / 2, cy - px / 2, px, px)
            .rounded_full()
            .bg(quiet ? "#9db8d47a" : "#e6eef3"),
    );
  } else if (hex < 104) {
    // mid: sign and name
    const fs = Math.max(9.5, Math.min(12.5, hex * 0.14)),
      px = signed ? hex * 0.25 : 0,
      top = px || wait ? Math.max(px, fs) + 2 : 0;
    const names = nameLines(e.nick, Math.floor(roomAt(s, fs * 1.6) / (fs * 0.55))),
      h = top + names.length * fs * 1.18;
    body.child(
      col(cy - h / 2, h)
        .when(top > 0, (el) =>
          el.child(
            h_flex()
              .items_center()
              .gap(4)
              .h(top)
              .when(!!px, (el) => el.child(signOf(L, px)))
              .when(!!wait, (el) => el.child(age(fs))),
          ),
        )
        .children(names.map((n) => row(n, fs))),
    );
  } else {
    // near: the person, the name, what it wants; all of it in the middle of the hex
    const fs = Math.max(11, Math.min(17, hex * 0.086)),
      small = Math.min(13, hex * 0.072),
      lh = small * 1.26,
      u = s * (quiet ? 0.5 : 0.54),
      head = u * (quiet ? 1.24 : 1.06);
    const names = nameLines(e.nick, Math.floor(roomAt(s, fs * 0.5) / (fs * 0.55))),
      text = names.length * fs * 1.18,
      words = wants(e, L);
    const free = 2 * s * HEX * G.TILT - s * 0.3 - head - text,
      rows = words ? Math.max(0, Math.min(2, Math.floor(free / lh))) : 0;
    const h = head + s * 0.05 + text + rows * lh,
      top = cy - h / 2,
      feet = top + head,
      low = feet + s * 0.05 + text - cy,
      wide = rows ? roomAt(s, low, low + (rows - 0.75) * lh) : 0;
    if (isDrawn(e))
      body.child(
        person(e, cx, feet, u, {
          still: true,
          pose: quiet ? "sleep" : M.pose(e) === "sleep" ? "idle" : M.pose(e),
          opacity: quiet ? 0.8 : null,
        }),
      );
    // at its right hand (the left one waves the flag): the sign, and under it for how long
    if (signed || wait)
      body.child(
        box(v_flex().items_center().justify_center().gap(3), cx + s * 0.26, feet - u * 0.92, s * 0.44, u * 0.92)
          .when(!!signed, (el) => el.child(signOf(L, s * 0.24)))
          .when(!!wait, (el) => el.child(age(small))),
      );
    body.child(
      col(feet + s * 0.05, text + rows * lh)
        .children(names.map((n) => row(n, fs)))
        .when(rows > 0, (el) =>
          el.child(
            div()
              .w(wide)
              .text_size(small)
              .line_height(1.26)
              .text_center()
              .text_color(T.text)
              .child(firstWords(words, Math.floor((wide / (small * 0.5)) * rows) - 2 * rows)),
          ),
        ),
    );
    const prs = Words.PR_ORDER.filter((k) => e.prs.some((p) => p.status === k)).slice(0, 4);
    if (prs.length)
      body.child(
        box(h_flex().justify_center().items_center().gap(3), cx - s, cy + s * (G.TILT * HEX - 0.13), s * 2, 5).children(
          prs.map((k) => div().w(10).h(4).rounded(2).bg(Words.PR_COLOR[k])),
        ),
      );
  }
  out.push(body);
  return out;
}

export function tiles(v, m, s, hex, seen, X, Y, fadeOf) {
  const flat = (cx, cy, color, line) =>
    box(paint(line ? shape(s, HEX - (line * 0.6) / s, line) : shape(s, HEX), color), cx - s, cy - s, s * 2, s * 2);
  const order = { sleep: 0, shell: 0.5, rest: 1, work: 2, seen: 3, merge: 4, call: 5 };
  return m.ents
    .filter((e) => seen(X(e.x), Y(e.y)))
    .map((e) => [e, order[lookOf(e).kind] + (v.sel === e.id ? 9 : 0)])
    .sort((a, b) => a[1] - b[1])
    .flatMap(([e]) =>
      tile(e, X(e.x), Y(e.y), s, hex, { sel: v.sel === e.id, hov: v.hover === e.cell, opacity: fadeOf(e) }),
    )
    .concat(m.wilds ? cinderTiles(v, m, s, hex, seen, X, Y, flat) : []);
}
