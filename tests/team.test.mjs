// Vigil multiplayer: the model's pure functions, on the fixtures in ./fixtures.
//   node --test "tests/*.test.mjs"
// world.json: ada (this player, sharing every region of her own map, the Landing and the Fallows as her map
// first pins them) and three others: bram (two devices, one online), cleo (offline: asleep) and dov (presence
// level: a device and nothing else). signals.json: one collision, ada's "Rework search ranking" with bram's
// "Speed up search". snapshot.json: ada's own `atlas snapshot --map`, the Landing and the Fallows not pinned
// yet. today.json: what model.js built from snapshot.json before there was a shared world. board.json
//: three roots, a question of ada's (fetched, two replies), a need of bram's claimed by cleo (not
// fetched) and a find of cleo's (fetched, no replies).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Isles from "../mods/vigil/model/isles.js";
import * as M from "../mods/vigil/model/model.js";
import * as Words from "../mods/vigil/model/words.js";
import * as T from "../mods/vigil/model/team.js";
import { hdist, key } from "../mods/vigil/model/geo.js";
import { shape, NOW } from "./shape.mjs";

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const WORLD = fx("world.json"),
  SIGNALS = fx("signals.json"),
  SNAP = fx("snapshot.json"),
  TODAY = fx("today.json").map,
  BOARD = fx("board.json");
const B = "0b0b0b0b-0000-4000-8000-00000000000b",
  C = "0c0c0c0c-0000-4000-8000-00000000000c",
  E = "0e0e0e0e-0000-4000-8000-00000000000e";
const SEARCH = `session/${B}/5d1f9b7a-2c3e-4f50-9a1b-2c3d4e5f6a7b`,
  MINE = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const build = (team) => M.build(SNAP, new Map(), NOW, team);
const withWorld = (o = {}) => build({ world: WORLD, signals: SIGNALS, dismissed: new Set(), ...o });
// a world of ada plus one more player, "eve", with these regions and sessions (fields as on the wire)
const eveWorld = (regions, sessions, device = { player: "eve", online: true }) => ({
  self: WORLD.self,
  entities: [
    { e: `device/${E}`, f: { device } },
    ...regions.map(([id, f]) => ({ e: `region/${E}/${id}`, f: { region: f } })),
    ...sessions.map(([sid, f]) => ({
      e: `session/${E}/${sid}`,
      f: { session: { repo: "github.com/example/app", ...f } },
    })),
  ],
});
const others = (w) => T.players(w).filter((p) => !p.self);

// ------------------------------------------------------------------ the adapter
test("adapter: every player with a device, self included, by slot then login", () => {
  const ps = T.players(WORLD);
  assert.deepEqual(
    ps.map((p) => [p.player, p.self, p.slot]),
    [
      ["ada", true, null],
      ["bram", false, null],
      ["cleo", false, null],
      ["dov", false, null],
    ],
  );
  assert.deepEqual(
    ps[0].regions.map((r) => r.at),
    [
      [0, 0],
      [5, -2],
      [-2, -3],
      [10, -4],
    ],
  ); // her own, as the daemon sends them back
  const bram = ps[1];
  assert.deepEqual(
    bram.regions.map((r) => r.at),
    [
      [0, 0],
      [5, -2],
    ],
  ); // hex {} is (0, 0)
  const s = bram.sessions.find((x) => x.id === SEARCH);
  assert.deepEqual(
    [s.sid, s.turn, s.needs, s.hex, s.since],
    ["5d1f9b7a-2c3e-4f50-9a1b-2c3d4e5f6a7b", "running", false, [1, 0], 1794680000000],
  );
  assert.deepEqual(
    s.steps.map((x) => x.done),
    [true, false, false],
  );
  assert.deepEqual(
    bram.sessions.map((x) => x.turn),
    ["running", "your_move", "waiting", "your_move"],
  );
  assert.equal(bram.sessions.find((x) => x.title === "Draft release notes").hex, null);
  assert.deepEqual([ps[3].regions.length, ps[3].sessions.length], [0, 0]);
  const slot = (login, n) => ({ e: `player/${login}`, f: { player: { slot: n } } });
  const w = {
    ...WORLD,
    entities: [
      slot("dov", 1),
      slot("cleo", "2"),
      slot("bram", 0),
      slot("ada", 1.5),
      slot("nobody", 3),
      ...WORLD.entities,
    ],
  };
  assert.deepEqual(
    T.players(w).map((p) => [p.player, p.slot]),
    [
      ["dov", 1],
      ["cleo", 2],
      ["ada", null],
      ["bram", null],
    ],
  );
});

test("adapter: numeric turns, as proto3 JSON allows", () => {
  const w = eveWorld(
    [],
    [1, 2, 3, 4, 0, 9].map((t, i) => [`s${i}`, { turn: t }]),
  );
  assert.deepEqual(
    others(w)[0].sessions.map((s) => s.turn),
    ["running", "your_move", "waiting", "ended", null, null],
  );
});

