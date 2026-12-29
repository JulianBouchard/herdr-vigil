// Roads between sessions that touch the same files, and the family of sessions one started.
import { div, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { full, geoKey, pctOf } from "./paths.js";
import { C, stop } from "./ui.js";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";

// A road from your session to the other player's: one straight, flat stroke in the moonlit link tone; unlike a
// family's ground. Quiet (thin, faint) by default; loud (the weight of a province border) while one of its
// ends is selected or pointed at. Rebuilt only when a road, its ends or its loudness change.
const ROAD = { key: null, paths: [] };
const ROAD_QUIET = { loud: false, width: 1.25, color: C.moon + "40" },
  ROAD_LOUD = { loud: true, width: 2, color: C.moon + "b3" };
export const roadLook = (v, r) => (M.roadLoud(r, v.sel, v.hover) ? ROAD_LOUD : ROAD_QUIET);
export function roadPaths(v, m, W, H) {
  const looks = m.roads.map((r) => roadLook(v, r));
  const k =
    geoKey(m) +
    "|" +
    m.roads
      .map(
        (r, i) => `${r.id}:${r.from.cell.q},${r.from.cell.r}>${r.to.cell.q},${r.to.cell.r}${looks[i].loud ? "!" : ""}`,
      )
      .join(";");
  if (ROAD.key !== k) {
    const P = pctOf(m.bounds),
      by = new Map([
        [ROAD_QUIET, null],
        [ROAD_LOUD, null],
      ]); // the loud over the quiet
    m.roads.forEach((r, i) => {
      const [a, b] = M.roadPath(r).map(([x, y]) => P(x, y)),
        L = looks[i];
      by.set(L, (by.get(L) || PathBuilder.stroke(L.width)).move_to(a[0], a[1]).line_to(b[0], b[1]));
    });
    ROAD.paths = [...by].filter(([, pb]) => pb).map(([L, pb]) => [pb.build(), L.color]);
    ROAD.key = k;
  }
  return ROAD.paths.map(([path, color]) => full(path, color, W, H));
}
export function notConflict(v, r, id) {
  return h_flex()
    .id(id)
    .flex_none()
    .px(9)
    .h(22)
    .items_center()
    .rounded_full()
    .border(1)
    .border_color("#3a5166")
    .bg("#0b1218e6")
    .text_size(12)
    .font_weight(600)
    .text_color(C.body)
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.falseAlarm(r, cx))
    .child("Not a conflict");
}
// The card's line per collision: who it shares files with, and "Not a conflict".
export function roadRows(v, e) {
  return (e.roads || []).map((r) =>
    h_flex()
      .mt(8)
      .mb(4)
      .gap(10)
      .items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(C.mut).child(Words.roadWords(r, e)))
      .child(notConflict(v, r, "card-road-" + r.id)),
  );
}
// One line: who it belongs with. A name on the map is a click away; a done one is said in brackets.
export function familyRow(v, m, e) {
  const row = h_flex()
    .mt(3)
    .gap(4)
    .items_center()
    .overflow_hidden()
    .whitespace_nowrap()
    .text_size(12.5)
    .text_color(C.dim);
  const word = (t) => div().flex_none().child(t);
  Words.familyLine(e, m).forEach((ph, i) => {
    if (i) row.child(word("·"));
    if (ph.label) row.child(word(ph.label));
    const live = ph.names.filter((n) => !n.done),
      done = ph.names.filter((n) => n.done);
    live.forEach((n, j) => {
      const t = n.nick + (j < live.length - 1 ? "," : "");
      row.child(
        n.here
          ? div()
              .id("fam-" + n.id)
              .flex_none()
              .px(2)
              .rounded(4)
              .text_color(C.body)
              .cursor_pointer()
              .hover((st) => st.bg(C.raise))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => v.select(m.byId[n.id], cx))
              .child(t)
          : word(t).text_color(C.body),
      );
    });
    if (done.length)
      row.child(word(`${live.length ? "(" : ""}${done.map((n) => n.nick).join(", ")} done${live.length ? ")" : ""}`));
    if (ph.after) row.child(word(ph.after));
  });
  return row;
}
