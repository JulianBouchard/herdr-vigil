// From `atlas snapshot --map` (+ Herdr's live agent status) to what the map draws: provinces, hexes,
// crew and the queue. Atlas decides `needs` (reason, queued, lane, rank, ask); this never derives
// it again, it only lays live Herdr status over it between polls.
import { corner, DIRS, disc, groundLoops, hdist, ISLE, key, px } from "./geo.js";
import { boardOf, harbourAt, teamIsles } from "./isles.js";
import { characterOf, remoteEnt } from "./character.js";
import * as Land from "./land.js";
import { clear, layout, OWN, settled, SIZES, SQ3H, xsWater } from "./placing.js";
import * as Team from "./team.js";
import { CINDER_R, wildsOf } from "./wilds.js";
import { nickOf } from "./words.js";

const hash = Land.strHash;
// live: Map(address -> herdr status). now: unix seconds. team (optional): {world, signals (parsed
// daemon files), dismissed (collision ids marked "Not a conflict"), board, lobby (parsed board.json
// and lobby.json)}. Without a world nothing changes; without a board there is no harbour.
export function build(snap, live, now, team, isleAt) {
  const islands = islandsOf(snap);
  layout(islands);
  const { others, world } = teamIsles(islands, team);
  const provs = islands.flatMap((x) => x.provs);
  for (const p of provs) if (!p.remote) p.color = p.tint != null ? Land.TINTS[p.tint] : Land.BIOME[p.biome];
  numberRegions(provs);
  const cells = cellsOf(provs);
  // what to pin now: every region drawn without a pin, exactly where it is drawn
  const pins = provs.filter((p) => settled(p) && !p.at).map((p) => ({ id: p.id, q: p.c[0], r: p.c[1] }));
  const provOf = Object.fromEntries(provs.map((p) => [p.id, p]));
  Land.seed(provs, cells); // patches and where lakes would lie

  const kin = kinOf(snap);
  const ents = snap.sessions.map((s) => characterOf(s, { live, now, kin, provOf }));
  const byId = Object.fromEntries(ents.map((e) => [e.id, e]));
  // ids from outside (a goto, the team's signals) may be a session's: its character is the terminal it is in
  const who = (id) => byId[id] || ents.find((e) => e.s.session === id) || null;
  const unplaced = seat(ents, { cells, provOf, byId });
  seatOthers(others, { cells, byId, now });
  const placed = [
    ...ents.filter((e) => e.cell),
    ...others.flatMap((x) => x.pl.sessions.map((s) => byId[s.id]).filter((e) => e?.cell)),
  ];

  const roads = roadsOf(others, team, { byId, who });
  const families = familiesOf(snap, byId, cells);
  const trees = treesOf(snap, ents, byId);
  countLights(provs, islands);
  const sort = (a, b) => a.seen - b.seen || a.rank - b.rank || b.wait - a.wait;
  const calling = (state) => placed.filter((e) => e.state === state && !e.muted && !e.remote).sort(sort);
  const main = calling("needs");
  const merge = calling("merge");
  const board = boardOf(Team.roots(team?.board), world, provs);
  const wilds = ticketsOf(snap, { cells, board, isleAt, byId });
  return {
    snap,
    now,
    provs,
    provOf,
    cells,
    ents: placed,
    byId,
    who,
    main,
    merge,
    ring: main.concat(merge),
    unplaced,
    homeless: ents.filter((e) => !e.cell).length,
    pins,
    grow: roomForParked(ents, provs, provOf.fallows),
    overlaps: overlapsOf(provs),
    bounds: boundsOf([...cells.values(), ...(board ? board.cells : []), ...(wilds ? wilds.cells : [])]),
    edges: snap.edges || {},
    islands: islands.filter((x) => x.provs.length),
    lakes: Land.lakeShapes(cells),
    landKey: landKeyOf(provs, cells),
    families,
    trees,
    famKey: famKeyOf(families, trees),
    roads,
    board,
    wilds,
    lobby: Team.lobby(team?.lobby),
  };
}

