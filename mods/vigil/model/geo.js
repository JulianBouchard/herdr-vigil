// Hex geometry in unit space: pointy-top axial (q, r), circumradius 1. A zoom level multiplies by its
// circumradius in px. Provinces are discs of radius 2 on a lattice that tiles the plane, so neighbours
// share borders: one continent. The ground leans back like a board
// seen from the front: every y is TILT of its true length, here and nowhere else.
export const SQ3 = Math.sqrt(3),
  TILT = 0.8;
export const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]; // E SE SW W NW NE; edge i joins corners i and i+1
export const px = (q, r) => [SQ3 * (q + r / 2), 1.5 * TILT * r];
export const key = (q, r) => q + "," + r;
export const hdist = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

export function corner(i, rad) {
  const a = (Math.PI / 180) * (60 * i - 30);
  return [Math.cos(a) * rad, Math.sin(a) * rad * TILT];
}

export function hexPoints(cx, cy, rad) {
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const c = corner(i, rad);
    return [cx + c[0], cy + c[1]];
  });
}

// A closed outline with its corners cut round, `r` of each side (0.5: all of it).
export function softened(pts, r) {
  const n = pts.length,
    at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return pts.flatMap((p, i) => {
    const a = at(p, pts[(i - 1 + n) % n], r),
      z = at(p, pts[(i + 1) % n], r);
    return [a, at(at(a, p, 0.5), at(p, z, 0.5), 0.5), z];
  });
}

export function pxToHex(x, y) {
  y /= TILT;
  const q = (SQ3 / 3) * x - y / 3,
    r = (2 / 3) * y;
  let rx = Math.round(q),
    rz = Math.round(r);
  const ry = Math.round(-q - r);
  const dx = Math.abs(rx - q),
    dy = Math.abs(ry + q + r),
    dz = Math.abs(rz - r);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy <= dz) rz = -rx - ry;
  return [rx, rz];
}

// A disc of radius R, centre first, then ring by ring in angle order (turned per province so villages differ).
const angle = (c, turn = 0) => {
  const p = px(c[0], c[1]);
  return (Math.atan2(p[1], p[0]) + Math.PI * 2 + turn) % (Math.PI * 2);
};
const DISCS = new Map(); // each is sorted once
export function disc(R, turn) {
  const known = DISCS.get(R + "|" + (turn || 0));
  if (known) return known.slice();
  const out = [];
  for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) if (hdist(q, r) <= R) out.push([q, r]);
  out.sort((a, b) => hdist(a[0], a[1]) - hdist(b[0], b[1]) || angle(a, turn) - angle(b, turn));
  DISCS.set(R + "|" + (turn || 0), out);
  return out.slice();
}
const RINGS = [];
// The hexes at distance R, in the disc's order: a far search takes ring after ring and sorts none it does not reach.
export function ring(R) {
  if (RINGS[R]) return RINGS[R];
  const out = [];
  for (let q = -R; q <= R; q++)
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, R - q); r++)
      if (hdist(q, r) === R) out.push([q, r, angle([q, r])]);
  return (RINGS[R] = out.sort((a, b) => a[2] - b[2]));
}

const A = [5, -2],
  B = [2, 3];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const neg = (a) => [-a[0], -a[1]];
// Slots in the order provinces take them: the flat ones first, so the continent is wide like the window.
const BASE = [
  A,
  neg(B),
  B,
  neg(A),
  add(A, B),
  neg(add(A, B)),
  add(A, B, -1),
  add(B, A, -1),
  add(A, add(A, B, -1)),
  add(neg(A), add(B, A, -1)),
];
export const ISLE = add(A, A); // the Fallows: an island off the north-east coast
// Every spot a province can take on its island, in the order automatic ones take them: the centre, the
// base slots, then the rest of the lattice by distance (neighbouring spots share a border).
export const SLOTS = (() => {
  const out = [[0, 0], ...BASE],
    has = new Set(out.map(String)),
    more = [];
  for (let a = -5; a <= 5; a++)
    for (let b = -5; b <= 5; b++) {
      const c = [A[0] * a + B[0] * b, A[1] * a + B[1] * b];
      if (!has.has(String(c))) more.push(c);
    }
  const d = (c) => {
    const [x, y] = px(c[0], c[1]);
    return x * x + y * y;
  };
  return out.concat(more.sort((p, q) => d(p) - d(q)));
})();

// The outline of a set of hexes as closed loops (unit space): their outer edges chained, so neighbours
// merge into one shape with no seam, and a set in several pieces gives a loop per piece (a hole: its own
// loop, the other way round). `inset` pulls every loop inward by that much (0.022: to the tiles' own
// edge, so the grout around a group stays).
export function groundLoops(cells, inset = 0) {
  const has = new Set(cells.map((c) => key(c.q, c.r)));
  const pt = (x, y) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4];
  const from = new Map();
  for (const c of cells)
    for (let i = 0; i < 6; i++) {
      if (has.has(key(c.q + DIRS[i][0], c.r + DIRS[i][1]))) continue;
      const a = corner(i, 1),
        z = corner((i + 1) % 6, 1);
      from.set(pt(c.x + a[0], c.y + a[1]).join(","), pt(c.x + z[0], c.y + z[1]));
    }
  const loops = [];
  for (const start of [...from.keys()]) {
    if (!from.has(start)) continue;
    const loop = [];
    let k = start;
    while (from.has(k)) {
      const z = from.get(k);
      from.delete(k);
      loop.push(k.split(",").map(Number));
      k = z.join(",");
    }
    if (loop.length > 2) loops.push(inset ? insetLoop(loop, inset) : loop);
  }
  return loops;
}
// Edges keep each hex's turn, so the inside is always on the same side: (-dy, dx).
export function insetLoop(loop, d) {
  const n = loop.length,
    nrm = (a, b) => {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l];
    };
  return loop.map((p, i) => {
    const n1 = nrm(loop[(i - 1 + n) % n], p),
      n2 = nrm(p, loop[(i + 1) % n]),
      k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
