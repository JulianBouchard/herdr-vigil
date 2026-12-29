// The Cinders on the map: where the monsters stand (wilds.js), how they read (cinders.js) and what a click does
// (main.js), with herdr and gpui stubbed. The numbers are atlas's.
//   node --test "tests/*.test.mjs"
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STUB = { herdr: "./stubs/herdr.mjs", "gpui-kit": "./stubs/gpui.mjs", "gpui-base": "./stubs/gpui.mjs" };
registerHooks({
  resolve: (spec, ctx, next) =>
    STUB[spec] ? { url: new URL(STUB[spec], import.meta.url).href, shortCircuit: true } : next(spec, ctx),
});
const { ctl } = await import("./stubs/herdr.mjs");
const Vigil = (await import("../mods/vigil/main.js")).default;
const Isles = await import("../mods/vigil/model/isles.js");
const M = await import("../mods/vigil/model/model.js");
const S = await import("../mods/vigil/model/scene.js");
const G = await import("../mods/vigil/model/geo.js");
const C = await import("../mods/vigil/draw/cinders.js");
const { HORDE_W, overviewBehind } = await import("../mods/vigil/draw/horde.js");
const Card = await import("../mods/vigil/draw/card.js");
const { NOW } = await import("./shape.mjs");
const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));
const SNAP = fx("snapshot.json"),
  T = fx("tickets.json");
const ON_MAP = M.build(SNAP, new Map(), NOW).ents.map((e) => e.id);
const tickets = (o = {}) => ({ ...structuredClone(T), ...o });
const build = (t) => M.build({ ...SNAP, tickets: t }, new Map(), NOW);
const spots = (m) => Object.fromEntries(m.wilds.monsters.map((b) => [b.id, b.key]));

test("the island lies in open sea, and only a change of the land moves it", () => {
  const m = build(tickets()),
    land = [...m.cells.values()];
  for (const c of m.wilds.cells) for (const l of land) assert.ok(G.hdist(c.q - l.q, c.r - l.r) > 3);
  const fewer = build(tickets({ monsters: T.monsters.slice(3) }));
  assert.deepEqual(fewer.wilds.c, m.wilds.c);
  assert.deepEqual(S.sceneOf(fewer), S.sceneOf(m)); // so nothing is rendered again when tickets come and go
});

test("the search for open sea goes nearest first, as over the whole disc", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n,
    slow = (hexes, R, c) =>
      G.disc(24)
        .map(([a, b]) => [c[0] + a, c[1] + b])
        .find(([q, r]) => hexes.every((h) => G.hdist(h[0] - q, h[1] - r) > 4 + R));
  for (let i = 0; i < 40; i++) {
    const hexes = Array.from({ length: 1 + rnd(30) }, () => [rnd(15) - 7, rnd(15) - 7]),
      R = 1 + rnd(4),
      from = [rnd(9) - 4, rnd(9) - 4];
    assert.deepEqual(Isles.harbourAt(hexes, R, from), slow(hexes, R, from));
  }
  for (const R of [1, 2, 5])
    assert.deepEqual(
      G.ring(R).map(([q, r]) => [q, r]),
      G.disc(R).filter(([q, r]) => G.hdist(q, r) === R),
    );
});

test("the island stays where it stood while that is open sea, whatever the land does elsewhere", () => {
  const snap = { ...SNAP, tickets: tickets() },
    c = build(tickets()).wilds.c,
    far = [c[0] + 9, c[1] + 2],
    cells = [...build(null).cells.values()][0];
  assert.deepEqual(M.build(snap, new Map(), NOW, null, far).wilds.c, far);
  assert.deepEqual(M.build(snap, new Map(), NOW, null, [cells.q, cells.r]).wilds.c, c); // on land now: the nearest clear spot
});

test("without tickets the map is what it was", () => {
  const plain = M.build(SNAP, new Map(), NOW),
    none = build(null);
  assert.equal(none.wilds, null);
  assert.deepEqual(none.bounds, plain.bounds);
  assert.deepEqual(S.sceneOf(none), S.sceneOf(plain));
});