// Islands: each is its own landmass; the mainland (first) holds the capital. The Landing (where
// a session without a region stands) and the Fallows (where a parked one does) are atlas regions like the
// rest, never the capital, the Fallows taking the island's slot the first time. Every region is pinned
// (`region.at`, one grid for all islands): it is drawn where it is pinned, whatever else moves. A region
// without a pin is laid out once and pinned (`pins`).
function islandsOf(snap) {
  const names = (snap.islands?.length ? snap.islands : ["Work"]).slice();
  const isleOf = (r) => {
    const n = r.island || names[0];
    if (!names.includes(n)) names.push(n);
    return n;
  };
  const regions = snap.regions.slice();
  const ci = regions.findIndex(
    (r) => isleOf(r) === names[0] && (/^capital$/i.test(r.id) || /^capital$/i.test(r.name || "")),
  );
  if (ci > 0) regions.unshift(regions.splice(ci, 1)[0]);
  const islands = names.map((name, i) => ({ name, n: i + 1, provs: [] }));
  const isleBy = Object.fromEntries(islands.map((x) => [x.name, x]));
  const spot = (a) =>
    a && Number.isFinite(+a.q) && Number.isFinite(+a.r) ? [Math.round(+a.q), Math.round(+a.r)] : null;
  regions.forEach((r, i) => {
    const tint = Number.isInteger(r.tint) && Land.TINTS[r.tint] ? r.tint : null;
    isleBy[isleOf(r)].provs.push({
      id: r.id,
      name: r.name || r.id,
      kind: i || OWN[r.id] ? "region" : "capital",
      muted: !!r.muted,
      biome:
        Land.NATURES.includes(r.biome) || (!!r.biome && OWN[r.id] === r.biome)
          ? r.biome
          : Land.BIOMES[i % Land.BIOMES.length],
      at: spot(r.at),
      pref: r.id === "fallows" ? ISLE : undefined,
      R: SIZES.includes(r.size) ? r.size : 2,
      tint,
      number: Number.isInteger(r.number) && r.number >= 1 && r.number <= 9 ? r.number : null,
    });
  });
  for (const isl of islands) for (const p of isl.provs) p.isle = isl.name;
  return islands;
}

// Numbers (the province key and the label): a region's own number first, the rest take the free ones in order.
function numberRegions(provs) {
  const taken = new Set();
  for (const p of provs)
    if (p.number && !taken.has(p.number)) {
      taken.add(p.number);
      p.n = p.number;
    }
  let next = 1;
  for (const p of provs) {
    if (p.n) continue;
    if (p.remote) {
      p.n = null;
      continue;
    } // another player's: no key of yours
    while (taken.has(next)) next++;
    p.n = next <= 9 ? next : null;
    taken.add(next);
  }
}

function cellsOf(provs) {
  const cells = new Map();
  provs.forEach((p, i) => {
    p.ents = [];
    p.cells = (p.shape || disc(p.R, i * 1.3)).map(([lq, lr]) => {
      const q = p.c[0] + lq,
        r = p.c[1] + lr,
        [x, y] = px(q, r);
      const c = { q, r, lq, lr, prov: p, ent: null, x, y };
      if (!cells.has(key(q, r))) cells.set(key(q, r), c); // an overlap (a hand-edited arrangement): both are drawn, the first owns the hex
      return c;
    });
    [p.x, p.y] = px(p.c[0], p.c[1]);
  });
  return cells;
}

// Two provinces sharing a hex: never made here (moves that would are refused), but drawn if the data has it.
function overlapsOf(provs) {
  const overlaps = [];
  for (let i = 0; i < provs.length; i++)
    for (let j = i + 1; j < provs.length; j++) {
      const a = provs[i],
        b = provs[j];
      if (a.remote || b.remote) continue; // another player's map is drawn as they have it
      if (hdist(a.c[0] - b.c[0], a.c[1] - b.c[1]) <= a.R + b.R) overlaps.push([a, b]);
    }
  return overlaps;
}

// Who started whom.
function kinOf(snap) {
  const children = {},
    parent = {};
  for (const [a, b] of snap.edges.spawned || []) {
    (children[a] = children[a] || []).push(b);
    parent[b] = a;
  }
  return { children, parent };
}

function put(e, c) {
  e.cell = c;
  c.ent = e;
  e.prov = c.prov;
  e.x = c.x;
  e.y = c.y;
  c.prov.ents.push(e);
}

