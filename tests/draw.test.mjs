// Vigil multiplayer, the view's looks (draw/, gpui stubbed): an asleep player at every zoom band, and the
// collision road quiet until one of its ends is selected or pointed at.
//   node --test "tests/*.test.mjs"
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const STUB = { "gpui-kit": "./stubs/gpui.mjs", "gpui-base": "./stubs/gpui.mjs" };
registerHooks({
  resolve: (spec, ctx, next) =>
    STUB[spec] ? { url: new URL(STUB[spec], import.meta.url).href, shortCircuit: true } : next(spec, ctx),
});
const Bar = await import("../mods/vigil/draw/bar.js");
const Crew = await import("../mods/vigil/draw/crew.js");
const Ground = await import("../mods/vigil/draw/ground.js");
const Harbour = await import("../mods/vigil/draw/harbour.js");
const Minimap = await import("../mods/vigil/draw/minimap.js");
const Rail = await import("../mods/vigil/draw/rail.js");
const Roads = await import("../mods/vigil/draw/roads.js");
const Ui = await import("../mods/vigil/draw/ui.js");
const World = await import("../mods/vigil/draw/world.js");
const Isles = await import("../mods/vigil/model/isles.js");
const M = await import("../mods/vigil/model/model.js");
const Words = await import("../mods/vigil/model/words.js");
const U = await import("../mods/vigil/draw/units.js");
const { NOW } = await import("./shape.mjs");

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const WORLD = fx("world.json"),
  SIGNALS = fx("signals.json"),
  SNAP = fx("snapshot.json");
const m = M.build(SNAP, new Map(), NOW, { world: WORLD, signals: SIGNALS, dismissed: new Set() });
const BANDS = [0, 1, 2];
const isle = (name) => m.islands.find((x) => x.name === name);
const alpha = (color) => parseInt(color.slice(7), 16);
const rawColor = (id) => WORLD.entities.find((x) => x.e === id).f.region.color; // as world.json has it

// ------------------------------------------------------------------ asleep (cleo: every device offline)
test("asleep: the island is dimmed at every band (tiles, coast, name)", () => {
  const cleo = isle("cleo"),
    bram = isle("bram");
  assert.equal(cleo.asleep, true);
  assert.equal(bram.asleep, false);
  for (const p of cleo.provs) {
    const raw = rawColor(p.id);
    assert.equal(p.color, Isles.dim(raw, Isles.SLEEP_DIM)); // the tiles, toward the night
    assert.notEqual(p.color, raw);
    assert.ok(m.cells.size && p.cells.every((c) => c.prov.asleep)); // the coast reads it per cell
  }
  for (const b of BANDS) {
    const asleep = Ground.isleLook(cleo.asleep, b),
      awake = Ground.isleLook(bram.asleep, b);
    assert.ok(alpha(asleep.coast) < alpha(awake.coast), `band ${b}: the coast is muted`);
    assert.equal(asleep.coast.slice(0, 7), Ui.C.moon); // the same tone, quieter
    assert.equal(asleep.name, b < 2 ? Ui.C.dim : null, `band ${b}: the name`);
    assert.equal(awake.name, b < 2 ? "#7f95a6" : null);
  }
});

test("asleep: the crew sleep wherever crew draw, fog where they do not (Far)", () => {
  const theirs = m.ents.filter((e) => e.player === "cleo");
  assert.ok(theirs.length > 0);
  for (const e of theirs) {
    assert.deepEqual(Crew.crewLook(e, 0), { marker: "fog" });
    for (const b of [1, 2]) assert.deepEqual(Crew.crewLook(e, b), { pose: "sleep" });
  }
  // an awake player's: as they are
  const work = m.ents.find((e) => e.player === "bram" && e.title === "Speed up search");
  assert.deepEqual(
    [Crew.crewLook(work, 0), Crew.crewLook(work, 1), Crew.crewLook(work, 2)],
    [{ marker: "work" }, { pose: "work" }, { pose: "work" }],
  );
});

test("Far markers: one kind per state, as before", () => {
  const at = (o) => Crew.crewLook({ state: "idle", hush: false, ...o }, 0).marker;
  assert.deepEqual(
    [
      at({ state: "needs" }),
      at({ state: "needs", hush: true }),
      at({ state: "merge" }),
      at({ state: "working" }),
      at({}),
      at({ state: "parked" }),
      at({ state: "dormant" }),
    ],
    ["lit", "seen", "merge", "work", "idle", "fog", "fog"],
  );
});