test("adapter: online, absent or explicitly false", () => {
  assert.equal(others(eveWorld([], [], { player: "eve", online: false }))[0].asleep, true);
  assert.equal(others(eveWorld([], [], { player: "eve" }))[0].asleep, true); // proto3 leaves false out
  assert.equal(others(eveWorld([], [], { player: "eve", online: true }))[0].asleep, false);
  const bram = others(WORLD)[0]; // one device online, one off
  assert.deepEqual([bram.devices.map((d) => d.online), bram.asleep], [[true, false], false]);
});

test("adapter: hexes beyond 256 are unplaced", () => {
  const w = eveWorld(
    [["r1", { color: "#47594b", hex: { q: 300 } }]],
    [
      ["s1", { region: `region/${E}/r1`, hex: { q: 0, r: -257 } }],
      ["s2", { hex: { q: 256, r: -256 } }],
    ],
  );
  const eve = others(w)[0];
  assert.equal(eve.regions[0].at, null);
  assert.deepEqual(
    eve.sessions.map((s) => s.hex),
    [null, [256, -256]],
  );
  const m = withWorld({ world: w }); // and the world stays small
  assert.ok(m.bounds.x1 - m.bounds.x0 < 200);
});

test("adapter: nothing without self, entities or a known device", () => {
  assert.deepEqual(T.players(null), []);
  assert.deepEqual(T.players({ entities: WORLD.entities }), []);
  assert.deepEqual(
    T.players({
      self: { player: "ada" },
      entities: [{ e: "session/ffff/s1", f: { session: { turn: "TURN_RUNNING" } } }],
    }),
    [],
  );
  assert.deepEqual(
    T.players({ self: { player: "ada" }, entities: [{ e: "player/ada", f: { player: { slot: 1 } } }] }),
    [],
  ); // no device yet: nobody
});

test("adapter: a file read again keeps the last good one when bad", () => {
  const last = { self: { player: "ada" }, entities: [] };
  assert.deepEqual(T.accept(last, null), { value: null, bad: null }); // gone: nothing
  assert.deepEqual(T.accept(last, undefined), { value: last, bad: "unreadable" });
  assert.deepEqual(T.accept(last, "{broken"), { value: last, bad: "not JSON" });
  assert.deepEqual(T.accept(last, "[]"), { value: last, bad: "not JSON" });
  assert.deepEqual(T.accept(null, '{"a":1}'), { value: { a: 1 }, bad: null });
});

test("adapter: collisions, well formed only", () => {
  assert.deepEqual(
    T.collisions(SIGNALS).map((c) => [c.id, c.mine, c.theirSession]),
    [["col-7f3a91", MINE, SEARCH]],
  );
  assert.deepEqual(
    T.collisions({ collisions: [{ id: "x", mine: "a", theirSession: "nope" }, null, { mine: "a" }] }),
    [],
  );
  assert.deepEqual(T.collisions(null), []);
});