// Everyone on a hex: the stored position first, then the village fills outward from the centre, children next to
// parents. Returns the positions given out here, to be written back.
function seat(ents, { cells, provOf, byId }) {
  const rest = [];
  for (const e of ents) {
    const p = provOf[e.region];
    const c = p && e.lx != null && e.ly != null && cells.get(key(p.c[0] + Math.round(e.lx), p.c[1] + Math.round(e.ly)));
    if (c && c.prov === p && !c.ent) put(e, c);
    else rest.push(e);
  }
  // Lakes: water where no session already stands. Nobody is placed on water.
  for (const c of cells.values()) c.water = c.lake && !c.ent;
  const order = (e) => (e.parent && byId[e.parent] ? ents.indexOf(byId[e.parent]) + 0.5 : ents.indexOf(e));
  const unplaced = [];
  for (const e of rest.sort((a, b) => order(a) - order(b))) {
    const p = provOf[e.region];
    if (!p) continue; // no Landing in the snapshot: nowhere to stand
    const free = (x) => !x.ent && !x.water && x.prov.id !== "fallows"; // only the parked stand there
    // a spawned child you never placed: a free hex beside its parent, in its own province
    const by = !e.parked && e.lx == null && e.parent && byId[e.parent] && byId[e.parent].cell;
    const near =
      by &&
      DIRS.map(([dq, dr]) => cells.get(key(by.q + dq, by.r + dr))).find((x) => x && x.prov === p && !x.ent && !x.water);
    const c =
      near ||
      p.cells.find((x) => !x.ent && !x.water) ||
      [...cells.values()].find((x) => free(x) && x.prov.isle === p.isle) ||
      [...cells.values()].find(free);
    if (!c) continue;
    put(e, c);
    // written back once (positions only: the region stays whatever atlas resolves), so nothing moves later
    if (c.prov === p && (e.lx == null || e.ly == null)) unplaced.push({ session: e.id, x: c.lq, y: c.lr });
  }
  return unplaced;
}

// The other players' sessions: on their hex in their own region, else on their island's harbour row (as
// teamIsles laid them out); a hex that turns out to be another province's holds nobody
function seatOthers(others, { cells, byId, now }) {
  for (const x of others)
    for (const s of x.pl.sessions) {
      const at = x.spots.get(s.id),
        c = at && cells.get(key(at.hex[0] + x.at[0], at.hex[1] + x.at[1]));
      if (!c || c.ent || c.prov.id !== at.prov) continue;
      const e = remoteEnt(s, x.pl, now);
      e.region = c.prov.id;
      put(e, c);
      byId[e.id] = e;
    }
}

// More parked than the Fallows holds: one size larger, where there is room (the view saves it, so it is the same
// for everyone); until then the rest stand on free hexes nearby. Null: no need, or no room.
function roomForParked(ents, provs, fallows) {
  const crowded = fallows && ents.some((e) => e.region === fallows.id && e.prov !== fallows);
  if (!crowded || fallows.R >= 5) return null;
  const others = provs.filter((p) => !p.remote && p !== fallows);
  return clear(others, fallows.c, fallows.R + 1, fallows.isle) ? fallows.R + 1 : null;
}

// Collisions (signals.json): a road from your session to theirs, both on the map.
function roadsOf(others, team, { byId, who }) {
  const gone = team && team.dismissed instanceof Set ? team.dismissed : new Set();
  const roads = (others.length ? Team.collisions(team.signals) : [])
    .filter((c) => !gone.has(c.id))
    .map((c) => ({ ...c, from: who(c.mine), to: byId[c.theirSession] }))
    .filter((r) => r.from?.cell && !r.from.remote && r.to?.remote);
  for (const r of roads) for (const e of [r.from, r.to]) (e.roads = e.roads || []).push(r);
  return roads;
}

// Families (atlas: spawned, messaged, stacked, a shared PR): one patch of ground under each, a loop per
// contiguous piece, never a line between pieces.
function familiesOf(snap, byId, cells) {
  return (snap.families || []).map((f) => {
    const fam = {
      id: f.id,
      root: f.root || null,
      ids: f.members || [],
      closed: f.closed || [],
      names: f.names || {},
      links: f.links || [],
    };
    fam.ents = fam.ids.map((id) => byId[id]).filter((e) => e?.cell);
    for (const e of fam.ents) e.fam = fam;
    fam.loops = groundLoops(
      fam.ents.map((e) => e.cell),
      GROUND_INSET,
    );
    fam.seams = seamsOf(
      fam.ents.map((e) => e.cell),
      cells,
    );
    fam.nick = famNicks(fam.ids.map((id) => [id, byId[id] ? byId[id].title : fam.names[id]]));
    return fam;
  });
}

