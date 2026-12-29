// Where the names of regions and islands stand: beside their land, off people, other names and other land.
// Pure and in px of the world, so a pan never asks again (world.js keeps the answer per map and zoom).

// The spots a name may take round its land, the one it likes best first: over it, under it, beside it, then
// aside of those, and at last further off. A shift is in halves of the land's width.
const over = (shift) => ["over", shift],
  under = (shift) => ["under", shift],
  LEFT = ["side", -1],
  RIGHT = ["side", 1];
const SPOTS = [
  over(0),
  under(0),
  LEFT,
  RIGHT,
  over(-0.45),
  over(0.45),
  over(-0.9),
  over(0.9),
  under(-0.45),
  under(0.45),
  under(-0.9),
  under(0.9),
  ["low", 0],
  ["high", 0],
];
const BELOW = [
  under(0),
  under(-0.45),
  under(0.45),
  under(-0.9),
  under(0.9),
  LEFT,
  RIGHT,
  over(0),
  over(-0.45),
  over(0.45),
  over(-0.9),
  over(0.9),
];
// Where spot `i` of a name `w` by `h` is: its middle and its top. `up`: how far it overlaps the land under it.
// `cells`: the land's hexes, each `cell` {w, h} to its sides: the name then lies along the land's own edge there,
// which `box` around it only roughly is.
export function spotAt({ w, h, box, up = 4, below = false, cells, cell }, i) {
  const [where, k] = (below ? BELOW : SPOTS)[i],
    mid = (box.x0 + box.x1) / 2,
    x = mid + (k * (box.x1 - box.x0)) / 2,
    y = (box.y0 + box.y1) / 2;
  const edge = (near, side, far) => {
    let at = null;
    for (const c of cells || []) if (near(c)) at = at == null ? side(c) : far(at, side(c));
    return at;
  };
  const column = (c) => Math.abs(c.x - x) < w / 2 + cell.w * 0.6,
    line = (c) => Math.abs(c.y - y) < h / 2 + cell.h * 0.5;
  if (where === "over") return [x, (edge(column, (c) => c.y - cell.h, Math.min) ?? box.y0) - h + up];
  if (where === "under") return [x, (edge(column, (c) => c.y + cell.h, Math.max) ?? box.y1) + 4];
  if (where === "side")
    return [
      k < 0
        ? (edge(line, (c) => c.x - cell.w, Math.min) ?? box.x0) - w / 2 - 6
        : (edge(line, (c) => c.x + cell.w, Math.max) ?? box.x1) + w / 2 + 6,
      y - h / 2,
    ];
  return where === "low" ? [mid, box.y1 + h + 8] : [mid, box.y0 - 2 * h];
}
export const spotsFor = (n) => (n.below ? BELOW : SPOTS).map((_, i) => spotAt(n, i));

// names: [{id, w, h, box, up?, below?, land}]; people: [{x, y}]; land: Map id -> [{x, y}], hexes of `hex` {w, h}.
// `clear`: how near a name may come to a person. `taken`: names that stand already, each with its `at`. A name may cover what it must, the least it can.
// -> Map id -> which of its spots (spotsFor), so the choice holds while the zoom moves on a little
export function placeNames({ names, people, land, hex, clear, taken = [] }) {
  const out = new Map(),
    put = taken.map((n) => {
      const [x, y] = spotAt(n, n.at);
      return { x, y, w: n.w, h: n.h };
    });
  for (const n of names) {
    const { w, h, box } = n,
      reach = (p, dx, dy) =>
        p.x > box.x0 - w - dx && p.x < box.x1 + w + dx && p.y > box.y0 - 2 * h - dy && p.y < box.y1 + 3 * h + dy;
    const crowd = people.filter((p) => reach(p, clear, clear)),
      other = [];
    for (const [id, cells] of land) if (id !== n.land) for (const c of cells) if (reach(c, hex.w, hex.h)) other.push(c);
    let best = null;
    spotsFor(n).forEach(([x, y], i) => {
      let cost = i;
      for (const o of put)
        if (Math.abs(o.x - x) < (o.w + w) / 2 + 4 && y < o.y + o.h + 3 && o.y < y + h + 3) cost += 1000;
      for (const p of crowd)
        if (Math.abs(p.x - x) < w / 2 + clear && p.y > y - clear && p.y < y + h + clear) cost += 200;
      for (const c of other)
        if (Math.abs(c.x - x) < (w + hex.w) / 2 && Math.abs(c.y - y - h / 2) < (h + hex.h) / 2) cost += 20;
      if (!best || cost < best.cost) best = { cost, i, x, y, w, h };
    });
    put.push(best);
    out.set(n.id, best.i);
  }
  return out;
}

// A name the edge of the view cuts slides back in while its land still shows, unless it would then cover
// someone or read as the name of other land (`others`: their boxes).
export function slideIn([x, y], { w, h, box }, view, { people, clear, others }) {
  const nx = Math.max(view.x0 + w / 2, Math.min(view.x1 - w / 2, x)),
    ny = Math.max(view.y0, Math.min(view.y1 - h, y));
  if (nx === x && ny === y) return [x, y];
  const shows = box.x0 < view.x1 - 40 && box.x1 > view.x0 + 40 && box.y0 < view.y1 - 60 && box.y1 > view.y0 + 60;
  const free = !people.some((p) => Math.abs(p.x - nx) < w / 2 + clear && p.y > ny - clear && p.y < ny + h + clear);
  const astray =
    others.some((o) => o !== box && nx > o.x0 && nx < o.x1 && ny + h > o.y0 && ny < o.y1) &&
    !(nx > box.x0 && nx < box.x1 && ny + h > box.y0 && ny < box.y1);
  return shows && free && !astray ? [nx, ny] : [x, y];
}

// Neighbours who call at once: whose name plate is shown, so that no plate covers another or anyone's sign.
// callers: [{id, x, plate, sign}] by who comes first; `plate` and `sign` are the tops of each. -> Set of ids
export function clearPlates(callers, plate, sign) {
  const shown = [];
  for (const c of callers) {
    const hides = (o) =>
      Math.abs(o.x - c.x) < (plate.w + sign.w) / 2 && o.sign < c.plate + plate.h && c.plate < o.sign + sign.h;
    const meets = (o) => Math.abs(o.x - c.x) < plate.w + 4 && Math.abs(o.plate - c.plate) < plate.h + 2;
    if (!callers.some((o) => o !== c && hides(o)) && !shown.some(meets)) shown.push(c);
  }
  return new Set(shown.map((c) => c.id));
}
