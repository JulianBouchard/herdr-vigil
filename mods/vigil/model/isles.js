// The other players' islands and the board's harbour: where they lie, what stands on them. Pure.
import { disc, hdist, key, px, pxToHex, ring, SQ3 } from "./geo.js";
import { BIOME } from "./land.js";
import { freeSpot, SEA } from "./placing.js";
import * as Team from "./team.js";

// Every player is an island in the same sea: their regions where their own map has them (one grid, shifted
// as a whole), with SEA hexes of water to anything else, packed in slot order (then login) from the world
// alone, so every screen has the same world, only shifted so that your own island is where your land is.
// Islands fill rows so the world stays roughly square. Someone joining with a higher slot moves nobody; a
// player whose shared island changes moves the ones after them.
const HARBOUR = "landing"; // the harbour row's ground: the Landing's own
export const SLEEP_DIM = 0.65; // an asleep player's land, that far toward the night (about as dark as the Fallows)
// "#3a4856" that much (0-1) toward the island's night ink: flat, the same hue, quieter.
export function dim(hex, k = SLEEP_DIM) {
  const to = [0x0b, 0x12, 0x18],
    n = parseInt(String(hex).slice(1), 16);
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  return (
    "#" +
    [16, 8, 0]
      .map((sh, i) =>
        Math.round(((n >> sh) & 255) * (1 - k) + to[i] * k)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
// A pinned region's radius: its shared `size` (1-5) when it has one, as it is. Otherwise guessed as large
// as its sessions need (2 to 5), then shrunk until it shares no hex with another of the player's regions,
// the guessed one with the most room beyond its sessions first (never below 0: one hex). {id: R}
export function guessSizes(regions, reach) {
  const R = new Map(regions.map((r) => [r.id, r.size || Math.min(5, Math.max(2, reach.get(r.id) || 0))]));
  const need = (r) => Math.min(5, reach.get(r.id) || 0);
  for (let guard = 0; guard < 1000; guard++) {
    let hit = null;
    for (let i = 0; i < regions.length && !hit; i++)
      for (let j = i + 1; j < regions.length && !hit; j++) {
        const a = regions[i],
          b = regions[j];
        if (
          (!a.size || !b.size) &&
          hdist(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= R.get(a.id) + R.get(b.id) &&
          R.get(a.id) * !a.size + R.get(b.id) * !b.size > 0
        )
          hit = [a, b];
      }
    if (!hit) break;
    const [a, b] = hit,
      slack = (x) => R.get(x.id) - need(x);
    const x =
      b.size || !R.get(b.id)
        ? a
        : a.size || !R.get(a.id)
          ? b
          : slack(a) !== slack(b)
            ? slack(a) > slack(b)
              ? a
              : b
            : R.get(a.id) >= R.get(b.id)
              ? a
              : b; // a shared size is never shrunk
    R.set(x.id, R.get(x.id) - 1);
  }
  return R;
}
// One player's island in their own grid. Pinned regions are discs (guessSizes); one without a hex takes
// the first free slot. A session on a hex inside its own region stands there; the rest (no hex, no region,
// a hex outside it or already taken) go to a harbour row under the lowest region. A player with nothing
// placed gets a one-hex harbour, so every player is an island.
// {provs: [{id, kind, c, R, shape?, color}], spots: Map(session id -> {hex: [q, r], prov: id})}
export function playerIsle(pl) {
  const pinned = pl.regions.filter((r) => r.at),
    reach = new Map();
  for (const s of pl.sessions) {
    const r = pinned.find((x) => x.id === s.region);
    if (r && s.hex) reach.set(r.id, Math.max(reach.get(r.id) || 0, hdist(s.hex[0] - r.at[0], s.hex[1] - r.at[1])));
  }
  const sizes = guessSizes(pinned, reach),
    provs = [];
  const region = (r, c, R) => ({ id: r.id, kind: "remote", c, R, color: r.color || BIOME.slate, pinned: !!r.at });
  for (const r of pinned) provs.push(region(r, r.at.slice(), sizes.get(r.id)));
  for (const r of pl.regions)
    if (!r.at)
      provs.push(region(r, freeSpot(provs, provs.length ? provs[0].c : [0, 0], r.size || 2, null), r.size || 2));
  const by = new Map(provs.map((p) => [p.id, p])),
    spots = new Map(),
    taken = new Set(),
    harbour = [];
  for (const s of pl.sessions) {
    const p = by.get(s.region),
      k = s.hex && key(s.hex[0], s.hex[1]);
    if (p?.pinned && s.hex && hdist(s.hex[0] - p.c[0], s.hex[1] - p.c[1]) <= p.R && !taken.has(k)) {
      spots.set(s.id, { hex: s.hex.slice(), prov: p.id });
      taken.add(k);
    } else harbour.push(s.id);
  }
  if (harbour.length || !provs.length) {
    const n = Math.max(1, harbour.length),
      id = "harbour/" + pl.player;
    let row = 0,
      mid = 0;
    if (provs.length) {
      const low = provs.reduce((a, p) => (p.c[1] + p.R > a.c[1] + a.R ? p : a));
      row = low.c[1] + low.R + 1;
      mid = Math.round(px(low.c[0], low.c[1])[0] / SQ3 - row / 2); // under the lowest region's middle
    }
    const q0 = mid - Math.floor((n - 1) / 2);
    provs.push({
      id,
      kind: "harbour",
      c: [mid, row],
      R: Math.ceil(n / 2),
      color: BIOME[HARBOUR],
      shape: Array.from({ length: n }, (_, i) => [q0 + i - mid, 0]),
    });
    harbour.forEach((sid, i) => spots.set(sid, { hex: [q0 + i, row], prov: id }));
  }
  return { provs, spots };
}
export const isleHexes = (provs) =>
  provs.flatMap((p) => (p.shape || disc(p.R)).map(([a, b]) => [p.c[0] + a, p.c[1] + b]));
// Where each island goes: [[dq, dr], ...], in order. isles: each island's hexes (its own grid). The first
// stays where it is; each next takes the free spot that keeps the world squarest: on a row of islands
// already there, or a new row below, as far left as is clear. Pure: the same islands, the same places, and
// one more at the end moves none of the others.
const PLACED = new Map(); // the last few answers: the islands are asked for at every rebuild and hardly ever change
export function placeIsles(isles) {
  const asked = isles.map((hexes) => hexes.join(";")).join("|");
  if (!PLACED.has(asked)) {
    if (PLACED.size > 3) PLACED.clear();
    PLACED.set(asked, packIsles(isles));
  }
  return PLACED.get(asked);
}
function packIsles(isles) {
  const near = new Set(),
    box = { x0: Infinity, x1: -Infinity, r0: Infinity, r1: -Infinity },
    tops = new Set();
  const take = (q, r) => {
    for (let i = 0; i < sea.length; i++) near.add(spot(q + sea[i][0], r + sea[i][1]));
    const x = px(q, r)[0];
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.r0 = Math.min(box.r0, r);
    box.r1 = Math.max(box.r1, r);
  };
  // `near`: every hex with an island within SEA of it, so a spot is tried with one look per hex
  const sea = disc(SEA),
    spot = (q, r) => q * 65536 + r,
    clearAt = (hexes, dq, dr) => hexes.every(([q, r]) => !near.has(spot(q + dq, r + dr)));
  return isles.map((hexes) => {
    const [dq, dr] = freeIsle(hexes);
    for (const [q, r] of hexes) take(q + dq, r + dr);
    if (hexes.length) tops.add(Math.min(...hexes.map((h) => h[1])) + dr);
    return [dq, dr];
  });
  function freeIsle(hexes) {
    if (!near.size || !hexes.length) return [0, 0];
    const r0 = Math.min(...hexes.map((h) => h[1])),
      rows = Math.max(...hexes.map((h) => h[1])) - r0;
    let best = null;
    for (const top of [...tops, box.r1 + SEA + 1]) {
      const dr = top - r0,
        x0 = Math.min(...hexes.map(([q, r]) => px(q, r + dr)[0]));
      let dq = Math.floor((box.x0 - x0) / SQ3);
      for (let n = 0; n < 2000 && !clearAt(hexes, dq, dr); n++) dq++;
      const x1 = Math.max(...hexes.map(([q, r]) => px(q + dq, r + dr)[0]));
      const w = Math.max(box.x1, x1) - Math.min(box.x0, x0 + dq * SQ3),
        h = (Math.max(box.r1, top + rows) - Math.min(box.r0, top)) * 1.5;
      const score = Math.max(w, h);
      if (!best || score < best[0] - 1e-9) best = [score, dq, dr];
    }
    return [best[1], best[2]];
  }
}
// The other players' islands, appended to `islands` (your are laid out already). Every player's island is
// packed from the world (placeIsles) as everyone sees it, your own included once the world lists a device of
// yours, so the others' arrangement is the same on every screen. Then it shifts so that your island is where
// your land is (it has a placed region: its hexes are your regions' pins, the grid your land is on); your own
// is not drawn (your land is). When that cannot be (you are not in it, or places nothing) or it would bring
// another island within a hex of your land (a region you do not share: private, or nobody shared in it),
// the others move as one, unchanged among themselves, to the squarest spot SEA clear of your land.
// Returns {others: [{pl, spots, at}], world: {hexes: every player's as packed, before the shift (the same on
// every screen: the board's harbour is placed from them), shift: to your frame}}.
export function teamIsles(islands, team) {
  const pls = team?.world ? Team.players(team.world) : [];
  if (!pls.some((pl) => !pl.self)) return { others: [], world: null };
  const shapes = pls.map((pl) => ({ pl, ...playerIsle(pl) })),
    at = placeIsles(shapes.map((x) => isleHexes(x.provs)));
  const me = shapes.findIndex((x) => x.pl.self),
    rest = shapes.map((_x, i) => i).filter((i) => i !== me);
  const local = islands
    .flatMap((x) => x.provs)
    .flatMap((p) => (p.shape || disc(p.R)).map(([a, b]) => [p.c[0] + a, p.c[1] + b]));
  const near = new Set(local.flatMap(([q, r]) => disc(1).map(([a, b]) => key(q + a, r + b))));
  const group = rest.flatMap((i) => isleHexes(shapes[i].provs).map(([q, r]) => [q + at[i][0], r + at[i][1]]));
  let shift = me >= 0 && shapes[me].pl.regions.some((r) => r.at) ? [-at[me][0], -at[me][1]] : null;
  if (!shift || group.some(([q, r]) => near.has(key(q + shift[0], r + shift[1]))))
    shift = placeIsles([local, group])[1];
  const names = new Set(islands.map((x) => x.name)),
    others = [];
  for (const i of rest) {
    const x = shapes[i],
      pl = x.pl,
      player = pl.player,
      dq = at[i][0] + shift[0],
      dr = at[i][1] + shift[1],
      name = names.has(player) ? "@" + player : player;
    const isl = { name, n: null, provs: [], remote: true, player, asleep: pl.asleep, at: [dq, dr] }; // no ⌥N: your keys are your islands'
    for (const p of x.provs) {
      isl.provs.push({
        id: p.id,
        name: player,
        kind: p.kind,
        biome: p.kind === "harbour" ? HARBOUR : "remote",
        c: [p.c[0] + dq, p.c[1] + dr],
        R: p.R,
        shape: p.shape,
        color: pl.asleep ? dim(p.color) : p.color,
        remote: true,
        player,
        asleep: pl.asleep,
        isle: name,
      });
    }
    islands.push(isl);
    others.push({ pl, spots: x.spots, at: [dq, dr] });
  }
  const hexes = shapes.flatMap((x, i) => isleHexes(x.provs).map(([q, r]) => [q + at[i][0], r + at[i][1]]));
  return { others, world: { hexes, shift } };
}
// The board is a harbour in the open sea: one flag per open or claimed root, a hex each (the disc's order:
// the middle first, then ring by ring), coloured by kind. It stands as near the middle of the world's bounds
// as it can with SEA hexes of water to every island, worked out from the world as every screen packs it
// (`world`, before its shift: a midpoint rounds to a hex the same way only in one frame; without other
// players, from your land), so it is the same on every screen. Where your own land
// reaches past what you share, it steps off that land too, the nearest clear spot to where it would be.
// Not land: no province, no cell, nothing stands or is placed there. Roots that leave board.json are gone.
export const FLAG = { need: "#b59fd6", question: "#80aad6", find: "#72bfc7" }; // cool: warm is "needs you"
const REPLY_WORD = { answer: "answer", claim: "claim", release: "release", done: "done" };
// The smallest radius whose disc has a hex for every root (one at least).
export const boardR = (n) => {
  let R = 1;
  while (3 * R * (R + 1) + 1 < n) R++;
  return R;
};
const NEAR = 64; // how many rings out a harbour may go
// The disc of radius R nearest to `from` (default: the middle of the hexes' bounds) with SEA hexes of water
// to every one of them; `keep`, where it stood before, as long as that is clear. Nearest first, ring by ring;
// the hex that was in the way last is asked first, so most spots cost one look.
export function harbourAt(hexes, R, from, keep) {
  let last = hexes[0];
  const inWay = (h, q, r) => hdist(h[0] - q, h[1] - r) <= SEA + R;
  const clearAt = (q, r) => {
    if (!last) return true;
    if (inWay(last, q, r)) return false;
    const h = hexes.find((x) => inWay(x, q, r));
    if (h) last = h;
    return !h;
  };
  if (keep && clearAt(keep[0], keep[1])) return keep;
  let c = from;
  if (!c) {
    const ps = hexes.map(([q, r]) => px(q, r)),
      xs = ps.map((p) => p[0]),
      ys = ps.map((p) => p[1]);
    c = ps.length ? pxToHex((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2) : [0, 0];
  }
  for (let n = 0; n <= NEAR; n++)
    for (const [a, b] of ring(n)) if (clearAt(c[0] + a, c[1] + b)) return [c[0] + a, c[1] + b];
  return c;
}
export function boardOf(roots, world, provs) {
  if (!roots) return null;
  const R = boardR(roots.length),
    land = provs.flatMap((p) => p.cells.map((c) => [c.q, c.r]));
  let c = harbourAt(land, R);
  if (world) {
    const w = harbourAt(world.hexes, R);
    c = harbourAt(land, R, [w[0] + world.shift[0], w[1] + world.shift[1]]);
  } // your land past what you share: the nearest clear spot (else as it is)
  const cells = disc(R).map(([a, b]) => {
    const q = c[0] + a,
      r = c[1] + b,
      [x, y] = px(q, r);
    return { q, r, x, y };
  });
  const flags = roots.map((root, i) => ({ root, x: cells[i].x, y: cells[i].y, color: FLAG[root.kind] }));
  return { c, R, cells, flags, byId: Object.fromEntries(flags.map((f) => [f.root.id, f])) };
}
// A root's card (read-only, as another player's): its title; author, state and claimer, how many replies;
// the body and the replies. Not fetched yet: its title and "not fetched".
export const rootWho = (r) =>
  [
    "by " + r.author,
    r.state === "claimed" ? (r.claimer ? "claimed by " + r.claimer : "claimed") : "open",
    r.replyCount ? r.replyCount + (r.replyCount > 1 ? " replies" : " reply") : "",
  ]
    .filter(Boolean)
    .join(" · ");
export const rootCard = (r) => ({
  title: r.title || "(untitled)",
  who: r.full ? rootWho(r) : "",
  fetched: r.full,
  body: r.full ? r.body : "not fetched",
  replies: r.full ? r.replies.map((x) => ({ who: `${REPLY_WORD[x.kind]} · ${x.author}`, text: x.body })) : [],
});
