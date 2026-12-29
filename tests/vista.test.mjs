// The landscape's scene (scene.js) and the units' banners (units.js), gpui stubbed.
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
const Land = await import("../mods/vigil/model/land.js");
const M = await import("../mods/vigil/model/model.js");
const S = await import("../mods/vigil/model/scene.js");
const G = await import("../mods/vigil/model/geo.js");
const U = await import("../mods/vigil/draw/units.js");
const V = await import("../mods/vigil/draw/vista.js");
const { NOW } = await import("./shape.mjs");
const SNAP = JSON.parse(readFileSync(new URL("./fixtures/snapshot.json", import.meta.url), "utf8"));
const at = (e) => G.key(e.cell.q, e.cell.r);

test("a session that leaves changes nothing in the land: its hex stays a clearing", () => {
  const m = M.build(SNAP, new Map(), NOW),
    gone = m.ents[0],
    cleared = new Set(m.ents.map(at));
  const before = S.sceneOf(m, cleared);
  const left = M.build({ ...SNAP, sessions: SNAP.sessions.filter((s) => s.id !== gone.id) }, new Map(), NOW);
  assert.ok(!left.byId[gone.id]);
  assert.deepEqual(S.sceneOf(left, cleared).cells, before.cells);
  const c = (scene) => scene.cells.find((x) => x.q === gone.cell.q && x.r === gone.cell.r);
  assert.equal(c(S.sceneOf(left)).clear, undefined); // without the memory of it, it would have been wild again
  assert.equal(c(before).clear, true);
});

test("other players' islands get a nature the baker knows, the same one every time", () => {
  const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));
  const m = M.build(SNAP, new Map(), NOW, {
    world: fx("world.json"),
    signals: fx("signals.json"),
    dismissed: new Set(),
  });
  assert.ok(m.provs.some((p) => p.remote));
  const { cells } = S.sceneOf(m);
  for (const c of cells) assert.ok(c.biome in Land.BIOME, c.biome);
  assert.deepEqual(S.sceneOf(m).cells, cells);
});

test("a settlement grows with merged PRs, a camp first", () => {
  const level = (n) => S.townOf({ s: { mergedPrs: n } });
  assert.deepEqual([0, 1, 3, 8, 16, 30, 400].map(level), [0, 1, 2, 3, 4, 5, 5]);
  assert.equal(S.townOf({ s: {} }), 0);
});

test("a click finds the hex under it on the leaning ground, to the edge of every hex", () => {
  for (const [q, r] of G.disc(3))
    for (const [x, y] of G.hexPoints(...G.px(q, r), 0.97))
      assert.deepEqual(
        G.pxToHex(x, y).map((n) => n + 0),
        [q, r],
      );
});

test("a name breaks between words, two lines at most, and is cut only past them", () => {
  const [first, second] = U.nameLines("Paint interview tracker", 12);
  assert.equal(first, "Paint");
  assert.match(second, /^interview/);
  assert.deepEqual(U.nameLines("Memory notes", 14), ["Memory notes"]);
  for (const l of U.nameLines("one-very-long-single-word", 9)) assert.ok(l.length <= 9);
  assert.equal(U.nameLines("a b c d e f g h i j k l", 5).length, 2);
  assert.deepEqual(U.nameLines("Data-work-history", 11), ["Data-work-", "history"]);
  assert.deepEqual(U.nameLines("Data-work - all", 20), ["Data-work - all"]);
});

test("a name takes one row while someone stands right below it", () => {
  assert.equal(U.nameLines("Merging system", 9, 1).length, 1);
  const on = (q, r) => {
      const [x, y] = G.px(q, r);
      return { x, y };
    },
    e = on(2, 2),
    below = G.disc(2).filter(([q, r]) => U.someoneBelow(e, [e, on(2 + q, 2 + r)]));
  assert.deepEqual(below.map(([q, r]) => `${q},${r}`).sort(), ["-1,1", "0,1"]);
});

test("what a caller wants is cut between words, and a path is its last part", () => {
  assert.equal(U.plain("The page is at ~/notes/drafts/desk.html, committed"), "The page is at desk.html, committed");
  assert.equal(U.plain("Which of the two should I ke…"), "Which of the two should I…");
  assert.equal(U.plain("The page is at desk.html, committe…"), "The page is at desk.html…");
  assert.equal(U.words("Which of the two should I keep", 20), "Which of the two…");
  assert.equal(U.words("short", 20), "short");
  for (const n of [8, 14, 30]) assert.ok(U.words("onewordthatneverends and then some more of it", n).length <= n);
});

test("the banner tells a call, a seen call, work and sleep apart by shape as well as colour", () => {
  const looks = [
    { state: "needs", reason: "asks" },
    { state: "needs", reason: "asks", hush: true },
    { state: "merge" },
    { state: "working" },
    { state: "idle" },
    { state: "dormant" },
  ].map(U.lookOf);
  assert.equal(new Set(looks.map((l) => l.sign || l.icon)).size, looks.length);
  assert.equal(U.lookOf({ state: "needs", reason: "asks", remote: true }).kind, "rest"); // amber is your own
});

test("the picture's size follows the zoom: never far below the screen's pixels while a finer one exists", () => {
  const man = { ppu: 192, levels: 4 };
  let last = 4;
  for (const s of [5, 9, 15, 25, 40, 60, 90, 150]) {
    const l = V.levelFor(man, s);
    assert.ok(l <= last, "zooming in never picks a coarser one");
    assert.ok(l === 0 || man.ppu / 2 ** l >= s * 2 * 0.8);
    last = l;
  }
  assert.equal(last, 0);
});
