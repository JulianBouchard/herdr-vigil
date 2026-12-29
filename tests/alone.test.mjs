// The map without atlas (alone.js): the snapshot from Herdr's own data, the arrangement in map.json, and the
// view starting on it. herdr and gpui are stubbed (./stubs).   node --test "tests/*.test.mjs"
import { registerHooks } from "node:module";
import { test, beforeEach } from "node:test";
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
const { Alone, apply, empty, follow, snapshot } = await import("../mods/vigil/map/alone.js");
const M = await import("../mods/vigil/model/model.js");
const Replies = await import("../mods/vigil/model/replies.js");
const Vigil = (await import("../mods/vigil/main.js")).default;
const { help, helpPages } = await import("../mods/vigil/draw/help.js");

const NOW = 1_800_000_000,
  ms = (ago) => (NOW - ago) * 1000;
const CLAUDE = { key: "claude", name: "Claude Code", agent: true, shell: false },
  CODEX = { key: "codex", name: "Codex", agent: true, shell: false };
const ZSH = { key: "shell", name: "zsh", agent: false, shell: true },
  NVIM = { key: "nvim", name: "Neovim", agent: false, shell: false };
const space = (id, name, tabs, x = {}) => ({
  id,
  name,
  named: true,
  machine: null,
  folder: "/w/" + name,
  tabs: tabs.map((t) => ({ id: t, name: t, named: false, panes: 1, active: false })),
  ...x,
});
const pane = (terminal, tab, program, x = {}) => ({
  pane: "p-" + terminal,
  terminal,
  tab,
  program,
  title: "",
  name: null,
  cwd: "/w/shop",
  branch: "main",
  app: null,
  ...x,
});
const agent = (address, status, ago, app = "claude-code") => ({
  address,
  status,
  since: ago == null ? null : ms(ago),
  app,
});
// Two spaces and the map's own Shell: four agents, a shell, an editor, a split's second pane, an agent's helper.
const herd = () => ({
  spaces: [space("s1", "shop", ["a", "b", "c", "d"]), space("s2", "notes", ["e", "f"]), space("s3", "Shell", ["g"])],
  panes: [
    pane("t1", "a", CLAUDE, { title: "✳ Fix the checkout total", app: "claude-code" }),
    pane("t2", "a", ZSH),
    pane("t3", "b", CLAUDE, { title: "Claude Code", app: "claude-code", cwd: "/w/api" }),
    pane("t4", "c", CODEX, { app: "codex", name: "reviewer" }),
    pane("t5", "d", CLAUDE, { title: "⠐ Speed up search", app: "claude-code" }),
    pane("t6", "e", ZSH, { cwd: "/w/notes" }),
    pane("t7", "f", NVIM, { cwd: "/w/notes/todo" }),
    pane("t8", "g", ZSH),
    pane("t9", "f", ZSH),
    pane("t10", "f", ZSH),
  ],
  agents: [
    agent("t1", "working", 60),
    agent("t3", "blocked", 120),
    agent("t4", "done", 7200, "codex"),
    agent("t5", "idle", 600),
  ],
  terminals: [{ address: "t1" }, { address: "t5", parent: "t1" }, { address: "t9", parent: "t5" }],
});
const read = (m, d = herd(), now = NOW) => snapshot(follow(m, d.spaces), d, now);
const by = (snap) => Object.fromEntries(snap.sessions.map((s) => [s.id, s]));

test("every Herdr space is a region, every agent and lone terminal a character in it", () => {
  const snap = read(empty()),
    s = by(snap);
  assert.deepEqual(
    snap.regions.map((r) => r.name),
    ["shop", "notes", "The Fallows"],
  ); // nobody is without land: no Landing
  assert.deepEqual(Object.keys(s), ["t1", "t3", "t4", "t5", "t6", "t7"]); // not a split's other shell, a helper, or the Shell space's
  assert.deepEqual(
    snap.sessions.map((x) => x.kind),
    ["claude", "claude", "codex", "claude", "shell", "shell"],
  );
  assert.deepEqual(
    snap.sessions.map((x) => x.title),
    ["Fix the checkout total", "api", "reviewer", "Speed up search", "notes", "todo"],
  );
  assert.deepEqual([s.t1.map.region, s.t6.map.region, s.t7.doing], ["space-s1", "space-s2", "Neovim"]);
  assert.deepEqual(snap.edges.spawned, [["t1", "t5"]]);
});