// ------------------------------------------------------------------ islands
function assertApart(m) {
  // two islands never share a hex or come within 4 hexes
  const by = new Map();
  for (const c of m.cells.values()) {
    const k = c.prov.remote ? c.prov.player : "~mine";
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c);
  }
  const groups = [...by.values()];
  for (let i = 0; i < groups.length; i++)
    for (let j = i + 1; j < groups.length; j++)
      for (const a of groups[i])
        for (const b of groups[j]) assert.ok(hdist(a.q - b.q, a.r - b.r) > 4, `${a.prov.id} too close to ${b.prov.id}`);
}
function assertClear(m) {
  // no island within a hex of your land, whatever it holds; none within 4 of another
  const cs = [...m.cells.values()],
    mine = cs.filter((c) => !c.prov.remote),
    theirs = cs.filter((c) => c.prov.remote);
  for (const a of mine)
    for (const b of theirs) assert.ok(hdist(a.q - b.q, a.r - b.r) > 1, `${a.prov.id} too close to ${b.prov.id}`);
  for (const a of theirs)
    for (const b of theirs)
      assert.ok(
        a.prov.player === b.prov.player || hdist(a.q - b.q, a.r - b.r) > 4,
        `${a.prov.id} too close to ${b.prov.id}`,
      );
  const own = new Map(); // a province drawn over another keeps its hexes out of m.cells: count them all
  for (const p of m.provs)
    for (const c of p.cells) {
      const k = key(c.q, c.r);
      assert.ok(!own.has(k) || own.get(k) === !!p.remote, `${p.id} shares ${k}`);
      own.set(k, !!p.remote);
    }
}
const apart = (at, isles) => {
  // offsets of hex lists: nothing within 4 hexes of anything else
  const all = isles.map((hexes, i) => hexes.map(([q, r]) => [q + at[i][0], r + at[i][1]]));
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++)
      for (const a of all[i]) for (const b of all[j]) if (hdist(a[0] - b[0], a[1] - b[1]) <= 4) return false;
  return true;
};
// A team of made-up players: {login: {slot, online, regions: [[key, q, r, size]]}}, as `self` sees it (every
// player's own entities included), and the snapshot of a player's own map: the same regions, pinned (keys
// landing and fallows: your Landing and Fallows; missing ones are there unpinned, as atlas makes them).
const dev = (login) => `d-${login}`;
const teamWorld = (self, team) => ({
  self: { player: self, device: dev(self) },
  at: 0,
  entities: Object.entries(team).flatMap(([login, x]) => [
    ...(x.slot == null ? [] : [{ e: `player/${login}`, f: { player: { slot: x.slot } } }]),
    ...(x.nodevice
      ? []
      : [{ e: `device/${dev(login)}`, f: { device: { player: login, online: x.online !== false } } }]),
    ...x.regions.map(([k, q, r, size]) => ({
      e: `region/${dev(login)}/${k}`,
      f: { region: { color: "#47594b", hex: { q, r }, size } },
    })),
  ]),
});
const OWN = {
  landing: { name: "The Landing", biome: "landing" },
  fallows: { name: "The Fallows", biome: "fallows", size: 1 },
};
const localId = (k) => (OWN[k] ? k : "local-" + k);
const snapOf = (regions, parked = 0) => ({
  generatedAt: NOW,
  viewer: "me",
  edges: { spawned: [] },
  families: [],
  regions: [
    ...regions.map(([k, q, r, size]) => ({ id: localId(k), name: k, ...OWN[k], at: { q, r }, size })),
    ...Object.entries(OWN)
      .filter(([k]) => !regions.some((x) => x[0] === k))
      .map(([id, x]) => ({ id, ...x })),
  ],
  sessions: Array.from({ length: parked }, (_, i) => ({
    id: "parked-" + i,
    turn: "ended",
    map: { region: "fallows", parked: true },
  })),
});
// where each player's first region is on `self`'s screen: your own as your map pins it (`local`: your map's
// regions, by default what you share), the others' as drawn
const screen = (self, team, local = team[self].regions, parked = 0, board = null) => {
  const m = M.build(snapOf(local, parked), new Map(), NOW, {
    world: teamWorld(self, team),
    signals: null,
    dismissed: new Set(),
    board,
  });
  const at = Object.fromEntries(
    Object.entries(team)
      .filter(([login, x]) => login === self || x.regions.length)
      .map(([login, x]) => [
        login,
        (login === self ? m.provOf[localId(local[0][0])] : m.provOf[`region/${dev(login)}/${x.regions[0][0]}`]).c,
      ]),
  );
  return { m, at };
};
// the world as everyone packs it (every player with a device, as shared): each one's first region
const truth = (team) => {
  const pls = T.players(teamWorld(Object.keys(team)[0], team)),
    at = Isles.placeIsles(pls.map((pl) => Isles.isleHexes(Isles.playerIsle(pl).provs)));
  return Object.fromEntries(
    pls
      .filter((pl) => pl.regions.length)
      .map((pl) => [
        pl.player,
        [pl.regions[0].at[0] + at[pls.indexOf(pl)][0], pl.regions[0].at[1] + at[pls.indexOf(pl)][1]],
      ]),
  );
};
// a screen's places of `logins`, relative to the first of them, as the true world has them
const assertWorld = (at, team, logins) => {
  const rel = (x) => Object.fromEntries(logins.map((l) => [l, [x[l][0] - x[logins[0]][0], x[l][1] - x[logins[0]][1]]]));
  assert.deepEqual(rel(at), rel(truth(team)));
};
const TEAM = {
  // everything shared: every region of their maps, the Landing and the Fallows included
  ana: {
    regions: [
      ["a1", 0, 0, 2],
      ["a2", 5, -2, 2],
      ["landing", -2, -3, 2],
      ["fallows", 10, -4, 1],
    ],
  },
  ben: {
    regions: [
      ["b1", 3, 1, 3],
      ["landing", 3, -5, 2],
      ["fallows", 9, 0, 1],
    ],
  },
  cy: {
    regions: [
      ["c1", -4, 0, 2],
      ["c2", 0, 3, 1],
      ["c3", 4, 2, 2],
      ["landing", 1, -5, 2],
      ["fallows", 9, -2, 1],
    ],
  },
  dee: {
    regions: [
      ["d1", 0, 0, 1],
      ["landing", 4, -2, 2],
      ["fallows", -3, 0, 1],
    ],
    online: false,
  },
};

