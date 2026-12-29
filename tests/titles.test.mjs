// Where region and island names stand (titles.js).
//   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
const { clearPlates, placeNames, slideIn, spotAt, spotsFor } = await import("../mods/vigil/draw/titles.js");

const hex = { w: 40, h: 40 },
  clear = 10,
  W = 100,
  H = 24;
const land = (id, x, y) => ({ id, land: id, w: W, h: H, box: { x0: x, x1: x + 200, y0: y, y1: y + 160 } });
const placed = (o) => {
  const at = placeNames({
    people: [],
    hex,
    clear,
    ...o,
    land: new Map(Object.entries(Object.groupBy(o.land || [], (c) => c.id))),
  });
  return new Map(o.names.map((n) => [n.id, spotsFor(n)[at.get(n.id)]]));
};
const covers = ([x, y], p) => Math.abs(p.x - x) < W / 2 + clear && p.y > y - clear && p.y < y + H + clear;
const clash = ([ax, ay], [bx, by]) => Math.abs(ax - bx) < W && Math.abs(ay - by) < H;

test("a name stands over its land's middle, and moves off anyone there", () => {
  const n = land("a", 0, 0),
    free = placed({ names: [n] }).get("a");
  assert.equal(free[0], 100);
  assert.ok(free[1] < 0);
  const people = [{ x: 100, y: 0 }],
    moved = placed({ names: [n], people }).get("a");
  assert.ok(covers(free, people[0]) && !covers(moved, people[0]));
});

test("a name lies along its land's own edge, not along the box around it", () => {
  const cell = { w: 20, h: 20 },
    step = [20, 60, 100, 140, 180].map((x) => ({ x, y: x < 120 ? 100 : 20 })); // low on the left, high on the right
  const n = { ...land("a", 0, 0), box: { x0: 0, x1: 200, y0: 0, y1: 120 }, w: 40, up: 0, cell },
    left = spotsFor(n).findIndex(([x, y]) => x < 60 && y < 0);
  assert.equal(spotAt(n, left)[1], -H);
  assert.equal(spotAt({ ...n, cells: step }, left)[1], 80 - H);
});

test("no name covers another, or other land while a free side is left", () => {
  const names = [land("a", 0, 0), land("b", 0, 170), land("c", 210, 0)],
    cells = names.flatMap((n) =>
      [20, 60, 100, 140, 180].flatMap((dx) =>
        [20, 60, 100, 140].map((dy) => ({ id: n.id, x: n.box.x0 + dx, y: n.box.y0 + dy })),
      ),
    );
  const at = [...placed({ names, land: cells })];
  for (const [id, p] of at) {
    for (const [other, q] of at) assert.ok(id === other || !clash(p, q), `${id} and ${other}`);
    for (const c of cells)
      assert.ok(
        c.id === id || !(Math.abs(c.x - p[0]) < (W + hex.w) / 2 && Math.abs(c.y - p[1] - H / 2) < (H + hex.h) / 2),
        `${id} lies on ${c.id}`,
      );
  }
});

test("hemmed in on every side, a name covers land before it covers a person", () => {
  const n = land("a", 0, 0),
    wall = [],
    people = [];
  for (let x = -200; x <= 400; x += 40)
    for (let y = -120; y <= 280; y += 40) (x < 100 ? people : wall).push({ id: "b", x, y });
  const spot = placed({ names: [n], people, land: wall }).get("a");
  assert.equal(people.filter((p) => covers(spot, p)).length, 0);
});

test("a name cut by the edge slides in, but not onto a person, onto other land, or once its land is gone", () => {
  const view = { x0: 0, x1: 1000, y0: 0, y1: 800 },
    none = { people: [], clear, others: [] };
  const n = land("a", 300, -60),
    at = [400, -80];
  assert.deepEqual(slideIn(at, n, view, none), [400, 0]);
  assert.deepEqual(slideIn(at, n, view, { ...none, people: [{ x: 400, y: 12 }] }), at);
  const left = land("b", -150, 100),
    out = [-50, 80],
    neighbour = { x0: 40, x1: 240, y0: 60, y1: 260 };
  assert.deepEqual(slideIn(out, left, view, none), [50, 80]);
  assert.deepEqual(slideIn([-60, 80], land("b", -170, 100), view, { ...none, others: [neighbour] }), [-60, 80]);
  assert.deepEqual(slideIn([400, -300], land("a", 300, -290), view, none), [400, -300]);
  assert.deepEqual(slideIn([500, 300], n, view, none), [500, 300]);
});

test("of neighbours who call, the first keeps the plate and nobody's sign is covered; far apart all do", () => {
  const plate = { w: 100, h: 18 },
    sign = { w: 18, h: 18 },
    who = (id, x, y) => ({ id, x, plate: y, sign: y - 40 }),
    ids = (list) => [...clearPlates(list, plate, sign)];
  assert.deepEqual(ids([who("a", 0, 0), who("b", 30, 0)]), ["a"]);
  assert.deepEqual(ids([who("b", 30, 0), who("a", 0, 0)]), ["b"]);
  assert.deepEqual(ids([who("a", 0, 0), who("below", 20, 40)]), ["below"]); // a's plate would lie on the sign below
  assert.deepEqual(ids([who("a", 0, 0), who("b", 200, 0), who("c", 0, 100)]), ["a", "b", "c"]);
});