test("a question comes before a finished turn; working, looked at and never-started agents call nobody", () => {
  const d = herd(),
    s = by(read(empty(), d));
  assert.deepEqual(
    [s.t3.needs.reason, s.t3.needs.rank, s.t4.needs.reason, s.t4.needs.rank],
    ["asks", 1, "finished", 3],
  );
  assert.deepEqual([s.t5.needs.rank, s.t4.needs.band], [2, "today"]); // within the hour before earlier today
  assert.deepEqual([s.t1.needs, s.t1.turn, s.t5.needs.seen], [null, "working", true]);
  d.agents[1] = agent("t3", "idle", null);
  assert.equal(by(read(empty(), d)).t3.needs, null);
});

test("seen, asleep, parked and muted hold until the next news, and no longer", () => {
  const m = empty(),
    d = herd();
  read(m, d);
  apply(m, ["seen", "t4"], null, NOW);
  assert.equal(by(read(m, d)).t4.needs.queued, true); // hollow for three hours
  assert.equal(by(read(m, d, NOW + 4 * 3600)).t4.needs.queued, false);
  apply(m, ["sleep", "t3"], null, NOW);
  assert.deepEqual([by(read(m, d)).t3.needs.slept, by(read(m, d)).t3.needs.queued], [true, false]);
  d.agents[1] = agent("t3", "blocked", -60);
  assert.equal(by(read(m, d, NOW + 90)).t3.needs.slept, false);
  apply(m, ["region", "mute", "space-s1"], null, NOW);
  assert.deepEqual([by(read(m, d)).t4.needs.muted, by(read(m, d)).t4.needs.queued], [true, false]);
  apply(m, ["park", "t4"], null, NOW);
  assert.deepEqual(
    [by(read(m, d)).t4.map.region, by(read(m, d)).t4.map.home, by(read(m, d)).t4.needs],
    ["fallows", "space-s1", null],
  );
});

test("the Fallows gives a character its own hex back", () => {
  const m = empty(),
    put = (x) => apply(m, ["place", "--batch"], JSON.stringify([{ session: "t1", ...x }]), NOW),
    at = () => {
      const { region, x, y } = by(read(m)).t1.map;
      return [region, x, y];
    };
  read(m);
  put({ x: 1, y: -1 });
  put({ region: "fallows", x: 0, y: 1 });
  assert.deepEqual(at(), ["fallows", 0, 1]);
  apply(m, ["unpark", "t1"], null, NOW);
  assert.deepEqual(at(), ["space-s1", 1, -1]);
  put({ region: "space-s2", x: 0, y: 2 });
  assert.deepEqual(at(), ["space-s2", 0, 2]);
  assert.throws(() => put({ region: "nowhere", x: 0, y: 0 }), /no region nowhere/);
});

test("a closed space takes its region along; one you made or named stays, and one you removed stays away", () => {
  const m = empty(),
    d = herd(),
    ids = () => read(m, d).regions.map((r) => r.id);
  read(m, d);
  apply(m, ["region", "add", "Side projects"], null, NOW);
  assert.deepEqual(ids(), ["space-s1", "space-s2", "side-projects", "fallows"]);
  apply(m, ["region", "rename", "space-s2", "My", "notes"], null, NOW);
  d.spaces = d.spaces.filter((s) => s.id === "s3");
  assert.deepEqual(ids(), ["space-s2", "side-projects", "fallows"]);
  d.spaces = [];
  assert.deepEqual(ids(), ["space-s2", "side-projects", "fallows"]); // Herdr has nothing to say yet: nothing is dropped
  d.spaces = herd().spaces;
  assert.ok(ids().includes("space-s1"));
  apply(m, ["region", "rm", "space-s1"], null, NOW);
  assert.equal(ids().includes("space-s1"), false);
  assert.equal(by(read(m, d)).t1.map.region, "landing");
  assert.ok(ids().includes("landing"));
});