// ------------------------------------------------------------------ the collision road
test("collision road: quiet without a selection or hover, loud with either end selected or pointed at", () => {
  const r = m.roads[0],
    quiet = Roads.roadLook({ sel: null, hover: null }, r);
  assert.equal(quiet.loud, false);
  assert.ok(quiet.width >= 1 && quiet.width <= 1.5);
  assert.ok(alpha(quiet.color) <= 0x4d);
  assert.equal(quiet.color.slice(0, 7), Ui.C.moon);
  const other = m.ents.find((e) => e !== r.from && e !== r.to);
  assert.equal(Roads.roadLook({ sel: other.id, hover: other.cell }, r), quiet); // something else: still quiet
  for (const v of [{ sel: r.from.id }, { sel: r.to.id }, { hover: r.from.cell }, { hover: r.to.cell }]) {
    const loud = Roads.roadLook({ sel: null, hover: null, ...v }, r);
    assert.deepEqual(loud, { loud: true, width: 2, color: Ui.C.moon + "b3" });
  }
});

// ------------------------------------------------------------------ the world draws at every band
test("the world draws at every band, with and without a road's end selected", () => {
  const r = m.roads[0];
  for (const band of BANDS)
    for (const sel of [null, r.to.id]) {
      const v = {
        k: [10, 40, 120][band],
        band,
        sel,
        hover: null,
        prov: null,
        isle: null,
        drag: null,
        rdrag: null,
        cmdHeld: false,
        mods: { isle: "⌥" },
        glideUntil: 0,
        size: { width: 1e6, height: 1e6 },
        railW: () => 52,
        under: "under",
        worldOrigin: () => ({ left: 0, top: 0 }),
      };
      assert.ok(World.world(v, m));
    }
});

// ------------------------------------------------------------------ names of regions
test("no region's name lies under the name of whoever calls, whoever it is, at any middle zoom", () => {
  for (const one of m.ents.filter((e) => !e.remote)) {
    const caller = { ...one, lit: true },
      calls = { ...m, ents: m.ents.map((e) => (e === one ? caller : { ...e, lit: false })) };
    for (let hex = 28; hex < 70; hex += 6) {
      const s = hex / Math.sqrt(3),
        kh = Crew.crewH(hex),
        { names, at } = World.namesOf(calls, s, 1, false, kh, 0.34);
      const x = (one.x - m.bounds.x0) * s,
        y = (one.y - m.bounds.y0) * s + s * 0.34 + kh * 0.14; // your plate's top middle
      for (const [id, [nx, ny]] of at) {
        const n = names.get(id);
        assert.ok(
          Math.abs(nx - x) > n.w / 2 + 40 || ny > y + 18 || ny + n.h < y,
          `${id} at ${hex} px, under ${one.nick}`,
        );
      }
    }
  }
});

// ------------------------------------------------------------------ minimap: the whole world, team included
test("minimap: every cell lands inside it, the other players' islands too", () => {
  const v = {
    size: { width: 1400, height: 860 },
    k: 40,
    cam: { x: 0, y: 0 },
    sel: null,
    prov: null,
    miniPress() {},
    zoomStep() {},
  };
  Minimap.minimap(v, m);
  const mi = v.mini,
    b = m.bounds,
    cells = [...m.cells.values()];
  assert.ok(
    cells.some((c) => c.prov.remote),
    "the fixture has other players' land",
  );
  for (const c of cells) {
    const x = mi.ox + (c.x - b.x0) * mi.k,
      y = mi.oy + (c.y - b.y0) * mi.k;
    assert.ok(x >= 0 && x <= mi.w && y >= 0 && y <= mi.h, `cell ${c.q},${c.r} of ${c.prov.id} is outside the minimap`);
  }
});

// ------------------------------------------------------------------ the board's harbour and the lobby
const BOARD = fx("board.json"),
  LOBBY = fx("lobby.json");