test("every monster has a hex of its own, on cleared ground, next to its camp while there is room", () => {
  const w = build(tickets()).wilds,
    clear = new Set(w.cells.filter((c) => c.clear).map((c) => c.key));
  assert.equal(w.monsters.length, T.monsters.length);
  assert.equal(
    new Set([...w.monsters, ...w.camps, w.grave].map((b) => b.key)).size,
    w.monsters.length + w.camps.length + 1,
  );
  for (const b of [...w.monsters, ...w.camps, w.grave]) assert.ok(clear.has(b.key));
  const one = build(tickets({ monsters: T.monsters.filter((b) => b.camp === "messages").slice(0, 4) })).wilds,
    den = one.camps.find((k) => k.id === "messages");
  for (const b of one.monsters) assert.ok(Math.hypot(b.x - den.x, b.y - den.y) < 3.7, b.id);
});

test("a new ticket takes a free hex: nobody who stands already moves", () => {
  const was = spots(build(tickets())),
    young = {
      ...T.monsters.at(-1),
      id: "NEW-1",
      tier: 0,
      reports: 2,
      created: Math.max(...T.monsters.map((b) => b.created)) + 60,
      fighters: [],
    };
  const now = spots(build(tickets({ monsters: [young, ...T.monsters] })));
  assert.ok(now["NEW-1"]);
  delete now["NEW-1"];
  assert.deepEqual(now, was);
});

test("more reports, a taller monster; what grows rages, what nobody reports sleeps, a session at work makes it fight", () => {
  const sizes = [1, 5, 20, 60, 150, 500].map((reports) => C.bulk({ reports }));
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] > sizes[i - 1] * 1.08, `${sizes}`);
  const b = { foes: [], mover: 2, r24: 9, trend: "up" },
    foe = (state) => ({ e: { state } });
  assert.equal(C.poseOf(b), "rage");
  assert.equal(C.poseOf({ ...b, foes: [foe("working")] }), "fight");
  assert.equal(C.poseOf({ ...b, foes: [foe("needs")] }), "rage"); // nobody strikes while it waits for you
  assert.equal(C.poseOf({ foes: [], mover: null, r24: 0, trend: "quiet" }), "sleep");
});

test("only sessions on the map fight, and each knows its ticket", () => {
  const monsters = structuredClone(T.monsters);
  for (const b of monsters) b.fighters = [];
  monsters[0].fighters = [
    { session: ON_MAP[0], why: "it took the ticket" },
    { session: "gone", why: "its branch names it" },
  ];
  const w = build(tickets({ monsters })).wilds;
  assert.deepEqual(
    w.byId[monsters[0].id].foes.map((f) => f.e.id),
    [ON_MAP[0]],
  );
  assert.equal(w.foeOf[ON_MAP[0]].id, monsters[0].id);
});

// ---------------------------------------------------------------- the view
const pending = [],
  timers = [];
const cx = {
  timer: { every() {}, after: (_ms, f) => timers.push(f) },
  sleep: async () => {},
  spawn: (f) => pending.push(f(cx)),
  notify() {},
  new: (K) => new K(),
  focus_handle: () => ({ focus() {} }),
  stop_propagation() {},
};
const idle = async () => {
  do await new Promise((r) => setTimeout(r, 1));
  while (ctl.io);
};
const settle = async () => {
  do await Promise.race([Promise.all(pending.splice(0)).then(idle), idle()]);
  while (pending.length);
};
const glide = () => {
  const real = Date.now;
  let t = real();
  Date.now = () => t;
  try {
    for (let i = 0; timers.length && i < 400; i++, t += 16) for (const f of timers.splice(0)) f(cx);
  } finally {
    Date.now = real;
  }
};
const MAN = {
  version: 1,
  dir: "wilds_v1/",
  sizes: [400, 200, 100, 50],
  span: 1.7,
  foot: 0.83,
  film: { n: 12, left: 0.1, top: 0.2, w: 0.8, h: 0.7, sizes: [400, 200, 100] },
  volcano: { span: 3, foot: 0.8, sizes: [1400, 700, 350] },
};
let bakes;
beforeEach(() => {
  ctl.home = mkdtempSync(join(tmpdir(), "vigil-wilds-"));
  ctl.unreadable.clear();
  ctl.execs.length = 0;
  ctl.shared = {};
  Object.assign(ctl, {
    userHome: "/nonexistent",
    hcs: [],
    hcReply: () => ({ code: 0, stdout: "", stderr: "" }),
    overlays: [],
    runs: [],
    focused: null,
    spaces: [],
    panes: [],
    focusFails: false,
    agents: [],
    terminals: [],
    layout: JSON.parse(readFileSync(new URL("../layouts/vigil.json", import.meta.url), "utf8")),
  });
  timers.length = 0;
  bakes = [];
  ctl.bake = async (args) => {
    if (!/ wilds /.test(args[1])) return { code: 1, stdout: "", stderr: "not here" };
    bakes.push(args[4]);
    mkdirSync(args[4], { recursive: true });
    writeFileSync(join(args[4], "wilds.json"), JSON.stringify(MAN));
    return { code: 0, stdout: "", stderr: "" };
  };
  console.log = () => {};
});
async function open(t = tickets()) {
  ctl.snapshot = JSON.stringify({ ...SNAP, tickets: t });
  const v = new Vigil();
  v.init({ role: "map" }, cx);
  v.size = { width: 1700, height: 1050 };
  await settle();
  return v;
}
const mouse = (v, [x, y], o = {}) => {
  const s = v.k,
    b = v.model.bounds,
    w = v.worldOrigin(),
    p = { x: w.left + (x - b.x0) * s, y: w.top + (y - b.y0) * s };
  return { position: p, local_position: p, click_count: 1, modifiers: {}, ...o };
};
const click = (v, at, o) => {
  v.mouseDown(mouse(v, at, o), cx);
  v.mouseUp(mouse(v, at, o), cx);
};
const zoom = (v, hex, at) => {
  v.k = hex / G.SQ3;
  v.band = null;
  v.setBand();
  v.cam = { x: at.x, y: at.y };
};
const urls = () => ctl.execs.filter((x) => x[0] === "open").map((x) => x[1]);

