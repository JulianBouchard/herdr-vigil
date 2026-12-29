// The land's nature: patches of another biome, lakes and the marks on empty hexes.
// All of it is geometry in unit space, derived from seeded hashes of a region's id and a hex's place in
// it, so the world is the same on every refresh and reload; only a region added or moved reshapes it,
// around itself. Nothing here draws: draw/ turns the polygons into paths.
import { DIRS, key, corner, hdist } from "./geo.js";

export const strHash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
function mix(a, b, c) {
  let h =
    Math.imul(a | 0, 0x9e3779b1) ^
    Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^
    Math.imul((c | 0) + 0x165667b1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
const unit = (h) => h / 4294967296;

export const NATURES = ["meadow", "forest", "desert", "tundra", "marsh", "heath", "steppe"]; // atlas region biome
const LAKE_RATE = 60; // of 1000 inland hexes, how many start a lake (it may take one or two neighbours)
const settled = (p) => (p.kind === "region" || p.kind === "capital") && p.biome !== "landing" && p.biome !== "fallows"; // bare ground: no patch, no lake

// Each hex's seed and biome (its region's, or a patch's), and where lakes would lie. A lake is inland
// (land on all six sides), never a region's centre, and counts whether or not a session stands there:
// the model keeps the hex dry while one does.
export function seed(provs, cells) {
  const inland = (c) =>
    !!c &&
    settled(c.prov) &&
    (c.lq !== 0 || c.lr !== 0) &&
    DIRS.every(([dq, dr]) => cells.has(key(c.q + dq, c.r + dr)));
  const byIsle = new Map();
  for (const p of provs) {
    const ph = strHash(p.id);
    for (const c of p.cells) {
      c.seed = mix(ph, c.lq, c.lr);
      c.biome = p.biome;
      c.lake = false;
    }
    if (!settled(p)) continue;
    // a small patch of another nature at the region's edge: two or three hexes, three regions in five
    const h = mix(ph, 11, 0);
    if (h % 5 < 3) {
      const rim = p.cells.filter((c) => hdist(c.lq, c.lr) === p.R);
      const a = rim[(h >>> 4) % rim.length],
        kinds = NATURES.filter((b) => b !== p.biome),
        b = kinds[(h >>> 9) % kinds.length];
      const near = p.cells.filter((c) => (c.lq || c.lr) && hdist(c.lq - a.lq, c.lr - a.lr) === 1);
      a.biome = b;
      for (let i = 0; i <= (h >>> 14) % 2 && near.length; i++) near[(h >>> (17 + 4 * i)) % near.length].biome = b;
    }
    if (!byIsle.has(p.isle)) byIsle.set(p.isle, []);
    byIsle.get(p.isle).push(...p.cells.filter(inland));
  }
  for (const list of byIsle.values()) {
    const roll = (c) => mix(c.seed, 21, 0);
    const seeds = list.filter((c) => roll(c) % 1000 < LAKE_RATE);
    if (!seeds.length && list.length) {
      list.reduce((a, c) => (roll(c) < roll(a) ? c : a)).lake = true;
      continue;
    } // every island has one
    for (const c of seeds) {
      const g = mix(c.seed, 22, 0),
        d = (g >>> 3) % 6;
      c.lake = true;
      for (let i = 0; i < g % 3; i++) {
        const nb = cells.get(key(c.q + DIRS[(d + i) % 6][0], c.r + DIRS[(d + i) % 6][1]));
        if (inland(nb)) nb.lake = true;
      }
    }
  }
}

// ------------------------------------------------------------------ lakes
// Chaikin corner cutting: a lake's hex outline, rounded off.
function smooth(pts, closed, times) {
  for (let t = 0; t < times; t++) {
    const out = closed ? [] : [pts[0]],
      n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i],
        z = pts[(i + 1) % n];
      out.push(
        [a[0] * 0.75 + z[0] * 0.25, a[1] * 0.75 + z[1] * 0.25],
        [a[0] * 0.25 + z[0] * 0.75, a[1] * 0.25 + z[1] * 0.75],
      );
    }
    if (!closed) out.push(pts[n - 1]);
    pts = out;
  }
  return pts;
}

// One rounded shape per lake: the outline of its hexes, drawn in a little and smoothed.
export function lakeShapes(cells) {
  const out = [],
    wet = (c, j) => {
      const nb = cells.get(key(c.q + DIRS[j][0], c.r + DIRS[j][1]));
      return nb?.water ? nb : null;
    };
  const next = new Map(); // a boundary edge by the corner it starts at; corners are whole numbers of half-steps
  const vid = (c, i) => {
    const p = corner(i, 1);
    return Math.round((c.x + p[0]) / (Math.sqrt(3) / 2)) + "," + Math.round((c.y + p[1]) * 2);
  };
  for (const c of cells.values()) {
    if (!c.water) continue;
    for (let i = 0; i < 6; i++) if (!wet(c, i)) next.set(vid(c, i), { c, i, to: vid(c, (i + 1) % 6) });
  }
  while (next.size) {
    const start = next.keys().next().value,
      loop = [];
    for (let k = start, e; (e = next.get(k)); k = e.to) {
      next.delete(k);
      const { c, i } = e,
        a = corner(i, 0.8),
        other = wet(c, (i + 5) % 6),
        h = mix(c.seed, 51, i);
      let x = c.x + a[0],
        y = c.y + a[1];
      if (other) {
        const b = corner((i + 2) % 6, 0.8);
        x = (x + other.x + b[0]) / 2;
        y = (y + other.y + b[1]) / 2;
      }
      loop.push([x + (unit(h) - 0.5) * 0.12, y + (unit(mix(h, 1, 0)) - 0.5) * 0.12]);
    }
    if (loop.length > 2) out.push(smooth(loop, true, 2));
  }
  return out;
}