test("islands: one per other player, apart from your land and each other, with no keys", () => {
  const m = withWorld(); // her land is what she shares, the Landing and the Fallows too: no step aside
  assert.deepEqual(
    m.islands.map((x) => [x.name, !!x.remote]),
    [
      ["Work", false],
      ["bram", true],
      ["cleo", true],
      ["dov", true],
    ],
  );
  assertApart(m);
  assert.deepEqual(
    m.provs.filter((p) => !p.remote).map((p) => p.n),
    TODAY.provs.map((p) => p[4]),
  );
  assert.ok(m.provs.filter((p) => p.remote).every((p) => p.n == null));
  assert.ok(m.islands.filter((x) => x.remote).every((x) => x.n == null));
  const [dq, dr] = m.islands[1].at,
    r2 = m.provOf[`region/${B}/a17c03d9e5f2`];
  assert.deepEqual([r2.color, r2.c], ["#2b5645", [5 + dq, -2 + dr]]); // their colour, their hex, one island
  const pls = T.players(WORLD),
    at = Isles.placeIsles(pls.map((pl) => Isles.isleHexes(Isles.playerIsle(pl).provs)));
  assert.deepEqual(
    m.islands.slice(1).map((x) => x.at),
    at.slice(1).map(([q, r]) => [q - at[0][0], r - at[0][1]]),
  ); // the world, shifted to her land
});

test("islands: every screen has the same world, only shifted to its own land", () => {
  const screens = Object.fromEntries(Object.keys(TEAM).map((self) => [self, screen(self, TEAM)]));
  for (const { m, at } of Object.values(screens)) {
    assertApart(m);
    assertWorld(at, TEAM, Object.keys(TEAM)); // everything shared: exactly the same, you included
  }
  const rel = (at) => Object.fromEntries(Object.entries(at).map(([l, [q, r]]) => [l, [q - at.ana[0], r - at.ana[1]]]));
  assert.deepEqual(rel(screens.ben.at), rel(screens.dee.at));
  assert.deepEqual(screens.ben.at.ben, [3, 1]); // your own land stays where your map has it
  assert.deepEqual(
    screens.ben.m.islands.map((x) => x.name),
    ["Work", "ana", "cy", "dee"],
  );
});

test("islands: slot order beats login, and a player without one comes after", () => {
  const team = { ...TEAM, ana: { ...TEAM.ana, slot: 3 }, cy: { ...TEAM.cy, slot: 1 }, dee: { ...TEAM.dee, slot: 2 } };
  assert.deepEqual(
    T.players(teamWorld("ben", team)).map((p) => p.player),
    ["cy", "dee", "ana", "ben"],
  );
  assert.deepEqual(
    screen("ben", team).m.islands.map((x) => x.name),
    ["Work", "cy", "dee", "ana"],
  );
  for (const self of Object.keys(team)) assertWorld(screen(self, team).at, team, Object.keys(team));
  assert.deepEqual(truth(team).cy, [-4, 0]); // packed first: where your own map has it
  assert.notDeepEqual(truth(team), truth(TEAM)); // the order is the layout
});

test("islands: someone joining with a higher slot moves nobody", () => {
  const team = Object.fromEntries(Object.entries(TEAM).map(([login, x], i) => [login, { ...x, slot: i + 1 }]));
  const before = truth(team),
    rel = (x) => Object.fromEntries(Object.keys(team).map((l) => [l, [x[l][0] - x.ana[0], x[l][1] - x.ana[1]]]));
  const joined = {
    ...team,
    al: {
      slot: 5,
      regions: [
        ["e1", 0, 0, 4],
        ["landing", 7, -3, 2],
        ["fallows", -6, 0, 1],
      ],
    },
  }; // first by login, last by slot
  assert.deepEqual(rel(truth(joined)), rel(before));
  const unslotted = { ...team, zed: { regions: [["z1", 0, 0, 2]] } }; // no slot yet: after the slotted ones
  assert.deepEqual(rel(truth(unslotted)), rel(before));
  for (const self of Object.keys(joined)) {
    const { m, at } = screen(self, joined);
    assertApart(m);
    assertWorld(at, joined, Object.keys(joined));
  }
});

// the fallback: your land reaches past what you share (a private region, or per-repo mode), or you share
// nothing placed, or the world has no device of yours: the others step aside together, nobody comes within a
// hex of your land, and they stand among themselves as on every other screen
test("islands: a region you do not share keeps the others off your land", () => {
  const team = {
    ana: { slot: 1, regions: [["a1", 0, 0, 2]] },
    ben: { slot: 2, regions: [["b1", 0, 0, 3]] },
    cy: { slot: 3, regions: [["c1", 0, 0, 2]] },
  };
  for (const a2 of [
    [-2, 9],
    [9, 0],
    [3, 5],
  ]) {
    const { m, at } = screen("ana", team, [
      ["a1", 0, 0, 2],
      ["a2", ...a2, 2],
    ]);
    assertClear(m);
    assertWorld(at, team, ["ben", "cy"]);
  }
});

test("islands: a Fallows you do not share keeps the others off your land", () => {
  const team = {
    ana: {
      slot: 1,
      regions: [
        ["a1", 0, 0, 2],
        ["landing", -2, -3, 2],
      ],
    },
    ben: { slot: 2, regions: [["b1", 0, 0, 3]] },
    cy: { slot: 3, regions: [["c1", 0, 0, 3]] },
  };
  const { m, at } = screen("ana", team, [...team.ana.regions, ["fallows", 6, -2, 2]], 9); // per-repo mode: nobody parked shared
  assert.deepEqual([m.provOf.fallows.R, m.provOf.fallows.ents.length], [2, 9]);
  assertClear(m);
  assertWorld(at, team, ["ben", "cy"]);
});