test("the monsters are rendered once there are tickets, once per start, never without", async () => {
  await open(null);
  assert.equal(bakes.length, 0);
  const v = await open();
  v.refresh(cx);
  await settle();
  assert.equal(bakes.length, 1);
});

test("tickets the map cannot read cost the island, never the map", async () => {
  const v = await open(tickets({ camps: 7 }));
  assert.equal(v.err || null, null);
  assert.equal(v.model.wilds, null);
  assert.equal(v.model.ents.length, build(null).ents.length);
  assert.ok(v.render(cx));
});

test("where the island stands is remembered for the next start", async () => {
  const c = (await open()).model.wilds.c;
  assert.deepEqual(ctl.shared["vigil.cinders"], c);
  ctl.shared["vigil.cinders"] = [c[0] + 9, c[1] + 2];
  assert.deepEqual((await open()).model.wilds.c, [c[0] + 9, c[1] + 2]);
});

test("a click on a monster opens its card, a second one its ticket; esc puts away the card, then the overview", async () => {
  const v = await open(),
    w = v.model.wilds,
    b = w.monsters.find((x) => !x.foes.length && x.tier >= 4);
  v.toggleHorde(cx);
  glide();
  assert.ok(v.horde);
  click(v, [b.x, b.y + 0.1]);
  assert.equal(v.monster, b.id);
  assert.equal(v.sel, null);
  assert.ok(v.cardShown());
  click(v, [b.x, b.y + 0.1], { click_count: 2 });
  await settle();
  assert.deepEqual(urls(), [b.url]);
  v.command("leave", cx);
  assert.deepEqual([v.monster, v.horde], [null, true]);
  v.command("leave", cx);
  assert.equal(v.horde, false);
});

test("two clicks open the ticket though the first one moved the camera; on the volcano they open the overview once", async () => {
  const v = await open(),
    w = v.model.wilds,
    b = w.monsters.find((x) => !x.foes.length && x.tier >= 4);
  zoom(v, 20, b);
  const there = mouse(v, [b.x, b.y + 0.1]);
  v.mouseDown(there, cx);
  v.mouseUp(there, cx);
  glide();
  assert.equal(v.monster, b.id);
  assert.ok(v.band > 0);
  v.mouseDown({ ...there, click_count: 2 }, cx);
  v.mouseUp({ ...there, click_count: 2 }, cx);
  await settle();
  assert.deepEqual(urls(), [b.url]);
  assert.equal(v.inside || null, null);
  zoom(v, 60, w);
  click(v, [w.x, w.y]);
  click(v, [w.x, w.y], { click_count: 2 });
  assert.equal(v.horde, true);
});

