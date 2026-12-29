// The right-click menus: a region, a session, the open sea.
import { div } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import { C, MONO, stop } from "./ui.js";
import * as Land from "../model/land.js";
import * as M from "../model/model.js";
import * as Replies from "../model/replies.js";
import * as Words from "../model/words.js";

// A small popup at the pointer: its rows act at once; a row with ▸ opens its list beside it on hover.
const MENU_W = 216,
  SUB_W = 188,
  ROW = 28;
const menuRow = (v, id, label, fn, o = {}) =>
  h_flex()
    .id("rm-" + id)
    .h(ROW)
    .px(10)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .bg(o.on ? C.raise : "#00000000")
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .when(!o.inSub, (el) =>
      el.on_hover((h, cx) => {
        if (h) v.menuSub(o.sub || null, cx);
      }),
    )
    .on_click((_e, cx) => fn(cx))
    .child(
      div()
        .flex_1()
        .min_w(0)
        .text_size(13)
        .text_color(o.dim ? C.mut : C.body)
        .child(label),
    )
    .when(o.right != null, (el) => el.child(o.right))
    .when(!!o.sub, (el) => el.child(div().text_size(11).text_color(C.dim).child("▸")));
const hint = (t) => div().text_size(11.5).font_family(MONO).text_color(C.dim).child(t);
const menuPanel = (id) =>
  div()
    .id(id)
    .absolute()
    .bg("#0e151c")
    .border(1)
    .border_color(C.line)
    .rounded(10)
    .shadow_lg()
    .p(4)
    .on_mouse_down("left", stop)
    .on_mouse_down("right", stop)
    .on_scroll_wheel((_e, cx) => cx.stop_propagation());
