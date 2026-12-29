// Drawing: the world (terrain, crew), the minimap and the islands (rail, card, stats, terminal frame).
// Every function takes the view `v` and returns elements; handlers call back into `v`. Nothing here keeps
// an element or a cx between renders.
import { div, image, PathBuilder, svg } from "gpui-kit";
import { h_flex, v_flex, Input, Editor, TextView } from "gpui-base";
import * as G from "./geo.js";
import * as M from "./model.js";
import * as Land from "./land.js";
import { vista } from "./vista.js";
import { bannerOf } from "./scene.js";
import * as U from "./units.js";
import * as P from "./people.js";
import { box, LAP, pic } from "./pic.js";
import * as T from "./tactic.js";
import { askUnder } from "./under.js";
import { clearPlates, placeNames, slideIn, spotAt } from "./titles.js";
import { cinders, face, HOT, KIN } from "./cinders.js";
import { HORDE_W } from "./horde.js";

export const ART = "mods/vigil/art/";
export const C = {
  ink: "#070c12", panel: "#0b1622f2", trim: "#c8a45a59", term: "#2e3440", termLine: "#3b4252", line: "#20303d", raise: "#16212b", text: "#e6edf2", mut: "#8fa1ad", dim: "#5c6d79",
  amber: "#ffb84d", ask: "#ffe08a", cyan: "#57dbe6", green: "#5fd695", moon: "#9db8d4", red: "#ff6b5a", body: "#c2d0d9",
};
export const SERIF = "Iowan Old Style", MONO = "JetBrains Mono";
export const LAY = { m: 12, rail: 300, railMin: 52, stats: 272, miniW: 248, miniH: 172, head: 66, foot: 40, card: 196 };
const paint = (path, color) => globalThis.window.paint_path(path, color);
const stop = (_e, cx) => cx.stop_propagation();
export const kbd = (k, dark) => div().px(5).rounded(5).border(1).border_color(dark ? "#00000030" : "#2c3e4d").bg(dark ? "#0000001c" : "#1c2935")
  .text_size(11).font_family(MONO).font_weight(600).text_color(dark ? "#1a1204" : C.text).child(k);
export const island = (id) => div().id(id).absolute().bg(C.panel).border(1).border_color(C.trim).rounded(12).shadow_lg().on_mouse_down("left", stop);

// ------------------------------------------------------------------ crew (three stacked images, one viewBox)
const EYES = { lantern: "up", work: "down", watch: "watch", gaze: "side", sleep: "shut", sit: "shut", flag: "open", idle: "open", hail: "up" };
// Pets: a session's running background agents, at its crew member's feet, each on its own beat so they never
// move together (and not with the crew member's own 900 ms work loop either).
const PET_BEAT = [760, 1010, 1270];
function pets(el, n, kw, kh, still, ghost) {
  const ph = kh * 0.4, pw = ph * (24 / 22);
  const spots = [[kw * 0.5, 0], [kw * 0.5 + pw * 0.78, -ph * 0.08], [-pw * 0.15, ph * 0.04]]; // right, further right, left
  for (let i = 0; i < n; i++) {
    const [dx, dy] = spots[i], top = kh - ph + dy, beat = PET_BEAT[i];
    const P = (f) => image(ART + f).absolute().left(0).top(0).w(pw).h(ph);
    let pet = div().absolute().left(dx).top(top).w(pw).h(ph).opacity(ghost).child(P(`pet-${i}.svg`));
    if (still) pet = pet.child(P("pet-tool-a.svg"));
    else pet = pet.loop("top", { from: top, to: top - ph * 0.07, period: beat * 1.6, easing: "ease-in-out" })
      .child(P("pet-tool-a.svg").loop("opacity", { from: -6, to: 7, period: beat, easing: "linear" }))
      .child(P("pet-tool-b.svg").loop("opacity", { from: 7, to: -6, period: beat, easing: "linear" }));
    el.child(pet);
  }
}
// Props: background work that is not an agent, behind the crew member on its right (a bell, a spyglass), about
// 0.3 of its height. They move only while the session works or waits on them (a loop repaints every frame).
function props(e, cx, gy, kh) {
  const ph = kh * 0.32, pw = ph * (24 / 22), live = e.state === "working", ghost = e.outside ? 0.5 : 1, out = [];
  e.props.forEach((p, i) => {
    const left = cx + kh * 0.4 + i * pw * 0.95, top = gy - kh * 0.2 - ph;
    const P = (f) => image(ART + f).absolute().left(0).top(0).w(pw).h(ph);
    const el = div().absolute().left(left).top(top).w(pw).h(ph).opacity(ghost);
    if (p.prop === "bell") {
      if (live) el.child(P("prop-bell-a.svg").loop("opacity", { from: -6, to: 7, period: 1800, easing: "linear" }))
        .child(P("prop-bell-b.svg").loop("opacity", { from: 7, to: -6, period: 1800, easing: "linear" }));
      else el.child(P("prop-bell-a.svg"));
    } else {
      el.child(P("prop-spy.svg"));
      if (live) el.child(P("prop-spy-glint.svg").loop("opacity", { from: -1.5, to: 1, period: 2600, easing: "ease-in-out" }));
    }
    out.push(el);
  });
  return out;
}
// gx, gy: the ground point in the parent's coordinates; kh: the crew member's height in px
// A rank (model.js treesOf) stands a little taller and wears its tree's colour: a commander the cape, a plume
// and the big clasp; a captain the mantle and the small clasp; everyone in the tree the scarf.
const KIND_SPRITE = { pi: "kind-pi.svg", helix: "kind-helix.svg" };
export function crew(e, gx, gy, kh0, o = {}) {
  const ks = KIND_SPRITE[e.kind]; // not a crew body: its own sprite
  if (ks && !(P.isDrawn(e) && P.isRobot(e))) {
    const s = kh0, el2 = div().absolute().left(gx - s / 2).top(gy - (s * 56) / 60).w(s).h(s);
    if (o.opacity != null) el2.opacity(o.opacity);
    return el2.child(image(ART + ks).absolute().left(0).top(0).w(s).h(s));
  }
  if (P.isDrawn(e)) return P.person(e, gx, gy, kh0 * (M.TIER_SCALE[e.tier] || 1), o);
  const kh = kh0 * (M.TIER_SCALE[e.tier] || 1), kw = kh * 0.8, pose = o.pose || M.pose(e), ghost = e.outside ? 0.5 : 1;
  const L = (f, op = 1) => image(ART + f).absolute().left(0).top(0).w(kw).h(kh).opacity(op);
  const el = div().absolute().left(gx - kw / 2).top(gy - (kh * 56) / 60).w(kw).h(kh);
  if (o.opacity != null) el.opacity(o.opacity);
  const c = e.tier ? e.famColor : null;
  if (e.tier === "commander") el.child(L(`tier-cape-${c}.svg`, ghost));
  else if (e.tier === "captain") el.child(L(`tier-mantle-${c}.svg`, ghost));
  if (e.ctx >= 90) el.child(L("pack.svg", ghost)); // a full pack: context at 90% or more (under the body)
  el.child(L(`body-${e.hood}-${e.tint}.svg`, ghost));
  if (e.tier) el.child(L(`tier-scarf-${c}.svg`, ghost));
  if (e.tier === "commander") el.child(L("tier-clasp-big.svg", ghost)).child(L(`tier-plume-${e.hood}-${c}.svg`, ghost));
  else if (e.tier === "captain") el.child(L("tier-clasp-small.svg", ghost));
  el.child(L(`eyes-${EYES[pose]}.svg`, ghost));
  if (pose === "lantern") el.child(L(`lantern-${M.LIGHT[e.reason] ? e.reason : "finished"}${e.hush ? "-seen" : ""}.svg`));
  else if (pose === "work") {
    if (o.still) el.child(L("work-a.svg"));
    else el.child(L("work-a.svg").loop("opacity", { from: -6, to: 7, period: 900, easing: "linear" }))
      .child(L("work-b.svg").loop("opacity", { from: 7, to: -6, period: 900, easing: "linear" }));
  } else if (pose === "sleep" || pose === "sit" || pose === "flag") el.child(L(`${pose}.svg`));
  if (e.pets && pose !== "sleep") pets(el, e.pets, kw, kh, !!o.still, ghost);
  return el;
}
export const beacon = (reason, seen, size) => image(`${ART}beacon-${M.LIGHT[reason] ? reason : "finished"}${seen ? "-seen" : ""}.svg`).size(size).flex_none();
export const avatar = (e, w) => div().relative().w(w).h(w * 1.2).flex_none().child(crew(e, w / 2, w * 1.12, w * (P.isDrawn(e) ? 0.94 : 1.2), { still: true }));

// ------------------------------------------------------------------ looks per zoom band (Far 0, Mid 1, Near 2)
// A session at a band: at Far a status marker on its hex and no crew member, nearer the crew member in its
// pose. An asleep player's sessions: fog at Far, the sleep pose at Mid and Near.
export function crewLook(e, band) {
  if (band > 0) return { pose: M.pose(e) };
  return { marker: e.state === "needs" ? (e.hush ? "seen" : "lit") : e.state === "merge" ? "merge" : e.state === "working" ? "work" : e.state === "idle" ? "idle" : "fog" };
}
// An island at a band: its coast and its name (shown at Far and Mid). The land is one set of paths for every
// band, so an asleep island (every device of its player offline) is dimmed alike at all three: its tiles
// toward the night (model.js, SLEEP_DIM), its coast and name muted.
export const isleLook = (asleep, band) => ({ coast: C.moon + (asleep ? "26" : "55"), name: band < 2 ? (asleep ? C.dim : "#7f95a6") : null });

// ------------------------------------------------------------------ terrain: a few paths, built once, any zoom
// Paths are built in percentages of the world container, so a zoom only resizes the container: nothing is
// built again until the data changes or a stroke width steps. Building a path crosses into native code
// once per polygon; the elements around the paths are cheap and made each render.
const pctOf = (b) => {
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  return (x, y) => [`${(((x - b.x0) / bw) * 100).toFixed(3)}%`, `${(((y - b.y0) / bh) * 100).toFixed(3)}%`];
};
const hexPct = (P, x, y, rad) => G.hexPoints(x, y, rad).map(([a, c]) => P(a, c));
const geoKey = (m) => [m.bounds.x0, m.bounds.y0, m.bounds.x1, m.bounds.y1].map((n) => n.toFixed(2)).join(",") + "|" + m.provs.map((p) => p.id + p.cells.length).join(",");
const full = (path, color, W, H) => paint(path, color).absolute().left(0).top(0).w(W).h(H);

