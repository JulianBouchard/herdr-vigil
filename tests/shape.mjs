// What "the map" is, for comparing two builds: every province, crew member, island, the bounds, the terrain's
// key, pins, write-backs, the queue, lakes and families. Used by team.test.mjs.
export const NOW = 1794684000;
export const shape = (m) => ({
  provs: m.provs.map((p) => [p.id, p.c, p.R, p.color, p.n, p.kind, p.cells.length]),
  ents: m.ents.map((e) => [e.id, e.cell.q, e.cell.r, e.state, e.lit]),
  islands: m.islands.map((x) => [x.name, x.n]),
  bounds: m.bounds,
  landKey: m.landKey,
  pins: m.pins,
  unplaced: m.unplaced,
  ring: m.ring.map((e) => e.id),
  overlaps: m.overlaps.length,
  lakes: m.lakes,
  famKey: m.famKey,
});
