// The world: the land, the regions' names and everyone on it.
import { div, image, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { cinders } from "./cinders.js";
import { crew, crewH, crewLook, gear } from "./crew.js";
import { ground, isleLook, terrain } from "./ground.js";
import { harbour } from "./harbour.js";
import { full, geoKey, hexGlow, hexRing } from "./paths.js";
import * as P from "./people.js";
import { box, pic } from "./pic.js";
import { notConflict, roadPaths } from "./roads.js";
import * as Tactic from "./tactic.js";
import { clearPlates, placeNames, slideIn, spotAt } from "./titles.js";
import { ART, C, MONO, SERIF } from "./ui.js";
import { askUnder } from "./under.js";
import * as U from "./units.js";
import { vista } from "./vista.js";
import * as G from "../model/geo.js";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";
import { bannerOf } from "../model/scene.js";

// What shows depends on the hex's size on screen (v.band): Far 0, Mid 1, Near 2.
// Every name's size and spot at this zoom. The side of its land a name stands on is chosen once per zoom step
// (a twelfth of a doubling) and map, so a pan or a slow zoom neither asks again nor makes names jump.
const NAMES = { m: null, s: 0, tactic: null, step: null, box: null, at: null, of: null },
  NAME_STEPS = 12;
export function namesOf(m, s, z, tactic, kh, groundK) {
  if (NAMES.m === m && NAMES.s === s && NAMES.tactic === tactic) return NAMES.of;
  const b = m.bounds,
    X = (x) => (x - b.x0) * s,
    Y = (y) => (y - b.y0) * s,
    flat = z === 0 || tactic,
    names = new Map();
  if (NAMES.m !== m) NAMES.box = new Map();
  const boxOf = (id, cells, dx, dy) => {
    if (!NAMES.box.has(id)) {
      const xs = cells().map((c) => c.x),
        ys = cells().map((c) => c.y);
      NAMES.box.set(id, xs.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : null);
    }
    const o = NAMES.box.get(id);
    return o && { x0: X(o[0] - dx), x1: X(o[1] + dx), y0: Y(o[2] - dy), y1: Y(o[3] + dy) };
  };
  const cell = { w: s * 0.87, h: s * 0.8 },
    add = (n, cells) => {
      if (n.box) names.set(n.id, { ...n, cell, cells: cells?.map((c) => ({ x: X(c.x), y: Y(c.y) })) });
    };
  for (const p of m.provs) {
    if (p.remote) continue;
    const fs = z === 0 ? 12.5 : z === 1 ? 13 : 15,
      count = z < 2 && p.lit > 0 ? 24 : 0;
    add(
      {
        id: p.id,
        land: p.id,
        fs,
        h: fs + 11,
        w: p.name.length * fs * 0.86 + 46 + (p.n ? 14 : 0) + (p.muted ? 19 : 0) + count,
        box: boxOf(p.id, () => p.cells, 0.87, 0.8),
        up: z === 2 && !tactic ? 10 : 4,
      },
      p.cells,
    );
  }
  if (m.islands.length > 1 && z < 2)
    for (const isl of m.islands) {
      const id = "isle " + isl.name;
      add({
        id,
        land: isl.name,
        h: 24,
        w: isl.name.length * 8.5 + (isl.n ? 34 : 12),
        box: boxOf(id, () => isl.provs.flatMap((p) => p.cells), 0.87, 1.0),
        below: true,
      });
    }
  const people = m.ents.flatMap((e) => {
      const x = X(e.x),
        y = Y(e.y) + (flat ? 0 : s * groundK - kh * 0.45),
        plate = z === 1 && !tactic && e.lit;
      return [{ x, y }, ...(plate ? [-55, 0, 55].map((dx) => ({ x: x + dx, y: y + kh * 0.59 + 10 })) : [])]; // and whoever calls, with the name under you
    }),
    clear = tactic ? s * 0.72 : z === 0 ? 12 : kh * 0.5;
  const all = [...names.values()],
    regions = all.filter((n) => !n.below),
    step = z + ":" + Math.round(Math.log2(s) * NAME_STEPS);
  if (NAMES.m !== m || NAMES.tactic !== tactic || NAMES.step !== step) {
    const hex = { w: s * 0.8 * G.SQ3, h: s * 1.2 },
      land = new Map(
        (z < 2 || tactic ? m.provs : []).map((p) => [p.id, p.cells.map((c) => ({ x: X(c.x), y: Y(c.y) }))]),
      );
    const at = placeNames({ names: regions, people, land, hex, clear }),
      taken = regions.map((n) => ({ ...n, at: at.get(n.id) }));
    // an island's own regions are one land to its name
    const isles = new Map();
    for (const p of z < 2 || tactic ? m.provs : [])
      isles.set(p.isle, [...(isles.get(p.isle) || []), ...land.get(p.id)]);
    for (const [id, i] of placeNames({ names: all.filter((n) => n.below), people, land: isles, hex, clear, taken }))
      at.set(id, i);
    Object.assign(NAMES, { step, at });
  }
  const at = new Map(all.map((n) => [n.id, spotAt(n, NAMES.at.get(n.id))]));
  Object.assign(NAMES, {
    m,
    s,
    tactic,
    of: { names, at, around: { people, clear, others: regions.map((n) => n.box) } },
  });
  return NAMES.of;
}
export function world(v, m) {
  const s = v.k,
    b = m.bounds,
    W = (b.x1 - b.x0) * s,
    H = (b.y1 - b.y0) * s,
    hex = s * G.SQ3,
    z = v.band;
  const X = (x) => (x - b.x0) * s,
    Y = (y) => (y - b.y0) * s;
  const { left, top } = v.worldOrigin();
  const glide = Date.now() < v.glideUntil; // a glide keeps its duration while it runs, so a hover redraw does not cut it
  // Only a camera glide (Space, a jump) animates the container. Zoom and pan must not: the content is laid
  // out at the new scale at once, and an animated container lags a frame behind it (a double image).
  let w = div().id("world").absolute().left(left).top(top).w(W).h(H);
  if (glide)
    w = w
      .transition("left", { duration: 380, easing: "ease-in-out" })
      .transition("top", { duration: 380, easing: "ease-in-out" });
  // only what is on screen is made (all of it while a glide runs: the container slides under it)
  const pad = 170,
    sw = v.size.width,
    sh = v.size.height;
  const seen = (x, y) => glide || (x + left > -pad && x + left < sw + pad && y + top > -pad && y + top < sh + pad);
  const tactic = !!v.tactic,
    mapKey = geoKey(m) + "|" + m.landKey;
  let land = null; // the baked landscape, or the tactical board; without either, the flat hexes
  if (tactic || v.land?.man) {
    v.untraced = false;
    askUnder(v, m, mapKey);
    const under = box(div(), 0, 0, W, H).child(v.under);
    land = tactic ? Tactic.board(v, under) : vista(v, m, under, seen);
  }
  if (!land) {
    // while the flat hexes are still being built, the sessions wait for a later draw
    w = w.children(terrain(v, m, s, W, H));
    if (v.untraced) return w;
  }
  w = w.children(land || []);
  if (land && !tactic) w = w.children(ground(v, m, W, H, Math.round(Math.max(2, Math.min(6, s * 0.05))), true));
  if (m.roads.length) w = w.children(roadPaths(v, m, W, H));
  const kh = crewH(hex),
    groundK = land ? 0.34 : 0.26;
  if (m.board) w = w.children(harbour(v, m, s, W, H, seen));
  const at = { v, m, s, z, hex, X, Y, W, H, seen, land, kh, groundK };
  const shown = { x0: -left + v.railW() + 34, x1: -left + sw - 12, y0: -top + 12, y1: -top + sh - 12 };
  const { names, at: places, around } = namesOf(m, s, z, tactic, kh, groundK);
  const spotOf = (id) => slideIn(places.get(id), names.get(id), shown, around);
  w.children(regionNames(at, names, spotOf));
  // island names out in the sea by each island, when there is more than one (Far and Mid)
  if (m.islands.length > 1 && z < 2) w.children(islandNames(at, names, spotOf));
  if (v.rdrag) w.children(draggedRegion(at, v.rdrag));
  const drag = v.drag?.moved ? v.drag.id : null;
  const selFam = m.byId[v.sel]?.fam; // a family member selected: the crew outside it step back
  const fadeOf = (e) => (drag === e.id ? 0.3 : selFam && e.fam !== selFam ? 0.7 : 1);
  if (tactic) w.children(Tactic.tiles(v, m, s, hex, seen, X, Y, fadeOf));
  const wild = m.wilds && !tactic ? cinders(v, m, s, X, Y, seen, kh) : null; // the island of monsters
  if (wild) w.children(wild.things).children(wild.names);
  const ents = tactic ? [] : m.ents.slice().sort((a, c) => a.y - c.y); // back to front, like the land
  const banners = [],
    calls = [];
  const cs = Math.max(18, Math.min(40, kh * 0.52)),
    signUp = kh * (P.hasCrew() ? 1.2 : 0.98) + cs * (P.hasCrew() ? 0.92 : 0.72);
  const plated = clearPlates(
    z !== 1
      ? []
      : ents
          .filter((e) => e.lit)
          .sort((a, b) => (b.wait || 0) - (a.wait || 0))
          .map((e) => {
            const gy = Y(e.y) + s * groundK;
            return { id: e.id, x: X(e.x), plate: gy + kh * 0.14, sign: gy - signUp };
          }),
    { w: 118, h: 18 },
    { w: cs, h: cs },
  );
  const crowd = { ents, plated, cs, signUp, fadeOf, banners, calls };
  for (const e of ents) if (seen(X(e.x), Y(e.y))) w.children(standing(at, e, crowd));
  w.children(banners).children(calls); // every name over every crew member, and whoever calls you over all of it
  return w.children(conflictChips(at));
}

// Region names, with the digit that flies there (and a warm count when far out): on a plaque in the
// region's colour above it; below or beside it where another name or a session stands
function regionNames({ v, m, z, seen }, names, spotOf) {
  const out = [];
  for (const p of m.provs) {
    if (p.remote) continue;
    if (!names.has(p.id)) continue;
    const { fs, h: ph } = names.get(p.id),
      [px, ly] = spotOf(p.id);
    if (!seen(px, ly)) continue;
    const on = p.id === v.prov,
      movable = p.kind === "region" || p.kind === "capital",
      mute = p.muted,
      color = mute || p.kind === "fallows" ? "#a9a296" : bannerOf(p);
    // the name is the region's handle: drag it to move the region; right-click opens its menu
    const name = h_flex()
      .id("pn-" + p.id)
      .h(ph)
      .gap(7)
      .items_center()
      .px(10)
      .rounded(5)
      .bg(on ? "#0a1420e6" : "#0a1420a6")
      .border(1)
      .border_color(on ? color : color + "73")
      .child(div().size(7).rounded(2).bg(color))
      .child(
        div()
          .text_size(fs)
          .font_family(SERIF)
          .font_weight(600)
          .text_color(on ? "#ffffff" : mute ? "#aeb9c2" : "#e8eef2")
          .whitespace_nowrap()
          .child(p.name.toUpperCase().split("").join("\u200a")),
      )
      .when(!!p.n, (el) =>
        el.child(
          div()
            .text_size(10.5)
            .font_family(MONO)
            .font_weight(700)
            .text_color(on ? color : "#8b9ba6")
            .child(String(p.n)),
        ),
      )
      .when(mute, (el) =>
        el.child(
          image(ART + "muted.svg")
            .size(12)
            .flex_none(),
        ),
      )
      .when(z < 2 && p.lit > 0, (el) =>
        el.child(
          div()
            .px(5)
            .rounded_full()
            .bg(C.amber)
            .text_size(11)
            .font_family(MONO)
            .font_weight(700)
            .text_color("#1a1204")
            .child(String(p.lit)),
        ),
      );
    if (movable)
      name
        .cursor_grab()
        .on_mouse_down("left", (ev, cx) => {
          cx.stop_propagation();
          v.regionPress(p, ev, true);
        })
        .on_mouse_down("right", (ev, cx) => {
          cx.stop_propagation();
          v.openMenu(p, ev, cx);
        });
    out.push(
      h_flex()
        .absolute()
        .left(px - 200)
        .top(ly)
        .w(400)
        .h(ph)
        .justify_center()
        .items_center()
        .child(name),
    );
  }
  return out;
}

function islandNames({ v, m, z, seen, land }, names, spotOf) {
  const out = [];
  for (const isl of m.islands) {
    if (!names.has("isle " + isl.name)) continue;
    const [ix, iy] = spotOf("isle " + isl.name);
    if (!seen(ix, iy)) continue;
    const on = v.isle === isl.name,
      look = isleLook(isl.asleep, z);
    out.push(
      h_flex()
        .absolute()
        .left(ix - 160)
        .top(iy)
        .w(320)
        .h(24)
        .justify_center()
        .items_center()
        .gap(7)
        .when(!!isl.n, (el) =>
          el.child(
            div()
              .text_size(11)
              .font_family(MONO)
              .font_weight(700)
              .text_color(on ? C.moon : "#5c6d79")
              .child(isl.n <= 9 ? v.mods.isle + isl.n : ""),
          ),
        )
        .child(
          div()
            .text_size(z === 0 ? 17 : 15)
            .font_family(SERIF)
            .font_weight(500)
            .text_color(land ? (on ? "#ffffff" : isl.asleep ? "#a9c3d4" : "#d5e6f0") : on ? "#dfeaf2" : look.name)
            .child(isl.name),
        ),
    );
  }
  return out;
}

// A region being dragged: its outline where it would land (red where it would cover another).
function draggedRegion({ m, s, X, Y, W, H }, t) {
  const out = [];
  const p = m.provOf[t.id];
  let pb = PathBuilder.stroke(2);
  for (const [q, r] of t.cells) {
    const [x, y] = G.px(q, r);
    pb = pb.add_polygon(G.hexPoints(X(x), Y(y), s * 0.96), true);
  }
  out.push(full(pb.build(), t.ok ? "#ffffffb3" : "#ff6b5ab3", W, H));
  const [x, y] = G.px(t.c[0], t.c[1]);
  out.push(
    h_flex()
      .absolute()
      .left(X(x) - 150)
      .top(Y(y) - 11)
      .w(300)
      .h(22)
      .justify_center()
      .child(
        div()
          .px(8)
          .rounded_full()
          .bg("#070c12d9")
          .text_size(12.5)
          .font_weight(600)
          .text_color(t.ok ? "#ffffff" : "#ffb4a8")
          .child(p.name + (t.isle && t.isle.name !== p.isle ? " → " + t.isle.name : "")),
      ),
  );
  return out;
}

// One session on its hex. Its name plate goes to `banners`, or to `calls` when it calls you: drawn over everyone.
function standing({ v, s, z, hex, X, Y, kh, groundK }, e, { ents, plated, cs, signUp, fadeOf, banners, calls }) {
  const out = [];
  const cx = X(e.x),
    cy = Y(e.y),
    gy = cy + s * groundK,
    sel = v.sel === e.id,
    hov = v.hover === e.cell;
  const L = U.lookOf(e),
    fade = fadeOf(e);
  if (z === 0) {
    out.push(...U.token(e, cx, cy, s, { opacity: fade }));
    if (sel || hov) {
      out.push(hexRing(cx, cy, s * 0.95, sel ? 2 : 1.5, sel ? "#ffffff" : "#ffffff88"));
      out.push(
        h_flex()
          .absolute()
          .left(cx - 140)
          .top(cy + s + 5)
          .w(280)
          .justify_center()
          .child(U.banner(e, L, 100, { sel, hov })),
      );
    }
    return out;
  }
  if (L.kind === "call")
    out.push(hexGlow(cx, cy, s * 0.93, L.ring).loop("opacity", { from: 0.35, to: 1, period: 1900 }));
  if (sel) out.push(hexRing(cx, cy, s * 0.93, 3, "#ffffff"));
  else if (hov) out.push(hexRing(cx, cy, s * 0.93, 2, "#ffffff99"));
  out.push(...U.ring(L, cx, gy, kh, { sel }));
  if (z === 2 || sel || hov) {
    // PR pennants on a mast, and the props
    const shown = Words.PR_ORDER.filter((k) => e.prs.some((p) => p.status === k)).slice(0, 3);
    if (shown.length) {
      const mx = cx - kh * 0.62,
        my = gy,
        fw = Math.max(11, kh * 0.24),
        fh = fw * 0.62,
        mast = kh * 0.42 + shown.length * (fh + 2);
      out.push(
        div()
          .absolute()
          .left(mx)
          .top(my - mast)
          .w(2)
          .h(mast)
          .bg("#f1e6cc"),
      );
      shown.forEach((k, i) =>
        out.push(
          div()
            .absolute()
            .left(mx + 2)
            .top(my - mast + i * (fh + 2))
            .w(fw)
            .h(fh)
            .bg(Words.PR_COLOR[k])
            .border(1)
            .border_color("#0a1420a0"),
        ),
      );
      if (e.prs.length > 1)
        out.push(
          div()
            .absolute()
            .left(mx - 15)
            .top(my - mast - 2)
            .text_size(10.5)
            .font_family(MONO)
            .font_weight(700)
            .text_color("#ffffff")
            .child(String(e.prs.length)),
        );
    }
    if (e.props.length) out.push(...(P.hasCrew() ? P.watches(e, cx, gy, kh) : gear(e, cx, gy, kh)));
  }
  if (e.done) {
    // done: a small green pennant on the hex, left of the crew member (no PR mast is left)
    const ph = kh * 0.6,
      pw = ph * (16 / 25);
    out.push(pic(ART + "pennant.svg", cx - kh * 0.72, gy - ph, pw, ph));
  }
  out.push(
    crew(e, cx, gy, kh, {
      pose: L.kind === "call" ? "hail" : crewLook(e, z).pose,
      opacity: fade < 1 ? fade : null,
      still: e.shell,
    }),
  );
  if (L.kind === "call") {
    calls.push(...U.call(e, L, cx, gy - signUp, cs, e.wait < 3600));
  }
  const digit = v.cmdHeld && e.prov.id === v.prov && e.num <= 9;
  if (z === 2 || sel || hov || plated.has(e.id) || digit)
    (L.kind === "call" || sel || hov ? calls : banners).push(
      h_flex()
        .absolute()
        .left(cx - 160)
        .top(gy + kh * 0.14)
        .w(320)
        .justify_center()
        .items_center()
        .gap(4)
        .when(digit, (el) =>
          el.child(
            div()
              .size(20)
              .rounded_full()
              .border(1)
              .border_color(C.moon)
              .bg("#0b1218")
              .flex()
              .items_center()
              .justify_center()
              .text_size(11)
              .font_family(MONO)
              .font_weight(700)
              .text_color(C.moon)
              .child(String(e.num)),
          ),
        )
        .when(z === 2 || sel || hov || plated.has(e.id), (el) =>
          el.child(U.banner(e, L, hex, { sel, hov, tight: hex < 125 && U.someoneBelow(e, ents) })),
        ),
    );
  else if (z === 1 && e.shell)
    banners.push(
      h_flex()
        .absolute()
        .left(cx - 20)
        .top(gy + kh * 0.08)
        .w(40)
        .justify_center() // no plates this far out: the mark alone
        .child(div().px(3).rounded(4).bg("#0a1420b3").child(U.signOf(L, 12))),
    );
  return out;
}

// A collision road offers "Not a conflict" at its middle while one of its ends is selected or pointed at.
function conflictChips({ v, m, X, Y, seen }) {
  const out = [];
  for (const r of m.roads) {
    if (!M.roadLoud(r, v.sel, v.hover)) continue;
    const [[ax, ay], [bx, by]] = M.roadPath(r),
      mx = (ax + bx) / 2,
      my = (ay + by) / 2;
    if (!seen(X(mx), Y(my))) continue;
    out.push(
      h_flex()
        .absolute()
        .left(X(mx) - 110)
        .top(Y(my) - 12)
        .w(220)
        .h(24)
        .justify_center()
        .items_center()
        .child(notConflict(v, r, "road-" + r.id).tooltip(Words.roadWords(r, r.from))),
    );
  }
  return out;
}
