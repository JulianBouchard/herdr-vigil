// The card at the foot for the ticket you picked on the island.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  HORDE_W,
  num,
  ageWords,
  trendWords,
  nextWords,
  spark,
  small,
  mono,
  kbd,
  nextTone,
  stop,
  SEL_LINE,
  nowOf,
} from "./horde.js";
import { C, LAY } from "./ui.js";
import * as Words from "../model/words.js";

// `state` is stateWords (words.js) (or a bare state): "waiting 5m" is a call, "waiting on its agent" is work.
function stateTone(state) {
  if (/^(working|waiting on )/.test(state)) return C.cyan;
  if (/^(needs|waiting |just stopped|silent )/.test(state)) return C.amber;
  return /^(merge|green)/.test(state) ? C.green : C.mut;
}
function fighterChip(v, f) {
  return h_flex()
    .id("mc-f-" + f.id)
    .flex_none()
    .max_w(280)
    .gap(6)
    .pl(4)
    .pr(8)
    .py(2)
    .items_center()
    .rounded(8)
    .border(1)
    .border_color("#263645")
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.goFighter(f.id, cx))
    .tooltip(f.why || f.nick)
    .child(div().relative().flex_none().w(30).h(30).child(f.element))
    .child(div().min_w(0).truncate().text_size(12.5).font_weight(600).text_color(C.text).child(f.nick))
    .child(div().min_w(0).truncate().text_size(11).text_color(stateTone(f.state)).child(f.state));
}
export function monsterCard(v, t, m, face, fighters) {
  const L = LAY,
    left = L.rail + 2 * L.m,
    right = v.horde ? HORDE_W + 2 * L.m : L.miniW + 2 * L.m;
  const room = v.size.width - left - right,
    narrow = room < 640,
    tight = room < 500;
  const camp = t.camps.find((c) => c.id === m.camp)?.name || m.camp;
  const meta = [m.id, camp, m.status, ageWords(nowOf(v) - m.created)].filter(Boolean).join(" · ");
  const figure = (value, label) =>
    v_flex()
      .flex_none()
      .child(value.h(26))
      .child(small(label, C.mut, 10.5));
  const big = (text) => div().text_size(20).font_weight(700).text_color(C.text).child(text);
  const figs = h_flex()
    .id("mc-figures")
    .mt(8)
    .gap(tight ? 12 : narrow ? 16 : 24)
    .items_end()
    .child(
      figure(
        h_flex()
          .gap(5)
          .items_end()
          .child(big(num(m.reports)))
          .child(mono("#" + m.rank, C.moon).pb(3)),
        "reports",
      ),
    )
    .child(
      figure(
        h_flex().gap(5).items_end().child(trendWords(m, 20)),
        tight ? `was +${num(m.prev24)}` : `24 h, was +${num(m.prev24)}`,
      ),
    )
    .child(
      figure(
        h_flex()
          .items_end()
          .child(big(String(m.avg))),
        tight ? "a day" : "a day, 7-day",
      ),
    )
    .when(!!m.share, (el) =>
      el.child(
        figure(
          h_flex()
            .items_end()
            .child(big(m.share + "%")),
          tight ? "of all" : "of all new reports",
        ),
      ),
    )
    .when(!!m.blocked, (el) =>
      el.child(
        figure(
          h_flex()
            .items_end()
            .child(big(num(m.blocked))),
          "blocked",
        ),
      ),
    )
    .when(!narrow, (el) =>
      el.child(div().flex_1()).child(
        v_flex()
          .flex_none()
          .gap(2)
          .items_end()
          .child(spark(m.days, 140, 30, "#8fa1ad"))
          .child(small("reports a day, 14 days", C.dim, 10)),
      ),
    );
  const next = h_flex()
    .id("mc-next")
    .mt(10)
    .gap(8)
    .items_center()
    .flex_wrap()
    .child(div().flex_none().size(8).rounded_full().bg(nextTone(m.next.kind)))
    .child(nextWords(m.next, 14).font_weight(650))
    .children((fighters || []).map((f) => fighterChip(v, f)));
  const open = h_flex()
    .id("mc-open")
    .gap(8)
    .pl(10)
    .pr(16)
    .py(7)
    .rounded(10)
    .bg(C.raise)
    .border(1)
    .border_color(SEL_LINE)
    .items_center()
    .cursor_pointer()
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.openUrl(m.url, cx))
    .child(kbd("⏎"))
    .child(div().text_size(14).font_weight(650).text_color("#ffffff").child("Open in Linear"));
  const actions = h_flex()
    .mt(10)
    .gap(8)
    .items_center()
    .child(open)
    .when(!!m.pr, (el) =>
      el.child(
        h_flex()
          .id("mc-pr")
          .gap(7)
          .px(8)
          .py(6)
          .rounded(8)
          .items_center()
          .cursor_pointer()
          .hover((st) => st.bg(C.raise))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => v.openUrl(m.pr.url, cx))
          .child(mono("PR #" + m.pr.number + " ↗", C.text, 12).font_weight(600)),
      ),
    )
    .child(div().flex_1())
    .when(!!m.hold && m.next.kind !== "held", (el) => el.child(small("on hold: " + m.hold, nextTone("held"))));
  const faceW = tight ? 48 : narrow ? 64 : 84;
  const body = h_flex()
    .id("monster-card")
    .flex_1()
    .min_w(0)
    .max_w(880)
    .line_height(1.35)
    .gap(tight ? 10 : narrow ? 14 : 20)
    .px(tight ? 12 : narrow ? 16 : 24)
    .pt(14)
    .pb(14)
    .items_start()
    .bg("#0b1622")
    .border(1)
    .border_color(C.line)
    .rounded(18)
    .shadow_lg()
    .on_mouse_down("left", stop)
    .child(div().flex_none().size(faceW).child(face(m, faceW)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          div()
            .min_w(0)
            .max_h(tight ? 44 : 50)
            .overflow_hidden()
            .text_size(tight ? 16 : 19)
            .line_height(1.3)
            .font_weight(650)
            .text_color(C.text)
            .child(Words.clip(m.title, tight ? 72 : narrow ? 80 : 108)),
        )
        .child(
          div()
            .min_w(0)
            .mt(3)
            .text_size(tight ? 12 : 13)
            .text_color(C.mut)
            .when(!tight, (el) => el.truncate())
            .child(meta),
        )
        .child(figs)
        .child(next)
        .child(actions),
    );
  return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(body);
}
