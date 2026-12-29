// What the map's parts share: the map itself, the layout's blocks, the loop of a copy that follows the map.
import { Signal } from "./signal.js";

export const LOST_MS = 10000; // an atlas call still unsettled this long past its own timeout never will be: given up
// The layout's nodes for going in (layouts/vigil.json).
export const NODE = {
  map: "vigil-map",
  mid: "vigil-mid",
  side: "vigil-side",
  view: "vigil-view",
  panes: "vigil-panes",
  term: "vigil-term",
  read: "vigil-read",
};
// A layout node by id, in a layout tree.
export const findNode = (n, id) => {
  if (!n || typeof n !== "object") return null;
  if (n.id === id) return n;
  for (const c of n.children || []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
};
// The map copy. The copies around the terminal (head, foot, reader, stats) draw from it: one model, one
// selection. Set in the map's init, so a reload points every copy at the new build's map.
export let MAP = null;
export const setMap = (v) => {
  MAP = v;
};
export const DRAWN = new Signal(); // the map drew: the copies around it redraw if what they show changed
export const BAR = { w: 1400 }; // the bar's width, learned from its size
// A copy's loop: run `check` after every map draw, and once at start; it ends with the copy's build, or
// once `alive` says no (a popup's copy, closed).
export function follow(cx, check, alive = () => true) {
  check(cx);
  cx.spawn(async (cx) => {
    for (;;) {
      await DRAWN.next();
      if (!alive()) return;
      check(cx);
    }
  });
}
// The shell (⌃`): a herdr space named "Shell", its tab shown in a window over the map or a session. Shared
// as `vigil.shell`: { space, tab, pane (the one that had the keyboard last), folder, overlay (the open
// window), back (the space and tab shown before it) }.
export const SHELL = { name: "Shell", key: "vigil.shell", nord: "#2e3440", line: "#434c5e", accent: "#88c0d0" };
// Regions you can move: every one, the Landing and the Fallows too (not another player's).
export const movable = (p) => !!p && (p.kind === "region" || p.kind === "capital");
