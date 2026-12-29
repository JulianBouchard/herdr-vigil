// What the land's baker (renderer/) needs to know: the hexes, their nature and the settlements on them.
// Plain data from the model, so the same map always gives the same scene (and the same baked files).
import { TILT, key } from "./geo.js";
import { strHash } from "./land.js";

// A settlement grows with what its session has merged: a camp, then a hamlet up to a walled city.
const GROWTH = [1, 3, 8, 16, 30];
export const townOf = (e) => GROWTH.filter((n) => (e.s ? e.s.mergedPrs || 0 : 0) >= n).length;

// A region's own colour, for its roofs, banners and borders: vivid where the ground's tint is quiet.
const BANNER = {
  slate: "#8fa7c4",
  moss: "#5fc46a",
  pine: "#37b3a6",
  fjord: "#4f8fe8",
  lichen: "#e39a3b",
  tarn: "#a07be8",
  landing: "#e8c65a",
  fallows: "#9b8f80",
  meadow: "#9ad14b",
  forest: "#3f9d58",
  desert: "#e0a052",
  tundra: "#9fd3ea",
  marsh: "#6fa88a",
  heath: "#d07bd0",
  steppe: "#d6c04a",
};
const BY_TINT = [
  "slate",
  "moss",
  "pine",
  "fjord",
  "lichen",
  "tarn",
  "meadow",
  "forest",
  "tundra",
  "marsh",
  "heath",
  "steppe",
];
// Another player's regions come without a nature of their own: each keeps one picked from its id.
const THEIRS = ["meadow", "forest", "steppe", "heath", "tundra", "marsh", "lichen", "fjord"];
const natureOf = (p) =>
  p.biome !== "remote" ? p.biome : p.kind === "fallows" ? "fallows" : THEIRS[strHash(p.id) % THEIRS.length];
export const bannerOf = (p) => BANNER[p.tint != null ? BY_TINT[p.tint] : natureOf(p)] || BANNER.slate;

// The settlement a session stands in: its size, its region's colour, one of two layouts.
export const siteOf = (e) => ({
  level: townOf(e),
  accent: parseInt(bannerOf(e.prov).slice(1), 16),
  kind: (e.cell.seed >>> 9) & 1,
});
export const siteKey = (t) => `${t.level}.${t.accent}.${t.kind}`;

// `cleared`: hexes that ever held a session (a Set of "q,r"). They stay clearings, so a session that comes
// back to one, or leaves it, changes nothing in the land.
export function sceneOf(m, cleared = new Set()) {
  const cells = [...m.cells.values()].map((c) => {
    const o = { q: c.q, r: c.r, biome: c.biome === "remote" ? natureOf(c.prov) : c.biome, seed: c.seed >>> 0 };
    if (c.ent || cleared.has(key(c.q, c.r))) o.clear = true;
    else if (c.water) o.water = true;
    return o;
  });
  if (m.wilds)
    for (const { q, r, biome, seed, clear } of m.wilds.cells)
      cells.push({ q, r, biome, seed: seed >>> 0, ...(clear ? { clear } : {}) }); // the island of monsters
  cells.sort((a, b) => a.r - b.r || a.q - b.q);
  // every region's camp is baked ahead: a new session starts in one
  const towns = new Map();
  for (const e of m.ents) {
    const t = siteOf(e);
    towns.set(siteKey(t), t);
  }
  for (const p of m.provs)
    for (const kind of [0, 1]) {
      const t = { level: 0, accent: parseInt(bannerOf(p).slice(1), 16), kind };
      towns.set(siteKey(t), t);
    }
  return { tilt: TILT, cells, towns: [...towns.values()].sort((a, b) => (siteKey(a) < siteKey(b) ? -1 : 1)) };
}
