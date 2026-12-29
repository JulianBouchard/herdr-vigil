// Around the terminal you are in: its head, its foot, and the reader for one without a terminal here.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { avatar } from "./crew.js";
import { C, kbd, MONO, stop } from "./ui.js";
import * as Words from "../model/words.js";

// Inside, the terminal is a block of the Vigil layout (layouts/vigil.json: vigil-in), so it takes the
// keyboard like any terminal; these are the mod blocks around it: its head, its foot, and the reader that
// stands in for the terminal when the session has none here (it runs outside Herdr).
export function termHead(v, e) {
  return h_flex()
    .id("term-head")
    .size_full()
    .px(16)
    .gap(12)
    .items_center()
    .bg(C.term)
    .border_b(1)
    .border_color(C.termLine)
    .child(avatar(e, 40))
    .child(
      v_flex()
        .min_w(0)
        .flex_1()
        // the full title here (room for it); the nickname is for the map's labels
        .child(
          div()
            .truncate()
            .text_size(18)
            .font_weight(650)
            .text_color(C.text)
            .child(e.title || e.nick),
        )
        .child(
          div()
            .truncate()
            .text_size(12)
            .text_color(C.mut)
            .child(Words.whoLine(e, v.homeDir) + (e.address ? " · " + e.address : "")),
        ),
    )
    .when(!e.outside, (el) => {
      const live = e.live || (e.state === "working" ? "working" : null);
      const tone = live === "working" ? C.cyan : e.blocked ? C.ask : null;
      return tone
        ? el.child(div().size(9).rounded_full().bg(tone).loop("opacity", { from: 0.35, to: 1, period: 1600 }))
        : el;
    });
}
export function termRead(v, e, scroll) {
  if (!e.outside)
    return div()
      .size_full()
      .bg(C.term)
      .p(18)
      .text_size(13)
      .text_color(C.mut)
      .child("No terminal address for this session yet.");
  // No terminal here: the recent conversation from its transcript (atlas tail), wrapped and scrollable.
  const s = e.s,
    t = v.tails?.[e.id] || { loading: true, items: [] };
  const msg = (it, i) => {
    const you = it.who === "you";
    return h_flex()
      .id(`tail-${i}`)
      .gap(10)
      .items_start()
      .w_full()
      .child(
        div()
          .w(14)
          .flex_none()
          .text_color(you ? C.amber : C.mut)
          .child(you ? "❯" : "⏺"),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .text_color(you ? "#ffffff" : "#d3dde4")
          .child(it.text),
      );
  };
  const body = t.loading
    ? [div().text_color(C.mut).child("Reading its conversation…")]
    : t.items.length
      ? t.items.map(msg)
      : [
          div()
            .text_color(C.mut)
            .child(t.failed ? "Couldn't read its conversation." : "No messages yet."),
        ];
  return v_flex()
    .size_full()
    .min_h(0)
    .min_w(0)
    .bg(C.term)
    .child(
      h_flex()
        .px(18)
        .py(8)
        .gap(10)
        .items_center()
        .border_b(1)
        .border_color(C.line)
        .text_size(12)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(C.moon)
            .child(
              "Runs outside Herdr: read-only here. " + [Words.base(s.project), s.branch].filter(Boolean).join(" · "),
            ),
        ),
    )
    .child(
      v_flex()
        .id("tail-list")
        .flex_1()
        .min_h(0)
        .min_w(0)
        .overflow_y_scroll()
        .track_scroll(scroll.handle)
        .p(18)
        .gap(14)
        .text_size(13)
        .font_family(MONO)
        .line_height(1.55)
        .children(body)
        // open at the newest message once per load; after that the person scrolls freely
        .on_size_change((_size, cx) => {
          const at = `${e.id}:${t.items.length}`;
          if (!t.loading && t.items.length && scroll.at !== at) {
            scroll.at = at;
            scroll.handle.scroll_to_item(t.items.length - 1);
            cx.notify();
          }
        }),
    );
}
export function termFoot(v, e) {
  const live = e.live || (e.state === "working" ? "working" : null);
  const shift = live === "working" ? `stops ${e.nick}` : e.blocked ? "cancels its prompt" : "goes to the session";
  return h_flex()
    .size_full()
    .px(16)
    .gap(18)
    .items_center()
    .bg(C.term)
    .border_t(1)
    .border_color(C.termLine)
    .text_size(12)
    .text_color(C.dim)
    .child(
      h_flex()
        .id("cue-out")
        .gap(6)
        .items_center()
        .cursor_pointer()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => (v.look ? v.closeLook(cx) : v.leave(cx)))
        .child(kbd("esc"))
        .child(div().text_color(C.text).child("back to the map")),
    )
    .when(e.sendable, (el) => el.child(h_flex().gap(6).items_center().child(kbd("⇧esc")).child(div().child(shift))))
    .child(div().flex_1())
    .when(!!v.flash, (el) =>
      el.child(
        div()
          .text_color(v.flash.tone === "bad" ? C.red : C.amber)
          .truncate()
          .child(v.flash.text),
      ),
    )
    .when(!v.flash, (el) =>
      el.child(h_flex().gap(6).items_center().child(kbd("⌘]")).child(div().child("next that needs you"))),
    );
}