test("islands: sharing no placed region, or no device yet, you are packed as the others see you", () => {
  const local = [
    ["a1", 0, 0, 3],
    ["a2", 8, 0, 3],
    ["a3", 16, 0, 3],
  ];
  for (const ana of [
    { slot: 1, regions: [] },
    { nodevice: true, regions: [] },
  ]) {
    const team = { ana, ben: { regions: [["b1", 0, 0, 3]] }, cy: { regions: [["c1", 0, 0, 2]] } };
    const { m, at } = screen("ana", team, local);
    assertClear(m);
    assert.deepEqual(m.provOf["local-a1"].c, [0, 0]); // your land stays put
    assert.deepEqual(
      m.islands.map((x) => x.name),
      ["Work", "ben", "cy"],
    );
    assertWorld(at, team, ["ben", "cy"]);
    assertWorld(screen("ben", team).at, team, ["ben", "cy"]);
  }
  const z = Isles.placeIsles([[[0, 0]], [[0, 0]], [[0, 0]]]);
  assert.deepEqual(z[0], [0, 0]);
  assert.ok(apart(z, [[[0, 0]], [[0, 0]], [[0, 0]]]));
});

test("islands: many players fill rows, the world stays roughly square", () => {
  const local = []; // your land: 21 x 9 hexes
  for (let q = 0; q < 21; q++) for (let r = 0; r < 9; r++) local.push([q - (r >> 1), r]);
  const blob = [];
  for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (hdist(q, r) <= 2) blob.push([q, r]);
  const isles = [local, ...Array.from({ length: 12 }, () => blob)],
    out = Isles.placeIsles(isles);
  assert.deepEqual(out[0], [0, 0]);
  assert.ok(apart(out, isles));
  const pts = isles.flatMap((hexes, i) => hexes.map(([q, r]) => [q + out[i][0], r + out[i][1]]));
  const xs = pts.map(([q, r]) => Math.sqrt(3) * (q + r / 2)),
    ys = pts.map(([, r]) => 1.5 * r);
  const ratio = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
  assert.ok(ratio > 0.6 && ratio < 1.6, "ratio " + ratio);
  assert.ok(new Set(out.slice(1).map((x) => x[1])).size > 1); // more than one row
  assert.deepEqual(Isles.placeIsles(isles.slice(0, 7)), out.slice(0, 7)); // pure, and the ones before never move
});

// ------------------------------------------------------------------ regions and sessions
test("the Fallows: more parked than it holds, it grows one size where there is room", () => {
  const m = (n, fallows = ["fallows", 6, -2, 1]) => M.build(snapOf([["a1", 0, 0, 2], fallows], n), new Map(), NOW);
  assert.equal(m(7).grow, null); // seven hexes, seven parked
  const full = m(8);
  assert.equal(full.grow, 2);
  assert.deepEqual(full.ents.filter((e) => e.prov.id !== "fallows").length, 1); // until then, on a free hex nearby
  assert.equal(m(8, ["fallows", 6, -2, 2]).grow, null);
  assert.equal(m(100, ["fallows", 9, -3, 5]).grow, null); // as large as a region gets
  assert.equal(m(8, ["fallows", 4, 0, 1]).grow, null); // no room: a1 is next to it
});

test("region size: the shared one when 1-5, else the guess", () => {
  const sized = (size) =>
    eveWorld(
      [["r1", { color: "#47594b", hex: {}, ...(size == null ? {} : { size }) }]],
      [["s1", { region: `region/${E}/r1`, hex: { q: 3 } }]],
    );
  const R = (size) => {
    const m = withWorld({ world: sized(size) });
    return [m.provOf[`region/${E}/r1`].R, m.byId[`session/${E}/s1`].prov.kind];
  };
  assert.deepEqual(R(4), [4, "remote"]); // shared: as it is
  assert.deepEqual(R(1), [1, "harbour"]); // shared and small: the session 3 out is not in it
  for (const unknown of [null, 0, 7]) assert.deepEqual(R(unknown), [3, "remote"]); // guessed from its session
  assert.deepEqual(
    others(WORLD)[1].regions.map((r) => r.size),
    [3],
  ); // cleo's, from the fixture
  // a shared size is never shrunk; a guessed neighbour gives way
  const sizes = Isles.guessSizes(
    [
      { id: "a", at: [0, 0], size: 4 },
      { id: "b", at: [6, 0] },
    ],
    new Map(),
  );
  assert.deepEqual([sizes.get("a"), sizes.get("b")], [4, 1]);
});

