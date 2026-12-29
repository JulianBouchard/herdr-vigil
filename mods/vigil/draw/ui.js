// What every panel shares: colours, fonts, sizes, a key, an island.
import { div } from "gpui-kit";

export const ART = "mods/vigil/art/";
export const C = {
  ink: "#070c12",
  panel: "#0b1622f2",
  trim: "#c8a45a59",
  term: "#2e3440",
  termLine: "#3b4252",
  line: "#20303d",
  raise: "#16212b",
  text: "#e6edf2",
  mut: "#8fa1ad",
  dim: "#5c6d79",
  amber: "#ffb84d",
  ask: "#ffe08a",
  cyan: "#57dbe6",
  green: "#5fd695",
  moon: "#9db8d4",
  red: "#ff6b5a",
  body: "#c2d0d9",
};
export const SERIF = "Iowan Old Style",
  MONO = "JetBrains Mono";
export const LAY = { m: 12, rail: 300, railMin: 52, stats: 272, miniW: 248, miniH: 172, head: 66, foot: 40, card: 196 };
export const paint = (path, color) => globalThis.window.paint_path(path, color);
export const stop = (_e, cx) => cx.stop_propagation();
export const kbd = (k, dark) =>
  div()
    .px(5)
    .rounded(5)
    .border(1)
    .border_color(dark ? "#00000030" : "#2c3e4d")
    .bg(dark ? "#0000001c" : "#1c2935")
    .text_size(11)
    .font_family(MONO)
    .font_weight(600)
    .text_color(dark ? "#1a1204" : C.text)
    .child(k);
export const island = (id) =>
  div()
    .id(id)
    .absolute()
    .bg(C.panel)
    .border(1)
    .border_color(C.trim)
    .rounded(12)
    .shadow_lg()
    .on_mouse_down("left", stop);
// The folded rail (⌘B): the mark, how many need you, one beacon per waiting session (click goes to it).
// The rail and the stats island fold to the same strip: its control on top, its key at the foot.
export const strip = (id, control, key, body) =>
  island(id)
    .left(LAY.m)
    .top(LAY.m)
    .bottom(LAY.m)
    .w(LAY.railMin)
    .flex()
    .flex_col()
    .items_center()
    .overflow_hidden()
    .py(12)
    .gap(6)
    .child(control)
    .children(body)
    .child(div().flex_none().text_size(10).text_color(C.dim).child(key));
export const stripRule = () => div().flex_none().w(24).h(1).bg(C.line);
