// The ground: coasts, borders, terrain. A few paths, built once, good at any zoom.
import { PathBuilder } from "gpui-kit";
import { full, geoKey, hexPct, pctOf } from "./paths.js";
import { C } from "./ui.js";
import * as G from "../model/geo.js";
import * as Land from "../model/land.js";
import * as M from "../model/model.js";

// An island at a band: its coast and its name (shown at Far and Mid). The land is one set of paths for every
// band, so an asleep island (every device of its player offline) is dimmed alike at all three: its tiles
// toward the night (isles.js, SLEEP_DIM), its coast and name muted.
export const isleLook = (asleep, band) => ({
  coast: C.moon + (asleep ? "26" : "55"),
  name: band < 2 ? (asleep ? C.dim : "#7f95a6") : null,
});
// Layers, bottom to top: sea marks, the land's shadow, grout, tiles, patches, marks | the focused province |
// province borders (one path per width step) | lakes, the coast.
const TERRAIN = { key: null, under: [], over: [], border: {}, focus: {}, todo: [] };
const BUILD_MS = 12; // one draw may only take so long (about 50 ms, then the app cuts it off): the flat hexes are built over a few
export function terrain(v, m, s, W, H) {
  const occ = [...m.cells.values()].map((c) => (c.ent ? 1 : 0)).join("");
  const k = [geoKey(m), m.landKey, occ].join("|");
  if (TERRAIN.key !== k) Object.assign(TERRAIN, terrainSteps(m), { key: k, border: {}, focus: {} });
  for (const began = Date.now(); TERRAIN.todo.length && Date.now() - began < BUILD_MS; ) TERRAIN.todo.shift()();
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
export function ground(v, m, W, H, bw = 2, linesOnly = false) {
  const k = geoKey(m) + "|" + m.famKey + "|" + m.landKey;
  if (GROUND.key !== k) GROUND.trees = {};
  if (GROUND.key !== k) {
    const P = pctOf(m.bounds),
      by = new Map(),
      paths = [];
    const add = (color, pts) => {
      by.set(
        color,
        (by.get(color) || PathBuilder.fill()).add_polygon(
          pts.map(([x, y]) => P(x, y)),
          true,
        ),
      );
    };
    for (const f of m.families)
      for (const sm of f.seams) {
        add(sm.color, sm.pts);
        if (sm.over) add(Land.BIOME[sm.over] + "b3", sm.pts);
      }
    for (const [color, pb] of by) paths.push([pb.build(), color]); // the seams first, in their tiles' colours
    let pb = PathBuilder.fill(),
      any = false;
    for (const f of m.families)
      for (const loop of f.loops) {
        pb = pb.add_polygon(
          loop.map(([x, y]) => P(x, y)),
          true,
        );
        any = true;
      }
    if (any) paths.push([pb.build(), "#00000024"]);
    Object.assign(GROUND, { key: k, paths, focus: {} });
  }
  const out = linesOnly ? [] : GROUND.paths.map(([path, color]) => full(path, color, W, H));
  const f = m.byId[v.sel]?.fam;
  if (f?.loops.length) {
    if (!GROUND.focus[f.id]) {
      const P = pctOf(m.bounds);
      let pb = PathBuilder.stroke(1.5);
      for (const loop of f.loops)
        pb = pb.add_polygon(
          loop.map(([x, y]) => P(x, y)),
          true,
        );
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
      for (const loop of t.loops)
        pb = pb.add_polygon(
          loop.map(([x, y]) => P(x, y)),
          true,
        );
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
      const a = G.corner(i, 1),
        z = G.corner(i + 1, 1),
        A = P(c.x + a[0], c.y + a[1]),
        Z = P(c.x + z[0], c.y + z[1]);
      border = border.move_to(A[0], A[1]).line_to(Z[0], Z[1]);
    }
  }
  return border.build();
}
// Short steps, bottom to top; each adds its paths to `under` or `over`.
function terrainSteps(m) {
  const P = pctOf(m.bounds),
    under = [],
    over = [],
    todo = [];
  const polys = (list, color, into) => {
    if (!list.length) return;
    let pb = PathBuilder.fill();
    for (const poly of list)
      pb = pb.add_polygon(
        poly.map(([x, y]) => P(x, y)),
        true,
      );
    into.push([pb.build(), color]);
  };
  const fill = (cells, rad, color) =>
    polys(
      cells.map((c) => G.hexPoints(c.x, c.y, rad)),
      color,
      under,
    );
  const all = [...m.cells.values()];
  // the sea between islands: a few faint wave marks down each strait, away from any coast
  const mine = m.islands.filter((x) => !x.remote);
  if (mine.length > 1)
    todo.push(() => {
      const b = m.bounds,
        near = (x, y) => {
          const [q, r] = G.pxToHex(x, y);
          return [[0, 0], ...G.DIRS].some(([dq, dr]) => m.cells.has(G.key(q + dq, r + dr)));
        };
      const span = (i) => {
        const xs = i.cells.map((c) => c.x);
        return [Math.min(...xs), Math.max(...xs)];
      };
      let waves = PathBuilder.stroke(1.2),
        anyW = false;
      for (let i = 1; i < mine.length; i++) {
        const x0 = span(mine[i - 1])[1] + 1,
          x1 = span(mine[i])[0] - 1;
        for (let y = b.y0 + 1.2, row = 0; y < b.y1 - 0.6; y += 2.4, row++) {
          for (let x = x0 + (row % 2) * 1.5; x < x1; x += 3) {
            if (near(x, y)) continue;
            const pts = [
              [x - 0.45, y],
              [x - 0.22, y - 0.13],
              [x, y],
              [x + 0.22, y - 0.13],
              [x + 0.45, y],
            ].map(([a, c]) => P(a, c));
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
  for (const b in patch) todo.push(() => fill(patch[b], 0.975, Land.BIOME[b] + "b3"));
  todo.push(() => polys(Land.marks(m.cells), "#00000033", under)); // hills, trees, dunes: flat, a little darker than the tile, one path
  // water: flat, a little darker and bluer than the land; then the coast (thin, moonlit; muted round an
  // asleep island)
  todo.push(() => polys(m.lakes, Land.WATER + "99", over));
  for (const p of m.provs)
    todo.push(() => {
      let pb = PathBuilder.stroke(1.6);
      for (const c of p.cells)
        G.DIRS.forEach((d, i) => {
          if (m.cells.has(G.key(c.q + d[0], c.r + d[1]))) return;
          const a = G.corner(i, 1),
            z = G.corner((i + 1) % 6, 1),
            A = P(c.x + a[0], c.y + a[1]),
            Z = P(c.x + z[0], c.y + z[1]);
          pb = pb.move_to(A[0], A[1]).line_to(Z[0], Z[1]);
        });
      over.push([pb.build(), isleLook(p.asleep, 0).coast]);
    });
  return { under, over, todo };
}