test("regions without a hex take a free slot; their sessions wait on the harbour", () => {
  const w = eveWorld(
    [
      ["r1", { color: "#47594b", hex: {} }],
      ["r2", { color: "#303d63" }],
    ],
    [["s1", { region: `region/${E}/r2`, hex: { q: 1 } }]],
  );
  const m = withWorld({ world: w }),
    r1 = m.provOf[`region/${E}/r1`],
    r2 = m.provOf[`region/${E}/r2`];
  assert.ok(hdist(r1.c[0] - r2.c[0], r1.c[1] - r2.c[1]) > r1.R + r2.R);
  assert.equal(m.byId[`session/${E}/s1`].prov.kind, "harbour");
});

test("guessed region sizes never overlap; a session stands only in its own region", () => {
  // two regions 5 apart; a session 4 out of r1 (toward r2) would need r1 to cover r2's hexes
  const w = eveWorld(
    [
      ["r1", { color: "#47594b", hex: {} }],
      ["r2", { color: "#303d63", hex: { q: 5 } }],
    ],
    [
      ["far", { region: `region/${E}/r1`, hex: { q: 4 } }],
      ["near", { region: `region/${E}/r1`, hex: { q: 2 } }],
      ["in2", { region: `region/${E}/r2`, hex: { q: 5, r: 1 } }],
    ],
  );
  const m = withWorld({ world: w }),
    r1 = m.provOf[`region/${E}/r1`],
    r2 = m.provOf[`region/${E}/r2`];
  assert.ok(hdist(r1.c[0] - r2.c[0], r1.c[1] - r2.c[1]) > r1.R + r2.R);
  assert.equal(m.byId[`session/${E}/far`].prov.kind, "harbour");
  assert.equal(m.byId[`session/${E}/near`].prov, r1);
  assert.equal(m.byId[`session/${E}/in2`].prov, r2);
  const sizes = Isles.guessSizes(
    [
      { id: "a", at: [0, 0] },
      { id: "b", at: [3, 0] },
    ],
    new Map([["a", 3]]),
  );
  assert.ok(sizes.get("a") + sizes.get("b") < 3);
});

test("sessions: on their hex in their region, the rest on the harbour row", () => {
  const m = withWorld(),
    [dq, dr] = m.islands.find((x) => x.name === "bram").at;
  const s = m.byId[SEARCH];
  assert.deepEqual([s.cell.q, s.cell.r, s.prov.id], [1 + dq, 0 + dr, `region/${B}/3f9a2c1e7b40`]);
  const notes = Object.values(m.byId).find((e) => e.remote && e.title === "Draft release notes");
  assert.equal(notes.prov.kind, "harbour");
  const land = [...m.cells.values()].filter((c) => c.prov.player === "bram" && c.prov.kind === "remote");
  assert.ok(notes.cell.r > Math.max(...land.map((c) => c.r))); // under the land
  assert.ok(land.some((c) => hdist(c.q - notes.cell.q, c.r - notes.cell.r) === 1)); // and touching it
  const dov = m.islands.find((x) => x.name === "dov");
  assert.deepEqual(
    dov.provs.map((p) => [p.kind, p.cells.length, p.ents.length]),
    [["harbour", 1, 0]],
  );
});

test("sessions: turn and needs drive the pose only; nothing of theirs lights or queues", () => {
  const m = withWorld();
  const by = (t) => Object.values(m.byId).find((e) => e.remote && e.title === t);
  assert.equal(M.pose(by("Speed up search")), "work");
  assert.equal(M.pose(by("Migrate the job queue")), "gaze");
  const asks = by("Fix flaky upload test");
  assert.equal(M.pose(asks), "sit");
  assert.equal(Words.remoteWho(asks), "bram · app · waiting for bram");
  assert.ok(m.ents.filter((e) => e.remote).every((e) => !e.lit && e.state !== "needs" && !e.sendable && !e.address));
  assert.ok(!m.ring.some((e) => e.remote));
  assert.equal(Words.remoteWho(by("Speed up search")), "bram · app · working · PR #13");
});

test("asleep: every device offline dims the land and puts the crew to sleep", () => {
  const m = withWorld();
  const r = m.provOf[`region/${C}/9e2d4b7c1a30`];
  assert.equal(r.color, Isles.dim("#303d63"));
  assert.notEqual(r.color, "#303d63");
  assert.equal(M.pose(r.ents[0]), "sleep");
  assert.notEqual(m.provOf[`region/${B}/3f9a2c1e7b40`].color, Isles.dim("#26486e")); // bram has a device online
});

