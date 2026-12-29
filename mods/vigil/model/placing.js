// Where a region goes: its own water around it, never on another. Pure.
import { disc, hdist, px, SLOTS, SQ3 } from "./geo.js";

export const xsWater = (cells) => {
  let s = "";
  for (const c of cells.values()) if (c.water) s += c.q + "," + c.r + ";";
  return s;
};
export const SQ3H = Math.sqrt(3) / 2;
export const SEA = 4; // hex widths of open water between two islands
export const settled = (p) => p.kind === "region" || p.kind === "capital";
export const OWN = { landing: "landing", fallows: "fallows" }; // the Landing's and the Fallows' ids, and their own ground
export const SIZES = [1, 2, 3, 4, 5]; // a region's radius (`atlas region size`); 2 is the default
// Is a disc of radius R at c clear of every placed province? Neighbours on one island may share a border,
// never a hex; another island keeps SEA hexes of water between.
export function clear(placed, c, R, isle, skip) {
  return placed.every(
    (p) => p === skip || hdist(c[0] - p.c[0], c[1] - p.c[1]) > R + p.R + (isle && p.isle !== isle ? SEA : 0),
  );
}
// The first free spot for a disc of radius R on an island, near its centre: the lattice slots around its
// first province (a fresh island: none), in the order automatic provinces always took them.
export function freeSpot(placed, anchor, R, isle, pref, skip) {
  for (const s of pref ? [pref, ...SLOTS] : SLOTS) {
    const c = [anchor[0] + s[0], anchor[1] + s[1]];
    if (clear(placed, c, R, isle, skip)) return c;
  }
  return [anchor[0], anchor[1]];
}
// A new island's anchor: right of all land, SEA hex widths of water between (on the same row as the grid's
// origin, so the grid stays one grid). `provs` are the island's own, laid out around (0, 0) already.
function eastOf(placed, provs) {
  if (!placed.length) return [0, 0];
  const xs = (list) => list.flatMap((p) => disc(p.R).map(([lq, lr]) => px(p.c[0] + lq, p.c[1] + lr)[0]));
  const right = Math.max(...xs(placed)),
    lo = Math.min(...xs(provs));
  return [Math.ceil((right + (SEA + 1) * SQ3 - lo) / SQ3), 0];
}
// Every province's centre `c`. Pinned ones stand where they are pinned, overlapping or not (a move that
// would overlap is refused; an overlap that is there is drawn as it is). The rest (a new region, the Landing and the
// Fallows the first time) take the first free slot around their island's first province (the mainland:
// the grid's origin while the capital has no pin); an island with no pinned province yet is laid out
// around (0, 0) and set right of all land. This is the layout the map always made, so pinning what it
// draws moves nothing.
export function layout(islands) {
  const placed = [];
  for (const isl of islands)
    for (const p of isl.provs)
      if (p.at) {
        p.c = p.at;
        placed.push(p);
      }
  islands.forEach((isl, i) => {
    const rest = isl.provs.filter((p) => !p.at);
    if (!rest.length) return;
    const first = isl.provs[0],
      mine = placed.filter((p) => p.isle === isl.name);
    if (i === 0 || mine.length) {
      const anchor = first.at ? first.c : i === 0 ? [0, 0] : mine[0].c;
      for (const p of rest) {
        p.c = freeSpot(placed, anchor, p.R, isl.name, p.pref);
        placed.push(p);
      }
      return;
    }
    const own = [];
    for (const p of rest) {
      p.c = freeSpot(own, [0, 0], p.R, null, p.pref);
      own.push(p);
    }
    const [dq] = eastOf(placed, own);
    for (const p of own) {
      p.c = [p.c[0] + dq, p.c[1]];
      placed.push(p);
    }
  });
}
// Where a region would go on an island (the "Move to island" menu): its first free spot there; a new or
// empty island: right of all land.
export function spotOn(m, isle, R, skip) {
  const placed = m.provs.filter((p) => p !== skip && !p.remote),
    mine = placed.filter((p) => p.isle === isle);
  if (!mine.length) {
    const me = { c: [0, 0], R };
    return eastOf(placed, [me]);
  }
  return freeSpot(placed, mine[0].c, R, isle, null);
}