test("only what is drawn can be hit: no fighters from afar or on the tactical board, no small monsters from afar", async () => {
  const t = tickets();
  t.monsters.forEach((b, i) =>
    Object.assign(
      b,
      i
        ? { fighters: [], ...(i % 2 ? { tier: 1, mover: null } : {}) }
        : { fighters: [{ session: ON_MAP[0], why: "it took the ticket" }] },
    ),
  );
  const v = await open(t),
    w = v.model.wilds,
    foe = w.monsters.find((x) => x.foes.length),
    small = w.monsters.filter((x) => x.tier === 1);
  const row = (y) =>
    Array.from({ length: 60 }, (_, i) =>
      v.wildAt(...Object.values(mouse(v, [foe.x - 0.5 + i * 0.05, y]).position)),
    ).filter((h) => h?.fighter);
  zoom(v, 60, foe);
  assert.ok(row(foe.y).length);
  zoom(v, 20, foe);
  assert.equal(row(foe.y).length, 0);
  const hits = (b) => v.wildAt(...Object.values(mouse(v, [b.x, b.y]).position));
  for (const b of small) {
    zoom(v, 20, b);
    const h = hits(b);
    assert.ok(!h?.monster || h.monster.id !== b.id, b.id);
  }
  v.tactic = true;
  zoom(v, 60, foe);
  assert.equal(row(foe.y).length, 0);
  for (const b of w.monsters) {
    zoom(v, 60, b);
    assert.equal(hits(b).monster.id, b.id);
  } // there, the hex is the monster
});

test("a press on a monster is forgotten when the pointer leaves the window", async () => {
  const v = await open(),
    b = v.model.wilds.monsters.find((x) => !x.foes.length);
  zoom(v, 60, b);
  const at = mouse(v, [b.x, b.y]);
  v.mouseDown(at, cx);
  v.render(cx).tree.calls.on_hover[0](false, cx);
  v.mouseUp(at, cx);
  assert.equal(v.monster, null);
});

test("beside the open overview the rest of the map knows it is narrower", async () => {
  const v = await open();
  const wide = v.freeArea();
  v.horde = true;
  const a = v.freeArea();
  assert.ok(a.x1 <= v.size.width - HORDE_W && a.x1 < wide.x1);
  v.select(v.model.byId[ON_MAP[0]], cx);
  assert.ok(Card.card(v, v.model, v.model.byId[ON_MAP[0]]).tree.calls.right[0] >= HORDE_W);
});

test("a ticket that continues a standing monster hatches no egg; one from a clock ahead of ours is an egg all the same", () => {
  const b = T.monsters[0],
    fresh = [
      { id: "BUG-9001", title: b.title, url: "u", camp: b.camp, created: NOW - 60, partOf: b.id },
      { id: "BUG-9002", title: "x", url: "u", camp: b.camp, created: NOW + 90, partOf: null },
    ];
  assert.deepEqual(
    build(tickets({ fresh })).wilds.eggs.map((e) => e.id),
    ["BUG-9002"],
  );
  assert.equal(C.eggAge(NOW, NOW + 90), 0);
  assert.equal(C.eggAge(NOW, NOW - 86400), 2);
});

test("a tall monster is hit by its body, over the hex behind it", async () => {
  const v = await open(),
    w = v.model.wilds,
    b = w.monsters.slice().sort((p, q) => q.reports - p.reports)[0];
  v.toggleHorde(cx);
  glide();
  const kh = Math.max(16, Math.min(120, v.k * G.SQ3 * 0.32 + 5)),
    top = b.y + 0.34 - (kh * C.bulk(b)) / v.k + 0.08;
  assert.equal(
    v.wildAt(...Object.values(mouse(v, [b.x + (b.foes.length ? -0.34 : 0), top]).position)).monster.id,
    b.id,
  );
});

test("a drag that starts on a monster moves the map and selects nothing", async () => {
  const v = await open(),
    b = v.model.wilds.monsters[0];
  v.toggleHorde(cx);
  glide();
  const from = mouse(v, [b.x, b.y]),
    to = { ...from, position: { x: from.position.x - 80, y: from.position.y - 30 } },
    was = v.cam.x;
  to.local_position = to.position;
  v.mouseDown(from, cx);
  v.mouseMove(to, cx);
  v.mouseUp(to, cx);
  assert.equal(v.monster, null);
  assert.ok(v.cam.x > was);
});

test("a click on the volcano opens the overview, on a camp its biggest monster", async () => {
  const v = await open(),
    w = v.model.wilds,
    k = w.camps[0];
  click(v, [w.x, w.y]);
  assert.ok(v.horde);
  glide();
  click(v, [k.x, k.y]);
  assert.equal(v.monster, T.monsters.filter((b) => b.camp === k.id).sort((a, b) => b.reports - a.reports)[0].id);
});