const mb = M.build(SNAP, new Map(), NOW, {
  world: WORLD,
  signals: SIGNALS,
  dismissed: new Set(),
  board: BOARD,
  lobby: LOBBY,
});
test("the harbour draws at every band, a flag selected or not; its card for fetched and unfetched roots", () => {
  for (const band of BANDS)
    for (const flag of [null, "p-01a"]) {
      const v = {
        k: [10, 40, 120][band],
        band,
        sel: null,
        flag,
        hover: null,
        prov: null,
        isle: null,
        drag: null,
        rdrag: null,
        cmdHeld: false,
        mods: { isle: "⌥" },
        glideUntil: 0,
        size: { width: 1e6, height: 1e6 },
        railW: () => 52,
        under: "under",
        worldOrigin: () => ({ left: 0, top: 0 }),
      };
      assert.ok(World.world(v, mb));
    }
  for (const f of mb.board.flags) assert.ok(Harbour.boardCard({}, f.root));
});

test("the lobby: a rail section only with lobby.json", () => {
  assert.ok(Rail.lobbySection(mb));
  assert.equal(Rail.lobbySection(m), null); // no lobby.json
  const v = {
    railOpen: true,
    inside: null,
    sel: null,
    isle: null,
    err: null,
    loading: false,
    model: mb,
    mods: {},
    railItems: () => [],
    onIsle: () => true,
    staleWords: () => "",
  };
  for (const model of [mb, m]) assert.ok(Rail.rail({ ...v, model }, model));
});

// ------------------------------------------------------------------ herdr's "working" for background work only
test("herdr working while only a background shell runs: atlas's ended turn decides, a real turn still works", () => {
  const snap = structuredClone(SNAP);
  const s = snap.sessions.find((x) => x.terminal && x.terminal.address === "t2"); // your_move, a review need
  const state = (patch) => {
    Object.assign(s, patch);
    return M.build(snap, new Map([["t2", "working"]]), NOW).ents.find((e) => e.id === s.id);
  };
  assert.equal(state({ liveTasks: [] }).state, "working"); // no background work atlas knows of: herdr is ahead of it
  const e = state({ liveTasks: [{ kind: "ci_watch", label: "Wait for CI", startedAt: NOW - 60 }] });
  assert.equal(e.state, "needs"); // the turn ended; the CI watch is the shell herdr counts
  assert.equal(e.live, "done");
  assert.equal(state({ turn: "working" }).state, "working");
});

test("herdr error (a turn cut off by an API error) ends the turn atlas still thinks runs", () => {
  const snap = structuredClone(SNAP);
  const s = snap.sessions.find((x) => x.terminal && x.terminal.address === "t1"); // atlas: working
  assert.equal(s.turn, "working");
  const at = (st) => M.build(snap, new Map([["t1", st]]), NOW).ents.find((e) => e.id === s.id).state;
  assert.equal(at(null), "working");
  assert.notEqual(at("error"), "working");
});

test("a dialog atlas's hook saw: the lantern, also when herdr reads no status or still says working", () => {
  const snap = structuredClone(SNAP);
  const s = snap.sessions.find((x) => x.terminal && x.terminal.address === "t1"); // atlas: working
  s.turn = "your_move";
  s.pendingPrompt = { at: NOW - 30, what: "Bash", agent: null };
  s.needs = { ...(s.needs || {}), reason: "asks", waitFrom: NOW - 30, band: "hot", seen: false, queued: true, rank: 1 };
  for (const live of [null, "working", "blocked"]) {
    const e = M.build(snap, new Map([["t1", live]]), NOW).ents.find((x) => x.id === s.id);
    assert.equal(e.state, "needs", String(live));
    assert.equal(e.reason, "asks");
    assert.equal(e.blocked, true); // Shift+Esc cancels it
    assert.equal(M.pose(e), "lantern");
  }
});

// ------------------------------------------------------------------ unseen calls, seen idles, asleep only when told
const withNeed = (need) => {
  const snap = structuredClone(SNAP),
    s = snap.sessions.find((x) => x.terminal && x.terminal.address === "t1");
  Object.assign(s, {
    turn: "your_move",
    liveTasks: [],
    waitingOn: null,
    needs: {
      pr: null,
      waitFrom: NOW - 60,
      band: "hot",
      seen: false,
      slept: false,
      queued: true,
      lane: "main",
      rank: 1,
      ask: null,
      ...need,
    },
  });
  const built = M.build(snap, new Map(), NOW);
  return { m: built, e: built.ents.find((x) => x.id === s.id) };
};
test("a finished session waves until you have looked, then stands idle", () => {
  const { e: fresh } = withNeed({ reason: "finished" });
  assert.deepEqual([M.pose(fresh), U.lookOf(fresh).kind, fresh.rests], ["lantern", "call", false]);
  for (const reason of ["finished", "stalled", "merge"])
    assert.equal(M.pose(withNeed({ reason, seen: true }).e), "idle", reason);
  const { e: seen } = withNeed({ reason: "finished", seen: true });
  assert.deepEqual([U.lookOf(seen).kind, seen.rests, Words.stateWords(seen)], ["rest", true, "idle 1m"]);
});

