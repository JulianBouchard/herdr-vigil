// The Cinders' panels (horde.js, gpui stubbed): atlas's numbers as they are, each tab's tickets in order,
// clicks reaching the view, the empty and stale states, a low window.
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
const H = await import("../mods/vigil/draw/horde.js");
const Monster = await import("../mods/vigil/draw/monster.js");
const { div } = await import("./stubs/gpui.mjs");
const T = JSON.parse(readFileSync(new URL("./fixtures/tickets.json", import.meta.url), "utf8"));

const kids = (el) => (el?.tree ? el.tree.kids : []);
const walk = (el, out = []) => {
  if (el?.tree) {
    out.push(el);
    kids(el).forEach((k) => walk(k, out));
  }
  return out;
};
const idOf = (el) => (el.tree.calls.id || [])[0];
const find = (el, id) => walk(el).find((x) => idOf(x) === id);
const ids = (el, prefix) =>
  walk(el)
    .map(idOf)
    .filter((id) => id?.startsWith(prefix))
    .map((id) => id.slice(prefix.length));
const words = (el) =>
  kids(el)
    .map((k) => (k?.tree ? words(k) : k == null ? "" : String(k)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
const click = (el) => {
  let stopped = false;
  el.tree.calls.on_click[0](
    {},
    {
      stop_propagation: () => {
        stopped = true;
      },
    },
  );
  return stopped;
};

const view = (o = {}) => {
  const said = [];
  return {
    said,
    size: { width: 1400, height: 860 },
    railW: () => 300,
    monster: null,
    hordeTab: "biggest",
    horde: true,
    model: { now: T.at + 60 },
    selectMonster: (id) => said.push(["select", id]),
    openUrl: (url) => said.push(["url", url]),
    closeHorde: () => said.push(["close"]),
    setHordeTab: (tab) => said.push(["tab", tab]),
    goFighter: (id) => said.push(["fighter", id]),
    ...o,
  };
};
const face = (m, size) =>
  div()
    .id("face-" + m.id)
    .size(size);
const panel = (o, t = T) => H.hordePanel(view(o), t, face);
const monster = (id) => T.monsters.find((m) => m.id === id);

test("the numbers are atlas's, not counted from the lists", () => {
  const t = structuredClone(T);
  Object.assign(t.totals, { open: 9001, opened24: 77, closed24: 33, reports24: 300, reportsPrev24: 200 });
  const figures = words(find(panel({}, t), "horde-figures"));
  for (const n of ["9,001", "+77", "−33", "300", "▲50%", "5,342 reports", "7-day: +21.4 / −4", "7-day: 184 a day"])
    assert.ok(figures.includes(n), n);
  const camp = words(find(panel({}, t), "camp-data"));
  assert.equal(camp, "Data 227 +4 90");
});

test("each tab lists its tickets in order, and only the open tab is built", () => {
  assert.deepEqual(ids(panel({ hordeTab: "biggest" }), "hm-"), T.biggest);
  assert.deepEqual(ids(panel({ hordeTab: "movers" }), "hm-"), T.movers);
  assert.deepEqual(
    ids(panel({ hordeTab: "todo" }), "todo-"),
    T.todo.map((x) => x.id),
  );
  const fresh = panel({ hordeTab: "new" });
  assert.deepEqual(ids(fresh, "hm-"), []);
  assert.deepEqual(
    ids(fresh, "fresh-"),
    T.fresh.map((x) => x.id),
  );
  assert.deepEqual(
    ids(fresh, "slain-"),
    T.slain.map((x) => x.id),
  );
  assert.deepEqual(ids(panel(), "fresh-"), []);
});

test("what all open tickets wait for is atlas's count, without the kinds there are none of", () => {
  const t = structuredClone(T);
  t.totals.next = { merge: 1200, decision: 0, fix: 3, working: 0, held: 40, assigned: 0, unowned: 7 };
  const waits = find(panel({}, t), "horde-waits");
  assert.deepEqual(ids(waits, "wait-"), ["merge", "fix", "held", "unowned"]);
  assert.equal(words(waits), "1,200 to merge 3 PR stuck 40 on hold in Linear 7 no owner");
});

test("a row says what is next for its ticket", () => {
  const m = monster(T.biggest[0]);
  assert.ok(words(find(panel(), "hm-" + m.id)).includes(m.next.text));
});

test("every id is its own", () => {
  for (const hordeTab of ["biggest", "movers", "todo", "new"]) {
    const all = ids(panel({ hordeTab }), "");
    assert.equal(new Set(all).size, all.length, hordeTab);
  }
});

test("clicks reach the view: close, tab, camp, row, and the arrow opens Linear without selecting", () => {
  const v = view(),
    p = H.hordePanel(v, T, face);
  click(find(p, "horde-close"));
  click(find(p, "tab-movers"));
  click(find(p, "camp-messages"));
  click(find(p, "hm-BUG-491"));
  assert.equal(click(find(p, "out-BUG-491")), true);
  assert.deepEqual(v.said, [
    ["close"],
    ["tab", "movers"],
    ["select", "BUG-77"],
    ["select", "BUG-491"],
    ["url", monster("BUG-491").url],
  ]);
});

test("new and closed: a ticket that is a monster is selected, another opens in Linear", () => {
  const v = view({ hordeTab: "new" }),
    p = H.hordePanel(v, T, face);
  click(find(p, "fresh-BUG-1001"));
  click(find(p, "slain-BUG-704"));
  assert.deepEqual(v.said, [
    ["select", "BUG-1001"],
    ["url", T.slain[0].url],
  ]);
});

test("to do: a ticket on the island is selected, another opens in Linear", () => {
  const off = { ...T.todo[0], id: "BUG-9003", url: "https://linear.app/x/issue/BUG-9003" };
  const v = view({ hordeTab: "todo" }),
    p = H.hordePanel(v, { ...T, todo: [T.todo[0], off] }, face);
  click(find(p, "todo-" + T.todo[0].id));
  click(find(p, "todo-BUG-9003"));
  assert.deepEqual(v.said, [
    ["select", T.todo[0].id],
    ["url", off.url],
  ]);
});

test("stale numbers say how old they are and why; fresh ones say nothing", () => {
  assert.equal(find(panel(), "horde-stale"), undefined);
  const p = panel({ model: { now: T.at + 7200 } }, { ...T, stale: true, why: "Linear did not answer" });
  assert.match(words(find(p, "horde-stale")), /^as of \d\d:\d\d, 2h ago · Linear did not answer$/);
});

test("nothing to show: nobody on a ticket says how to start, and no numbers yet still closes", () => {
  const p = panel({ hordeTab: "todo" }, { ...T, todo: [] });
  assert.ok(words(p).includes("atlas tickets take BUG-12"));
  assert.deepEqual(ids(p, "todo-"), []);
  const v = view(),
    none = H.hordePanel(v, null, face);
  assert.ok(words(none).includes("No ticket numbers yet."));
  click(find(none, "horde-close"));
  assert.deepEqual(v.said, [["close"]]);
});

test("a low window scrolls everything under the header", () => {
  const p = panel({ size: { width: 1100, height: 700 } });
  const list = find(p, "horde-list");
  assert.ok(list.tree.calls.overflow_y_scroll && list.tree.calls.flex_1 && list.tree.calls.min_h);
  for (const id of ["horde-figures", "horde-chart", "horde-camps", "horde-tabs", "hm-BUG-12"])
    assert.ok(find(list, id), id);
  assert.equal(find(list, "horde-close"), undefined);
});

test("the trend: more, fewer or as many as the day before, new, quiet", () => {
  const mark = (o) => {
    const t = H.trendMark({ trend: "flat", r24: 0, prev24: 0, ...o });
    return [t.text, t.arrow];
  };
  assert.deepEqual(mark({ r24: 12, prev24: 4 }), ["+12", "▲"]);
  assert.deepEqual(mark({ r24: 2, prev24: 4 }), ["+2", "▼"]);
  assert.deepEqual(mark({ r24: 4, prev24: 4 }), ["+4", ""]);
  assert.deepEqual(mark({ trend: "new", r24: 3 }), ["new", ""]);
  assert.deepEqual(mark({ prev24: 6 }), ["quiet", ""]);
});

test("report and age words", () => {
  assert.deepEqual([0, 1, 5342].map(H.reportsText), ["no reports", "1 report", "5,342 reports"]);
  assert.deepEqual([120, 3600, 5 * 3600, 86400, 34 * 86400].map(H.ageWords), [
    "under an hour old",
    "1 hour old",
    "5 hours old",
    "1 day old",
    "34 days old",
  ]);
});

const fighters = [
  { id: "s2", nick: "Lamplighter", state: "waiting 5m", why: "atlas tickets take", element: div().id("fig-s2") },
];
test("the monster's card: its own numbers, its fighter, Linear and its PR", () => {
  const v = view(),
    m = monster("BUG-491"),
    card = Monster.monsterCard(v, T, m, face, fighters);
  const figures = words(find(card, "mc-figures"));
  for (const n of ["388", "#2", "+21", "was +9", "8.4", "7"]) assert.ok(figures.includes(n), n);
  assert.ok(words(card).includes("BUG-491 · Data · In Review · 33 days old"));
  assert.ok(words(find(card, "mc-next")).includes(m.next.text));
  click(find(card, "mc-f-s2"));
  click(find(card, "mc-open"));
  click(find(card, "mc-pr"));
  assert.deepEqual(v.said, [
    ["fighter", "s2"],
    ["url", m.url],
    ["url", m.pr.url],
  ]);
  assert.equal(find(Monster.monsterCard(v, T, monster("BUG-77"), face, []), "mc-pr"), undefined);
  const plain = words(Monster.monsterCard(v, T, { ...m, blocked: 0, share: 0 }, face, [])); // a zero says nothing
  assert.ok(!plain.includes("blocked") && !plain.includes("of all"));
  const held = (kind) =>
    words(
      Monster.monsterCard(
        v,
        T,
        { ...m, hold: "carrier", next: { kind, text: kind === "held" ? "on hold: carrier" : "x" } },
        face,
        [],
      ),
    );
  for (const kind of ["held", "working"]) assert.equal(held(kind).split("on hold: carrier").length, 2, kind); // said once
});

test("the card keeps clear of the overview when it is open", () => {
  const right = (o) => Monster.monsterCard(view(o), T, monster("BUG-12"), face, []).tree.calls.right[0];
  assert.ok(right({ horde: true }) >= H.HORDE_W + 12);
  assert.ok(right({ horde: false }) < H.HORDE_W);
});