// Layers, bottom to top: sea marks, the land's shadow, grout, tiles, patches, marks | the focused province |
// province borders (one path per width step) | lakes, the coast.
const TERRAIN = { key: null, under: [], over: [], border: {}, focus: {}, todo: [] };
const BUILD_MS = 12; // one draw may only take so long (about 50 ms, then the app cuts it off): the flat hexes are built over a few
function terrain(v, m, s, W, H) {
  const occ = [...m.cells.values()].map((c) => (c.ent ? 1 : 0)).join("");
  const k = [geoKey(m), m.landKey, occ].join("|");
  if (TERRAIN.key !== k) Object.assign(TERRAIN, terrainSteps(m), { key: k, border: {}, focus: {} });
  for (const began = Date.now(); TERRAIN.todo.length && Date.now() - began < BUILD_MS;) TERRAIN.todo.shift()();
  v.untraced = TERRAIN.todo.length > 0;
  if (v.untraced) return TERRAIN.under.map(([path, color]) => full(path, color, W, H));
  const bw = Math.round(Math.max(2, Math.min(6, s * 0.05))); // the border's width steps; each step is built once
  if (!TERRAIN.border[bw]) TERRAIN.border[bw] = borderPath(m, bw);
  const els = TERRAIN.under.map(([path, color]) => full(path, color, W, H));
  els.push(...ground(v, m, W, H, bw));
  const p = v.band > 0 && m.provOf[v.prov];
  if (p) {
    if (!TERRAIN.focus[p.id]) {
      const P = pctOf(m.bounds);
      let pb = PathBuilder.stroke(1.5);
      for (const c of p.cells) pb = pb.add_polygon(hexPct(P, c.x, c.y, 0.975), true);
      TERRAIN.focus[p.id] = pb.build();
    }
    els.push(full(TERRAIN.focus[p.id], "#dfeaf222", W, H));
  }
  els.push(full(TERRAIN.border[bw], "#0a1118e6", W, H));
  for (const [path, color] of TERRAIN.over) els.push(full(path, color, W, H));
  return els;
}
// Families: their members' hexes as one patch of ground, flat and a little darker (one path for all of
// them, over the marks, under the crew). The selected session's family: the focus stroke around it. A spawn
// tree: one outline around its territory in the tree's colour (a path per tree and width step).
const GROUND = { key: null, paths: [], focus: {}, trees: {} };
function ground(v, m, W, H, bw = 2, linesOnly = false) {
  const k = geoKey(m) + "|" + m.famKey + "|" + m.landKey;
  if (GROUND.key !== k) GROUND.trees = {};
  if (GROUND.key !== k) {
    const P = pctOf(m.bounds), by = new Map(), paths = [];
    const add = (color, pts) => { by.set(color, (by.get(color) || PathBuilder.fill()).add_polygon(pts.map(([x, y]) => P(x, y)), true)); };
    for (const f of m.families) for (const sm of f.seams) { add(sm.color, sm.pts); if (sm.over) add(M.BIOME[sm.over] + "b3", sm.pts); }
    for (const [color, pb] of by) paths.push([pb.build(), color]); // the seams first, in their tiles' colours
    let pb = PathBuilder.fill(), any = false;
    for (const f of m.families) for (const loop of f.loops) { pb = pb.add_polygon(loop.map(([x, y]) => P(x, y)), true); any = true; }
    if (any) paths.push([pb.build(), "#00000024"]);
    Object.assign(GROUND, { key: k, paths, focus: {} });
  }
  const out = linesOnly ? [] : GROUND.paths.map(([path, color]) => full(path, color, W, H));
  const f = (m.byId[v.sel] || {}).fam;
  if (f && f.loops.length) {
    if (!GROUND.focus[f.id]) {
      const P = pctOf(m.bounds);
      let pb = PathBuilder.stroke(1.5);
      for (const loop of f.loops) pb = pb.add_polygon(loop.map(([x, y]) => P(x, y)), true);
      GROUND.focus[f.id] = pb.build();
    }
    out.push(full(GROUND.focus[f.id], "#dfeaf222", W, H));
  }
  const tw = Math.max(1, bw * 0.45); // thin and half-strength: it marks the family without framing it
  for (const t of m.trees || []) {
    if (!t.loops.length) continue;
    const tk = t.root + "@" + tw;
    if (!GROUND.trees[tk]) {
      const P = pctOf(m.bounds);
      let pb = PathBuilder.stroke(tw);
      for (const loop of t.loops) pb = pb.add_polygon(loop.map(([x, y]) => P(x, y)), true);
      GROUND.trees[tk] = pb.build();
    }
    out.push(full(GROUND.trees[tk], M.FAMILY[t.color] + "80", W, H));
  }
  return out;
}
function borderPath(m, width) {
  const P = pctOf(m.bounds);
  let border = PathBuilder.stroke(width);
  for (const c of m.cells.values()) {
    for (let i = 0; i < 3; i++) {
      const nb = m.cells.get(G.key(c.q + G.DIRS[i][0], c.r + G.DIRS[i][1]));
      if (!nb || nb.prov === c.prov) continue;
      const a = G.corner(i, 1), z = G.corner(i + 1, 1), A = P(c.x + a[0], c.y + a[1]), Z = P(c.x + z[0], c.y + z[1]);
      border = border.move_to(A[0], A[1]).line_to(Z[0], Z[1]);
    }
  }
  return border.build();
}
// Short steps, bottom to top; each adds its paths to `under` or `over`.
function terrainSteps(m) {
  const P = pctOf(m.bounds), under = [], over = [], todo = [];
  const polys = (list, color, into) => {
    if (!list.length) return;
    let pb = PathBuilder.fill();
    for (const poly of list) pb = pb.add_polygon(poly.map(([x, y]) => P(x, y)), true);
    into.push([pb.build(), color]);
  };
  const fill = (cells, rad, color) => polys(cells.map((c) => G.hexPoints(c.x, c.y, rad)), color, under);
  const all = [...m.cells.values()];
  // the sea between islands: a few faint wave marks down each strait, away from any coast
  const mine = m.islands.filter((x) => !x.remote);
  if (mine.length > 1) todo.push(() => {
    const b = m.bounds, near = (x, y) => { const [q, r] = G.pxToHex(x, y); return [[0, 0], ...G.DIRS].some(([dq, dr]) => m.cells.has(G.key(q + dq, r + dr))); };
    const span = (i) => { const xs = i.cells.map((c) => c.x); return [Math.min(...xs), Math.max(...xs)]; };
    let waves = PathBuilder.stroke(1.2), anyW = false;
    for (let i = 1; i < mine.length; i++) {
      const x0 = span(mine[i - 1])[1] + 1, x1 = span(mine[i])[0] - 1;
      for (let y = b.y0 + 1.2, row = 0; y < b.y1 - 0.6; y += 2.4, row++) {
        for (let x = x0 + (row % 2) * 1.5; x < x1; x += 3) {
          if (near(x, y)) continue;
          const pts = [[x - 0.45, y], [x - 0.22, y - 0.13], [x, y], [x + 0.22, y - 0.13], [x + 0.45, y]].map(([a, c]) => P(a, c));
          waves = waves.move_to(pts[0][0], pts[0][1]);
          for (const q of pts.slice(1)) waves = waves.line_to(q[0], q[1]);
          anyW = true;
        }
      }
    }
    if (anyW) under.push([waves.build(), "#9db8d41f"]);
  });
  for (const p of m.provs) todo.push(() => fill(p.cells, 1.01, "#0a1118")); // grout between tiles
  for (const p of m.provs) todo.push(() => fill(p.cells, 0.975, p.color));
  // patches of another biome inside a region: the same tile, most of the way to that biome's tint
  const patch = {};
  for (const c of all) if (c.biome !== c.prov.biome) (patch[c.biome] = patch[c.biome] || []).push(c);
  for (const b in patch) todo.push(() => fill(patch[b], 0.975, M.BIOME[b] + "b3"));
  todo.push(() => polys(Land.marks(m.cells), "#00000033", under)); // hills, trees, dunes: flat, a little darker than the tile, one path
  // water: flat, a little darker and bluer than the land; then the coast (thin, moonlit; muted round an
  // asleep island)
  todo.push(() => polys(m.lakes, M.WATER + "99", over));
  for (const p of m.provs) todo.push(() => {
    let pb = PathBuilder.stroke(1.6);
    for (const c of p.cells) G.DIRS.forEach((d, i) => {
      if (m.cells.has(G.key(c.q + d[0], c.r + d[1]))) return;
      const a = G.corner(i, 1), z = G.corner((i + 1) % 6, 1), A = P(c.x + a[0], c.y + a[1]), Z = P(c.x + z[0], c.y + z[1]);
      pb = pb.move_to(A[0], A[1]).line_to(Z[0], Z[1]);
    });
    over.push([pb.build(), isleLook(p.asleep, 0).coast]);
  });
  return { under, over, todo };
}

const hexRing = (cx, cy, rad, width, color) => {
  let pb = PathBuilder.stroke(width);
  pb = pb.add_polygon(G.hexPoints(rad + 4, rad + 4, rad), true);
  return paint(pb.build(), color).absolute().left(cx - rad - 4).top(cy - rad - 4).w(2 * rad + 8).h(2 * rad + 8);
};
const hexGlow = (cx, cy, rad, color) => {
  const P = G.hexPoints(rad + 6, rad + 6, rad), at = (el) => el.absolute().left(0).top(0).w(2 * rad + 12).h(2 * rad + 12);
  return div().absolute().left(cx - rad - 6).top(cy - rad - 6).w(2 * rad + 12).h(2 * rad + 12)
    .child(at(paint(PathBuilder.fill().add_polygon(P, true).build(), color + "2e")))
    .child(at(paint(PathBuilder.stroke(Math.max(6, rad * 0.10)).add_polygon(G.hexPoints(rad + 6, rad + 6, rad * 0.95), true).build(), color + "4d")))
    .child(at(paint(PathBuilder.stroke(Math.max(2, rad * 0.035)).add_polygon(P, true).build(), color)));
};
// The folded rail (⌘B): the mark, how many need you, one beacon per waiting session (click goes to it).
// The rail and the stats island fold to the same strip: its control on top, its key at the foot.
const strip = (id, control, key, body) => island(id).left(LAY.m).top(LAY.m).bottom(LAY.m).w(LAY.railMin).flex().flex_col().items_center().overflow_hidden().py(12).gap(6)
  .child(control).children(body).child(div().flex_none().text_size(10).text_color(C.dim).child(key));
const stripRule = () => div().flex_none().w(24).h(1).bg(C.line);
function railStrip(v, m) {
  const items = v.railItems(), main = items.filter((e) => e.state === "needs");
  const dot = (e, i) => div().id("rs-" + e.id).size(32).flex().items_center().justify_center().rounded(8).cursor_pointer()
    .bg(v.sel === e.id ? "#1b2a37" : "#00000000").hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop).on_click((ev, cx) => v.railClick(e, ev, cx))
    .child(e.state === "merge" ? div().size(8).rounded(2).bg(C.green) : beacon(e.reason, e.seen, 16));
  const unfold = div().id("rail-unfold").cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => v.toggleRail(cx)).child(image(ART + "mark.svg").size(22));
  return strip("rail", unfold, "⌘B", [
    div().text_size(13).font_family(MONO).font_weight(700).text_color(main.length ? C.amber : C.mut).child(String(main.length)),
    stripRule(),
    v_flex().id("rail-strip").flex_1().min_h(0).overflow_y_scroll().items_center().gap(2).children(items.slice(0, 30).map(dot)),
  ]);
}

