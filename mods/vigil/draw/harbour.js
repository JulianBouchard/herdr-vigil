// The board's harbour: a flag per initiative, and its card.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { cardRight } from "./card.js";
import { full, geoKey, hexRing, pctOf } from "./paths.js";
import { C, LAY, MONO, stop } from "./ui.js";
import * as G from "../model/geo.js";
import * as Isles from "../model/isles.js";
import * as Words from "../model/words.js";

// The harbour: its quay (the disc's outline, faint and moonlit, built once per place) on the open sea, and
// a flag per root on its hex, coloured by kind; a click opens the root's card. The selected one is ringed.
const QUAY = { key: null, paths: [] };
export function harbour(v, m, s, W, H, seen) {
  const b = m.board,
    k = geoKey(m) + "|" + b.c + "/" + b.R;
  if (QUAY.key !== k) {
    const P = pctOf(m.bounds);
    let fill = PathBuilder.fill(),
      line = PathBuilder.stroke(1.6);
    for (const loop of G.groundLoops(b.cells)) {
      const pts = loop.map(([x, y]) => P(x, y));
      fill = fill.add_polygon(pts, true);
      line = line.add_polygon(pts, true);
    }
    QUAY.paths = [
      [fill.build(), C.moon + "0f"],
      [line.build(), C.moon + "55"],
    ];
    QUAY.key = k;
  }
  const out = QUAY.paths.map(([path, color]) => full(path, color, W, H));
  const fh = Math.max(14, Math.min(56, s * 0.95)),
    X = (x) => (x - m.bounds.x0) * s,
    Y = (y) => (y - m.bounds.y0) * s;
  for (const f of b.flags) {
    const x = X(f.x),
      y = Y(f.y);
    if (!seen(x, y)) continue;
    if (v.flag === f.root.id) out.push(hexRing(x, y, s * 0.93, v.band === 0 ? 2 : 3, "#ffffff"));
    out.push(
      div()
        .id("flag-" + f.root.id)
        .absolute()
        .left(x - fh * 0.3)
        .top(y - fh * 0.62)
        .cursor_pointer()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => v.selectFlag(f.root.id, cx))
        .child(flagMark(f.color, fh)),
    );
  }
  return out;
}
// A flag on its mast, `h` px tall: the mast on the left, the cloth at its top.
const flagMark = (color, h) =>
  div()
    .relative()
    .w(h * 0.6)
    .h(h)
    .flex_none()
    .child(
      div()
        .absolute()
        .left(0)
        .top(0)
        .w(Math.max(1.5, h * 0.05))
        .h(h)
        .bg("#c9d6df"),
    )
    .child(
      div()
        .absolute()
        .left(Math.max(1.5, h * 0.05))
        .top(h * 0.04)
        .w(h * 0.52)
        .h(h * 0.34)
        .bg(color),
    );
// A root's card: the remote card's look, its flag in the avatar's place. Fetched: its body and the latest
// two replies (the card keeps the session card's height); not yet: its title and "not fetched".
export function boardCard(v, r) {
  const L = LAY,
    c = Isles.rootCard(r),
    last = c.replies.slice(-2);
  const body = h_flex()
    .id("card")
    .flex_1()
    .max_w(880)
    .gap(20)
    .px(24)
    .pt(18)
    .pb(16)
    .items_start()
    .bg(C.panel)
    .border(1)
    .border_color(C.trim)
    .rounded(14)
    .shadow_lg()
    .on_mouse_down("left", stop)
    .child(div().w(60).h(72).flex().items_center().justify_center().flex_none().child(flagMark(Isles.FLAG[r.kind], 56)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(c.title))
        .when(!!c.who, (el) => el.child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(c.who)))
        .child(
          div()
            .mt(10)
            .text_size(c.fetched ? 16 : 13)
            .line_height(1.3)
            .text_color(c.fetched ? "#b4c3cd" : C.dim)
            .child(Words.clip(c.body, 170)),
        )
        .children(
          last.map((x, i) =>
            h_flex()
              .id("reply-" + i)
              .mt(i ? 4 : 8)
              .gap(8)
              .items_start()
              .min_w(0)
              .child(div().flex_none().text_size(12).font_family(MONO).text_color(C.mut).child(x.who))
              .child(
                div().flex_1().min_w(0).truncate().text_size(12.5).text_color(C.body).child(Words.clip(x.text, 160)),
              ),
          ),
        ),
    );
  return h_flex()
    .absolute()
    .left(L.rail + 2 * L.m)
    .right(cardRight(v))
    .bottom(L.m)
    .justify_center()
    .child(body);
}
