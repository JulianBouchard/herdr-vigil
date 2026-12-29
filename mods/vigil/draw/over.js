// What lies over the map for a moment: the word at the top, the character in your hand, the fade between two views.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { crew, crewH } from "./crew.js";
import { SEA } from "./tactic.js";
import { C, LAY } from "./ui.js";
import * as G from "../model/geo.js";

export const flashLine = (v) =>
  h_flex()
    .absolute()
    .top(14)
    .left(v.railW() + 2 * LAY.m)
    .right(LAY.m)
    .justify_center()
    .child(
      div()
        .px(14)
        .py(7)
        .rounded(10)
        .bg("#0e151cf2")
        .border(1)
        .border_color(v.flash.tone === "bad" ? "#ff6b5a88" : "#3a5166")
        .text_size(13)
        .text_color(v.flash.tone === "bad" ? "#ffb4a8" : C.text)
        .child(v.flash.text),
    );

export function carried(v, e) {
  const kh = v.band === 0 ? 32 : crewH(v.k * G.SQ3);
  return div()
    .absolute()
    .left(v.drag.x - kh * 0.4)
    .top(v.drag.y - kh * 0.8)
    .w(kh * 0.8)
    .h(kh)
    .opacity(0.85)
    .child(crew(e, kh * 0.4, kh * (56 / 60), kh));
}

export const veil = (on) =>
  div()
    .id("veil")
    .absolute()
    .inset_0()
    .bg(SEA)
    .opacity(on ? 1 : 0)
    .transition("opacity", { duration: 280, easing: "ease-out" });

export const dimmed = () => div().absolute().inset_0().bg("#070c1273");

export const noMapYet = (v) =>
  div()
    .absolute()
    .inset_0()
    .flex()
    .items_center()
    .justify_center()
    .child(
      div()
        .text_size(15)
        .text_color(v.err ? C.red : C.mut)
        .child(v.err ? (v.alone ? "" : "atlas: ") + v.err : "Reading your sessions…"),
    );