// Per region and island: who stands there in reading order, and how many call.
function countLights(provs, islands) {
  for (const p of provs) {
    p.ents.sort((a, b) => a.cell.r - b.cell.r || a.cell.q - b.cell.q);
    p.ents.forEach((e, i) => {
      e.num = i + 1;
    });
    p.lit = p.ents.filter((e) => e.lit && !e.remote).length; // another player's light is theirs
  }
  for (const isl of islands) {
    const cs = isl.provs.flatMap((p) => p.cells);
    isl.cells = cs;
    isl.lit = isl.provs.reduce((n, p) => n + p.lit, 0);
    if (cs.length) {
      isl.x = (Math.min(...cs.map((c) => c.x)) + Math.max(...cs.map((c) => c.x))) / 2;
      isl.y1 = Math.max(...cs.map((c) => c.y));
    }
  }
}

// The tickets' island, in the nearest free water.
function ticketsOf(snap, { cells, board, isleAt, byId }) {
  if (!snap.tickets) return null;
  const taken = [...cells.values(), ...(board ? board.cells : [])].map((c) => [c.q, c.r]);
  return wildsOf(snap.tickets, harbourAt(taken, CINDER_R, null, isleAt), byId);
}

function boundsOf(cells) {
  const xs = cells.map((c) => c.x),
    ys = cells.map((c) => c.y);
  return {
    x0: Math.min(...xs) - SQ3H - 0.4,
    x1: Math.max(...xs) + SQ3H + 0.4,
    y0: Math.min(...ys) - 1.6,
    y1: Math.max(...ys) + 1.3,
  };
}

// What the terrain is built from: a change here builds it again.
function landKeyOf(provs, cells) {
  const region = (p) => `${p.id}:${p.biome}:${p.color}:${p.c}:${p.R}${p.shape ? "/" + p.shape.length : ""}`;
  return provs.map(region).join("|") + "~" + xsWater(cells);
}