// ------------------------------------------------------------------ the world container
// What shows depends on the hex's size on screen (v.band): Far 0, Mid 1, Near 2.
// Every name's size and spot at this zoom. The side of its land a name stands on is chosen once per zoom step
// (a twelfth of a doubling) and map, so a pan or a slow zoom neither asks again nor makes names jump.
const NAMES = { m: null, s: 0, tactic: null, step: null, box: null, at: null, of: null }, NAME_STEPS = 12;
export function namesOf(m, s, z, tactic, kh, groundK) {
  if (NAMES.m === m && NAMES.s === s && NAMES.tactic === tactic) return NAMES.of;
  const b = m.bounds, X = (x) => (x - b.x0) * s, Y = (y) => (y - b.y0) * s, flat = z === 0 || tactic, names = new Map();
  if (NAMES.m !== m) NAMES.box = new Map();
  const boxOf = (id, cells, dx, dy) => {
    if (!NAMES.box.has(id)) { const xs = cells().map((c) => c.x), ys = cells().map((c) => c.y); NAMES.box.set(id, xs.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : null); }
    const o = NAMES.box.get(id);
    return o && { x0: X(o[0] - dx), x1: X(o[1] + dx), y0: Y(o[2] - dy), y1: Y(o[3] + dy) };
  };
  const cell = { w: s * 0.87, h: s * 0.8 }, add = (n, cells) => { if (n.box) names.set(n.id, { ...n, cell, cells: cells && cells.map((c) => ({ x: X(c.x), y: Y(c.y) })) }); };
  for (const p of m.provs) {
    if (p.remote) continue;
    const fs = z === 0 ? 12.5 : z === 1 ? 13 : 15, count = z < 2 && p.lit > 0 ? 24 : 0;
    add({ id: p.id, land: p.id, fs, h: fs + 11, w: p.name.length * fs * 0.86 + 46 + (p.n ? 14 : 0) + (p.muted ? 19 : 0) + count, box: boxOf(p.id, () => p.cells, 0.87, 0.8), up: z === 2 && !tactic ? 10 : 4 }, p.cells);
  }
  if (m.islands.length > 1 && z < 2) for (const isl of m.islands) {
    const id = "isle " + isl.name;
    add({ id, land: isl.name, h: 24, w: isl.name.length * 8.5 + (isl.n ? 34 : 12), box: boxOf(id, () => isl.provs.flatMap((p) => p.cells), 0.87, 1.0), below: true });
  }
  const people = m.ents.flatMap((e) => {
    const x = X(e.x), y = Y(e.y) + (flat ? 0 : s * groundK - kh * 0.45), plate = z === 1 && !tactic && e.lit;
    return [{ x, y }, ...(plate ? [-55, 0, 55].map((dx) => ({ x: x + dx, y: y + kh * 0.59 + 10 })) : [])]; // and whoever calls, with the name under you
  }), clear = tactic ? s * 0.72 : z === 0 ? 12 : kh * 0.5;
  const all = [...names.values()], regions = all.filter((n) => !n.below), step = z + ":" + Math.round(Math.log2(s) * NAME_STEPS);
  if (NAMES.m !== m || NAMES.tactic !== tactic || NAMES.step !== step) {
    const hex = { w: s * 0.8 * G.SQ3, h: s * 1.2 }, land = new Map((z < 2 || tactic ? m.provs : []).map((p) => [p.id, p.cells.map((c) => ({ x: X(c.x), y: Y(c.y) }))]));
    const at = placeNames({ names: regions, people, land, hex, clear }), taken = regions.map((n) => ({ ...n, at: at.get(n.id) }));
    // an island's own regions are one land to its name
    const isles = new Map();
    for (const p of z < 2 || tactic ? m.provs : []) isles.set(p.isle, [...(isles.get(p.isle) || []), ...land.get(p.id)]);
    for (const [id, i] of placeNames({ names: all.filter((n) => n.below), people, land: isles, hex, clear, taken })) at.set(id, i);
    Object.assign(NAMES, { step, at });
  }
  const at = new Map(all.map((n) => [n.id, spotAt(n, NAMES.at.get(n.id))]));
  Object.assign(NAMES, { m, s, tactic, of: { names, at, around: { people, clear, others: regions.map((n) => n.box) } } });
  return NAMES.of;
}
export const crewH = (hex) => Math.max(16, Math.min(120, P.hasCrew() ? hex * 0.32 + 5 : hex * 0.44));
export function world(v, m) {
  const s = v.k, b = m.bounds, W = (b.x1 - b.x0) * s, H = (b.y1 - b.y0) * s, hex = s * G.SQ3, z = v.band;
  const X = (x) => (x - b.x0) * s, Y = (y) => (y - b.y0) * s;
  const { left, top } = v.worldOrigin();
  const glide = Date.now() < v.glideUntil; // a glide keeps its duration while it runs, so a hover redraw does not cut it
  // Only a camera glide (Space, a jump) animates the container. Zoom and pan must not: the content is laid
  // out at the new scale at once, and an animated container lags a frame behind it (a double image).
  let w = div().id("world").absolute().left(left).top(top).w(W).h(H);
  if (glide) w = w.transition("left", { duration: 380, easing: "ease-in-out" }).transition("top", { duration: 380, easing: "ease-in-out" });
  // only what is on screen is made (all of it while a glide runs: the container slides under it)
  const pad = 170, sw = v.size.width, sh = v.size.height;
  const seen = (x, y) => glide || (x + left > -pad && x + left < sw + pad && y + top > -pad && y + top < sh + pad);
  const tactic = !!v.tactic, mapKey = geoKey(m) + "|" + m.landKey;
  let land = null; // the baked landscape, or the tactical board; without either, the flat hexes
  if (tactic || (v.land && v.land.man)) {
    v.untraced = false;
    askUnder(v, m, mapKey);
    const under = box(div(), 0, 0, W, H).child(v.under);
    land = tactic ? T.board(v, under) : vista(v, m, under, seen);
  }
  if (!land) {
    // while the flat hexes are still being built, the sessions wait for a later draw
    w = w.children(terrain(v, m, s, W, H));
    if (v.untraced) return w;
  }
  w = w.children(land || []);
  if (land && !tactic) w = w.children(ground(v, m, W, H, Math.round(Math.max(2, Math.min(6, s * 0.05))), true));
  if (m.roads.length) w = w.children(roadPaths(v, m, s, W, H));
  const kh = crewH(hex), groundK = land ? 0.34 : 0.26;
  if (m.board) w = w.children(harbour(v, m, s, W, H, seen));
  // region names, with the digit that flies there (and a warm count when far out): on a plaque in the
  // region's colour above it; below or beside it where another name or a session stands
  const { names, at: places, around } = namesOf(m, s, z, tactic, kh, groundK);
  const shown = { x0: -left + v.railW() + 34, x1: -left + sw - 12, y0: -top + 12, y1: -top + sh - 12 }, spotOf = (id) => { const n = names.get(id); return slideIn(places.get(id), n, shown, around); };
  for (const p of m.provs) {
    if (p.remote) continue;
    if (!names.has(p.id)) continue;
    const { fs, h: ph } = names.get(p.id), [px, ly] = spotOf(p.id);
    if (!seen(px, ly)) continue;
    const on = p.id === v.prov, movable = p.kind === "region" || p.kind === "capital", mute = p.muted, color = mute || p.kind === "fallows" ? "#a9a296" : bannerOf(p);
    // the name is the region's handle: drag it to move the region; right-click opens its menu
    const name = h_flex().id("pn-" + p.id).h(ph).gap(7).items_center().px(10).rounded(5).bg(on ? "#0a1420e6" : "#0a1420a6").border(1).border_color(on ? color : color + "73")
      .child(div().size(7).rounded(2).bg(color))
      .child(div().text_size(fs).font_family(SERIF).font_weight(600).text_color(on ? "#ffffff" : mute ? "#aeb9c2" : "#e8eef2").whitespace_nowrap().child(p.name.toUpperCase().split("").join("\u200a")))
      .when(!!p.n, (el) => el.child(div().text_size(10.5).font_family(MONO).font_weight(700).text_color(on ? color : "#8b9ba6").child(String(p.n))))
      .when(mute, (el) => el.child(image(ART + "muted.svg").size(12).flex_none()))
      .when(z < 2 && p.lit > 0, (el) => el.child(div().px(5).rounded_full().bg(C.amber).text_size(11).font_family(MONO).font_weight(700).text_color("#1a1204").child(String(p.lit))));
    if (movable) name.cursor_grab().on_mouse_down("left", (ev, cx) => { cx.stop_propagation(); v.regionPress(p, ev, cx, true); })
      .on_mouse_down("right", (ev, cx) => { cx.stop_propagation(); v.openMenu(p, ev, cx); });
    w.child(h_flex().absolute().left(px - 200).top(ly).w(400).h(ph).justify_center().items_center().child(name));
  }
  // island names out in the sea by each island, when there is more than one (Far and Mid)
  if (m.islands.length > 1 && z < 2) {
    for (const isl of m.islands) {
      if (!names.has("isle " + isl.name)) continue;
      const [ix, iy] = spotOf("isle " + isl.name);
      if (!seen(ix, iy)) continue;
      const on = v.isle === isl.name, look = isleLook(isl.asleep, z);
      w.child(h_flex().absolute().left(ix - 160).top(iy).w(320).h(24).justify_center().items_center().gap(7)
        .when(!!isl.n, (el) => el.child(div().text_size(11).font_family(MONO).font_weight(700).text_color(on ? C.moon : "#5c6d79").child(isl.n <= 9 ? v.mods.isle + isl.n : "")))
        .child(div().text_size(z === 0 ? 17 : 15).font_family(SERIF).font_weight(500).text_color(land ? (on ? "#ffffff" : isl.asleep ? "#a9c3d4" : "#d5e6f0") : on ? "#dfeaf2" : look.name).child(isl.name)));
    }
  }
  // a region being dragged: its outline where it would land (red where it would cover another)
  if (v.rdrag) {
    const t = v.rdrag, p = m.provOf[t.id];
    let pb = PathBuilder.stroke(2);
    for (const [q, r] of t.cells) { const [x, y] = G.px(q, r); pb = pb.add_polygon(G.hexPoints(X(x), Y(y), s * 0.96), true); }
    w.child(full(pb.build(), t.ok ? "#ffffffb3" : "#ff6b5ab3", W, H));
    const [x, y] = G.px(t.c[0], t.c[1]);
    w.child(h_flex().absolute().left(X(x) - 150).top(Y(y) - 11).w(300).h(22).justify_center()
      .child(div().px(8).rounded_full().bg("#070c12d9").text_size(12.5).font_weight(600).text_color(t.ok ? "#ffffff" : "#ffb4a8")
        .child(p.name + (t.isle && t.isle.name !== p.isle ? " → " + t.isle.name : ""))));
  }
  const drag = v.drag && v.drag.moved ? v.drag.id : null;
  const selFam = (m.byId[v.sel] || {}).fam; // a family member selected: the crew outside it step back
  const fadeOf = (e) => (drag === e.id ? 0.3 : selFam && e.fam !== selFam ? 0.7 : 1);
  if (tactic) w.children(T.tiles(v, m, s, hex, seen, X, Y, fadeOf));
  const wild = m.wilds && !tactic ? cinders(v, m, s, X, Y, seen, kh) : null; // the island of monsters
  if (wild) w.children(wild.things).children(wild.names);
  const ents = tactic ? [] : m.ents.slice().sort((a, c) => a.y - c.y), banners = [], calls = []; // back to front, like the land
  const cs = Math.max(18, Math.min(40, kh * 0.52)), signUp = kh * (P.hasCrew() ? 1.20 : 0.98) + cs * (P.hasCrew() ? 0.92 : 0.72);
  const plated = clearPlates(z !== 1 ? [] : ents.filter((e) => e.lit).sort((a, b) => (b.wait || 0) - (a.wait || 0))
    .map((e) => { const gy = Y(e.y) + s * groundK; return { id: e.id, x: X(e.x), plate: gy + kh * 0.14, sign: gy - signUp }; }), { w: 118, h: 18 }, { w: cs, h: cs });
  for (const e of ents) {
    const cx = X(e.x), cy = Y(e.y), gy = cy + s * groundK, sel = v.sel === e.id, hov = v.hover === e.cell;
    if (!seen(cx, cy)) continue;
    const L = U.lookOf(e), fade = fadeOf(e);
    if (z === 0) {
      w.children(U.token(v, e, cx, cy, s, { opacity: fade }));
      if (sel || hov) {
        w.child(hexRing(cx, cy, s * 0.95, sel ? 2 : 1.5, sel ? "#ffffff" : "#ffffff88"));
        w.child(h_flex().absolute().left(cx - 140).top(cy + s + 5).w(280).justify_center().child(U.banner(v, e, L, 100, { sel, hov })));
      }
      continue;
    }
    if (L.kind === "call") w.child(hexGlow(cx, cy, s * 0.93, L.ring).loop("opacity", { from: 0.35, to: 1, period: 1900 }));
    if (sel) w.child(hexRing(cx, cy, s * 0.93, 3, "#ffffff"));
    else if (hov) w.child(hexRing(cx, cy, s * 0.93, 2, "#ffffff99"));
    w.children(U.ring(L, cx, gy, kh, { sel }));
    if (z === 2 || sel || hov) {
      // PR pennants on a mast, and the props
      const shown = M.PR_ORDER.filter((k) => e.prs.some((p) => p.status === k)).slice(0, 3);
      if (shown.length) {
        const mx = cx - kh * 0.62, my = gy, fw = Math.max(11, kh * 0.24), fh = fw * 0.62, mast = kh * 0.42 + shown.length * (fh + 2);
        w.child(div().absolute().left(mx).top(my - mast).w(2).h(mast).bg("#f1e6cc"));
        shown.forEach((k, i) => w.child(div().absolute().left(mx + 2).top(my - mast + i * (fh + 2)).w(fw).h(fh).bg(M.PR_COLOR[k]).border(1).border_color("#0a1420a0")));
        if (e.prs.length > 1) w.child(div().absolute().left(mx - 15).top(my - mast - 2).text_size(10.5).font_family(MONO).font_weight(700).text_color("#ffffff").child(String(e.prs.length)));
      }
      if (e.props.length) w.children(P.hasCrew() ? P.watches(e, cx, gy, kh) : props(e, cx, gy, kh));
    }
    if (e.done) { // done: a small green pennant on the hex, left of the crew member (no PR mast is left)
      const ph = kh * 0.6, pw = ph * (16 / 25);
      w.child(pic(ART + "pennant.svg", cx - kh * 0.72, gy - ph, pw, ph));
    }
    w.child(crew(e, cx, gy, kh, { pose: L.kind === "call" ? "hail" : crewLook(e, z).pose, opacity: fade < 1 ? fade : null, still: e.shell }));
    if (L.kind === "call") {
      calls.push(...U.call(e, L, cx, gy - signUp, cs, e.wait < 3600));
    }
    const digit = v.cmdHeld && e.prov.id === v.prov && e.num <= 9;
    if (z === 2 || sel || hov || plated.has(e.id) || digit) (L.kind === "call" || sel || hov ? calls : banners).push(h_flex().absolute().left(cx - 160).top(gy + kh * 0.14).w(320).justify_center().items_center().gap(4)
      .when(digit, (el) => el.child(div().size(20).rounded_full().border(1).border_color(C.moon).bg("#0b1218").flex().items_center().justify_center()
        .text_size(11).font_family(MONO).font_weight(700).text_color(C.moon).child(String(e.num))))
      .when(z === 2 || sel || hov || plated.has(e.id), (el) => el.child(U.banner(v, e, L, hex, { sel, hov, tight: hex < 125 && U.someoneBelow(e, ents) }))));
    else if (z === 1 && e.shell) banners.push(h_flex().absolute().left(cx - 20).top(gy + kh * 0.08).w(40).justify_center() // no plates this far out: the mark alone
      .child(div().px(3).rounded(4).bg("#0a1420b3").child(U.signOf(L, 12))));
  }
  w.children(banners).children(calls); // every name over every crew member, and whoever calls you over all of it
  // a collision road offers "Not a conflict" at its middle while one of its ends is selected or pointed at
  for (const r of m.roads) {
    if (!M.roadLoud(r, v.sel, v.hover)) continue;
    const [[ax, ay], [bx, by]] = M.roadPath(r), mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (!seen(X(mx), Y(my))) continue;
    w.child(h_flex().absolute().left(X(mx) - 110).top(Y(my) - 12).w(220).h(24).justify_center().items_center()
      .child(notConflict(v, r, "road-" + r.id).tooltip(M.roadWords(r, r.from))));
  }
  return w;
}

// ------------------------------------------------------------------ minimap (bottom right): provinces, dots, the view
const MINI = { key: null, paths: new Map(), water: null }; // each region's shape, traced when first drawn
export function minimap(v, m) {
  const L = LAY, cw = L.miniW - 18, ch = L.miniH - 44, b = m.bounds, bw = b.x1 - b.x0, bh = b.y1 - b.y0; // the whole world: your land and the other players' islands
  const k = Math.min(cw / bw, ch / bh), ox = (cw - bw * k) / 2, oy = (ch - bh * k) / 2;
  v.mini = { k, ox, oy, x: v.size.width - L.m - L.miniW + 9, y: v.size.height - L.m - L.miniH + 35, w: cw, h: ch };
  const X = (x) => ox + (x - b.x0) * k, Y = (y) => oy + (y - b.y0) * k;
  const canvas = div().id("mini-canvas").relative().w(cw).h(ch).rounded(8).bg(v.land ? "#12466a" : C.ink).overflow_hidden()
    .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); v.miniPress(e, cx); });
  const mk = [k.toFixed(4), b.x0.toFixed(3), b.y0.toFixed(3), m.landKey].join("|");
  if (MINI.key !== mk) Object.assign(MINI, { key: mk, paths: new Map(), water: null });
  const region = (p, color, opacity) => {
    if (!MINI.paths.has(p.id)) {
      let pb = PathBuilder.fill();
      for (const c of p.cells) pb = pb.add_polygon(G.hexPoints(X(c.x), Y(c.y), k * 1.02), true);
      MINI.paths.set(p.id, pb.build());
    }
    canvas.child(paint(MINI.paths.get(p.id), color).absolute().left(0).top(0).w(cw).h(ch).opacity(opacity));
  };
  const man = v.land && v.land.man, focus = m.provOf[v.prov];
  if (man) for (const c of man.chunks) { if (c.level === man.levels - 1) canvas.child(pic(v.land.dir + c.file, X(c.x), Y(c.y), c.size * k + LAP, c.size * k + LAP, man.ppu * c.size / 2 ** c.level)); }
  if (man && focus) region(focus, bannerOf(focus), 0.45); // the land's own picture shows the rest
  if (!man) {
    for (const p of m.provs) region(p, p.color, p.id === v.prov ? 1 : 0.8);
    if (!MINI.water) { // lakes, faint
      let wb = PathBuilder.fill();
      for (const poly of m.lakes) wb = wb.add_polygon(poly.map(([x, y]) => [X(x), Y(y)]), true);
      MINI.water = wb.build();
    }
    canvas.child(paint(MINI.water, M.WATER + "b3").absolute().left(0).top(0).w(cw).h(ch));
  }
  const dots = (list, r, color, stroke) => {
    if (!list.length) return;
    let pb = stroke ? PathBuilder.stroke(1.6) : PathBuilder.fill();
    for (const e of list) pb = pb.add_polygon(G.hexPoints(X(e.x), Y(e.y), r), true);
    canvas.child(paint(pb.build(), color).absolute().left(0).top(0).w(cw).h(ch));
  };
  dots(m.ents.filter((e) => e.state !== "needs" || e.rests || e.remote), 1.9, man ? "#ffffffcc" : "#9fb0bcb3"); // amber is your own: another player's light is theirs
  dots(m.ents.filter((e) => e.state === "needs" && !e.rests && !e.lit && !e.remote), 2.6, C.amber, true);
  dots(m.ents.filter((e) => e.lit && !e.remote), 3.2, C.amber);
  const w = m.wilds, beasts = w ? w.monsters : [];
  dots(beasts.filter((b) => !(b.mover && b.mover <= 5)), 1.5, "#d98a78");
  dots(beasts.filter((b) => b.mover && b.mover <= 5), 2.6, HOT);
  const sel = m.byId[v.sel] || (w && w.byId[v.monster]);
  if (sel) dots([sel], 4.6, "#ffffff", true);
  { // what the window shows now (the map's part of it: right of the rail); clipped to the canvas
    const s = v.k, vw = v.size.width - L.rail - 2 * L.m, vh = v.size.height, c = v.cam;
    const cl = (n, hi) => Math.max(1, Math.min(hi - 1, n));
    const rx = cl(X(c.x - vw / 2 / s), cw), ry = cl(Y(c.y - vh / 2 / s), ch), rx1 = cl(X(c.x + vw / 2 / s), cw), ry1 = cl(Y(c.y + vh / 2 / s), ch);
    canvas.child(paint(PathBuilder.stroke(1.5).add_polygon([[rx, ry], [rx1, ry], [rx1, ry1], [rx, ry1]], true).build(), "#ffffffcc")
      .absolute().left(0).top(0).w(cw).h(ch));
  }
  const btn = (id, icon, on, click) => div().id(id).w(24).h(20).rounded(6).bg(on ? C.amber : C.raise).flex().items_center().justify_center()
    .cursor_pointer().hover((st) => st.bg(on ? "#ffc875" : "#24384a")).on_mouse_down("left", stop).on_click((_e, cx) => click(cx))
    .child(svg(ART + icon).size(13).flex_none().text_color(on ? "#1a1204" : C.text));
  return island("minimap").right(L.m).bottom(L.m).w(L.miniW).h(L.miniH).p(8).child(v_flex().gap(6)
    .child(h_flex().items_center().gap(4).pl(4)
      .child(div().flex_1().text_size(10.5).font_weight(600).text_color(C.mut).child(["FAR", "MID", "NEAR"][v.band] + (v.isle ? " · " + v.isle.toUpperCase() : "")))
      .child(btn("mini-tactic", "tactic.svg", v.tactic, (cx) => v.toggleTactic(cx)).tooltip(v.tactic ? "Back to the landscape (t)" : "Tactical view: who needs what (t)"))
      .child(btn("mini-help", "help.svg", v.showHelp, (cx) => v.toggleHelp(cx)).tooltip("Help (?)"))
      .child(btn("mini-out", "minus.svg", false, (cx) => v.zoomStep(-1, cx))).child(btn("mini-in", "plus.svg", false, (cx) => v.zoomStep(1, cx))))
    .child(canvas));
}