test("a question or a red PR you have seen puts the flag down but keeps its sign", () => {
  for (const reason of ["asks", "ci_failing", "review"]) {
    const { e } = withNeed({ reason, seen: true });
    assert.deepEqual([M.pose(e), U.lookOf(e).kind, e.rests], ["idle", "seen", false], reason);
  }
});

test("nobody falls asleep alone: unseen for days still calls, seen for days idles, only `atlas sleep` sleeps", () => {
  const old = { waitFrom: NOW - 5 * 86400, band: "dormant", queued: false, rank: null };
  for (const reason of ["finished", "asks", "merge"]) {
    const { m: all, e: unseen } = withNeed({ reason, ...old });
    assert.equal(unseen.state, reason === "merge" ? "merge" : "needs", reason);
    if (reason !== "merge") assert.ok(all.main.includes(unseen), "in the Space cycle");
    const { m: later, e: seen } = withNeed({ reason, ...old, seen: true });
    assert.deepEqual(
      [seen.state, M.pose(seen), M.canSleep(seen), later.main.includes(seen)],
      ["idle", "idle", true, false],
      reason,
    );
    assert.equal(M.pose(withNeed({ reason, ...old, seen: true, slept: true }).e), "sleep", reason);
  }
  assert.equal(withNeed({ reason: "finished", ...old, muted: true }).e.state, "idle"); // a muted region stays quiet
});

// ------------------------------------------------------------------ the top bar: every organization's usage
test("usage: the account logged in, then every other one's last reading; a removed one only counted", () => {
  const w = (id, label, percent, resetsAt, durationSec) => ({ id, label, percent, resetsAt, durationSec });
  const now = 1_800_000_000,
    H = 3600;
  const alone = Bar.usageRows(
    { fetchedAt: now - 60, windows: [w("session", "5h", 30, now + H, 5 * H)], error: null },
    now,
  );
  assert.deepEqual([alone.current.name, alone.others, alone.removed], [null, [], 0]); // one account: no names, no dropdown
  const u = {
    fetchedAt: now - 60,
    error: null,
    name: "Studio-Beta",
    windows: [w("session", "5h", 30, now + H, 5 * H), w("weekly_all", "week", 40, now + 48 * H, 168 * H)],
    others: [
      {
        org: "o2",
        name: "ada@example.com's Organization",
        fetchedAt: now - 3 * H,
        windows: [
          w("session", "5h", 90, now - H, 5 * H),
          w("weekly_all", "week", 75, now + 24 * H, 168 * H),
          w("weekly_scoped:Opus", "week·opus", 9, null, 168 * H),
        ],
      },
      {
        org: "o3",
        name: "Gone",
        fetchedAt: now - H,
        hidden: true,
        windows: [w("weekly_all", "week", 5, null, 168 * H)],
      },
    ],
  };
  const v = Bar.usageRows(u, now);
  assert.deepEqual([v.current.name, v.current.windows.map((x) => x.text)], ["Studio-Beta", ["5h 30%", "week 40%"]]);
  assert.deepEqual(
    v.others.map((o) => [o.org, o.name, o.asOf, o.windows.map((x) => [x.text, x.reset])]),
    [
      [
        "o2",
        "ada@example.com",
        "as of 3h ago",
        [
          ["5h 0%", "reset since"],
          ["week 75% · 24h", "resets in 24h"],
          ["week·opus 9%", ""],
        ],
      ],
    ],
  ); // its 5h reset since: 0%; every window in the dropdown; "'s Organization" dropped
  assert.equal(v.removed, 1);
  assert.equal(Bar.usageRows({ fetchedAt: null, windows: [], error: "x", others: [] }, now), null);
  const fresh = Bar.usageRows(
    { fetchedAt: null, windows: [], error: null, name: "New", others: u.others.slice(0, 1) },
    now,
  );
  assert.deepEqual([fresh.current.name, fresh.current.asOf], ["New", "no reading yet"]); // just switched: still the one shown
});

