// Edge markers: who needs you outside the view.
import { div } from "gpui-kit";
import { beacon } from "./crew.js";
import { C, MONO, stop } from "./ui.js";
import * as Words from "../model/words.js";

// A disc with the beacon, an arrow out toward the session and its wait on the inner side; a count when
// several merged. Hot (unseen, under an hour) breathes; seen is hollow and quiet. Merge lane: small, green.
const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
export function edges(v) {
  const out = [];
  for (const k of v.edgeMarks()) {
    const e = k.ents[0],
      n = k.ents.length,
      quiet = k.merge || e.seen,
      hot = !k.merge && e.lit && e.wait < 3600;
    const D = k.merge ? 20 : 30,
      pulse = (el) => (hot ? el.loop("opacity", { from: 0.5, to: 1, period: 2200 }) : el.opacity(quiet ? 0.7 : 1));
    const at = (d, w, h) => [k.x + k.ux * d - w / 2, k.y + k.uy * d - h / 2];
    const tip =
      n > 1
        ? `${e.nick} +${n - 1}: ${k.ents
            .slice(1, 5)
            .map((x) => x.nick)
            .join(", ")}${n > 5 ? "…" : ""}`
        : e.nick;
    const color = k.merge ? C.green : quiet ? "#3a5166" : (Words.LIGHT[e.reason] || C.amber) + "b3";
    const disc = div()
      .id("edge-" + e.id)
      .absolute()
      .left(k.x - D / 2)
      .top(k.y - D / 2)
      .size(D)
      .rounded_full()
      .bg("#0e151ce6")
      .border(1)
      .border_color(color)
      .flex()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .hover((st) => st.bg(C.raise))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => v.edgeGo(e, cx))
      .child(beacon(k.merge ? "merge" : e.reason, !k.merge && e.seen, k.merge ? 12 : 18));
    if (n > 1)
      disc.child(
        div()
          .absolute()
          .top(-5)
          .right(-7)
          .min_w(15)
          .h(15)
          .px(3)
          .rounded_full()
          .bg(k.merge ? C.green : C.amber)
          .flex()
          .items_center()
          .justify_center()
          .text_size(9.5)
          .font_family(MONO)
          .font_weight(700)
          .text_color("#1a1204")
          .child(String(n)),
      );
    out.push(pulse(disc));
    const [ax, ay] = at(D / 2 + 9, 14, 14),
      arrow = ARROWS[(Math.round(Math.atan2(k.uy, k.ux) / (Math.PI / 4)) + 8) % 8];
    out.push(
      pulse(
        div()
          .absolute()
          .left(ax)
          .top(ay)
          .size(14)
          .flex()
          .items_center()
          .justify_center()
          .text_size(k.merge ? 10 : 12)
          .font_family(MONO)
          .font_weight(700)
          .text_color(k.merge ? C.green : quiet ? C.dim : C.amber)
          .child(arrow),
      ),
    );
    if (!k.merge) {
      const [wx, wy] = at(-(D / 2 + 10), 34, 13);
      out.push(
        div()
          .absolute()
          .left(wx)
          .top(wy - 1)
          .w(34)
          .h(15)
          .flex()
          .items_center()
          .justify_center()
          .child(
            div()
              .px(4)
              .rounded(4)
              .bg("#0e151ce6")
              .text_size(10)
              .font_family(MONO)
              .font_weight(600)
              .text_color(quiet ? C.mut : C.body)
              .child(Words.ago(e.wait)),
          ),
      );
    }
  }
  return out;
}