// ------------------------------------------------------------------ the rail (left): who needs you, in order
const sec = (label, n, warm, hint) => h_flex().px(16).pt(14).pb(6).gap(8).items_center()
  .child(div().text_size(warm ? 13.5 : 11.5).font_weight(warm ? 600 : 500).text_color(warm ? C.text : C.mut).child(label))
  .child(div().text_size(warm ? 13 : 11.5).font_family(MONO).font_weight(700).text_color(warm ? C.amber : C.mut).child(String(n)))
  .child(div().flex_1()).when(!!hint, (el) => el.child(kbd(hint)));
// The Slack lobby, read-only: a section at the rail's foot listing lobby.json's lines, only once
// the file exists (none: null).
export function lobbySection(m) {
  if (!m.lobby) return null;
  return v_flex().id("rail-lobby").child(sec("Lobby", m.lobby.length, false)).children(m.lobby.map((x, i) =>
    h_flex().id("lobby-" + i).px(12).py(2).gap(6).items_start()
      .child(div().flex_none().text_size(12).font_weight(600).text_color(C.mut).child(x.author))
      .child(div().flex_1().min_w(0).text_size(12).line_height(1.4).text_color(C.body).child(M.clip(x.text, 280)))));
}
export function rail(v, m) {
  if (!v.railOpen) return railStrip(v, m);
  const inside = !!v.inside, items = v.railItems(), main = items.filter((e) => e.state === "needs"), merge = items.filter((e) => e.state === "merge");
  const working = m.ents.filter((e) => e.state === "working" && !e.remote && v.onIsle(e));
  const slot = (e) => items.indexOf(e) + 1;
  const row = (e) => {
    const cur = v.sel === e.id && !inside;
    return h_flex().id("ri-" + e.id).gap(10).px(10).py(8).rounded(10).items_start().cursor_pointer()
      .bg(cur ? "#1b2a37" : "#00000000").border(1).border_color(cur ? "#3a5166" : "#00000000").hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop).on_click((ev, cx) => v.railClick(e, ev, cx))
      .child(div().mt(2).child(beacon(e.reason, e.seen, 18)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(14).font_weight(600).text_color(e.seen ? C.mut : C.text).child(e.nick))
          .when(inside && slot(e) <= 9, (el) => el.child(kbd("⌘" + slot(e))))
          .child(div().text_size(11).font_family(MONO).text_color(C.dim).child(M.ago(e.wait))))
        .child(div().text_size(12.5).line_height(1.35).text_color(e.seen ? C.mut : C.body).child(M.clip(M.askOf(e), 84))));
  };
  const mrow = (e) => h_flex().id("rm-" + e.id).gap(9).px(10).py(5).rounded(8).items_center().cursor_pointer().hover((st) => st.bg(C.raise))
    .bg(v.sel === e.id && !inside ? C.raise : "#00000000")
    .on_mouse_down("left", stop).on_click((ev, cx) => v.railClick(e, ev, cx))
    .child(div().size(8).rounded(2).bg(C.green))
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color("#b4c3cd").child(e.nick))
    .when(inside && slot(e) <= 9, (el) => el.child(kbd("⌘" + slot(e))))
    .child(div().text_size(11).font_family(MONO).text_color(C.dim).child(`#${(e.n || {}).pr || ""} ${M.ago(e.wait)}`));
  const status = v.err ? "error" : v.loading && !v.model ? "reading…" : v.staleWords();
  const list = v_flex().id("rail-list").flex_1().min_h(0).overflow_y_scroll().px(6).pb(10)
    .child(sec(main.length ? "Needs you" : "Nothing needs you", main.length || "✦", true, inside ? "⌘]" : "Space"))
    .children(main.map(row))
    .when(!main.length, (el) => el.child(div().px(12).py(4).text_size(12.5).text_color(C.mut).child("The lanterns are down.")))
    .when(merge.length > 0, (el) => el.child(sec("Green, yours to merge", merge.length, false)).children(merge.map(mrow)))
    .child(sec("Working", working.length, false))
    .child(div().px(12).text_size(12).line_height(1.6).text_color("#7fb9c0").child(working.map((e) => e.nick).join(" · ") || "nobody"))
    .when(!!m.lobby, (el) => el.child(lobbySection(m)));
  return island("rail").left(LAY.m).top(LAY.m).bottom(LAY.m).w(LAY.rail).flex().flex_col().overflow_hidden()
    .child(h_flex().px(16).pt(14).pb(4).gap(8).items_center()
      .child(div().id("rail-fold").cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => v.toggleRail(cx)).child(image(ART + "mark.svg").size(20)))
      .child(div().text_size(15).font_family(SERIF).font_weight(600).text_color(C.text).child("Vigil"))
      .child(div().flex_1()).child(div().text_size(11).text_color(v.err ? C.red : C.dim).child(status)))
    .when(!!v.isle, (el) => el.child(h_flex().id("rail-isle").mx(8).mt(4).px(10).py(6).gap(8).items_center().rounded(8).bg("#16212b")
      .border(1).border_color("#3a5166").cursor_pointer().hover((st) => st.bg("#1d2c39")).on_mouse_down("left", stop).on_click((_e, cx) => v.visitIsle(null, cx))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(C.text).child("Only " + v.isle))
      .child(div().text_size(11.5).text_color(C.mut).child("all islands")).child(kbd(v.mods.isle + ((m.islands.find((x) => x.name === v.isle) || {}).n || "")))))
    .when(inside, (el) => el.child(div().id("rail-out").mx(8).mt(4).px(10).py(6).rounded(8).text_size(13).text_color(C.mut).cursor_pointer()
      .hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => v.leave(cx)).child("← The map")))
    .child(list);
}

// ------------------------------------------------------------------ what to do: one filled button, the rest quiet
function buttons(v, e, inside) {
  const P = M.primary(e, inside), t = M.tone(e);
  const row = h_flex().gap(4).items_center().flex_wrap();
  if (P) {
    const bg = P.enter && t !== "green" && t !== "warm" ? C.raise : t === "green" ? C.green : t === "warm" ? C.amber : C.raise;
    const dark = bg !== C.raise;
    row.child(h_flex().id("pri").gap(8).pl(10).pr(16).py(8).mr(8).rounded(10).bg(bg).border(1).border_color(dark ? bg : "#3a5166").items_center().cursor_pointer()
      .on_mouse_down("left", stop).on_click((_e, cx) => (P.enter ? v.enter(e, cx) : v.act(e, P.act, cx)))
      .child(kbd(P.k, dark)).child(div().text_size(15).font_weight(650).text_color(dark ? "#1a1204" : "#ffffff").child(P.label)));
  }
  const alts = [];
  if (!inside && P && !P.enter) alts.push({ k: "⏎", label: "go in", fn: (cx) => v.enter(e, cx) });
  if (e.sendable && e.state !== "working") for (const a of M.suggested(e).filter((a) => !P || a.id !== P.act).slice(0, P && !P.enter ? 1 : 2)) alts.push({ k: a.k, label: a.label, fn: (cx) => v.act(e, a.id, cx) });
  if (!inside && (e.state === "needs" || e.state === "merge")) alts.push({ k: ".", label: "later", fn: (cx) => v.markSeen(e, cx) });
  alts.push({ k: ";", label: v.more ? "less" : "⋯", fn: (cx) => { v.more = !v.more; v.redraw(cx); } });
  alts.forEach((a, i) => row.child(h_flex().id("alt-" + i).gap(5).px(6).py(5).rounded(8).items_center().cursor_pointer().hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop).on_click((_e, cx) => a.fn(cx))
    .when(v.keysShown, (el) => el.child(kbd(a.k))).child(div().text_size(13).text_color(C.mut).child(a.label))));
  const out = v_flex().gap(10).child(row);
  if (v.more) {
    const all = h_flex().gap(5).flex_wrap().pt(10).border_t(1).border_color("#18232d");
    const chip = (id, k, label, fn, off) => all.child(h_flex().id(id).gap(5).px(7).py(3).rounded(8).border(1).border_color("#263645").items_center()
      .opacity(off ? 0.4 : 1).cursor_pointer().hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => { if (!off) fn(cx); })
      .child(kbd(k)).child(div().text_size(12.5).text_color("#c9d6df").child(label)));
    if (e.kind === "claude") for (const a of M.replies(v.alone)) chip("all-" + a.id, a.k, a.label, (cx) => v.act(e, a.id, cx), a.open ? !e.prs.length : !e.sendable);
    if (!inside) {
      chip("all-seen", ".", "seen, later", (cx) => v.markSeen(e, cx), !(e.state === "needs" || e.state === "merge"));
      chip("all-park", "p", e.parked ? "unpark" : "park", (cx) => v.park(e, cx), false);
    }
    out.child(all);
  }
  return out;
}

// ------------------------------------------------------------------ the card (map, selected): who → what it wants → the one thing
// The ticket a session fights, on its card: a click goes to the monster.
const foeRow = (v, b) => h_flex().id("foe").mt(6).gap(7).items_center().min_w(0).cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => v.selectMonster(b.id, cx))
  .child(face(b, 24)).child(div().flex_none().text_size(12).font_family(MONO).font_weight(700).text_color(KIN[b.species]).child(b.id))
  .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(C.body).child(b.title)).child(div().flex_none().text_size(12).text_color(C.mut).child(b.next.text));
const cardRight = (v) => (v.horde ? HORDE_W : LAY.miniW) + 2 * LAY.m; // clear of the minimap, or of the tickets' panel
export function card(v, m, e) {
  const L = LAY, left = L.rail + 2 * L.m, right = cardRight(v);
  if (e.remote) return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(theirCard(v, e));
  const lit = e.lit;
  const body = h_flex().id("card").flex_1().max_w(880).gap(20).px(24).pt(18).pb(16).items_start()
    .bg(C.panel).border(1).border_color(lit ? "#ffb84d59" : C.line).rounded(18).shadow_lg()
    .on_mouse_down("left", stop).on_hover((h, cx) => { if (v.keysShown !== h) { v.keysShown = h; v.redraw(cx); } })
    .child(avatar(e, 60))
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(e.nick))
      .child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(M.whoLine(e, v.homeDir)))
      .when(!!e.fam, (el) => el.child(familyRow(v, m, e)))
      .when(!!(m.wilds && m.wilds.foeOf[e.id]), (el) => el.child(foeRow(v, m.wilds.foeOf[e.id])))
      .child(div().mt(10).mb(14).text_size(e.state === "working" ? 15 : e.state === "needs" || e.state === "merge" ? 20 : 16)
        .when(e.state === "working", (el) => el.font_family(MONO)).line_height(1.3)
        .text_color(e.state === "working" ? C.cyan : e.state === "needs" || e.state === "merge" ? "#ffffff" : "#b4c3cd").child(M.clip(M.wantsLine(e), 170)))
      .children(roadRows(v, e))
      .child(buttons(v, e, false)));
  return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(body);
}

// Another player's session: what they share (who, repo, how it is, PR; the goal and steps at plan
// level), read-only. Its only action is "Not a conflict" on a collision with one of yours.
function theirCard(v, e) {
  return h_flex().id("card").flex_1().max_w(880).gap(20).px(24).pt(18).pb(16).items_start()
    .bg(C.panel).border(1).border_color(C.trim).rounded(14).shadow_lg().on_mouse_down("left", stop)
    .child(avatar(e, 60))
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(e.nick))
      .child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(M.remoteWho(e)))
      .when(!!e.goal, (el) => el.child(div().mt(10).text_size(16).line_height(1.3).text_color("#b4c3cd").child(M.clip(e.goal, 170))))
      .children(roadRows(v, e)));
}

// ------------------------------------------------------------------ the board's harbour
// The harbour: its quay (the disc's outline, faint and moonlit, built once per place) on the open sea, and
// a flag per root on its hex, coloured by kind; a click opens the root's card. The selected one is ringed.
const QUAY = { key: null, paths: [] };
function harbour(v, m, s, W, H, seen) {
  const b = m.board, k = geoKey(m) + "|" + b.c + "/" + b.R;
  if (QUAY.key !== k) {
    const P = pctOf(m.bounds);
    let fill = PathBuilder.fill(), line = PathBuilder.stroke(1.6);
    for (const loop of G.groundLoops(b.cells)) { const pts = loop.map(([x, y]) => P(x, y)); fill = fill.add_polygon(pts, true); line = line.add_polygon(pts, true); }
    QUAY.paths = [[fill.build(), C.moon + "0f"], [line.build(), C.moon + "55"]];
    QUAY.key = k;
  }
  const out = QUAY.paths.map(([path, color]) => full(path, color, W, H));
  const fh = Math.max(14, Math.min(56, s * 0.95)), X = (x) => (x - m.bounds.x0) * s, Y = (y) => (y - m.bounds.y0) * s;
  for (const f of b.flags) {
    const x = X(f.x), y = Y(f.y);
    if (!seen(x, y)) continue;
    if (v.flag === f.root.id) out.push(hexRing(x, y, s * 0.93, v.band === 0 ? 2 : 3, "#ffffff"));
    out.push(div().id("flag-" + f.root.id).absolute().left(x - fh * 0.3).top(y - fh * 0.62).cursor_pointer()
      .on_mouse_down("left", stop).on_click((_e, cx) => v.selectFlag(f.root.id, cx)).child(flagMark(f.color, fh)));
  }
  return out;
}
// A flag on its mast, `h` px tall: the mast on the left, the cloth at its top.
export const flagMark = (color, h) => div().relative().w(h * 0.6).h(h).flex_none()
  .child(div().absolute().left(0).top(0).w(Math.max(1.5, h * 0.05)).h(h).bg("#c9d6df"))
  .child(div().absolute().left(Math.max(1.5, h * 0.05)).top(h * 0.04).w(h * 0.52).h(h * 0.34).bg(color));
