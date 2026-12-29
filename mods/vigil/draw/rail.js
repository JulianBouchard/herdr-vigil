// The rail (left): who needs you, in order.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { beacon } from "./crew.js";
import { ART, C, island, kbd, LAY, MONO, SERIF, stop, strip, stripRule } from "./ui.js";
import * as Words from "../model/words.js";

function railStrip(v) {
  const items = v.railItems(),
    main = items.filter((e) => e.state === "needs");
  const dot = (e) =>
    div()
      .id("rs-" + e.id)
      .size(32)
      .flex()
      .items_center()
      .justify_center()
      .rounded(8)
      .cursor_pointer()
      .bg(v.sel === e.id ? "#1b2a37" : "#00000000")
      .hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop)
      .on_click((ev, cx) => v.railClick(e, ev, cx))
      .child(e.state === "merge" ? div().size(8).rounded(2).bg(C.green) : beacon(e.reason, e.seen, 16));
  const unfold = div()
    .id("rail-unfold")
    .cursor_pointer()
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.toggleRail(cx))
    .child(image(ART + "mark.svg").size(22));
  return strip("rail", unfold, "⌘B", [
    div()
      .text_size(13)
      .font_family(MONO)
      .font_weight(700)
      .text_color(main.length ? C.amber : C.mut)
      .child(String(main.length)),
    stripRule(),
    v_flex()
      .id("rail-strip")
      .flex_1()
      .min_h(0)
      .overflow_y_scroll()
      .items_center()
      .gap(2)
      .children(items.slice(0, 30).map(dot)),
  ]);
}
const sec = (label, n, warm, hint) =>
  h_flex()
    .px(16)
    .pt(14)
    .pb(6)
    .gap(8)
    .items_center()
    .child(
      div()
        .text_size(warm ? 13.5 : 11.5)
        .font_weight(warm ? 600 : 500)
        .text_color(warm ? C.text : C.mut)
        .child(label),
    )
    .child(
      div()
        .text_size(warm ? 13 : 11.5)
        .font_family(MONO)
        .font_weight(700)
        .text_color(warm ? C.amber : C.mut)
        .child(String(n)),
    )
    .child(div().flex_1())
    .when(!!hint, (el) => el.child(kbd(hint)));
