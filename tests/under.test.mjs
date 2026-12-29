// The borders' own view (under.js): it draws when what it shows changes, and in pieces when that is a lot.
//   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
const stub = (n) => new URL(`stubs/${n}.mjs`, import.meta.url).href;
registerHooks({
  resolve: (s, c, next) =>
    /^gpui-(kit|base)$/.test(s)
      ? { url: stub("gpui"), shortCircuit: true }
      : s === "herdr"
        ? { url: stub("herdr"), shortCircuit: true }
        : next(s, c),
});
const M = await import("../mods/vigil/model/model.js"),
  { askUnder, behind, Under } = await import("../mods/vigil/draw/under.js");
const fx = (n) => JSON.parse(readFileSync(new URL("fixtures/" + n, import.meta.url), "utf8")),
  snap = fx("snapshot.json");
const m = M.build(snap, new Map(), snap.generatedAt, {
  world: fx("world.json"),
  signals: fx("signals.json"),
  dismissed: new Set(),
});

let key = 0;
const view = (o = {}) => {
  const v = {
    k: 40,
    prov: null,
    tactic: false,
    x: 0,
    y: 0,
    glideUntil: 0,
    size: { width: 900, height: 600 },
    worldOrigin: () => ({ left: v.x, top: v.y }),
    ...o,
  };
  return v;
};
const ask = (v, k) => {
  askUnder(v, m, k);
  return behind();
};
const draw = () => {
  const u = new Under();
  let draws = 0;
  do {
    u.render();
    draws++;
  } while (behind() && draws < 500);
  return draws;
};

test("a small pan or zoom asks for nothing; another focus, view, zoom step or map does", () => {
  const v = view(),
    k = "map" + ++key;
  assert.equal(ask(v, k), true);
  draw();
  assert.equal(ask(v, k), false);
  v.x -= 3;
  v.k = 41;
  assert.equal(ask(v, k), false);
  for (const change of [{ prov: m.provs[0].id }, { tactic: true }, { k: 80 }]) {
    Object.assign(v, change);
    assert.equal(ask(v, k), true, JSON.stringify(change));
    draw();
    assert.equal(ask(v, k), false);
  }
  assert.equal(ask(v, "map" + ++key), true);
});

test("far away regions are left out until the map comes near, and stay while a glide passes them", () => {
  const v = view(),
    k = "map" + ++key;
  ask(v, k);
  draw();
  v.x = v.y = -1e6;
  v.glideUntil = Date.now() + 1e5;
  assert.equal(ask(v, k), false);
  v.glideUntil = 0;
  assert.equal(ask(v, k), true);
});

test("on a slow machine the borders and the tactical ground come over several draws, all of them", () => {
  const real = Date.now;
  let slow = 0;
  for (const tactic of [false, true]) {
    const v = view({ size: { width: 1e6, height: 1e6 }, tactic }),
      k = "map" + ++key;
    ask(v, k);
    try {
      Date.now = () => real() + (slow += 5);
      const draws = draw();
      assert.ok(draws > 1 && draws < 500, `${draws} draws`);
    } finally {
      Date.now = real;
    }
    assert.equal(ask(v, k), false);
  }
});

// The layer as Herdr runs it: its own cx.notify() draws it again a moment later.
function mount(slow) {
  const u = new Under(),
    secs = [],
    host = { draws: 0, lost: false };
  const cx = {
    spawn: (f) => {
      f(cx);
    },
    sleep: () => (host.lost ? new Promise(() => {}) : Promise.resolve()),
    timer: { every: (_ms, f) => secs.push(() => f(cx)) },
    notify: (view) => {
      assert.equal(view, undefined, "Herdr refuses to redraw another view");
      setImmediate(() => {
        host.draws++;
        slow(() => u.render());
      });
    },
  };
  u.init(undefined, cx);
  return Object.assign(host, {
    second: () => secs.forEach((f) => f()),
    soon: async () => {
      for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
    },
  });
}
const slowly = (f) => {
  const real = Date.now;
  let t = 0;
  Date.now = () => real() + (t += 5);
  try {
    f();
  } finally {
    Date.now = real;
  }
};

test("the layer draws itself again whenever the map asks, until all of it stands", async () => {
  const h = mount(slowly),
    v = view({ size: { width: 1e6, height: 1e6 } }),
    k = "map" + ++key;
  assert.equal(ask(v, k), true);
  await h.soon();
  assert.ok(h.draws > 1, `${h.draws} draws`);
  assert.equal(behind(), false);
  const was = h.draws;
  assert.equal(ask({ ...v, tactic: true }, k), true);
  await h.soon();
  assert.equal(behind(), false);
  assert.ok(h.draws > was);
});

test("a call Herdr never answers leaves the layer behind for a second, not for good", async () => {
  const h = mount((f) => f()),
    v = view(),
    k = "map" + ++key;
  h.lost = true;
  assert.equal(ask(v, k), true);
  await h.soon();
  assert.equal(h.draws, 0);
  h.second();
  await h.soon();
  assert.equal(behind(), false);
  const was = h.draws;
  h.second();
  await h.soon();
  assert.equal(h.draws, was); // nothing asked, nothing drawn
});