// A root's card: the remote card's look, its flag in the avatar's place. Fetched: its body and the latest
// two replies (the card keeps the session card's height); not yet: its title and "not fetched".
export function boardCard(v, r) {
  const L = LAY, c = M.rootCard(r), last = c.replies.slice(-2);
  const body = h_flex().id("card").flex_1().max_w(880).gap(20).px(24).pt(18).pb(16).items_start()
    .bg(C.panel).border(1).border_color(C.trim).rounded(14).shadow_lg().on_mouse_down("left", stop)
    .child(div().w(60).h(72).flex().items_center().justify_center().flex_none().child(flagMark(M.FLAG[r.kind], 56)))
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(c.title))
      .when(!!c.who, (el) => el.child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(c.who)))
      .child(div().mt(10).text_size(c.fetched ? 16 : 13).line_height(1.3).text_color(c.fetched ? "#b4c3cd" : C.dim).child(M.clip(c.body, 170)))
      .children(last.map((x, i) => h_flex().id("reply-" + i).mt(i ? 4 : 8).gap(8).items_start().min_w(0)
        .child(div().flex_none().text_size(12).font_family(MONO).text_color(C.mut).child(x.who))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(C.body).child(M.clip(x.text, 160))))));
  return h_flex().absolute().left(L.rail + 2 * L.m).right(cardRight(v)).bottom(L.m).justify_center().child(body);
}

// ------------------------------------------------------------------ collision roads
// A road from your session to the other player's: one straight, flat stroke in the moonlit link tone; unlike a
// family's ground. Quiet (thin, faint) by default; loud (the weight of a province border) while one of its
// ends is selected or pointed at. Rebuilt only when a road, its ends or its loudness change.
const ROAD = { key: null, paths: [] };
const ROAD_QUIET = { loud: false, width: 1.25, color: C.moon + "40" }, ROAD_LOUD = { loud: true, width: 2, color: C.moon + "b3" };
export const roadLook = (v, r) => (M.roadLoud(r, v.sel, v.hover) ? ROAD_LOUD : ROAD_QUIET);
function roadPaths(v, m, s, W, H) {
  const looks = m.roads.map((r) => roadLook(v, r));
  const k = geoKey(m) + "|" + m.roads.map((r, i) => `${r.id}:${r.from.cell.q},${r.from.cell.r}>${r.to.cell.q},${r.to.cell.r}${looks[i].loud ? "!" : ""}`).join(";");
  if (ROAD.key !== k) {
    const P = pctOf(m.bounds), by = new Map([[ROAD_QUIET, null], [ROAD_LOUD, null]]); // the loud over the quiet
    m.roads.forEach((r, i) => {
      const [a, b] = M.roadPath(r).map(([x, y]) => P(x, y)), L = looks[i];
      by.set(L, (by.get(L) || PathBuilder.stroke(L.width)).move_to(a[0], a[1]).line_to(b[0], b[1]));
    });
    ROAD.paths = [...by].filter(([, pb]) => pb).map(([L, pb]) => [pb.build(), L.color]);
    ROAD.key = k;
  }
  return ROAD.paths.map(([path, color]) => full(path, color, W, H));
}
function notConflict(v, r, id) {
  return h_flex().id(id).flex_none().px(9).h(22).items_center().rounded_full().border(1).border_color("#3a5166").bg("#0b1218e6")
    .text_size(12).font_weight(600).text_color(C.body).cursor_pointer().hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop).on_click((_e, cx) => v.falseAlarm(r, cx)).child("Not a conflict");
}
// The card's line per collision: who it shares files with, and "Not a conflict".
function roadRows(v, e) {
  return (e.roads || []).map((r) => h_flex().mt(8).mb(4).gap(10).items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(C.mut).child(M.roadWords(r, e)))
    .child(notConflict(v, r, "card-road-" + r.id)));
}

// One line: who it belongs with. A name on the map is a click away; a done one is said in brackets.
function familyRow(v, m, e) {
  const row = h_flex().mt(3).gap(4).items_center().overflow_hidden().whitespace_nowrap().text_size(12.5).text_color(C.dim);
  const word = (t) => div().flex_none().child(t);
  M.familyLine(e, m).forEach((ph, i) => {
    if (i) row.child(word("·"));
    if (ph.label) row.child(word(ph.label));
    const live = ph.names.filter((n) => !n.done), done = ph.names.filter((n) => n.done);
    live.forEach((n, j) => {
      const t = n.nick + (j < live.length - 1 ? "," : "");
      row.child(n.here ? div().id("fam-" + n.id).flex_none().px(2).rounded(4).text_color(C.body).cursor_pointer().hover((st) => st.bg(C.raise))
        .on_mouse_down("left", stop).on_click((_e, cx) => v.select(m.byId[n.id], cx)).child(t) : word(t).text_color(C.body));
    });
    if (done.length) row.child(word(`${live.length ? "(" : ""}${done.map((n) => n.nick).join(", ")} done${live.length ? ")" : ""}`));
    if (ph.after) row.child(word(ph.after));
  });
  return row;
}

// ------------------------------------------------------------------ edge markers: who needs you out of view
// A disc with the beacon, an arrow out toward the session and its wait on the inner side; a count when
// several merged. Hot (unseen, under an hour) breathes; seen is hollow and quiet. Merge lane: small, green.
const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
export function edges(v) {
  const out = [];
  for (const k of v.edgeMarks()) {
    const e = k.ents[0], n = k.ents.length, quiet = k.merge || e.seen, hot = !k.merge && e.lit && e.wait < 3600;
    const D = k.merge ? 20 : 30, pulse = (el) => (hot ? el.loop("opacity", { from: 0.5, to: 1, period: 2200 }) : el.opacity(quiet ? 0.7 : 1));
    const at = (d, w, h) => [k.x + k.ux * d - w / 2, k.y + k.uy * d - h / 2];
    const tip = n > 1 ? `${e.nick} +${n - 1}: ${k.ents.slice(1, 5).map((x) => x.nick).join(", ")}${n > 5 ? "…" : ""}` : e.nick;
    const color = k.merge ? C.green : quiet ? "#3a5166" : (M.LIGHT[e.reason] || C.amber) + "b3";
    const disc = div().id("edge-" + e.id).absolute().left(k.x - D / 2).top(k.y - D / 2).size(D).rounded_full().bg("#0e151ce6").border(1).border_color(color)
      .flex().items_center().justify_center().cursor_pointer().hover((st) => st.bg(C.raise)).tooltip(tip)
      .on_mouse_down("left", stop).on_click((_e, cx) => v.edgeGo(e, cx))
      .child(beacon(k.merge ? "merge" : e.reason, !k.merge && e.seen, k.merge ? 12 : 18));
    if (n > 1) disc.child(div().absolute().top(-5).right(-7).min_w(15).h(15).px(3).rounded_full().bg(k.merge ? C.green : C.amber)
      .flex().items_center().justify_center().text_size(9.5).font_family(MONO).font_weight(700).text_color("#1a1204").child(String(n)));
    out.push(pulse(disc));
    const [ax, ay] = at(D / 2 + 9, 14, 14), arrow = ARROWS[(Math.round(Math.atan2(k.uy, k.ux) / (Math.PI / 4)) + 8) % 8];
    out.push(pulse(div().absolute().left(ax).top(ay).size(14).flex().items_center().justify_center()
      .text_size(k.merge ? 10 : 12).font_family(MONO).font_weight(700).text_color(k.merge ? C.green : quiet ? C.dim : C.amber).child(arrow)));
    if (!k.merge) {
      const [wx, wy] = at(-(D / 2 + 10), 34, 13);
      out.push(div().absolute().left(wx).top(wy - 1).w(34).h(15).flex().items_center().justify_center()
        .child(div().px(4).rounded(4).bg("#0e151ce6").text_size(10).font_family(MONO).font_weight(600).text_color(quiet ? C.mut : C.body).child(M.ago(e.wait))));
    }
  }
  return out;
}

// ------------------------------------------------------------------ inside: the terminal frame (centre) and stats (right)
// Inside, the terminal is a block of the Vigil layout (layouts/vigil.json: vigil-in), so it takes the
// keyboard like any terminal; these are the mod blocks around it: its head, its foot, and the reader that
// stands in for the terminal when the session has none here (it runs outside Herdr).
export function termHead(v, e) {
  return h_flex().id("term-head").size_full().px(16).gap(12).items_center().bg(C.term).border_b(1).border_color(C.termLine)
    .child(avatar(e, 40))
    .child(v_flex().min_w(0).flex_1()
      // the full title here (room for it); the nickname is for the map's labels
      .child(div().truncate().text_size(18).font_weight(650).text_color(C.text).child(e.title || e.nick))
      .child(div().truncate().text_size(12).text_color(C.mut).child(M.whoLine(e, v.homeDir) + (e.address ? " · " + e.address : ""))))
    .when(!e.outside, (el) => {
      const live = e.live || (e.state === "working" ? "working" : null);
      const tone = live === "working" ? C.cyan : e.blocked ? C.ask : null;
      return tone ? el.child(div().size(9).rounded_full().bg(tone).loop("opacity", { from: 0.35, to: 1, period: 1600 })) : el;
    });
}
export function termRead(v, e, scroll) {
  if (!e.outside) return div().size_full().bg(C.term).p(18).text_size(13).text_color(C.mut).child("No terminal address for this session yet.");
  // No terminal here: the recent conversation from its transcript (atlas tail), wrapped and scrollable.
  const s = e.s, t = (v.tails || {})[e.id] || { loading: true, items: [] };
  const msg = (it, i) => {
    const you = it.who === "you";
    return h_flex().id(`tail-${i}`).gap(10).items_start().w_full()
      .child(div().w(14).flex_none().text_color(you ? C.amber : C.mut).child(you ? "❯" : "⏺"))
      .child(div().flex_1().min_w(0).text_color(you ? "#ffffff" : "#d3dde4").child(it.text));
  };
  const body = t.loading ? [div().text_color(C.mut).child("Reading its conversation…")]
    : t.items.length ? t.items.map(msg)
    : [div().text_color(C.mut).child(t.failed ? "Couldn't read its conversation." : "No messages yet.")];
  return v_flex().size_full().min_h(0).min_w(0).bg(C.term)
    .child(h_flex().px(18).py(8).gap(10).items_center().border_b(1).border_color(C.line).text_size(12)
      .child(div().flex_1().min_w(0).truncate().text_color(C.moon)
        .child("Runs outside Herdr: read-only here. " + [M.base(s.project), s.branch].filter(Boolean).join(" · ")))
      )
    .child(v_flex().id("tail-list").flex_1().min_h(0).min_w(0).overflow_y_scroll().track_scroll(scroll.handle).p(18).gap(14)
      .text_size(13).font_family(MONO).line_height(1.55).children(body)
      // open at the newest message once per load; after that the person scrolls freely
      .on_size_change((_size, cx) => {
        const at = `${e.id}:${t.items.length}`;
        if (!t.loading && t.items.length && scroll.at !== at) { scroll.at = at; scroll.handle.scroll_to_item(t.items.length - 1); cx.notify(); }
      }));
}
export function termFoot(v, e) {
  const live = e.live || (e.state === "working" ? "working" : null);
  const shift = live === "working" ? `stops ${e.nick}` : e.blocked ? "cancels its prompt" : "goes to the session";
  return h_flex().size_full().px(16).gap(18).items_center().bg(C.term).border_t(1).border_color(C.termLine).text_size(12).text_color(C.dim)
    .child(h_flex().id("cue-out").gap(6).items_center().cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => (v.look ? v.closeLook(cx) : v.leave(cx)))
      .child(kbd("esc")).child(div().text_color(C.text).child(v.look ? "close the file" : "back to the map")))
    .when(e.sendable, (el) => el.child(h_flex().gap(6).items_center().child(kbd("⇧esc")).child(div().child(shift))))
    .child(div().flex_1()).when(!!v.flash, (el) => el.child(div().text_color(v.flash.tone === "bad" ? C.red : C.amber).truncate().child(v.flash.text)))
    .when(!v.flash, (el) => el.child(h_flex().gap(6).items_center().child(kbd("⌘]")).child(div().child("next that needs you"))));
}