// The team's chat, read-only: a section at the rail's foot listing lobby.json's lines, only once
// the file exists (none: null).
export function lobbySection(m) {
  if (!m.lobby) return null;
  return v_flex()
    .id("rail-lobby")
    .child(sec("Lobby", m.lobby.length, false))
    .children(
      m.lobby.map((x, i) =>
        h_flex()
          .id("lobby-" + i)
          .px(12)
          .py(2)
          .gap(6)
          .items_start()
          .child(div().flex_none().text_size(12).font_weight(600).text_color(C.mut).child(x.author))
          .child(
            div().flex_1().min_w(0).text_size(12).line_height(1.4).text_color(C.body).child(Words.clip(x.text, 280)),
          ),
      ),
    );
}
export function rail(v, m) {
  if (!v.railOpen) return railStrip(v);
  const inside = !!v.inside,
    items = v.railItems(),
    main = items.filter((e) => e.state === "needs"),
    merge = items.filter((e) => e.state === "merge");
  const working = m.ents.filter((e) => e.state === "working" && !e.remote && v.onIsle(e));
  const slot = (e) => items.indexOf(e) + 1;
  const row = (e) => {
    const cur = v.sel === e.id && !inside;
    return h_flex()
      .id("ri-" + e.id)
      .gap(10)
      .px(10)
      .py(8)
      .rounded(10)
      .items_start()
      .cursor_pointer()
      .bg(cur ? "#1b2a37" : "#00000000")
      .border(1)
      .border_color(cur ? "#3a5166" : "#00000000")
      .hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop)
      .on_click((ev, cx) => v.railClick(e, ev, cx))
      .child(
        div()
          .mt(2)
          .child(beacon(e.reason, e.seen, 18)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_size(14)
                  .font_weight(600)
                  .text_color(e.seen ? C.mut : C.text)
                  .child(e.nick),
              )
              .when(inside && slot(e) <= 9, (el) => el.child(kbd("⌘" + slot(e))))
              .child(div().text_size(11).font_family(MONO).text_color(C.dim).child(Words.ago(e.wait))),
          )
          .child(
            div()
              .text_size(12.5)
              .line_height(1.35)
              .text_color(e.seen ? C.mut : C.body)
              .child(Words.clip(Words.askOf(e), 84)),
          ),
      );
  };
  const mrow = (e) =>
    h_flex()
      .id("rm-" + e.id)
      .gap(9)
      .px(10)
      .py(5)
      .rounded(8)
      .items_center()
      .cursor_pointer()
      .hover((st) => st.bg(C.raise))
      .bg(v.sel === e.id && !inside ? C.raise : "#00000000")
      .on_mouse_down("left", stop)
      .on_click((ev, cx) => v.railClick(e, ev, cx))
      .child(div().size(8).rounded(2).bg(C.green))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color("#b4c3cd").child(e.nick))
      .when(inside && slot(e) <= 9, (el) => el.child(kbd("⌘" + slot(e))))
      .child(
        div()
          .text_size(11)
          .font_family(MONO)
          .text_color(C.dim)
          .child(`#${e.n?.pr || ""} ${Words.ago(e.wait)}`),
      );
  const status = v.err ? "error" : v.loading && !v.model ? "reading…" : v.staleWords();
  const list = v_flex()
    .id("rail-list")
    .flex_1()
    .min_h(0)
    .overflow_y_scroll()
    .px(6)
    .pb(10)
    .child(sec(main.length ? "Needs you" : "Nothing needs you", main.length || "✦", true, inside ? "⌘]" : "Space"))
    .children(main.map(row))
    .when(!main.length, (el) =>
      el.child(div().px(12).py(4).text_size(12.5).text_color(C.mut).child("The lanterns are down.")),
    )
    .when(merge.length > 0, (el) =>
      el.child(sec("Green, yours to merge", merge.length, false)).children(merge.map(mrow)),
    )
    .child(sec("Working", working.length, false))
    .child(
      div()
        .px(12)
        .text_size(12)
        .line_height(1.6)
        .text_color("#7fb9c0")
        .child(working.map((e) => e.nick).join(" · ") || "nobody"),
    )
    .when(!!m.lobby, (el) => el.child(lobbySection(m)));
  return island("rail")
    .left(LAY.m)
    .top(LAY.m)
    .bottom(LAY.m)
    .w(LAY.rail)
    .flex()
    .flex_col()
    .overflow_hidden()
    .child(
      h_flex()
        .px(16)
        .pt(14)
        .pb(4)
        .gap(8)
        .items_center()
        .child(
          div()
            .id("rail-fold")
            .cursor_pointer()
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => v.toggleRail(cx))
            .child(image(ART + "mark.svg").size(20)),
        )
        .child(div().text_size(15).font_family(SERIF).font_weight(600).text_color(C.text).child("Vigil"))
        .child(div().flex_1())
        .child(
          div()
            .text_size(11)
            .text_color(v.err ? C.red : C.dim)
            .child(status),
        ),
    )
    .when(!!v.isle, (el) =>
      el.child(
        h_flex()
          .id("rail-isle")
          .mx(8)
          .mt(4)
          .px(10)
          .py(6)
          .gap(8)
          .items_center()
          .rounded(8)
          .bg("#16212b")
          .border(1)
          .border_color("#3a5166")
          .cursor_pointer()
          .hover((st) => st.bg("#1d2c39"))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => v.visitIsle(null, cx))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(13)
              .text_color(C.text)
              .child("Only " + v.isle),
          )
          .child(div().text_size(11.5).text_color(C.mut).child("all islands"))
          .child(kbd(v.mods.isle + (m.islands.find((x) => x.name === v.isle)?.n || ""))),
      ),
    )
    .when(inside, (el) =>
      el.child(
        div()
          .id("rail-out")
          .mx(8)
          .mt(4)
          .px(10)
          .py(6)
          .rounded(8)
          .text_size(13)
          .text_color(C.mut)
          .cursor_pointer()
          .hover((st) => st.bg(C.raise))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => v.leave(cx))
          .child("← The map"),
      ),
    )
    .child(list);
}