const menuHead = (t) => div().px(10).pt(4).pb(6).text_size(11).font_weight(700).text_color(C.mut).child(t);
// a line of text typed in the menu itself: Rename, New island, New region
function menuText(v, title) {
  const u = v.menu,
    W = v.size.width,
    H = v.size.height;
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 48)),
    y = Math.max(8, Math.min(u.y + 2, H - 110));
  return menuPanel("rm-text")
    .left(x)
    .top(y)
    .w(MENU_W + 40)
    .child(
      v_flex()
        .gap(6)
        .p(6)
        .child(div().text_size(11).font_weight(700).text_color(C.mut).child(title))
        .child(
          div()
            .id("rm-input")
            .h(30)
            .px(8)
            .flex()
            .items_center()
            .rounded(7)
            .border(1)
            .border_color("#3a5166")
            .bg(C.ink)
            .child(Input.new(u.text.state).h_full().text_size(13).text_color(C.text)),
        )
        .child(hint("⏎ save · esc cancel")),
    );
}
// Right-click on the sea: one row, a new region there.
export function seaMenu(v) {
  const u = v.menu,
    W = v.size.width,
    H = v.size.height;
  if (u.text) return menuText(v, "NEW REGION HERE");
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)),
    y = Math.max(8, Math.min(u.y + 2, H - ROW - 42));
  return menuPanel("sm")
    .left(x)
    .top(y)
    .w(MENU_W)
    .child(menuHead("OPEN SEA"))
    .child(menuRow(v, "new-region", "New region here…", (cx) => v.menuText("region", cx), { inSub: true }));
}
// Right-click on a crew member: the keys' actions, each row with its key; "Say" lists the lines to send.
export function sessionMenu(v, e) {
  const u = v.menu,
    W = v.size.width,
    H = v.size.height;
  const act = (fn) => (cx) => {
    v.closeMenu(cx);
    fn(cx);
  };
  const wants = e.state === "needs" || e.state === "merge",
    pr = Words.prOf(e),
    live = e.sendable && e.state !== "working";
  const armed = v.doneArm && v.doneArm.id === e.id && Date.now() - v.doneArm.at <= 4000;
  const claude = e.kind === "claude",
    has = (id) => claude || id === "go" || id === "park" || (!e.shell && (id === "seen" || id === "sleep"));
  const rows = [
    ["go", "Go in", act((cx) => v.enter(e, cx)), { right: hint("⏎") }],
    ["seen", "Seen", act((cx) => v.markSeen(e, cx)), { right: hint("."), dim: !wants || e.seen }],
    [
      "sleep",
      e.slept ? "Wake" : "Sleep until news",
      act((cx) => v.sleepToggle(e, cx)),
      { right: hint("z"), dim: !e.slept && !M.canSleep(e) },
    ],
    [
      "park",
      e.parked ? "Back from the Fallows" : "Park on the Fallows",
      act((cx) => v.park(e, cx)),
      { right: hint("p") },
    ],
    ["openpr", "Open the PR", act((cx) => v.act(e, "openpr", cx)), { right: hint("o"), dim: !pr }],
    ["say", "Say", (cx) => v.menuSub("say", cx), { sub: "say", dim: !live }],
    [
      "done",
      armed ? "Click again: we're done here" : "We're done here…",
      (cx) => {
        if (armed) v.closeMenu(cx);
        v.act(e, "done", cx);
      },
      { right: hint("x"), dim: !live },
    ],
  ].filter(([id]) => has(id) && !(v.alone && Replies.ACT[id]?.atlas));
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)),
    h = rows.length * ROW + 34,
    y = Math.max(8, Math.min(u.y + 2, H - h - 8));
  const out = div()
    .absolute()
    .inset_0()
    .child(
      menuPanel("sx")
        .left(x)
        .top(y)
        .w(MENU_W)
        .child(menuHead(Words.clip(e.nick, 28).toUpperCase()))
        .children(rows.map(([id, label, fn, o]) => menuRow(v, id, label, fn, { ...o, on: o.sub && u.sub === o.sub }))),
    );
  if (u.sub === "say" && claude) {
    const items = Replies.replies(v.alone)
      .filter((a) => a.send && a.id !== "done")
      .map((a) => [
        "say-" + a.id,
        a.label,
        act((cx) => v.act(e, a.id, cx)),
        { right: hint(a.k), dim: !live, inSub: true },
      ]);
    const at = rows.findIndex((r) => r[0] === "say"),
      sh = items.length * ROW + 10,
      SW = SUB_W + 40;
    const sx = x + MENU_W + SW + 4 <= W ? x + MENU_W + 2 : x - SW - 2,
      sy = Math.max(8, Math.min(y + 30 + at * ROW - 4, H - sh - 8));
    out.child(
      menuPanel("sx-sub")
        .left(sx)
        .top(sy)
        .w(SW)
        .children(items.map(([id, label, fn, o]) => menuRow(v, id, label, fn, o))),
    );
  }
  return out;
}
export function regionMenu(v, m, p) {
  const u = v.menu,
    W = v.size.width,
    H = v.size.height;
  const row = (id, label, fn, o) => menuRow(v, id, label, fn, o),
    panel = menuPanel;
  const head = menuHead(p.name.toUpperCase());
  if (u.text)
    return menuText(
      v,
      u.text.kind === "rename" ? "RENAME " + p.name.toUpperCase() : "NEW ISLAND FOR " + p.name.toUpperCase(),
    );
  const isles = m.islands.filter((x) => x.name !== p.isle && !x.remote);
  const rows = [
    [
      "mute",
      p.muted ? "Unmute" : "Mute",
      (cx) => {
        v.closeMenu(cx);
        v.toggleMute(p, cx);
      },
      { right: hint("⇧M") },
    ],
    [
      "grow",
      "Grow",
      (cx) => v.regionSize(p, 1, cx),
      { right: hint(p.R < 5 ? `${p.R} → ${p.R + 1}` : "largest"), dim: p.R >= 5 },
    ],
    [
      "shrink",
      "Shrink",
      (cx) => v.regionSize(p, -1, cx),
      { right: hint(p.R > 1 ? `${p.R} → ${p.R - 1}` : "smallest"), dim: p.R <= 1 },
    ],
    [
      "number",
      "Number",
      (cx) => v.menuSub("number", cx),
      { sub: "number", right: hint(p.n ? v.mods.big + p.n : "none") },
    ],
    [
      "color",
      "Randomize colour",
      (cx) => v.regionColor(p, cx),
      { right: div().w(12).h(12).rounded(3).bg(p.color).border(1).border_color("#ffffff22") },
    ],
    [
      "biome",
      "Biome",
      (cx) => v.menuSub("biome", cx),
      { sub: "biome", right: hint(Land.NATURES.includes(p.biome) ? p.biome : "map's") },
    ],
    ["rename", "Rename…", (cx) => v.menuText("rename", cx), {}],
    ["island", "Move to island", (cx) => v.menuSub("island", cx), { sub: "island", right: hint(p.isle) }],
  ];
  if (p.kind === "region" && p.id !== "landing" && p.id !== "fallows") {
    const n = p.ents.length; // only an empty region goes (never the Landing or the Fallows)
    rows.push([
      "remove",
      "Remove region",
      (cx) => v.regionRemove(p, cx),
      { right: hint(n ? `${n} session${n > 1 ? "s" : ""}` : "empty"), dim: n > 0 },
    ]);
  }
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)),
    h = rows.length * ROW + 34,
    y = Math.max(8, Math.min(u.y + 2, H - h - 8));
  const out = div()
    .absolute()
    .inset_0()
    .child(
      panel("rm")
        .left(x)
        .top(y)
        .w(MENU_W)
        .child(head)
        .children(rows.map(([id, label, fn, o]) => row(id, label, fn, { ...o, on: o.sub && u.sub === o.sub }))),
    );
  // the list beside the row that opened it (to the left when the right has no room)
  let items = null;
  if (u.sub === "number")
    items = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
      const holder = m.provs.find((q) => q.n === n);
      return [
        "n" + n,
        `${v.mods.big}${n}  ${holder ? holder.name : ""}`,
        (cx) => v.regionNumber(p, n, cx),
        { on: p.n === n, dim: !holder },
      ];
    });
  if (u.sub === "biome")
    items = Land.NATURES.map((b) => [
      "b-" + b,
      b,
      (cx) => v.regionBiome(p, b, cx),
      { on: p.biome === b, right: div().w(12).h(12).rounded(3).bg(Land.BIOME[b]) },
    ]).concat([
      [
        "b-default",
        "the map's choice",
        (cx) => v.regionBiome(p, null, cx),
        { on: !Land.NATURES.includes(p.biome), dim: true },
      ],
    ]);
  if (u.sub === "island")
    items = isles
      .map((isl) => ["i-" + isl.n, isl.name, (cx) => v.regionIsland(p, isl.name, cx), {}])
      .concat([["i-new", "New island…", (cx) => v.menuText("island", cx), { dim: true }]]);
  if (items) {
    const at = rows.findIndex((r) => r[3].sub === u.sub),
      sh = items.length * ROW + 10;
    const sx = x + MENU_W + SUB_W + 4 <= W ? x + MENU_W + 2 : x - SUB_W - 2,
      sy = Math.max(8, Math.min(y + 30 + at * ROW - 4, H - sh - 8));
    out.child(
      panel("rm-sub")
        .left(sx)
        .top(sy)
        .w(SUB_W)
        .children(items.map(([id, label, fn, o]) => row(id, label, fn, { ...o, inSub: true }))),
    );
  }
  return out;
}