// ------------------------------------------------------------------ collision roads
test("collision road: straight from your session to theirs; gone once dismissed or lost", () => {
  const m = withWorld();
  assert.equal(m.roads.length, 1);
  const r = m.roads[0],
    mine = m.byId[MINE],
    theirs = m.byId[SEARCH];
  assert.deepEqual([r.from, r.to, mine.roads, theirs.roads], [mine, theirs, [r], [r]]);
  assert.deepEqual(M.roadPath(r), [
    [mine.cell.x, mine.cell.y],
    [theirs.cell.x, theirs.cell.y],
  ]);
  assert.equal(Words.roadWords(r, mine), "Same files as bram's Speed up search: index.ts, rank.ts");
  assert.equal(Words.roadWords(r, theirs), "Same files as your Rework search ranking: index.ts, rank.ts");
  // quiet until one of its ends is selected or pointed at
  assert.deepEqual(
    [
      M.roadLoud(r, null, null),
      M.roadLoud(r, MINE, null),
      M.roadLoud(r, SEARCH, null),
      M.roadLoud(r, null, theirs.cell),
      M.roadLoud(r, null, mine.cell),
    ],
    [false, true, true, true, true],
  );
  assert.equal(withWorld({ dismissed: new Set(["col-7f3a91"]) }).roads.length, 0);
  const lost = {
    collisions: [
      { ...SIGNALS.collisions[0], theirSession: `session/${B}/gone` },
      { ...SIGNALS.collisions[0], id: "c2", mine: "not-mine" },
    ],
  };
  assert.equal(withWorld({ signals: lost }).roads.length, 0);
});

// ------------------------------------------------------------------ no files: the map as main draws it
test("no files: the map is exactly as without the team", () => {
  for (const team of [
    undefined,
    null,
    { world: null, signals: null, dismissed: new Set() },
    { world: null, signals: SIGNALS }, // signals without a world: nothing
    { world: { self: WORLD.self, at: 0, entities: [] } }, // an empty world
    { world: { ...WORLD, entities: WORLD.entities.filter((x) => x.e.includes("0a0a0a0a")) }, signals: SIGNALS },
  ]) {
    // only yourself
    const m = build(team);
    assert.deepEqual(JSON.parse(JSON.stringify(shape(m))), TODAY);
    assert.deepEqual(m.roads, []);
  }
});

// ------------------------------------------------------------------ the board's harbour
const withBoard = (o = {}) => withWorld({ board: BOARD, ...o });
const rootsOf = (n) => ({
  board: true,
  roots: Array.from({ length: n }, (_, i) => ({
    id: "r" + i,
    kind: ["need", "question", "find"][i % 3],
    title: "Root " + i,
    state: "open",
    author: "bram",
    createdMs: i,
  })),
});
function assertHarbour(m) {
  // SEA hexes of water to every island, and inside the world's bounds
  const b = m.board,
    cs = [...m.cells.values()],
    B = m.bounds;
  for (const h of b.cells) {
    for (const c of cs) assert.ok(hdist(h.q - c.q, h.r - c.r) > 4, `harbour ${h.q},${h.r} too close to ${c.prov.id}`);
    assert.ok(h.x > B.x0 && h.x < B.x1 && h.y > B.y0 && h.y < B.y1);
    assert.ok(!m.cells.has(key(h.q, h.r))); // open water: nothing stands there
  }
}

test("board: open and claimed roots, well formed only; nothing without the file or with board false", () => {
  assert.deepEqual(
    T.roots(BOARD).map((r) => [r.id, r.kind, r.state, r.claimer, r.full, r.replies.length]),
    [
      ["p-01a", "question", "open", "", true, 2],
      ["p-02a", "need", "claimed", "cleo", false, 0],
      ["p-03a", "find", "open", "", true, 0],
    ],
  );
  for (const none of [null, undefined, { ...BOARD, board: false }, { roots: BOARD.roots }])
    assert.equal(T.roots(none), null);
  const bad = {
    board: true,
    roots: [
      null,
      { id: "a", kind: "rant", state: "open" },
      { id: "b", kind: "need", state: "closed" },
      { kind: "need", state: "open" },
      { id: "c", kind: "need", state: "open", replies: [{ kind: "shout" }, null, { kind: "answer", author: "bram" }] },
    ],
  };
  assert.deepEqual(
    T.roots(bad).map((r) => [r.id, r.replies.map((x) => x.kind)]),
    [["c", ["answer"]]],
  );
  assert.deepEqual(
    T.lobby(fx("lobby.json")).map((x) => x.author),
    ["bram", "cleo", "ada"],
  );
  assert.deepEqual([T.lobby(null), T.lobby({}), T.lobby({ lines: [{ author: "bram", text: " " }] })], [null, null, []]);
});

test("harbour: one flag per root, coloured by kind, in the daemon's order, each on its own hex", () => {
  const b = withBoard().board;
  assert.deepEqual(
    b.flags.map((f) => [f.root.id, f.color]),
    [
      ["p-01a", Isles.FLAG.question],
      ["p-02a", Isles.FLAG.need],
      ["p-03a", Isles.FLAG.find],
    ],
  );
  assert.equal(new Set(Object.values(Isles.FLAG)).size, 3);
  for (const c of Object.values(Isles.FLAG)) assert.ok(!Object.values(Words.LIGHT).includes(c)); // never a light's colour
  assert.deepEqual([b.R, b.cells.length, new Set(b.flags.map((f) => f.x + "," + f.y)).size], [1, 7, 3]);
  assert.deepEqual([0, 7, 8, 19, 20, 37, 38].map(Isles.boardR), [1, 1, 2, 2, 3, 3, 4]);
  const many = withWorld({ board: rootsOf(30) }).board;
  assert.deepEqual([many.R, many.flags.length, new Set(many.flags.map((f) => f.x + "," + f.y)).size], [3, 30, 30]);
});