test("the overview draws only when its numbers, tab or size change; a click in it is the map's to do", async () => {
  const v = await open(),
    all = (el) => (el?.tree ? [el, ...el.tree.kids.flatMap(all)] : []),
    of = (id) => all(v.overview.render()).find((x) => (x.tree.calls.id || [])[0] === id);
  v.toggleHorde(cx);
  v.render(cx);
  const own = {
    stop_propagation() {},
    notify() {
      assert.fail("its own cx redraws the panel alone");
    },
  };
  of("tab-new").tree.calls.on_click[0]({}, own);
  assert.equal(v.hordeTab, "biggest");
  await settle();
  assert.equal(v.hordeTab, "new");
  v.render(cx);
  v.overview.render();
  v.hoverWild = v.model.wilds.monsters[0].id;
  v.k *= 1.2;
  v.render(cx);
  assert.equal(overviewBehind(), false);
  v.setHordeTab("movers", cx);
  v.render(cx);
  assert.equal(overviewBehind(), true);
});

test("a selected monster that is gone from the next snapshot lets go of the card", async () => {
  const v = await open(),
    b = v.model.wilds.monsters[0];
  v.selectMonster(b.id, cx);
  ctl.snapshot = JSON.stringify({ ...SNAP, tickets: tickets({ monsters: T.monsters.filter((x) => x.id !== b.id) }) });
  v.refresh(cx);
  await settle();
  assert.equal(v.monster, null);
  assert.equal(v.cardShown(), false);
});

test("with a monster selected the arrows go from monster to monster, and a session takes the card back", async () => {
  const v = await open(),
    w = v.model.wilds;
  v.selectMonster(w.monsters[0].id, cx);
  glide();
  const seen = new Set([v.monster]);
  for (const d of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]) {
    v.step(d, cx);
    seen.add(v.monster);
  }
  assert.ok(seen.size > 1);
  assert.equal(v.sel, null);
  v.select(v.model.byId[ON_MAP[0]], cx);
  assert.deepEqual([v.monster, v.sel], [null, ON_MAP[0]]);
});

test("the map draws with the island at every distance, in both views, whatever is selected", async () => {
  const v = await open(),
    w = v.model.wilds;
  for (const tactic of [false, true])
    for (const hex of [20, 50, 110, 200])
      for (const sel of [null, w.monsters[0].id]) {
        v.tactic = tactic;
        v.horde = !!sel;
        v.monster = sel;
        v.hoverWild = w.monsters[1].id;
        v.k = hex / G.SQ3;
        v.band = null;
        v.setBand();
        v.cam = { x: w.x, y: w.y };
        assert.ok(v.render(cx));
      }
});

// ---------------------------------------------------------------- how they move
const showing = (el, out = []) => {
  const c = el.tree.calls;
  if (c.frames) out.push(c.frames[0].map((t) => t.split("\n").length - 1));
  el.tree.kids.forEach((k) => showing(k, out));
  return out;
};
const like = (seed, o = {}) => ({ species: "rock", tier: 3, seed, foes: [], ...o });

test("a monster breathes and rages through its film without skipping a drawing, also where it starts again", async () => {
  const { beast } = await import("../mods/vigil/draw/cinders.js");
  await open();
  for (const pose of ["idle", "rage"])
    for (let seed = 0; seed < 40; seed++) {
      const [drawings] = showing(beast(like(seed), 0, 0, 60, { pose }));
      assert.deepEqual([Math.min(...drawings), Math.max(...drawings)], [0, 11]);
      drawings.forEach((d, i) =>
        assert.ok(Math.abs(d - drawings.at(i - 1)) <= 1, `${pose} ${seed} jumps at beat ${i}`),
      );
    }
  assert.equal(showing(beast(like(1), 0, 0, 60, { pose: "idle", still: true })).length, 0);
});

test("sparks fly only once the blow has landed", async () => {
  const v = await open(),
    w = v.model.wilds,
    b = { ...w.monsters[0], foes: [{ e: v.model.ents.find((e) => e.state === "working") }] };
  const { cinders } = await import("../mods/vigil/draw/cinders.js");
  const only = { ...v.model, wilds: { ...w, monsters: [b], camps: w.camps.slice(0, 1), eggs: [] } };
  const at = (n) => n * 40,
    { things } = cinders(v, only, 40, at, at, () => true, 60);
  const [blow, spark] = things.flatMap((el) => showing(el));
  assert.equal(blow.length, spark.length);
  spark.forEach((s, i) => {
    if (s) assert.ok(blow[i] >= 9, `a spark at drawing ${blow[i]}`);
  });
  assert.deepEqual(spark.filter(Boolean), [...spark.filter(Boolean)].sort());
  assert.equal(new Set(spark).size, 4);
});
