// The Cinders: where everything on the island of monsters stands. Numbers, ranks and states
// come ready from atlas (`tickets` in the snapshot); this only gives each a place, the same one every time.
import { DIRS, disc, hdist, key, px, TILT } from "./geo.js";
import { strHash } from "./land.js";

export const CINDER_R = 4;
// A sector of nine hexes per camp, the busiest in front of the volcano; the sixth lies behind it.
const SECTOR = { data: 1, submissions: 0, messages: 2, platform: 5, features: 3, other: 4 };
const SPOTS = {
  den: [3, 1],
  stand: [
    [4, 0],
    [4, 2],
    [4, 1],
    [3, 2],
    [2, 0],
    [2, 1],
  ],
}; // [ring, step along it], the biggest first and clear of its den; [3, 0] and [4, 3] stay wild
const GRAVES = [1, 4, 3]; // sector, ring, step: the graveyard on the front shore

const hexOf = (sector, ring, step) => {
  const a = DIRS[sector],
    b = DIRS[(sector + 2) % 6];
  return [a[0] * ring + b[0] * step, a[1] * ring + b[1] * step];
};
const place = (c, [a, b]) => {
  const q = c[0] + a,
    r = c[1] + b,
    [x, y] = px(q, r);
  return { q, r, x, y, key: key(q, r) };
};

// t: the snapshot's tickets. c: the island's middle hex. byId: the sessions on the map. Null without tickets.
export function wildsOf(t, c, byId) {
  if (!t?.totals) return null;
  const camps = (t.camps || [])
    .filter((k) => SECTOR[k.id] != null)
    .map((k) => ({ ...k, ...place(c, hexOf(SECTOR[k.id], ...SPOTS.den)) }));
  const denOf = Object.fromEntries(camps.map((k) => [k.id, k]));
  const stands = camps.flatMap((k) =>
    SPOTS.stand.map((s, i) => ({ ...place(c, hexOf(SECTOR[k.id], ...s)), camp: k.id, i })),
  );
  const free = new Set(stands),
    monsters = [];
  // the old and big ones choose first, so a new ticket never moves one that stands already
  const order = (t.monsters || [])
    .slice()
    .sort((a, b) => (b.tier >= 4) - (a.tier >= 4) || a.created - b.created || (a.id < b.id ? -1 : 1));
  for (const m of order) {
    const den = denOf[m.camp] || camps.at(-1),
      first = m.tier >= 4 ? 0 : strHash(m.id) % SPOTS.stand.length;
    let spot = null,
      best = Infinity;
    for (const s of free) {
      // its own camp, else the nearest hex of a neighbour's; there, its own turn
      const cost =
        (s.camp === m.camp ? 0 : Math.hypot(s.x - den.x, s.y - den.y) * 1e6) +
        ((s.i - first + SPOTS.stand.length) % SPOTS.stand.length);
      if (cost < best) {
        best = cost;
        spot = s;
      }
    }
    if (!spot) continue;
    free.delete(spot);
    monsters.push({
      ...m,
      x: spot.x,
      y: spot.y,
      key: spot.key,
      seed: strHash(m.id),
      foes: (m.fighters || []).map((f) => ({ ...f, e: byId[f.session] })).filter((f) => f.e),
    });
  }
  const [mx, my] = px(c[0], c[1]),
    grave = place(c, hexOf(...GRAVES)),
    open = new Set([...camps, ...stands, grave].map((s) => s.key));
  const cells = disc(CINDER_R).map((o) => ({
    ...place(c, o),
    biome: "cinder",
    seed: strHash("cinder" + o),
    clear: hdist(...o) < 2 || open.has(key(c[0] + o[0], c[1] + o[1])),
  }));
  const born = (t.fresh || []).filter((f) => !f.partOf && !monsters.some((m) => m.id === f.id)).slice(0, 12); // a new one that is big already stands as a monster
  const eggs = born.map((f, i) => {
    const a = Math.PI * (0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.085);
    return { ...f, x: mx + 2.42 * Math.cos(a), y: my + 2.42 * TILT * Math.sin(a) };
  });
  return {
    t,
    c,
    x: mx,
    y: my,
    cells,
    camps,
    monsters,
    eggs,
    grave,
    slain: (t.slain || []).slice(0, 7),
    byId: Object.fromEntries(monsters.map((m) => [m.id, m])),
    foeOf: Object.fromEntries(monsters.flatMap((m) => m.foes.map((f) => [f.e.id, m]))),
    on: new Set(cells.map((k) => k.key)),
    x0: Math.min(...cells.map((k) => k.x)) - 1,
    x1: Math.max(...cells.map((k) => k.x)) + 1,
    y0: Math.min(...cells.map((k) => k.y)) - 1.2,
    y1: Math.max(...cells.map((k) => k.y)) + 1,
  };
}