// ------------------------------------------------------------------ the look view: a file clicked in a terminal (atlas look)
// On the map it floats over the dimmed map (lookIsland); inside a session it stands in for the terminal (the
// vigil-look block of the view stack). Header: name, folder, then Quick Look, Finder, the editor (last, small),
// close. Body: markdown rendered (or raw), code in a read-only editor, an image fitted, or why not.
// `o` is the drawing copy's own {code, box}: its EditorState and the body's size.
export function lookView(v, L, o) {
  const btn = (id, label, fn, quiet) => div().id(id).flex_none().px(quiet ? 7 : 9).py(quiet ? 2 : 3).rounded(7).border(1)
    .border_color(quiet ? C.line : "#2c3e4d").bg(quiet ? "#00000000" : C.raise).text_size(quiet ? 11.5 : 12).text_color(quiet ? C.dim : C.text)
    .cursor_pointer().hover((st) => st.bg("#24384a")).on_mouse_down("left", stop).on_click((_e, cx) => fn(cx)).child(label);
  const md = L.kind === "markdown", text = md || L.kind === "text";
  const from = M.lookFrom(L);
  const where = h_flex().gap(8).items_center().text_size(11.5).text_color(C.dim);
  if (L.line && text) where.child(div().font_family(MONO).child(from > 1 ? `from line ${from} (${L.line} asked)` : `line ${L.line}`))
    .when(from > 1 || L.whole, (el) => el.child(btn("look-whole", L.whole ? "from the line" : "whole file", (cx) => v.lookToggle("whole", cx), true)));
  const head = h_flex().id("look-head").flex_none().px(18).pt(14).pb(12).gap(12).items_center().border_b(1).border_color(SEP)
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().truncate().text_size(15).font_weight(600).text_color(C.text).child(L.name))
      .child(h_flex().gap(10).min_w(0).items_center()
        .child(div().min_w(0).truncate().text_ellipsis_middle().text_size(12).font_family(MONO).text_color(C.dim).child(M.lookFolder(L.file, v.homeDir)))
        .child(where)))
    .when(md && L.text != null, (el) => el.child(btn("look-raw", L.raw ? "Rendered" : "Raw", (cx) => v.lookToggle("raw", cx), true)))
    .child(btn("look-ql", "Quick Look", (cx) => v.lookExec("ql", cx)))
    .child(btn("look-finder", "Reveal in Finder", (cx) => v.lookExec("reveal", cx)))
    .child(btn("look-editor", "Open in editor", (cx) => v.lookExec("editor", cx), true))
    .child(h_flex().id("look-close").gap(6).pl(4).items_center().cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => v.closeLook(cx))
      .child(kbd("esc")).child(div().text_size(12).text_color(C.mut).child("close")));
  const say = (t) => v_flex().flex_1().min_h(0).p(24).gap(12).items_start()
    .child(div().text_size(13).text_color(C.mut).child(t))
    .child(btn("look-ql2", "Open in Quick Look", (cx) => v.lookExec("ql", cx)));
  let body;
  if (L.err) body = say(L.err);
  else if (L.kind === "large") body = say(`Too large to show here (${M.bytes(L.size)}; up to 1 MiB).`);
  else if (L.kind === "binary") body = say("Not text: nothing to show here.");
  else if (L.kind === "image") {
    if (!L.image) body = say("Couldn't load the image here.");
    else {
      const bw = o.box ? o.box.width - 48 : 0, bh = o.box ? o.box.height - 48 : 0;
      const [w, h] = M.fit(L.width, L.height, bw, bh, /\.svg$/i.test(L.image));
      body = div().id("look-img").flex_1().min_h(0).flex().items_center().justify_center().p(24)
        .on_size_change((sz, cx) => { if (!o.box || o.box.width !== sz.width || o.box.height !== sz.height) { o.box = sz; cx.notify(); } })
        .when(w > 0, (el) => el.child(image(L.image).w(w).h(h).flex_none()));
    }
  } else if (L.text == null) body = div().p(24).text_size(13).text_color(C.mut).child("Reading…");
  else if (md && !L.raw) body = div().id("look-md").flex_1().min_h(0).overflow_y_scroll().px(28).py(20).text_size(13).line_height(1.55).text_color(C.body)
    .child(TextView.markdown("look-md-" + L.id, L.text).selectable(true));
  else body = o.code ? Editor.new(o.code).flex_1().min_h(0) : div().p(24).text_size(13).text_color(C.mut).child("Reading…");
  return v_flex().size_full().min_h(0).min_w(0).bg(C.term).child(head).child(body);
}
export function lookIsland(v, L, o) {
  return island("look").bg(C.term).left(v.railW() + 2 * LAY.m + 20).right(LAY.miniW + 2 * LAY.m + 20).top(48).bottom(LAY.m + 8)
    .flex().flex_col().overflow_hidden().child(lookView(v, L, o));
}

// The stats island, top to bottom: what it wants (the one reply, the quick replies), its PRs, the
// journey, what came up for later; branch, live work and context at the foot. Sections with nothing in
// them are not drawn. Warm only for what needs you.
const SEP = "#18232d";
const label = (t, value, tone) => h_flex().gap(8).items_center().pb(8)
  .child(div().text_size(10.5).font_weight(600).text_color(C.mut).child(t)).child(div().flex_1())
  .when(value != null && value !== "", (el) => el.child(div().text_size(11).font_family(MONO).text_color(tone || C.dim).child(String(value))));
const section = (id) => v_flex().id(id).px(14).pt(12).pb(12).border_b(1).border_color(SEP);
// a small circle filled to pct (clockwise from the top), drawn as polylines
function ctxRing(pct, size, color) {
  const r = size / 2 - 2, c = size / 2, pts = (to) => {
    const n = Math.max(2, Math.ceil(48 * to)), out = [];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (2 * Math.PI * to * i) / n; out.push([c + r * Math.cos(a), c + r * Math.sin(a)]); }
    return out;
  };
  const line = (ps, w) => { let pb = PathBuilder.stroke(w).move_to(ps[0][0], ps[0][1]); for (const q of ps.slice(1)) pb = pb.line_to(q[0], q[1]); return pb.build(); };
  const el = div().relative().size(size).flex_none().child(paint(line(pts(1), 2), "#1f2e3a").absolute().left(0).top(0).size(size));
  const f = Math.max(0, Math.min(1, pct / 100));
  return f > 0.005 ? el.child(paint(line(pts(f), 2.5), color).absolute().left(0).top(0).size(size)) : el;
}
const STEP_MARK = { done: "✓", active: "●", todo: "○", dropped: "–" };
const stepColor = (status) => (status === "active" ? C.moon : status === "done" ? "#5f8a72" : C.dim);
const STEP_LINE = "#22323f", HOLE = "#0b1622";
const prExtra = (p) => [p.of ? `${p.pos} of ${p.of}` : "", p.unresolvedThreads ? `${p.unresolvedThreads} thread${p.unresolvedThreads > 1 ? "s" : ""}` : ""].filter(Boolean);
// a small window with its right side filled: folds and unfolds the stats island (⌥⌘B)
const sideIcon = (v, id, tip, color) => div().id(id).w(22).h(16).flex().flex_none().items_center().justify_center().rounded(5).cursor_pointer()
  .hover((st) => st.bg(C.raise)).tooltip(tip).on_mouse_down("left", stop).on_click((_e, cx) => v.toggleSide(cx))
  .child(div().relative().w(16).h(13).border(1).border_color(color).rounded(3)
    .child(div().absolute().right(2).top(2).bottom(2).w(3).rounded(1).bg(color)));

// The folded stats island: the open PRs, then one mark per step. The steps share the height that is left (flex),
// so no plan scrolls; many PRs in a low window lose their status word and pass its colour to the number.
function prStrip(v, prs) {
  const room = v.size.height * 0.45, small = prs.length * 36 > room, rowH = small ? 17 : 32, gap = small ? 2 : 4;
  const rows = Math.min(prs.length, Math.max(1, Math.floor((room + gap) / (rowH + gap)))); // whole rows, the rest scrolls
  const row = (p) => {
    const c = M.chipOf(p);
    return v_flex().id("spr-" + p.number).flex_none().w(46).h(rowH).items_center().justify_center().rounded(7).cursor_pointer().hover((st) => st.bg(C.raise))
      .tooltip([`#${p.number} ${p.title || ""}`.trim(), [c.word, ...prExtra(p)].join(" · ")].join("\n"))
      .on_mouse_down("left", stop).on_click((_e, cx) => v.openUrl(p.url, cx))
      .child(div().text_size(11).font_family(MONO).font_weight(600).text_color(small ? c.color : C.text).child("#" + p.number))
      .when(!small, (el) => el.child(div().max_w(46).min_w(0).truncate().text_size(9.5).font_family(MONO).text_color(c.color).child(c.word)));
  };
  const height = rows * (rowH + gap) - gap;
  return { height, el: v_flex().id("side-prs").flex_none().max_h(height).overflow_y_scroll().items_center().gap(gap).line_height(1.35).children(prs.map(row)) };
}
function stepDot(status, size) {
  const at = (w, h) => div().relative().flex_none().w(w).h(h), color = stepColor(status);
  if (status === "active") return at(14, 14).rounded_full().border(2).border_color(color).bg(HOLE).flex().items_center().justify_center()
    .child(div().size(4).rounded_full().bg("#f3f6f8"));
  if (status === "dropped") return at(8, 2).bg(color);
  const dot = at(size, size).rounded_full();
  return status === "done" || size <= 4 ? dot.bg(color) : dot.border(1).border_color(color).bg(HOLE);
}
function sideStrip(v, e) {
  const prs = M.stackOrder(e.prs), merged = e.s.mergedPrs, J = M.journey(e, true), steps = J ? J.rows : [];
  const list = prs.length ? prStrip(v, prs) : null;
  const pitch = (v.size.height - 120 - (list ? list.height : 0)) / Math.max(1, steps.length), size = pitch >= 12 ? 8 : pitch >= 8 ? 6 : 4;
  const line = () => div().absolute().left(24).w(2).h("50%").bg(STEP_LINE);
  const step = (x, i) => {
    const status = x.fold ? "done" : x.status;
    return div().id("sj-" + i).relative().w_full().flex_1().min_h(0).max_h(26).flex().items_center().justify_center()
      .tooltip(x.fold ? `${x.n} merged` : `${M.clip(x.text, 120)}\n${status === "todo" ? "open" : status}`)
      .when(i > 0, (el) => el.child(line().top(0)))
      .when(i < steps.length - 1, (el) => el.child(line().bottom(0)))
      .child(stepDot(status, size));
  };
  return strip("stats", sideIcon(v, "side-unfold", "Unfold (⌥⌘B)", C.mut), "⌥⌘B", [
    list && list.el,
    merged ? div().id("side-merged").flex_none().text_size(10).font_family(MONO).text_color(C.dim).tooltip(`${merged} merged`).child("✓ " + merged) : null,
    steps.length && (list || merged) ? stripRule() : null,
    v_flex().id("side-journey").flex_1().min_h(0).w_full().items_center().children(steps.map(step)),
  ].filter(Boolean));
}

export function stats(v, m, e) {
  if (v.sideOpen === false) return sideStrip(v, e);
  const L = LAY, s = e.s, wants = e.state === "needs" || e.state === "merge", lead = !!v.lead;
  const keyHint = v.mods.lead || "⌘L", claude = e.kind === "claude"; // quick replies, context: Claude only
  // ---- wants: one line, the one reply, the quick replies (⌘L then the key; the rest behind ⋯)
  const top = section("sx-wants").gap(8)
    .child(label(e.shell ? "SHELL" : e.state === "working" ? "DOING" : wants ? "WANTS" : "RESTING").child(sideIcon(v, "side-fold", "Fold (⌥⌘B)", C.dim)))
    .child(div().mt(-4).text_size(e.state === "working" ? 13 : 15).when(e.state === "working", (el) => el.font_family(MONO)).line_height(1.35)
      .text_color(e.state === "working" ? C.cyan : wants ? "#f3f6f8" : "#b4c3cd").child(M.clip(M.wantsLine(e), 160)));
  const P = M.primary(e, true), t = M.tone(e);
  if (P) {
    const bg = t === "green" ? C.green : t === "warm" ? C.amber : C.raise, dark = bg !== C.raise;
    top.child(h_flex().id("pri").gap(8).pl(8).pr(14).py(7).rounded(9).bg(bg).border(1).border_color(dark ? bg : "#3a5166").items_center().cursor_pointer()
      .on_mouse_down("left", stop).on_click((_e, cx) => v.act(e, P.act, cx))
      .child(kbd(P.k, dark)).child(div().text_size(13.5).font_weight(650).text_color(dark ? "#1a1204" : "#ffffff").child(P.label)));
  }
  const canSend = e.sendable && e.state !== "working";
  const chip = (id, a, off) => h_flex().id(id).gap(6).px(6).py(4).rounded(7).items_center()
    .opacity(off ? 0.4 : 1).cursor_pointer().hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => { if (!off) v.act(e, a.id, cx); })
    .child(div().px(4).rounded(4).border(1).border_color(lead ? C.moon : "#2c3e4d").bg(lead ? "#9db8d42e" : "#1c2935")
      .text_size(10.5).font_family(MONO).font_weight(600).text_color(lead ? "#ffffff" : C.text).child(a.k))
    .child(div().text_size(12.5).text_color(C.body).child(a.label));
  const offOf = (a) => (a.open ? !e.prs.length : !canSend);
  const shown = (e.sendable || e.prs.length) ? M.quick(e, 4).filter((a) => !P || a.id !== P.act).filter((a) => !offOf(a)) : [];
  if (shown.length || (v.more && claude)) {
    const list = v_flex().gap(1).children(shown.map((a) => chip("q-" + a.id, a, false)));
    if (v.more && claude) for (const a of M.replies(v.alone)) if (!shown.includes(a)) list.child(chip("qa-" + a.id, a, offOf(a)));
    top.child(list);
  }
  if (claude) top.child(h_flex().gap(8).items_center().text_size(11).text_color(lead ? C.moon : C.dim)
    .child(div().child(lead ? "press a key · esc cancels" : `${keyHint} then a key`)).child(div().flex_1())
    .child(div().id("q-more").px(6).rounded(5).cursor_pointer().hover((st) => st.bg(C.raise)).text_color(C.mut)
      .on_mouse_down("left", stop).on_click((_e, cx) => { v.more = !v.more; v.redraw(cx); }).child(v.more ? "less" : "⋯ all")));

  // ---- PRs: every open one, in stack order; the merged ones as a quiet count
  const prs = M.stackOrder(e.prs);
  const prRow = (p) => {
    const c = M.chipOf(p), extra = prExtra(p);
    return v_flex().id("pr-" + p.number).px(6).py(5).mx(-6).rounded(7).gap(1).cursor_pointer().hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop).on_click((_e, cx) => v.openUrl(p.url, cx))
      .child(h_flex().gap(7).items_center()
        .child(div().text_size(12).font_family(MONO).font_weight(600).text_color(C.text).child("#" + p.number))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(C.body).child(p.title || ""))
        .child(div().flex_none().px(5).rounded(4).bg(c.color + "1f").text_size(10.5).text_color(c.color).child(c.word)))
      .when(extra.length > 0, (el) => el.child(div().text_size(11).text_color(p.unresolvedThreads ? "#ff8e5a" : C.dim).child(extra.join(" · "))));
  };
  const prSec = prs.length || s.mergedPrs ? section("sx-prs")
    .child(label("PULL REQUESTS", prs.length ? prs.length + " open" : ""))
    .children(prs.map(prRow))
    .when(!!s.mergedPrs, (el) => el.child(div().pt(prs.length ? 6 : 0).text_size(11.5).text_color(C.dim).child(`${s.mergedPrs} merged`))) : null;

  // ---- journey: the plan's steps (else the PR stack), a vertical line through them
  const J = M.journey(e, !!v.open.journey);
  let jSec = null;
  if (J) {
    const toggle = (el) => el.cursor_pointer().hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => { v.open.journey = !v.open.journey; v.redraw(cx); });
    const step = (x, i, last) => {
      const col = stepColor(x.status);
      const mark = x.fold ? "✓" : x.more ? "⋯" : STEP_MARK[x.status] || "○";
      const text = x.fold ? (x.merged ? `${x.n} merged` : `${x.n} done` + (x.dropped ? ` · ${x.dropped} dropped` : ""))
        : x.more ? `${x.n} more` : x.text;
      const row = h_flex().id("j-" + i).relative().gap(9).items_start().rounded(6)
        .when(!last, (el) => el.child(div().absolute().left(6).top(16).bottom(-2).w(1).bg(STEP_LINE)))
        .child(div().w(13).h(17).flex_none().flex().items_center().justify_center().text_size(x.status === "active" ? 11 : 10).text_color(col).child(mark))
        .child(div().flex_1().min_w(0).pb(5).text_size(12.5).line_height(1.35)
          .text_color(x.status === "active" ? "#f3f6f8" : x.status === "done" || x.fold ? C.mut : x.status === "dropped" ? C.dim : "#9fb0bc")
          .when(x.status === "active", (el) => el.font_weight(600)).when(x.status === "dropped", (el) => el.line_through())
          .child(x.fold || x.more ? text : M.clip(text, 120)));
      return x.fold || x.more ? toggle(row) : row;
    };
    jSec = section("sx-journey")
      .child(label("JOURNEY", J.head, C.moon))
      .when(!!J.goal, (el) => el.child(div().pb(8).text_size(12.5).line_height(1.35).text_color(C.body).child(M.clip(J.goal, 140))))
      .children(J.rows.map((x, i) => step(x, i, i === J.rows.length - 1)))
      .when(!!v.open.journey, (el) => el.child(toggle(div().id("j-less").px(4).mt(2).text_size(11).text_color(C.dim).child("fold"))));
  }

  // ---- later: side quests, what it waits on, recent notes
  const later = M.laterOf(e, m.now);
  const LMARK = { side: ["◇", "#9fb0bc"], wait: ["⧗", C.cyan], note: ["·", C.dim] };
  const laterSec = later.length ? section("sx-later").child(label("LATER")).children(later.slice(0, 8).map((x, i) =>
    h_flex().id("l-" + i).gap(8).items_start().py(2)
      .child(div().w(12).flex_none().text_size(11).text_color(LMARK[x.kind][1]).child(LMARK[x.kind][0]))
      .child(div().flex_1().min_w(0).text_size(12).line_height(1.35).text_color(x.kind === "note" ? C.mut : C.body).child(M.clip(x.text, 110)))
      .when(!!x.when, (el) => el.child(div().flex_none().text_size(10.5).font_family(MONO).text_color(C.dim).child(x.when))))) : null;

  // ---- foot: branch (middle truncated), live work, context ring
  const ctxCol = e.ctx >= 90 ? C.red : e.ctx >= 70 ? C.amber : C.moon;
  const live = (s.liveTasks || []).length;
  const foot = h_flex().id("sx-foot").flex_none().px(14).py(9).gap(8).items_center().border_t(1).border_color(C.line)
    .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().text_size(11).font_family(MONO).text_color(C.dim).child(s.branch || ""))
    .when(live > 0, (el) => el.child(div().flex_none().px(5).rounded(4).bg("#57dbe61a").text_size(10.5).text_color(C.cyan).child(M.clip(M.taskWords(s), 22))))
    .child(h_flex().flex_none().gap(5).items_center()
      .children(v.alone ? [] : [ctxRing(e.ctx, 18, ctxCol),
        div().text_size(11).font_family(MONO).text_color(e.ctx >= 70 ? ctxCol : C.mut).child(Math.round(e.ctx) + "%")]));

  return island("stats").left(L.m).right(L.m).top(L.m).bottom(L.m).flex().flex_col().overflow_hidden()
    .child(v_flex().id("stats-list").flex_1().min_h(0).overflow_y_scroll()
      .child(top).when(!!prSec, (el) => el.child(prSec)).when(!!jSec, (el) => el.child(jSec)).when(!!laterSec, (el) => el.child(laterSec)))
    .when(claude, (el) => el.child(foot));
}