test("a map that began empty: the Landing never lies under the first region", () => {
  const m = empty(),
    nobody = { spaces: [], panes: [], agents: [], terminals: [] };
  const draw = (d) => {
    // as the map does: what it lays out is pinned at once
    const drawn = M.build(read(m, d), new Map(), NOW);
    if (drawn.pins.length) apply(m, ["region", "move", "--batch"], JSON.stringify(drawn.pins), NOW);
    return drawn;
  };
  draw(nobody);
  draw(herd()); // the first spaces: the Landing goes
  apply(m, ["region", "rm", "space-s2"]); // whoever is there now stands on the Landing again
  assert.ok(draw(herd()).provOf.landing);
  assert.deepEqual(draw(herd()).overlaps, []);
});

test("numbers trade places, a colour is always another one, and what cannot be is refused", () => {
  const m = empty(),
    region = (id) => m.regions.find((r) => r.id === id);
  read(m);
  apply(m, ["region", "number", "space-s1", "1"]);
  apply(m, ["region", "number", "space-s2", "2"]);
  apply(m, ["region", "number", "space-s2", "1"]);
  assert.deepEqual([region("space-s1").number, region("space-s2").number], [2, 1]);
  for (let i = 0; i < 60; i++) {
    const was = region("space-s1").tint;
    apply(m, ["region", "color", "space-s1"]);
    assert.notEqual(region("space-s1").tint, was);
    assert.ok(region("space-s1").tint < 12);
  }
  assert.throws(() => apply(m, ["region", "size", "space-s1", "9"]), /size must be 1-5/);
  assert.throws(() => apply(m, ["region", "rm", "landing"]), /can't be removed/);
  assert.throws(() => apply(m, ["tickets", "take"]), /needs atlas/);
});

// ------------------------------------------------------------------ the view on it
const pending = [],
  timers = [];
const cx = {
  timer: { every() {}, after: (_ms, f) => timers.push(f) },
  sleep: async () => {},
  spawn: (f) => pending.push(f(cx)),
  notify() {},
  new: (C) => new C(),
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
const kept = () => JSON.parse(readFileSync(join(ctl.home, "data/vigil/map.json"), "utf8"));
beforeEach(() => {
  const d = herd(),
    status = JSON.stringify({ holder: { instance: "run-1" } });
  Object.assign(ctl, {
    home: mkdtempSync(join(tmpdir(), "vigil-alone-")),
    userHome: "/nonexistent",
    noAtlas: "program not found",
    shared: {},
    execs: [],
    hcs: [],
    runs: [],
    overlays: [],
    focused: null,
    machines: null,
    hcReply: (args) => ({ code: 0, stdout: args[0] === "server" ? status : "", stderr: "" }),
    known: [
      { installed: false, run: ["pi"] },
      { installed: true, run: ["claude", "--x"] },
    ],
    ...d,
    layout: JSON.parse(readFileSync(new URL("../layouts/vigil.json", import.meta.url), "utf8")),
  });
  timers.length = 0;
  pending.length = 0;
});
async function open() {
  const v = new Vigil();
  v.init({}, cx);
  await settle();
  return v;
}

test("without atlas the map opens on Herdr's own data and keeps where everything stands", async () => {
  const v = await open();
  assert.equal(v.err, null);
  assert.deepEqual(v.model.ents.map((e) => e.id).sort(), ["t1", "t3", "t4", "t5", "t6", "t7"]);
  assert.deepEqual(
    kept()
      .regions.filter((r) => !r.at)
      .map((r) => r.id),
    ["landing"],
  ); // every region that shows is pinned
  assert.ok(["t1", "t6"].every((id) => Number.isInteger(kept().chars[id].x)));
  const at = (x) => x.model.ents.map((e) => [e.id, e.cell.q, e.cell.r]).sort();
  assert.deepEqual(at(await open()), at(v)); // the next start: the same map
});

test("another program called atlas is never run", async () => {
  Object.assign(ctl, { noAtlas: null, noAtlasFolder: true, execs: [] });
  const v = await open();
  ctl.noAtlasFolder = false;
  assert.ok(v.alone);
  assert.deepEqual(
    ctl.execs.filter(([cmd]) => cmd.endsWith("atlas")),
    [],
  );
});

test("a laptop too busy to start atlas waits for it, never a second map", async () => {
  ctl.noAtlas = "Resource temporarily unavailable (os error 35)";
  const v = await open();
  assert.deepEqual([v.alone, v.model], [null, null]);
  assert.match(v.err, /temporarily/);
});

test("after a crash or a reboot everyone is back where they stood; a place whose terminal is gone is free", async () => {
  await open();
  const before = kept().chars;
  ctl.hcReply = () => ({ code: 0, stdout: JSON.stringify({ holder: { instance: "run-2" } }), stderr: "" });
  ctl.panes = ctl.panes.filter((p) => p.terminal !== "t3");
  const { m } = await new Alone().load();
  const { t3, ...rest } = before;
  assert.ok(t3);
  assert.deepEqual([m.run, m.chars], ["run-2", rest]);
});

test("a core that does not answer at first is asked again", async () => {
  const a = new Alone(),
    reply = ctl.hcReply;
  ctl.hcReply = () => ({ code: 1, stdout: "", stderr: "busy" });
  assert.equal((await a.load()).m.run, null);
  ctl.hcReply = reply;
  assert.equal((await a.load()).m.run, "run-1");
});

test("a map.json with parts missing gets them back", async () => {
  mkdirSync(join(ctl.home, "data/vigil"), { recursive: true });
  writeFileSync(join(ctl.home, "data/vigil/map.json"), JSON.stringify({ regions: [{ id: "mine", name: "Mine" }] }));
  const v = await open();
  assert.equal(v.err, null);
  assert.ok(v.model.provOf.mine && v.model.provOf.fallows);
});

test("however many terminals there are, everyone who fits on some land is on the map", async () => {
  const crowd = (n) => {
    ctl.spaces = [
      space(
        "s1",
        "shop",
        Array.from({ length: n }, (_, i) => "tab" + i),
      ),
    ];
    ctl.panes = ctl.spaces[0].tabs.map((t, i) => pane("t" + (i + 1), t.id, ZSH));
    ctl.agents = [];
    ctl.terminals = ctl.panes.map((p) => ({ address: p.terminal }));
  };
  crowd(3);
  const v = await open();
  for (const n of [14, 19, 40, 90, 150]) {
    crowd(n);
    v.refresh(cx);
    await settle();
    await settle();
    assert.deepEqual([v.model.ents.length, v.model.homeless, v.model.overlaps.length], [n, 0, 0], String(n));
  }
  crowd(260);
  v.refresh(cx);
  await settle();
  assert.ok(v.model.homeless > 0);
  assert.match(v.flash.text, new RegExp(`The map is full: ${v.model.homeless} of your terminals are not on it`));
  const out = v.model.byId.t260;
  assert.equal(out.cell, undefined);
  v.enter(out, cx);
  assert.equal(v.inside, null);
});

test("a region may have any name but its neighbour's and the map's own terminal window's", () => {
  const m = empty(),
    add = (name) => apply(m, ["region", "add", name]);
  assert.deepEqual(["日本", "🚀", "Side projects", "Side Projects!"].map(add), [
    "region",
    "region-2",
    "side-projects",
    "side-projects-2",
  ]);
  assert.throws(() => add("🚀"), /exists/);
  assert.throws(() => add("Shell"), /pick another/);
  assert.throws(() => apply(m, ["region", "rename", "region", "Shell"]), /pick another/);
});

test("a map.json that cannot be read is said, not started over", async () => {
  await open();
  writeFileSync(join(ctl.home, "data/vigil/map.json"), "{ broken");
  const r = await new Alone().call(["seen", "t1"]);
  assert.match(r.stderr, /map\.json can't be read/);
  assert.equal(readFileSync(join(ctl.home, "data/vigil/map.json"), "utf8"), "{ broken");
});

test("a new session is the agent you start most, in the region's space, on the hex you pointed at", async () => {
  const v = await open(),
    did = [];
  ctl.herdrDo = (what, args) => {
    did.push([what, args]);
    return {
      stdout: JSON.stringify(what === "tab.close" ? null : { space: args.space || "s9", tab: "x1", terminal: "t20" }),
    };
  };
  const r = JSON.parse(
    (await v.alone.call(["new", "--region", "space-s1", "--x", "1", "--y", "0", "--no-focus"])).stdout,
  );
  assert.deepEqual(
    [r.id, did],
    ["t20", [["tab.new", { space: "s1", folder: "/w/shop", argv: ["claude", "--x"], focus: false }]]],
  );
  assert.deepEqual(kept().chars.t20, { x: 1, y: 0 });
  did.length = 0;
  await v.alone.call(["region", "add", "Side"]);
  await v.alone.call(["new", "--region", "side", "--shell", "--folder", "/w/side"]); // no space yet: made, without the shell it opens with
  assert.deepEqual(did, [
    ["space.new", { name: "Side", folder: "/w/side", focus: false }],
    ["tab.new", { space: "s9", folder: "/w/side", focus: false }],
    ["tab.close", { id: "x1", confirmed: true }],
  ]);
  ctl.known = [{ installed: false, run: ["pi"] }];
  assert.match((await v.alone.call(["new", "--region", "side"])).stderr, /no coding agent is installed/);
  ctl.known = [
    { key: "claude", installed: true, run: ["claude"] },
    { key: "codex", installed: true, run: ["codex"] },
  ];
  did.length = 0;
  await v.alone.call(["new", "--region", "space-s1", "--codex"]);
  assert.deepEqual(did[0][1].argv, ["codex"]);
  assert.match((await v.alone.call(["new", "--region", "space-s1", "--pi"])).stderr, /pi is not installed/);
});

test("a quick reply is typed into the agent, never into its question", async () => {
  const v = await open();
  ctl.hcs.length = 0;
  assert.equal((await v.alone.call(["send", "--busy", "t1", "go"])).code, 0);
  assert.deepEqual(ctl.hcs, [["send", "--", "t1", "go"]]);
  assert.match((await v.alone.call(["send", "--busy", "t3", "go"])).stderr, /waits on a question/);
  assert.equal(ctl.hcs.length, 1);
  assert.deepEqual(
    Replies.replies(v.alone).filter((a) => ["done", "openpr"].includes(a.id)),
    [],
  );
});

const wordsOf = (el) => {
  if (el?.tree) return el.tree.kids.map(wordsOf).join(" ");
  assert.equal(typeof el, "string");
  return el;
};
const press = (v, k, o = {}) =>
  v.onKey({ keystroke: k, key: k, key_char: k.length === 1 ? k : "", modifiers: {}, ...o }, cx);
test("? opens the help on its keys, the arrows turn its pages, any other key closes it", async () => {
  const v = await open(),
    sel = v.sel;
  press(v, "shift-/", { key: "/", key_char: "?" });
  assert.deepEqual([v.showHelp, v.helpPage], [true, "keys"]);
  press(v, "left");
  assert.equal(v.helpPage, "keys");
  press(v, "right");
  press(v, "right");
  press(v, "right");
  assert.deepEqual([v.showHelp, v.helpPage, v.sel], [true, "signs", sel]); // the last page; the map stays where it is
  assert.doesNotThrow(() => v.render(cx));
  v.select(v.model.byId.t5, cx);
  ctl.hcs.length = 0;
  press(v, "g"); // a quick reply's letter: it puts the help away and types nothing
  await settle();
  assert.deepEqual([v.showHelp, ctl.hcs], [false, []]);
  v.toggleHelp(cx);
  assert.equal(v.helpPage, "keys");
});

test("without atlas the help has two pages and nothing on them that needs atlas", async () => {
  const v = await open(),
    page = (id, alone) => {
      v.helpPage = id;
      v.alone = alone;
      return wordsOf(help(v));
    },
    here = v.alone;
  const needs = /atlas|ticket|merge|PRs?\b|worktree|wraps up/i;
  for (const id of ["keys", "signs", "commands"]) {
    assert.match(page(id, null), needs, id);
    assert.doesNotMatch(page(id, here), needs, id);
  }
  assert.deepEqual(
    [helpPages(null), helpPages(here)],
    [
      ["keys", "signs", "commands"],
      ["keys", "signs"],
    ],
  );
});