test("usage in the bar: per-model windows, then the name go before anything overlaps; the title only when clear", () => {
  const w = (id, label, percent) => ({ id, label, percent, resetsAt: null, durationSec: null });
  const now = 1_800_000_000;
  const r = Bar.usageRows(
    {
      fetchedAt: now,
      error: null,
      name: "Studio-Beta",
      windows: [w("session", "5h", 30), w("weekly_all", "week", 40), w("weekly_scoped:Fable", "week·fable", 0)],
      others: [{ org: "o2", name: "Other", fetchedAt: now, windows: [w("weekly_all", "week", 5)] }],
    },
    now,
  );
  const ids = (p) => p.windows.map((x) => x.id);
  const wide = Bar.barPlan(2400, 330, 0, r);
  assert.deepEqual(
    [wide.name, ids(wide), wide.menu, wide.title],
    ["Studio-Beta", ["session", "weekly_all", "weekly_scoped:Fable"], true, true],
  );
  const mid = Bar.barPlan(800, 330, 0, r);
  assert.deepEqual([mid.name, ids(mid), mid.title], ["Studio-Beta", ["session", "weekly_all"], true]);
  const narrow = Bar.barPlan(650, 330, 0, r);
  assert.deepEqual([narrow.name, ids(narrow), narrow.title], [null, ["session", "weekly_all"], false]);
  assert.equal(Bar.barPlan(1400, 330, 0, null).title, true);
  assert.ok(Bar.usageMenuH(r) > 0);
});

// ------------------------------------------------------------------ ranks: a spawn tree's commander, captains and crew
test("ranks: a spawn tree's top is the commander, a middle one a captain, the end crew; one colour and one outline", () => {
  const [a, b, c] = SNAP.sessions.map((s) => s.id);
  const snap = {
    ...SNAP,
    edges: {
      ...SNAP.edges,
      spawned: [
        [a, b],
        [b, c],
        [c, a],
      ],
    },
  }; // c → a closes a loop: ignored
  const mm = M.build(snap, new Map(), NOW);
  assert.deepEqual(
    [a, b, c].map((id) => mm.byId[id].tier),
    ["commander", "captain", "crew"],
  );
  assert.equal(new Set([a, b, c].map((id) => mm.byId[id].famColor)).size, 1);
  assert.deepEqual(
    mm.trees.map((t) => [t.root, t.ents.length]),
    [[a, 3]],
  );
  assert.ok(mm.trees[0].loops.length >= 1 || mm.trees[0].ents.every((e) => !e.cell));
  const plain = M.build(SNAP, new Map(), NOW); // no spawns: no ranks, no trees, the map as before
  assert.deepEqual([plain.trees, plain.ents.map((e) => e.tier || null)], [[], plain.ents.map(() => null)]);
  assert.ok(M.TIER_SCALE.commander > M.TIER_SCALE.captain && M.TIER_SCALE.captain > M.TIER_SCALE.crew);
});

// ------------------------------------------------------------------ the bar's session counts
test("session counts: asleep is parked or dormant, idle is seen or resting, active the rest, teammates left out", () => {
  const ents = ["working", "working", "needs", "merge", "idle", "parked", "dormant"].map((state) => ({ state }));
  ents.push({ state: "needs", rests: true }, { state: "working", remote: true }, { state: "dormant", remote: true });
  const c = Words.sessionCounts({ ents });
  assert.deepEqual(c, { total: 8, active: 4, idle: 2, asleep: 2, working: 2, needs: 2 });
  assert.equal(Words.countsTip(c), "8 sessions: 2 working, 2 need you, 2 idle, 2 asleep (parked or put to sleep)");
});

test("session counts: no model counts nothing; the shared world's sessions never count", () => {
  assert.deepEqual(Words.sessionCounts(null), { total: 0, active: 0, idle: 0, asleep: 0, working: 0, needs: 0 });
  const own = m.ents.filter((e) => !e.remote);
  assert.ok(
    m.ents.some((e) => e.remote),
    "the fixture has teammates' sessions",
  );
  assert.equal(Words.sessionCounts(m).total, own.length);
  assert.doesNotThrow(() => Bar.bar({ model: m, snap: SNAP }, 1400, () => {}));
  assert.doesNotThrow(() => Bar.bar(null, 1400, () => {}));
});