// ------------------------------------------------------------------ a region's menu (right-click its name)
// A small popup at the pointer: its rows act at once; a row with ▸ opens its list beside it on hover.
const MENU_W = 216, SUB_W = 188, ROW = 28;
const menuRow = (v, id, label, fn, o = {}) => h_flex().id("rm-" + id).h(ROW).px(10).gap(8).items_center().rounded(6).cursor_pointer()
  .bg(o.on ? C.raise : "#00000000").hover((st) => st.bg(C.raise)).on_mouse_down("left", stop)
  .when(!o.inSub, (el) => el.on_hover((h, cx) => { if (h) v.menuSub(o.sub || null, cx); }))
  .on_click((_e, cx) => fn(cx))
  .child(div().flex_1().min_w(0).text_size(13).text_color(o.dim ? C.mut : C.body).child(label))
  .when(o.right != null, (el) => el.child(o.right))
  .when(!!o.sub, (el) => el.child(div().text_size(11).text_color(C.dim).child("▸")));
const hint = (t) => div().text_size(11.5).font_family(MONO).text_color(C.dim).child(t);
const menuPanel = (id) => div().id(id).absolute().bg("#0e151c").border(1).border_color(C.line).rounded(10).shadow_lg().p(4)
  .on_mouse_down("left", stop).on_mouse_down("right", stop).on_scroll_wheel((_e, cx) => cx.stop_propagation());
const menuHead = (t) => div().px(10).pt(4).pb(6).text_size(11).font_weight(700).text_color(C.mut).child(t);
// a line of text typed in the menu itself: Rename, New island, New region
function menuText(v, title) {
  const u = v.menu, W = v.size.width, H = v.size.height;
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 48)), y = Math.max(8, Math.min(u.y + 2, H - 110));
  return menuPanel("rm-text").left(x).top(y).w(MENU_W + 40).child(v_flex().gap(6).p(6)
    .child(div().text_size(11).font_weight(700).text_color(C.mut).child(title))
    .child(div().id("rm-input").h(30).px(8).flex().items_center().rounded(7).border(1).border_color("#3a5166").bg(C.ink)
      .child(Input.new(u.text.state).h_full().text_size(13).text_color(C.text)))
    .child(hint("⏎ save · esc cancel")));
}
// Right-click on the sea: one row, a new region there.
export function seaMenu(v) {
  const u = v.menu, W = v.size.width, H = v.size.height;
  if (u.text) return menuText(v, "NEW REGION HERE");
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)), y = Math.max(8, Math.min(u.y + 2, H - ROW - 42));
  return menuPanel("sm").left(x).top(y).w(MENU_W).child(menuHead("OPEN SEA"))
    .child(menuRow(v, "new-region", "New region here…", (cx) => v.menuText("region", cx), { inSub: true }));
}
// Right-click on a crew member: the keys' actions, each row with its key; "Say" lists the lines to send.
export function sessionMenu(v, e) {
  const u = v.menu, W = v.size.width, H = v.size.height;
  const act = (fn) => (cx) => { v.closeMenu(cx); fn(cx); };
  const wants = e.state === "needs" || e.state === "merge", pr = M.prOf(e), live = e.sendable && e.state !== "working";
  const armed = v.doneArm && v.doneArm.id === e.id && Date.now() - v.doneArm.at <= 4000;
  const claude = e.kind === "claude", has = (id) => claude || id === "go" || id === "park" || (!e.shell && (id === "seen" || id === "sleep"));
  const rows = [
    ["go", "Go in", act((cx) => v.enter(e, cx)), { right: hint("⏎") }],
    ["seen", "Seen", act((cx) => v.markSeen(e, cx)), { right: hint("."), dim: !wants || e.seen }],
    ["sleep", e.slept ? "Wake" : "Sleep until news", act((cx) => v.sleepToggle(e, cx)), { right: hint("z"), dim: !e.slept && !M.canSleep(e) }],
    ["park", e.parked ? "Back from the Fallows" : "Park on the Fallows", act((cx) => v.park(e, cx)), { right: hint("p") }],
    ["openpr", "Open the PR", act((cx) => v.act(e, "openpr", cx)), { right: hint("o"), dim: !pr }],
    ["say", "Say", (cx) => v.menuSub("say", cx), { sub: "say", dim: !live }],
    ["done", armed ? "Click again: we're done here" : "We're done here…", (cx) => { if (armed) v.closeMenu(cx); v.act(e, "done", cx); },
      { right: hint("x"), dim: !live }],
  ].filter(([id]) => has(id) && !(v.alone && (M.ACT[id] || {}).atlas));
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)), h = rows.length * ROW + 34, y = Math.max(8, Math.min(u.y + 2, H - h - 8));
  const out = div().absolute().inset_0().child(menuPanel("sx").left(x).top(y).w(MENU_W)
    .child(menuHead(M.clip(e.nick, 28).toUpperCase())).children(rows.map(([id, label, fn, o]) => menuRow(v, id, label, fn, { ...o, on: o.sub && u.sub === o.sub }))));
  if (u.sub === "say" && claude) {
    const items = M.replies(v.alone).filter((a) => a.send && a.id !== "done").map((a) => ["say-" + a.id, a.label, act((cx) => v.act(e, a.id, cx)), { right: hint(a.k), dim: !live, inSub: true }]);
    const at = rows.findIndex((r) => r[0] === "say"), sh = items.length * ROW + 10, SW = SUB_W + 40;
    const sx = x + MENU_W + SW + 4 <= W ? x + MENU_W + 2 : x - SW - 2, sy = Math.max(8, Math.min(y + 30 + at * ROW - 4, H - sh - 8));
    out.child(menuPanel("sx-sub").left(sx).top(sy).w(SW).children(items.map(([id, label, fn, o]) => menuRow(v, id, label, fn, o))));
  }
  return out;
}
export function regionMenu(v, m, p) {
  const u = v.menu, W = v.size.width, H = v.size.height;
  const row = (id, label, fn, o) => menuRow(v, id, label, fn, o), panel = menuPanel;
  const head = menuHead(p.name.toUpperCase());
  if (u.text) return menuText(v, u.text.kind === "rename" ? "RENAME " + p.name.toUpperCase() : "NEW ISLAND FOR " + p.name.toUpperCase());
  const isles = m.islands.filter((x) => x.name !== p.isle && !x.remote);
  const rows = [
    ["mute", p.muted ? "Unmute" : "Mute", (cx) => { v.closeMenu(cx); v.toggleMute(p, cx); }, { right: hint("⇧M") }],
    ["grow", "Grow", (cx) => v.regionSize(p, 1, cx), { right: hint(p.R < 5 ? `${p.R} → ${p.R + 1}` : "largest"), dim: p.R >= 5 }],
    ["shrink", "Shrink", (cx) => v.regionSize(p, -1, cx), { right: hint(p.R > 1 ? `${p.R} → ${p.R - 1}` : "smallest"), dim: p.R <= 1 }],
    ["number", "Number", (cx) => v.menuSub("number", cx), { sub: "number", right: hint(p.n ? v.mods.big + p.n : "none") }],
    ["color", "Randomize colour", (cx) => v.regionColor(p, cx), { right: div().w(12).h(12).rounded(3).bg(p.color).border(1).border_color("#ffffff22") }],
    ["biome", "Biome", (cx) => v.menuSub("biome", cx), { sub: "biome", right: hint(Land.NATURES.includes(p.biome) ? p.biome : "map's") }],
    ["rename", "Rename…", (cx) => v.menuText("rename", cx), {}],
    ["island", "Move to island", (cx) => v.menuSub("island", cx), { sub: "island", right: hint(p.isle) }],
  ];
  if (p.kind === "region" && p.id !== "landing" && p.id !== "fallows") { const n = p.ents.length; // only an empty region goes (never the Landing or the Fallows)
    rows.push(["remove", "Remove region", (cx) => v.regionRemove(p, cx), { right: hint(n ? `${n} session${n > 1 ? "s" : ""}` : "empty"), dim: n > 0 }]); }
  const x = Math.max(8, Math.min(u.x + 2, W - MENU_W - 8)), h = rows.length * ROW + 34, y = Math.max(8, Math.min(u.y + 2, H - h - 8));
  const out = div().absolute().inset_0().child(panel("rm").left(x).top(y).w(MENU_W)
    .child(head).children(rows.map(([id, label, fn, o]) => row(id, label, fn, { ...o, on: o.sub && u.sub === o.sub }))));
  // the list beside the row that opened it (to the left when the right has no room)
  let items = null;
  if (u.sub === "number") items = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
    const holder = m.provs.find((q) => q.n === n);
    return ["n" + n, `${v.mods.big}${n}  ${holder ? holder.name : ""}`, (cx) => v.regionNumber(p, n, cx), { on: p.n === n, dim: !holder }];
  });
  if (u.sub === "biome") items = Land.NATURES.map((b) => ["b-" + b, b, (cx) => v.regionBiome(p, b, cx), { on: p.biome === b, right: div().w(12).h(12).rounded(3).bg(M.BIOME[b]) }])
    .concat([["b-default", "the map's choice", (cx) => v.regionBiome(p, null, cx), { on: !Land.NATURES.includes(p.biome), dim: true }]]);
  if (u.sub === "island") items = isles.map((isl) => ["i-" + isl.n, isl.name, (cx) => v.regionIsland(p, isl.name, cx), {}])
    .concat([["i-new", "New island…", (cx) => v.menuText("island", cx), { dim: true }]]);
  if (items) {
    const at = rows.findIndex((r) => r[3].sub === u.sub), sh = items.length * ROW + 10;
    const sx = x + MENU_W + SUB_W + 4 <= W ? x + MENU_W + 2 : x - SUB_W - 2, sy = Math.max(8, Math.min(y + 30 + at * ROW - 4, H - sh - 8));
    out.child(panel("rm-sub").left(sx).top(sy).w(SUB_W).children(items.map(([id, label, fn, o]) => row(id, label, fn, { ...o, inSub: true }))));
  }
  return out;
}