test("harbour: the card, fetched and not", () => {
  const b = withBoard().board;
  assert.deepEqual(Isles.rootCard(b.byId["p-01a"].root), {
    title: "Why does the deploy step fail on main?",
    who: "by ada · open · 2 replies",
    fetched: true,
    body: "The deploy job exits 1 after the migrate step since this morning. Nothing in my area changed.",
    replies: [
      { who: "answer · bram", text: "The migrate step needs the new env var; set DEPLOY_REGION." },
      { who: "done · ada", text: "" },
    ],
  });
  assert.deepEqual(Isles.rootCard(b.byId["p-02a"].root), {
    title: "Review the search index change",
    who: "",
    fetched: false,
    body: "not fetched",
    replies: [],
  });
  assert.equal(Isles.rootCard(b.byId["p-03a"].root).who, "by cleo · open");
  assert.equal(Isles.rootWho(b.byId["p-02a"].root), "by bram · claimed by cleo · 1 reply");
});

test("harbour: a root that leaves board.json is gone", () => {
  const m = withBoard({ board: { ...BOARD, roots: BOARD.roots.filter((r) => r.id !== "p-02a") } });
  assert.deepEqual(
    m.board.flags.map((f) => f.root.id),
    ["p-01a", "p-03a"],
  );
  assert.equal(m.board.byId["p-02a"], undefined);
});

test("harbour: none without a board, and the map exactly as without it", () => {
  for (const board of [null, undefined, { ...BOARD, board: false }, { roots: BOARD.roots }]) {
    const m = build({ world: null, signals: null, dismissed: new Set(), board });
    assert.equal(m.board, null);
    assert.deepEqual(JSON.parse(JSON.stringify(shape(m))), TODAY);
    assert.equal(withWorld({ board }).board, null);
  }
  const empty = build({ board: { board: true, roots: [] } }).board; // a board with nothing on it: an empty harbour
  assert.deepEqual([empty.flags.length, empty.R], [0, 1]);
});

test("harbour: clear of every island by the sea between islands, alone or with the team", () => {
  assertHarbour(withBoard());
  assertHarbour(build({ board: BOARD })); // no other players: from your land
  assertHarbour(withWorld({ board: rootsOf(30) }));
  for (const self of Object.keys(TEAM)) assertHarbour(screen(self, TEAM, undefined, 0, BOARD).m);
  const team = {
    ana: { slot: 1, regions: [["a1", 0, 0, 2]] },
    ben: { slot: 2, regions: [["b1", 0, 0, 3]] },
    cy: { slot: 3, regions: [["c1", 0, 0, 2]] },
  };
  for (const a2 of [
    [-2, 9],
    [9, 0],
    [3, 5],
    [12, 6],
  ])
    assertHarbour(
      screen(
        "ana",
        team,
        [
          ["a1", 0, 0, 2],
          ["a2", ...a2, 2],
        ],
        0,
        BOARD,
      ).m,
    ); // your land past what you share
});

test("harbour: the same place on every screen, near the middle of the world", () => {
  const rel = Object.keys(TEAM).map((self) => {
    const { m, at } = screen(self, TEAM, undefined, 0, BOARD);
    return [m.board.c[0] - at.ana[0], m.board.c[1] - at.ana[1]];
  });
  for (const x of rel.slice(1)) assert.deepEqual(x, rel[0]);
  const { m } = screen("ben", TEAM, undefined, 0, BOARD),
    land = [...m.cells.values()];
  const mid = (k) => (Math.min(...land.map((c) => c[k])) + Math.max(...land.map((c) => c[k]))) / 2,
    { x, y } = m.board.cells[0];
  assert.ok(
    Math.hypot(x - mid("x"), y - mid("y")) < Math.hypot(m.bounds.x1 - m.bounds.x0, m.bounds.y1 - m.bounds.y0) / 2,
  );
});

test("harbour: the same hex on every screen however each player's own grid lies (no rounding in your frame)", () => {
  const move = (regions, [dq, dr]) => regions.map(([k, q, r, size]) => [k, q + dq, r + dr, size]);
  for (const d of [
    [1, 0],
    [0, 1],
    [3, -1],
    [5, 2],
    [-4, 3],
    [7, -5],
    [2, 9],
  ]) {
    const team = {
      ...TEAM,
      ana: { regions: move(TEAM.ana.regions, d) },
      cy: { ...TEAM.cy, regions: move(TEAM.cy.regions, [d[1], -d[0]]) },
    };
    const rel = Object.keys(team).map((self) => {
      const { m, at } = screen(self, team, undefined, 0, rootsOf(9));
      assertHarbour(m);
      return [m.board.c[0] - at.ana[0], m.board.c[1] - at.ana[1]];
    });
    for (const x of rel.slice(1)) assert.deepEqual(x, rel[0], `offset ${d}`);
  }
});