// ------------------------------------------------------------------ marks on empty hexes
// Flat shapes a little darker than the tile, sparse, like the hills that were always there (a region
// without a biome keeps exactly those). Each is a few polygons around a seeded spot in the hex.
const K = 1 / 40;
const tri = (x, y, w, h) => [
  [x, y - h],
  [x + w / 2, y],
  [x - w / 2, y],
];
const dune = (x, y, k) =>
  [
    [-12, 0],
    [-6, -3.4],
    [0, -4.4],
    [6, -3.4],
    [12, 0],
    [6, -1.5],
    [0, -2.1],
    [-6, -1.5],
  ].map(([a, b]) => [x + a * k, y + b * k]);
const mound = (x, y, w, h) => [
  [x - w / 2, y],
  [x - w * 0.3, y - h * 0.8],
  [x, y - h],
  [x + w * 0.3, y - h * 0.8],
  [x + w / 2, y],
];
const tuft = (x, y, k = 1) => [
  tri(x - 2 * K * k, y, 1.6 * K * k, 6 * K * k),
  tri(x, y, 1.6 * K * k, 8 * K * k),
  tri(x + 2 * K * k, y, 1.6 * K * k, 5.5 * K * k),
];
const drift = (x, y, w, h) => [
  [x - w / 2, y],
  [x - w * 0.15, y - h],
  [x + w / 2, y],
];
const MARK = {
  forest: [
    50,
    (x, y) => [
      tri(x - 8 * K, y + 2 * K, 7 * K, 11 * K),
      tri(x, y - 3 * K, 8 * K, 13 * K),
      tri(x + 8 * K, y + 3 * K, 7 * K, 10 * K),
    ],
  ],
  meadow: [30, (x, y) => [...tuft(x - 5 * K, y), ...tuft(x + 7 * K, y + 4 * K, 0.8)]],
  desert: [45, (x, y) => [dune(x, y, K), dune(x + 6 * K, y + 8 * K, K * 0.6)]],
  tundra: [35, (x, y) => [drift(x - 4 * K, y, 14 * K, 3.6 * K), drift(x + 7 * K, y + 5 * K, 10 * K, 2.6 * K)]],
  marsh: [
    35,
    (x, y) => [
      [
        [-8, 0],
        [-4, -2.2],
        [4, -2.2],
        [8, 0],
        [4, 2.2],
        [-4, 2.2],
      ].map(([a, b]) => [x + a * K, y + 4 * K + b * K]),
      tri(x - 4 * K, y, 1.8 * K, 10 * K),
      tri(x, y - 1 * K, 1.8 * K, 12 * K),
      tri(x + 4 * K, y, 1.8 * K, 9 * K),
    ],
  ],
  heath: [35, (x, y) => [mound(x - 5 * K, y, 9 * K, 5 * K), mound(x + 6 * K, y + 4 * K, 7 * K, 4 * K)]],
  steppe: [
    35,
    (x, y) => [
      tri(x - 5 * K, y, 1.8 * K, 8 * K),
      tri(x - 2 * K, y, 1.8 * K, 10 * K),
      tri(x + 1 * K, y, 1.8 * K, 7 * K),
      tri(x + 9 * K, y + 5 * K, 1.8 * K, 8 * K),
      tri(x + 12 * K, y + 5 * K, 1.8 * K, 6 * K),
    ],
  ],
};
export function marks(cells) {
  const out = [];
  for (const c of cells.values()) {
    if (c.ent || c.water || c.biome === "fallows") continue;
    const kind = MARK[c.biome];
    if (!kind) {
      // the hills: one hex in three, as before biomes
      if ((c.q * 7 + c.r * 13) % 3) continue;
      const h = Math.abs((c.q * 73856093) ^ (c.r * 19349663)),
        ox = c.x + (((h >> 3) % 40) - 20) / 100,
        oy = c.y + (((h >> 7) % 30) - 5) / 100;
      out.push(
        [
          [ox, oy - 13 * K],
          [ox + 6 * K, oy],
          [ox - 6 * K, oy],
        ],
        [
          [ox + 11 * K, oy - 6 * K],
          [ox + 15.6 * K, oy + 4 * K],
          [ox + 6.4 * K, oy + 4 * K],
        ],
      );
      continue;
    }
    const h = mix(c.seed, 61, 0);
    if (h % 100 >= kind[0]) continue;
    out.push(...kind[1](c.x + (((h >>> 8) % 30) - 15) / 100, c.y + (((h >>> 14) % 24) - 4) / 100));
  }
  return out;
}

// A hex's tint by biome. The first six are the map's own, dealt to regions in turn; the next seven are
// the ones a region can choose (`atlas region biome`). All cool and quiet: warm means "needs you".
export const BIOME = {
  slate: "#3a4856",
  moss: "#2b5645",
  pine: "#1d4a54",
  fjord: "#26486e",
  lichen: "#47594b",
  tarn: "#303d63",
  landing: "#232c34",
  fallows: "#1a2128",
  meadow: "#335a4c",
  forest: "#1f4540",
  desert: "#66675f",
  tundra: "#4c5c69",
  marsh: "#2a4447",
  heath: "#423f58",
  steppe: "#4a574f",
};
export const WATER = "#0b1d38";
export const BIOMES = ["slate", "moss", "pine", "fjord", "lichen", "tarn"];
// A region's own colour (`atlas region color`, an index 0-11): the quiet cool tints above (desert is the one
// warm-leaning nature, so it is left out). Warm stays reserved for "needs you".
export const TINTS = [...BIOMES, "meadow", "forest", "tundra", "marsh", "heath", "steppe"].map((b) => BIOME[b]);