// ------------------------------------------------------------------ the top bar: plan limits and the sweep chip
// Each limit window: "week 49%", a tiny bar and a tick for how much of the window has gone by. Neutral;
// a cool caution colour (never amber: that is "needs you") when ahead of pace by more than 10 points or at
// 85%; the time to its reset from 70%. Old (over 15 min) or failed: dim. Hover: every window and its reset.
// The login is shared, one account (organization) at a time: the bar shows the one logged in; with others
// it is a button, and its dropdown lists each one's last reading, with an × that removes it. A window
// whose reset has passed since its reading reads 0%.
const CAUTION = "#a597ff", USAGE_STALE = 900, BAR_W = 34, NAME_W = 170;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${DAYS[d.getDay()]} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const asOf = (t, now) => (now - t < 60 ? "as of just now" : `as of ${M.ago(now - t)} ago`);
const orgName = (n) => (n ? n.replace(/['’]s Organization$/, "") : "unnamed account");
function usageWindows(windows, now) {
  return windows.map((w0) => {
    const gone = !!(w0.resetsAt && w0.resetsAt <= now); // reset since this reading: nothing used since
    const w = gone ? { ...w0, percent: 0, resetsAt: null } : w0;
    const pct = Math.max(0, Math.min(100, Math.round(w.percent || 0)));
    const pace = w.resetsAt && w.durationSec ? Math.max(0, Math.min(1, 1 - (w.resetsAt - now) / w.durationSec)) : null;
    const hot = pct >= 85 || (pace != null && pct > pace * 100 + 10);
    const ago = w.resetsAt ? M.ago(Math.max(0, w.resetsAt - now)) : "";
    return { id: w.id, label: w.label, text: `${w.label} ${pct}%${pct >= 70 && ago ? " · " + ago : ""}`, pct, hot, pace,
      reset: gone ? "reset since" : ago ? "resets in " + ago : "",
      tip: `${w.label} ${pct}%` + (gone ? " · reset since" : "") + (w.resetsAt ? ` · resets ${clock(w.resetsAt)} (in ${ago})` : "")
        + (pace != null ? ` · ${Math.round(pace * 100)}% of the window gone` : "") };
  });
}
// What the bar and its dropdown show, no drawing. `name` only when there are other accounts.
export function usageRows(u, now) {
  const all = ((u && u.others) || []).filter((o) => (o.windows || []).length);
  if (!u || (!(u.windows || []).length && !all.length)) return null;
  const others = all.filter((o) => !o.hidden).map((o) => ({ org: o.org, name: orgName(o.name), windows: usageWindows(o.windows, now), asOf: o.fetchedAt ? asOf(o.fetchedAt, now) : "" }));
  const current = { name: all.length ? orgName(u.name) : null, dim: !!u.error || !u.fetchedAt || now - u.fetchedAt > USAGE_STALE,
    windows: usageWindows(u.windows || [], now), asOf: u.fetchedAt ? asOf(u.fetchedAt, now) : "no reading yet" };
  const tip = current.windows.map((w) => w.tip);
  if (u.error) tip.push("last try failed: " + u.error);
  if (u.fetchedAt) tip.push((current.name ? current.name + " " : "") + asOf(u.fetchedAt, now));
  return { current, others, removed: all.length - others.length, tip };
}
// What fits the bar: every window, else only the 5h and the week, else without the name; and the title in
// the middle only clear of both sides. Widths are estimated from the text (JetBrains Mono 11: 6.6 px a letter).
const CH = 6.6;
export function barPlan(width, left, sweep, r) {
  if (!r) return { windows: [], name: null, title: width / 2 - 34 > left };
  const menu = r.others.length + r.removed > 0;
  const need = (name, ws) => 14 + sweep + (menu ? 34 : 0) + (name ? Math.min(NAME_W, name.length * CH) + 14 : 0)
    + (ws.length ? ws.reduce((n, w) => n + w.text.length * CH + 6 + BAR_W + 14, 0) : r.current.asOf.length * CH);
  const main = r.current.windows.filter((w) => w.id === "session" || w.id === "weekly_all");
  const tries = [[r.current.name, r.current.windows], [r.current.name, main], [null, main]];
  const [name, windows] = tries.find((t) => left + need(...t) + 24 <= width) || tries[2];
  return { windows, name, menu, title: width / 2 - 34 > left && width / 2 + 34 < width - need(name, windows) };
}
const usageBar = (w, full) => {
  const b = div().relative().w(full).h(4).rounded(2).bg("#1c2935")
    .child(div().absolute().left(0).top(0).h(4).w((full * w.pct) / 100).rounded(2).bg(w.hot ? CAUTION : "#5c6d79"));
  return w.pace == null ? b : b.child(div().absolute().left(Math.round(full * w.pace) - 0.5).top(-2).w(1).h(8).bg("#9fb0bc"));
};
function usageView(r, plan, open, toggle) {
  const row = h_flex().gap(14).items_center().opacity(r.current.dim ? 0.45 : 1);
  if (plan.name) row.child(div().max_w(NAME_W).truncate().text_size(11).font_weight(600).text_color(C.body).child(plan.name));
  for (const w of plan.windows) {
    row.child(h_flex().gap(6).items_center().child(div().text_size(11).font_family(MONO).text_color(w.hot ? CAUTION : C.mut).child(w.text)).child(usageBar(w, BAR_W)));
  }
  if (!plan.windows.length) row.child(div().text_size(11).font_family(MONO).text_color(C.dim).child(r.current.asOf));
  const out = h_flex().id("usage").gap(10).items_center().child(row).tooltip(r.tip.join("\n"));
  if (!plan.menu) return out;
  return out.px(8).py(2).rounded(6).bg(open ? C.raise : "#00000000").cursor_pointer().hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop).on_click((_e, cx) => toggle(cx)).child(div().text_size(11).text_color(C.mut).child("▾"));
}
// The dropdown (a Herdr popup at the bar's right end): the account logged in, then each other one, ×.
export const USAGE_W = 360;
const usageBlockH = (o) => 46 + Math.max(1, o.windows.length) * 20;
export const usageMenuH = (r) => 10 + usageBlockH(r.current) + r.others.reduce((n, o) => n + usageBlockH(o), 0) + (r.removed ? 34 : 0);
export function usageMenu(r, remove, restore) {
  const out = v_flex().id("usage-menu").size_full().overflow_y_scroll();
  if (!r) return out;
  const block = (o, i) => v_flex().id(`usage-b${i}`).px(10).pt(8).pb(10).gap(2).when(i > 0, (el) => el.border_t(1).border_color("#18232d"))
    .child(h_flex().h(24).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_weight(600).text_color(i ? C.body : C.text).child(o.name || "This account"))
      .child(div().flex_none().text_size(11).text_color(C.dim).child(i ? o.asOf : "logged in"))
      .when(i > 0, (el) => el.child(div().id(`usage-x${i}`).flex_none().px(6).rounded(5).text_size(14).text_color(C.mut).cursor_pointer()
        .hover((st) => st.bg(C.raise).text_color(C.text)).tooltip("Remove from this list").on_mouse_down("left", stop).on_click((_e, cx) => remove(o.org, cx)).child("×"))))
    .children(o.windows.map((w) => h_flex().h(20).gap(10).items_center().opacity(i || o.dim ? 0.75 : 1)
      .child(div().w(84).truncate().text_size(11).font_family(MONO).text_color(C.mut).child(w.label)).child(usageBar(w, 90))
      .child(div().w(38).text_size(11).font_family(MONO).text_color(w.hot ? CAUTION : C.body).child(w.pct + "%"))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(C.dim).child(w.reset))))
    .when(!o.windows.length, (el) => el.child(div().h(20).text_size(11).text_color(C.dim).child(o.asOf)));
  const panel = v_flex().w_full().bg("#0e151c").border(1).border_color(C.line).rounded(10).shadow_lg()
    .children([r.current, ...r.others].map(block));
  if (r.removed) {
    panel.child(div().id("usage-restore").h(32).px(10).flex().items_center().border_t(1).border_color("#18232d").text_size(11.5).text_color(C.dim)
      .cursor_pointer().hover((st) => st.text_color(C.text)).on_mouse_down("left", stop).on_click((_e, cx) => restore(cx))
      .child(`${r.removed} removed · show again`));
  }
  return out.child(panel);
}
// The bar above the map: the window's own drag area, the session counts left (past the window's
// buttons), the name in the middle, the chip and the limits right.
export const BAR_LEFT = 84; // clear of the traffic lights (layouts/vigil.json: at x 14, about 52 px wide)
const countsW = (c) => [[c.total, "total"], [c.active, "active"], [c.idle, "idle"], [c.asleep, "asleep"]]
  .reduce((n, [k, word]) => n + (String(k).length + word.length) * CH + 4, 3 * (CH + 16));
function sessionCountsChip(m) {
  const c = M.sessionCounts(m), sep = () => div().text_color("#2c3a45").child("|");
  const part = (n, word) => h_flex().gap(4).child(div().text_color(C.body).child(String(n))).child(div().child(word));
  return h_flex().id("session-counts").absolute().left(BAR_LEFT).top(0).bottom(0).gap(8).items_center()
    .text_size(11).font_family(MONO).text_color(C.mut)
    .child(part(c.total, "total")).child(sep()).child(part(c.active, "active")).child(sep()).child(part(c.idle, "idle")).child(sep()).child(part(c.asleep, "asleep"))
    .tooltip(M.countsTip(c));
}
export function bar(v, width, sweep) {
  const now = Date.now() / 1000, snap = v && v.snap, wt = snap && snap.worktrees, m = v && v.model;
  const right = h_flex().absolute().right(14).top(0).bottom(0).gap(16).items_center();
  const chip = wt && wt.safe > 0 ? `${wt.safe} to sweep` : null;
  if (chip) {
    right.child(div().id("sweep-chip").px(7).py(1).rounded(6).border(1).border_color(v.sweep ? "#3a5166" : C.line).bg(v.sweep ? C.raise : "#00000000")
      .text_size(11).text_color(C.mut).cursor_pointer().hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => sweep(cx))
      .child(chip));
  }
  const r = usageRows(v && v.usage ? v.usage() : snap && snap.usage, now);
  const plan = barPlan(width, BAR_LEFT + (m ? countsW(M.sessionCounts(m)) : 0), chip ? chip.length * CH + 32 : 0, r);
  if (r) right.child(usageView(r, plan, !!v.limits, (cx) => v.toggleLimits(cx)));
  return div().id("bar").size_full().relative().bg(C.ink)
    .when(plan.title, (el) => el.child(h_flex().absolute().inset_0().items_center().justify_center().child(div().text_size(11).font_weight(600).text_color("#3d4c58").child("V I G I L"))))
    .when(!!m, (el) => el.child(sessionCountsChip(m)))
    .child(right);
}
// The shell window's title bar (⌃`): "Shell · ~/code"; a press on it drags the window; × hides it (the
// shells keep running).
export function shellBar(title, hide) {
  return h_flex().id("shellbar").size_full().pl(12).pr(6).gap(8).items_center().bg("#2e3440").border_b(1).border_color("#434c5e")
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.mut).child(title))
    .child(div().id("shell-hide").px(6).rounded(5).text_size(14).text_color(C.mut).cursor_pointer().hover((st) => st.bg(C.raise).text_color(C.text))
      .on_mouse_down("left", stop).on_click((_e, cx) => hide(cx)).child("×"));
}

// ------------------------------------------------------------------ the sweep: worktrees safe to remove
// The safe ones, each with Clean; Clean all safe at the top. Both destructive: the first press arms
// ("press again"), the second within 4 s runs `atlas worktree clean`, which re-checks each one live and
// never forces. Below, the stale ones, read only, with why they stay.
export const ARM_MS = 4000;
export function sweepPanel(v) {
  const wt = (v.snap && v.snap.worktrees) || { items: [], safe: 0, stale: 0 }, S = v.sweep, now = Date.now() / 1000;
  const safe = wt.items.filter((i) => i.verdict === "safe"), stale = wt.items.filter((i) => i.verdict === "stale");
  const armed = (k) => !!S.arm && S.arm.key === k && Date.now() - S.arm.at < ARM_MS;
  const btn = (id, label, k, fn) => {
    const on = armed(k), off = !!S.busy;
    return div().id(id).flex_none().px(9).py(3).rounded(7).border(1).border_color(on ? C.moon : "#2c3e4d").bg(on ? "#9db8d42e" : C.raise)
      .text_size(12).font_weight(on ? 600 : 500).text_color(on ? "#ffffff" : C.text).opacity(off ? 0.4 : 1)
      .cursor_pointer().hover((st) => st.bg("#24384a")).on_mouse_down("left", stop).on_click((_e, cx) => { if (!off) fn(cx); })
      .child(on ? "press again" : label);
  };
  const age = (i) => (i.lastCommitAt ? M.ago(now - i.lastCommitAt) + " old" : "");
  const line = (i, j, act) => h_flex().id(`sw-${act ? "s" : "t"}-${j}`).gap(12).px(8).py(6).rounded(8).items_center().hover((st) => st.bg("#121c25"))
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(div().truncate().text_ellipsis_middle().text_size(12.5).font_family(MONO).text_color(act ? C.text : C.body).child(i.branch || "(detached)"))
      .child(div().truncate().text_size(12).text_color(C.mut).child([i.repo, i.why, age(i)].filter(Boolean).join(" · "))))
    .when(act, (el) => el.child(btn(`sw-clean-${j}`, "Clean", i.path, (cx) => v.sweepClean([i.path], i.path, cx))));
  const head = (t, n) => h_flex().gap(8).items_center().pt(14).pb(4).px(8)
    .child(div().text_size(11.5).font_weight(600).text_color(C.mut).child(t)).child(div().text_size(11.5).font_family(MONO).text_color(C.dim).child(String(n)));
  const result = S.busy ? { text: S.busy, tone: "ok" } : S.result;
  return island("sweep").bg("#0e151c").left(v.railW() + 2 * LAY.m + 20).right(LAY.miniW + 2 * LAY.m + 20).top(60)
    .max_h(Math.max(160, v.size.height - 60 - LAY.m)).flex().flex_col().overflow_hidden()
    .child(h_flex().px(20).pt(16).pb(10).gap(12).items_center().border_b(1).border_color("#18232d")
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(16).font_family(SERIF).font_weight(600).text_color(C.text).child("Worktrees to sweep"))
        .child(div().text_size(12).text_color(C.mut).child(`${wt.safe} safe to remove, ${wt.stale} stale (kept) · each is re-checked before it goes, nothing is forced` +
          (wt.fetchedAt && now - wt.fetchedAt >= 60 ? ` · swept ${M.ago(now - wt.fetchedAt)} ago` : ""))))
      .when(safe.length > 0, (el) => el.child(btn("sw-all", `Clean all safe (${safe.length})`, "*", (cx) => v.sweepClean(null, "*", cx))))
      .child(h_flex().id("sw-close").gap(6).items_center().cursor_pointer().on_mouse_down("left", stop).on_click((_e, cx) => v.closeSweep(cx))
        .child(kbd("esc")).child(div().text_size(12).text_color(C.mut).child("close"))))
    .when(!!result, (el) => el.child(div().px(20).py(8).border_b(1).border_color("#18232d").text_size(12.5).font_family(MONO)
      .text_color(result.tone === "bad" ? "#ffb4a8" : C.body).child(result.text)))
    .child(v_flex().id("sweep-list").flex_1().min_h(0).overflow_y_scroll().px(12).pb(14)
      .child(head("SAFE TO REMOVE", safe.length)).children(safe.map((i, j) => line(i, j, true)))
      .when(!safe.length, (el) => el.child(div().px(8).py(4).text_size(12.5).text_color(C.mut).child("Nothing to sweep.")))
      .when(stale.length > 0, (el) => el.child(head("STALE, KEPT", stale.length)).children(stale.map((i, j) => line(i, j, false)))));
}