function famKeyOf(families, trees) {
  const at = (e) => (e.cell ? e.cell.q + "," + e.cell.r : "");
  const ofFamily = (f) => f.id + ":" + f.ents.map(at).join(";");
  const ofTree = (t) => t.root + ":" + t.color + ":" + t.ents.map(at).join(";");
  return families.map(ofFamily).join("|") + (trees.length ? "#" + trees.map(ofTree).join("|") : "");
}
// Ranks. A spawn tree (atlas `spawned`: a session that started another, by `atlas new` from inside it or a
// launch read from its transcript): its top is the commander, a member with a parent and children of its own
// a captain, one with a parent only crew. Each tree wears one of FAMILY's colours (the scarf, the cape, the
// outline around its tiles), dealt by its commander's id, the next free one on a clash. Your sessions only.
export const FAMILY = ["#a98bff", "#e27bd6", "#7ab8ff", "#d3dce4"];
export const TIER_SCALE = { commander: 1.2, captain: 1.1, crew: 1 };
function treesOf(snap, ents, byId) {
  const parentOf = {},
    kids = {};
  for (const [a, b] of snap.edges?.spawned || []) {
    if (a === b || parentOf[b] || !byId[a] || !byId[b] || byId[a].remote || byId[b].remote) continue;
    let up = a;
    while (up && up !== b) up = parentOf[up];
    if (up === b) continue; // b is above a already: a link that closes a loop
    parentOf[b] = a;
    (kids[a] = kids[a] || []).push(b);
  }
  const rootOf = (id) => {
    while (parentOf[id]) id = parentOf[id];
    return id;
  }; // no loops: refused above
  const by = {};
  for (const e of ents) {
    if (e.remote) continue;
    const up = !!parentOf[e.id],
      down = !!(kids[e.id] || []).length;
    e.tier = down ? (up ? "captain" : "commander") : up ? "crew" : null;
    e.parentId = parentOf[e.id] || null;
    if (e.tier) (by[rootOf(e.id)] = by[rootOf(e.id)] || []).push(e);
  }
  const taken = new Set();
  return Object.keys(by)
    .sort()
    .map((root) => {
      let color = hash(root) % FAMILY.length;
      for (let n = 0; n < FAMILY.length && taken.has(color); n++) color = (color + 1) % FAMILY.length;
      taken.add(color);
      const t = { root, color, ents: by[root] };
      for (const e of t.ents) e.famColor = color;
      t.loops = groundLoops(
        t.ents.filter((e) => e.cell).map((e) => e.cell),
        TREE_INSET,
      );
      return t;
    });
}
// Names inside a family: a first word every member's title shares ("Search …") says nothing there, so it goes.
function famNicks(pairs) {
  const words = pairs.map(([, t]) =>
    String(t || "session")
      .trim()
      .split(/\s+/),
  );
  const first = words[0][0].toLowerCase(),
    common = words.every((w) => w.length > 1 && w[0].toLowerCase() === first);
  return Object.fromEntries(pairs.map(([id, t], i) => [id, nickOf(common ? words[i].slice(1).join(" ") : t)]));
}
const GROUND_INSET = 0.022;
const TREE_INSET = 0.07; // a spawn tree's outline sits just inside its tiles' edge
// The grout between two members of one province, filled with their tile: a strip along each shared edge and
// the small triangle where three meet, so the family's ground reads as one tile. {color, over (a patch's
// biome), pts}. Members in two provinces keep the border between them.
function seamsOf(list, cells) {
  const mine = new Set(list),
    out = [],
    tri = new Set(),
    R = 0.96; // a hair into each tile: no seam of anti-aliasing
  const at = (c, i) => {
    const k = corner(i % 6, R);
    return [c.x + k[0], c.y + k[1]];
  };
  const nb = (c, i) => {
    const d = DIRS[i % 6],
      n = cells.get(key(c.q + d[0], c.r + d[1]));
    return n && mine.has(n) && n.prov === c.prov ? n : null;
  };
  const tint = (...cs) => ({
    color: cs[0].prov.color,
    over: cs.every((c) => c.biome && c.biome === cs[0].biome && c.biome !== c.prov.biome) ? cs[0].biome : null,
  });
  for (const c of list) {
    for (let i = 0; i < 3; i++) {
      const n = nb(c, i);
      if (n) out.push({ ...tint(c, n), pts: [at(c, i), at(c, i + 1), at(n, i + 3), at(n, i + 4)] });
    }
    for (let i = 0; i < 6; i++) {
      const a = nb(c, i),
        b = nb(c, i + 1);
      if (!a || !b) continue;
      const k = [c, a, b]
        .map((x) => key(x.q, x.r))
        .sort()
        .join("|");
      if (tri.has(k)) continue;
      tri.add(k);
      out.push({ ...tint(c, a, b), pts: [at(c, i + 1), at(a, i + 3), at(b, i + 5)] });
    }
  }
  return out;
} // a family's ground ends at its tiles' own edge: the grout around it stays
// A collision road in unit space: straight, from your crew member's hex to theirs.
export const roadPath = (r) => [
  [r.from.x, r.from.y],
  [r.to.x, r.to.y],
];
// A road is loud (full strength, its "Not a conflict" chip offered) while one of its ends is selected or
// pointed at (hover: the hex under the pointer); quiet otherwise.
export const roadLoud = (r, sel, hover) => [r.from, r.to].some((e) => sel === e.id || (!!hover && hover.ent === e));
// Where the map opens: the province with the most unseen needs (a hot one counts triple), else the capital.
export function hottest(m) {
  let best = m.provs[0],
    score = 0;
  for (const p of m.provs) {
    const s = p.ents.reduce((n, e) => n + (e.lit && !e.remote ? (e.wait < 3600 ? 3 : 1) : 0), 0);
    if (s > score) {
      score = s;
      best = p;
    }
  }
  return best;
}
// the word on a name plate whose light is up (merge: the green lane, unseen)
export const pose = (e) =>
  e.remote && e.theirMove
    ? "sit"
    : e.state === "needs"
      ? e.hush
        ? "idle"
        : e.reason === "stalled"
          ? "sit"
          : "lantern"
      : e.state === "merge"
        ? e.hush
          ? "idle"
          : "flag"
        : e.state === "working"
          ? e.waiting
            ? e.s.waitingOn?.agents
              ? "watch"
              : "gaze"
            : "work"
          : e.state === "parked" || e.state === "dormant"
            ? "sleep"
            : "idle";
// Can it be put to sleep? Not while it works, nor without anything to sleep through.
export const canSleep = (e) => e.state === "needs" || e.state === "merge" || (e.state === "idle" && !!e.n);
