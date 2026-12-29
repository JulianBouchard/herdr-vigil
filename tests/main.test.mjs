// Vigil multiplayer in the view (main.js), with herdr and gpui stubbed (./stubs): reading the shared
// folder, keeping the last good world, the "Not a conflict" action file, and the read-only guards.
//   node --test "tests/*.test.mjs"
import { registerHooks } from "node:module";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STUB = { herdr: "./stubs/herdr.mjs", "gpui-kit": "./stubs/gpui.mjs", "gpui-base": "./stubs/gpui.mjs" };
registerHooks({
  resolve: (spec, ctx, next) =>
    STUB[spec] ? { url: new URL(STUB[spec], import.meta.url).href, shortCircuit: true } : next(spec, ctx),
});
const { ctl } = await import("./stubs/herdr.mjs");
const Vigil = (await import("../mods/vigil/main.js")).default;
const { lobbySection } = await import("../mods/vigil/draw/rail.js");
const { toastTarget } = await import("../mods/vigil/draw/toast.js");

const FX = new URL("./fixtures/", import.meta.url).pathname;
const B = "0b0b0b0b-0000-4000-8000-00000000000b",
  SEARCH = `session/${B}/5d1f9b7a-2c3e-4f50-9a1b-2c3d4e5f6a7b`;
let box, logs;
const pending = [];
const timers = []; // cx.timer.after callbacks, run by tick() (one frame)
const tick = () => {
  for (const f of timers.splice(0)) f(cx);
};
const cx = {
  timer: { every() {}, after: (_ms, f) => timers.push(f) },
  sleep: async () => {},
  spawn: (f) => pending.push(f(cx)),
  notify() {},
  new: (C) => new C(),
  focus_handle: () => ({ focus() {} }),
  stop_propagation() {},
};
// Done once no file read or shell command is under way and nothing new was spawned; the map's own loops never end.
const idle = async () => {
  do await new Promise((r) => setTimeout(r, 1));
  while (ctl.io);
};
const settle = async () => {
  do await Promise.race([Promise.all(pending.splice(0)).then(idle), idle()]);
  while (pending.length);
};
const atlasCalls = () => ctl.execs.filter((x) => x[0] !== "/bin/sh" && !x.includes("snapshot"));

beforeEach(() => {
  ctl.home = mkdtempSync(join(tmpdir(), "vigil-home-"));
  box = join(ctl.home, "data/vigil/shared");
  mkdirSync(box, { recursive: true });
  for (const f of ["world.json", "signals.json"]) copyFileSync(FX + f, join(box, f));
  ctl.snapshot = readFileSync(FX + "snapshot.json", "utf8");
  ctl.unreadable.clear();
  ctl.execs.length = 0;
  ctl.shared = {};
  ctl.bake = null;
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
  logs = [];
  console.log = (...a) => logs.push(a.join(" "));
});
async function open() {
  const v = new Vigil();
  v.init({ role: "map" }, cx);
  await settle();
  return v;
}
const baked = [],
  crews = [];
const bakes = (reply) => {
  // the land's baker, answering at once: writes the manifest a real one would
  baked.length = 0;
  crews.length = 0;
  ctl.bake = async (args) => {
    if (/ crew /.test(args[1])) {
      const who = args.slice(5),
        list = join(args[4], "crew.json");
      crews.push(who);
      if (reply) return reply;
      const had = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")).who : [];
      mkdirSync(args[4], { recursive: true });
      writeFileSync(
        list,
        JSON.stringify({
          who: [...had, ...who],
          version: 3,
          dir: "crew_v3/",
          outfits: 31,
          cloths: 6,
          sizes: [320, 160, 80],
          span: 1.7,
          foot: 0.83,
        }),
      );
      return { code: 0, stdout: "", stderr: "" };
    }
    baked.push(JSON.parse(args[4]));
    if (reply) return reply;
    mkdirSync(args[3], { recursive: true });
    writeFileSync(join(args[3], "scene.json"), args[4]);
    writeFileSync(
      join(args[3], "land.json"),
      JSON.stringify({
        tilt: 0.8,
        ppu: 192,
        levels: 4,
        n: baked.length,
        chunks: [],
        foam: [],
        towns: [],
        clouds: [],
        wild: { gulls: [], ships: [], clouds: [], rose: null },
      }),
    );
    return { code: 0, stdout: "", stderr: "" };
  };
};
const others = (v) => v.model.islands.filter((x) => x.remote).map((x) => x.name);

test("reads the shared folder: the other players' islands and the collision", async () => {
  const v = await open();
  assert.deepEqual(others(v), ["bram", "cleo", "dov"]);
  assert.equal(v.model.roads.length, 1);
  rmSync(join(box, "world.json"));
  v.readTeam(cx);
  await settle();
  assert.deepEqual(others(v), []); // the daemon's file is gone: the map as it is without it
});

test("⌘0 frames the whole world, every island in it, and again goes back", async () => {
  const v = await open(),
    b = v.model.bounds,
    was = { k: v.k, cam: { ...v.cam } };
  v.fitToggle(cx);
  assert.deepEqual(v.flyTo.cam, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
  assert.ok(v.flyTo.k * (b.x1 - b.x0) <= v.size.width && v.flyTo.k * (b.y1 - b.y0) <= v.size.height);
  assert.ok([...v.model.cells.values()].some((c) => c.prov.remote)); // the team is in what it frames
  v.k = v.flyTo.k;
  v.cam = v.flyTo.cam;
  v.fitToggle(cx);
  assert.deepEqual(v.flyTo, was);
});

test("the Landing and the Fallows: regions like any other, pinned by atlas; a drop in the Fallows is a placement", async () => {
  const v = await open(),
    m = v.model,
    writes = [];
  assert.deepEqual(
    ["landing", "fallows"].map((id) => [m.provOf[id].kind, m.provOf[id].c]),
    [
      ["region", [-2, -3]],
      ["region", [10, -4]],
    ],
  );
  assert.ok(ctl.execs.some((x) => x.includes("region") && x.includes("--batch"))); // pinned where first laid out, by atlas
  v.write = (args, stdin) => {
    writes.push([args, stdin && JSON.parse(stdin)]);
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  };
  const mine = m.ents.find((e) => !e.remote && e.prov.id === "capital"),
    spot = m.provOf.fallows.cells.find((c) => !c.ent);
  v.moveTo(mine, spot, cx);
  await settle();
  assert.deepEqual(writes[0], [
    ["place", "--batch"],
    [{ session: mine.id, region: "fallows", x: spot.lq, y: spot.lr }],
  ]); // atlas parks it
  assert.ok(!writes.some(([args]) => args[0] === "park" || args[0] === "unpark"));
  v.regionPress(m.provOf.landing, { position: { x: 0, y: 0 }, local_position: { x: 0, y: 0 } });
  assert.equal(v.rpress.id, "landing"); // dragged like any region
});

test("a full Fallows grows one size through atlas, once", async () => {
  const snap = JSON.parse(ctl.snapshot);
  snap.sessions.push(
    ...Array.from({ length: 8 }, (_, i) => ({
      id: "parked-" + i,
      title: "Parked " + i,
      turn: "ended",
      map: { region: "fallows", parked: true },
    })),
  );
  ctl.snapshot = JSON.stringify(snap);
  const v = await open();
  assert.equal(v.model.grow, 2);
  v.refresh(cx);
  await settle();
  assert.equal(
    ctl.execs
      .filter((x) => x.includes("size") && x.includes("fallows"))
      .map((x) => x.slice(-4).join(" "))
      .join("|"),
    "region size fallows 2",
  );
});

test("a bad or unreadable world keeps the last good one, said once", async () => {
  const v = await open();
  writeFileSync(join(box, "world.json"), "{broken");
  v.readTeam(cx);
  await settle();
  assert.deepEqual(others(v), ["bram", "cleo", "dov"]);
  ctl.unreadable.add(join(box, "world.json"));
  v.readTeam(cx);
  await settle();
  v.readTeam(cx);
  await settle();
  assert.deepEqual(others(v), ["bram", "cleo", "dov"]);
  assert.deepEqual(logs, [
    "vigil: kept the last good shared world: world.json not JSON",
    "vigil: kept the last good shared world: world.json unreadable",
  ]);
});

test("an error building the team leaves your own map whole, said once", async () => {
  const v = await open();
  v.team.world = {
    self: { player: "ada" },
    get entities() {
      throw new Error("boom");
    },
  };
  v.rebuild();
  v.rebuild();
  assert.deepEqual(others(v), []);
  assert.ok(v.model.ents.length > 0);
  assert.deepEqual(logs, ["vigil: the shared world was left out: boom"]);
});

test("Not a conflict: one action file, renamed in, however often it is clicked", async () => {
  const v = await open();
  const r = v.model.roads[0];
  v.falseAlarm(r, cx);
  v.falseAlarm(r, cx); // a double click
  await settle();
  v.falseAlarm(v.model.roads[0], cx);
  await settle(); // gone: nothing more to mark
  const files = readdirSync(join(box, "actions"));
  assert.equal(files.length, 1);
  assert.match(files[0], /^fa-[a-z0-9]+-[a-z0-9]+\.json$/);
  assert.deepEqual(JSON.parse(readFileSync(join(box, "actions", files[0]), "utf8")), { falseAlarm: "col-7f3a91" });
  assert.deepEqual(
    readdirSync(box).filter((f) => f.endsWith(".tmp")),
    [],
  );
  assert.equal(v.model.roads.length, 0);
  assert.equal(v.flash.text, "Not a conflict: bram's Speed up search.");
  // the daemon drops it from signals.json: nothing is held back any more
  writeFileSync(join(box, "signals.json"), '{"collisions":[]}');
  v.readTeam(cx);
  await settle();
  assert.equal(v.team.dismissed.size, 0);
});

test("z sleeps a session that wants you until its next news, z again wakes it; right-click opens its menu", async () => {
  const v = await open();
  const e = v.model.ents.find((x) => !x.remote && (x.state === "needs" || x.state === "merge"));
  const idle = v.model.ents.find((x) => !x.remote && x.state !== "needs" && x.state !== "merge");
  v.sel = e.id;
  v.onKey({ keystroke: "z", key: "z", key_char: "z", modifiers: {} }, cx);
  await settle();
  assert.ok(atlasCalls().some((x) => x.includes("sleep") && x.includes(e.id)));
  e.slept = true;
  v.sleepToggle(e, cx);
  await settle();
  assert.ok(atlasCalls().some((x) => x.includes("wake") && x.includes(e.id)));
  const n = atlasCalls().length;
  if (idle) {
    v.sleepToggle(idle, cx);
    await settle();
    assert.equal(atlasCalls().length, n);
  } // nothing to sleep through
  v.openSessionMenu(e, { position: { x: 120, y: 90 } }, cx);
  assert.equal(v.menu.ent, e.id);
  assert.equal(v.sel, e.id);
  v.render(cx); // its menu draws
  v.menuSub("say", cx);
  v.render(cx);
  v.rebuild();
  assert.equal(v.menu?.ent, e.id); // a rebuild keeps it while the session is there
  v.onKey({ keystroke: "escape", key: "escape", key_char: "", modifiers: {} }, cx);
  assert.equal(v.menu, null);
});

test("their sessions are read-only: no going in, no atlas writes, no moves", async () => {
  const v = await open();
  const m = v.model,
    theirs = m.byId[SEARCH],
    mine = m.ents.find((e) => !e.remote && e.cell.prov.kind === "region");
  v.enter(theirs, cx);
  for (const k of ["go", "walk", "done", "done"]) v.act(theirs, k, cx);
  v.markSeen(theirs, cx);
  v.park(theirs, cx);
  v.moveTo(
    theirs,
    mine.cell.prov.cells.find((c) => !c.ent && !c.water),
    cx,
  ); // theirs onto your land
  v.moveTo(
    mine,
    theirs.prov.cells.find((c) => !c.ent),
    cx,
  ); // your onto theirs
  v.moveTo(mine, theirs.cell, cx); // a swap with theirs
  await settle();
  assert.equal(v.inside, null);
  assert.deepEqual(atlasCalls(), []);
  // a press on their crew member selects it but never starts a drag
  v.press = { id: theirs.id, x: 0, y: 0, remote: true };
  v.mouseMove({ position: { x: 50, y: 50 }, local_position: { x: 50, y: 50 } }, cx);
  assert.equal(v.drag, null);
});

test("leaving a session keeps the camera where it was: nothing moves while the map is still narrow", async () => {
  const v = await open();
  const wide = { width: 1400, height: 860 },
    narrow = { width: v.railW() + 40, height: 860 };
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  v.sized(wide, cx);
  v.cam = v.clampCam({ x: e.x, y: e.y }); // in view
  const before = { ...v.cam };
  v.enter(e, cx);
  v.sized(narrow, cx); // the layout narrows the map's block to the rail
  v.leave(cx);
  assert.deepEqual(v.cam, before);
  assert.equal(v.glideUntil, 0);
  v.sized(wide, cx); // and widens it again
  assert.deepEqual(v.cam, before); // in view: no move
  assert.equal(v.glideUntil, 0);
  // a session that is out of view comes in at once, without the glide
  v.enter(e, cx);
  v.sized(narrow, cx);
  v.leave(cx);
  v.cam = v.clampCam({ x: e.x + 4000, y: e.y + 4000 });
  const away = { ...v.cam };
  assert.notDeepEqual(away, before);
  v.sized(wide, cx);
  assert.notDeepEqual(v.cam, away);
  assert.equal(v.glideUntil, 0);
});

// ------------------------------------------------------------------ the board's harbour and the lobby
const board = () => JSON.parse(readFileSync(FX + "board.json", "utf8"));
test("the board: read from the shared folder; a flag opens its card; a root that leaves is gone, its card too", async () => {
  copyFileSync(FX + "board.json", join(box, "board.json"));
  const v = await open();
  assert.deepEqual(
    v.model.board.flags.map((f) => f.root.id),
    ["p-01a", "p-02a", "p-03a"],
  );
  const theirs = v.model.byId[SEARCH];
  v.select(theirs, cx);
  v.selectFlag("p-02a", cx);
  assert.deepEqual([v.sel, v.boardRoot().id, v.cardShown()], [null, "p-02a", true]); // one card at a time
  v.command("leave", cx);
  assert.deepEqual([v.flag, v.cardShown()], [null, false]); // esc puts it away
  v.selectFlag("p-02a", cx);
  v.select(theirs, cx);
  assert.equal(v.flag, null); // a session's card takes its place
  v.selectFlag("p-02a", cx);
  writeFileSync(
    join(box, "board.json"),
    JSON.stringify({ ...board(), roots: board().roots.filter((r) => r.id !== "p-02a") }),
  );
  v.readTeam(cx);
  await settle();
  assert.deepEqual(
    v.model.board.flags.map((f) => f.root.id),
    ["p-01a", "p-03a"],
  );
  assert.deepEqual([v.flag, v.boardRoot()], [null, null]);
  writeFileSync(join(box, "board.json"), JSON.stringify({ ...board(), board: false }));
  v.readTeam(cx);
  await settle();
  assert.equal(v.model.board, null); // the server has no board: no harbour
  rmSync(join(box, "board.json"));
  v.readTeam(cx);
  await settle();
  assert.equal(v.model.board, null);
});

test("no board.json: no harbour; the lobby panel only while lobby.json exists", async () => {
  const v = await open();
  assert.deepEqual([v.model.board, v.model.lobby, lobbySection(v.model)], [null, null, null]);
  copyFileSync(FX + "lobby.json", join(box, "lobby.json"));
  v.readTeam(cx);
  await settle();
  assert.deepEqual(
    v.model.lobby.map((x) => x.text),
    ["Pushed the search fix, CI is running.", "Off for the day.", "Thanks, will look in the morning."],
  );
  assert.ok(lobbySection(v.model));
  rmSync(join(box, "lobby.json"));
  v.readTeam(cx);
  await settle();
  assert.deepEqual([v.model.lobby, lobbySection(v.model)], [null, null]);
});

// ------------------------------------------------------------------ atlas goto (a clicked notification) and ⌃Tab back
const gotoReq = (session, id, at = Date.now()) => {
  mkdirSync(join(ctl.home, "data/vigil/goto"), { recursive: true });
  writeFileSync(join(ctl.home, "data/vigil/goto/request.json"), JSON.stringify({ id, at, session }));
};
// from Far it flies in to Mid with the session in the middle; nearer, the camera jumps to it at once
const centredOn = (v, e) => (v.flyTo ? v.flyTo.cam.x === e.x : v.cam.x === v.clampCam({ x: e.x, y: e.y + 70 / v.k }).x);

test("goto selects the session and brings it to the middle, never goes in; from inside, it leaves first", async () => {
  const v = await open();
  const [a, b] = v.model.ents.filter((x) => !x.remote);
  v.cam = v.clampCam({ x: b.x + 4000, y: b.y + 4000 });
  v.enter(a, cx);
  gotoReq(b.id, "g1");
  v.command("vigil.goto", cx);
  await settle();
  assert.deepEqual([v.inside, v.sel, v.cardShown()], [null, b.id, true]);
  assert.equal(ctl.shared["vigil.inside"], null);
  assert.ok(centredOn(v, b));
  assert.equal(v.prevIn, a.id);
  const theirs = v.model.byId[SEARCH]; // a teammate's: selected too, read-only
  gotoReq(SEARCH, "g2");
  v.pollGoto(cx);
  await settle();
  assert.deepEqual([v.inside, v.sel], [null, theirs.id]);
});

test("goto ignores a request id it already handled, and an old one", async () => {
  const v = await open();
  const [a, b] = v.model.ents.filter((x) => !x.remote);
  gotoReq(a.id, "g1");
  v.command("goto", cx);
  await settle();
  assert.equal(v.sel, a.id);
  v.sel = null;
  gotoReq(b.id, "g1", Date.now() + 5); // the same id again (rewritten): handled already
  v.pollGoto(cx);
  await settle();
  assert.equal(v.sel, null);
  gotoReq(b.id, "g3", Date.now() - 10 * 60000); // from before a restart
  v.pollGoto(cx);
  await settle();
  assert.equal(v.sel, null);
  const again = new Vigil();
  again.init({ role: "map" }, cx);
  await settle(); // a reload remembers what it handled
  gotoReq(a.id, "g1");
  again.pollGoto(cx);
  await settle();
  assert.equal(again.sel, null);
});

test("goto to a session not on the map: one refresh, then a word; nothing selected", async () => {
  const v = await open();
  v.write = () => Promise.resolve({ code: 0, stdout: "", stderr: "" }); // the refresh's position write-back
  const loads = () => ctl.execs.filter((x) => x.includes("snapshot")).length,
    before = loads();
  gotoReq("0000dead-0000-4000-8000-000000000000", "g1");
  v.command("vigil.goto", cx);
  await settle();
  assert.equal(loads(), before + 1);
  assert.equal(v.sel, null);
  assert.match(v.flash.text, /not on the map/);
});

test("⌃Tab goes back into the last session you were in, and again toggles between the two", async () => {
  const v = await open();
  const [a, b] = v.model.ents.filter((x) => !x.remote);
  v.command("vigil.back", cx);
  assert.equal(v.inside, null);
  assert.match(v.flash.text, /No session to go back to/);
  v.enter(a, cx);
  gotoReq(b.id, "g1");
  v.command("vigil.goto", cx);
  await settle(); // leaves A, selects B
  v.command("vigil.back", cx);
  assert.equal(v.inside, a.id);
  v.command("vigil.back", cx);
  assert.equal(v.inside, b.id);
  v.command("vigil.back", cx);
  assert.equal(v.inside, a.id);
  v.prevIn = "0000dead-0000-4000-8000-000000000000"; // gone from the map
  v.command("vigil.back", cx);
  assert.equal(v.inside, a.id);
  assert.match(v.flash.text, /gone from the map/);
  v.prevIn = SEARCH; // a teammate's
  v.command("vigil.back", cx);
  assert.equal(v.inside, a.id);
  assert.match(v.flash.text, /read-only/);
});

// ------------------------------------------------------------------ the shell (⌃`)
const someHome = () => (ctl.userHome = mkdtempSync(join(tmpdir(), "vigil-user-")));
const runsOf = (name) => ctl.runs.filter((r) => r[0] === name);
// your own space shown (the map has the keyboard), and the Shell space with two panes, the second used last
const world2 = (h) => {
  ctl.spaces = [
    { id: "spW", name: "work", named: true, folder: h, tabs: [{ id: "tbW", active: true }] },
    { id: "spS", name: "Shell", named: true, folder: h + "/code", tabs: [{ id: "tbS", active: true }] },
  ];
  ctl.panes = [
    { pane: "pW", terminal: "t1", tab: "tbW" },
    { pane: "pS1", terminal: "t60", tab: "tbS" },
    { pane: "pS2", terminal: "t61", tab: "tbS" },
  ];
  ctl.focused = { space: "spW", tab: "tbW", pane: "pW", terminal: "t1" };
};

test("⌃` shows the Shell tab in a window and focuses a pane; again hides it, the tab from before back", async () => {
  const v = await open(),
    h = someHome();
  world2(h);
  v.command("vigil.shell", cx);
  await settle();
  assert.deepEqual(runsOf("space.new"), []); // it exists: found by name
  assert.deepEqual(
    ctl.runs.filter((r) => /select$/.test(r[0])),
    [
      ["space.select", { id: "spS" }],
      ["tab.select", { id: "tbS" }],
    ],
  );
  const [[what, spec]] = ctl.overlays;
  assert.deepEqual([what, spec.kind, spec.key], ["open", "window", "vigil-shell"]);
  assert.deepEqual(spec.layout.children[0].content, { mod: "vigil", props: { role: "shellbar" } });
  assert.equal(spec.layout.children[1].content.tab, "active");
  assert.deepEqual(runsOf("pane.focus"), [["pane.focus", { pane: "pS1" }]]); // the first time: its first pane; it took
  assert.deepEqual([ctl.shared["vigil.shell"].overlay, ctl.shared["vigil.shell"].folder], ["ov1", "~/code"]);
  ctl.focused = { space: "spS", tab: "tbS", pane: "pS2", terminal: "t61" }; // you moved to the other pane
  ctl.runs.length = 0;
  v.command("vigil.shell", cx);
  assert.deepEqual(ctl.overlays[1], ["close", "ov1"]);
  assert.deepEqual(
    ctl.runs.filter((r) => /select$/.test(r[0])),
    [
      ["space.select", { id: "spW" }],
      ["tab.select", { id: "tbW" }],
    ],
  );
  assert.equal(ctl.shared["vigil.shell"].overlay, null);
  assert.ok(!ctl.runs.some((r) => /close/.test(r[0]))); // the shells keep running
  // again: the pane you used last
  ctl.focused = { space: "spW", tab: "tbW", pane: "pW", terminal: "t1" };
  v.command("vigil.shell", cx);
  await settle();
  assert.deepEqual(runsOf("pane.focus"), [["pane.focus", { pane: "pS2" }]]);
});

const termBlock = () => {
  const find = (n) => n && (n.id === "vigil-term" ? n : (n.children || []).map(find).find(Boolean));
  return find(ctl.layout).content;
};

test("inside a session, the session view shows that session's own terminal, agent or not (layout.set)", async () => {
  const v = await open(),
    [a, b] = v.model.ents.filter((x) => !x.remote && x.herdr && x.address);
  assert.ok(a && b && a.address !== b.address);
  assert.deepEqual(termBlock(), { agent: "focused" }); // as installed
  v.enter(a, cx);
  assert.deepEqual(termBlock(), { terminal: a.address });
  v.leave(cx);
  v.enter(b, cx);
  assert.deepEqual(termBlock(), { terminal: b.address });
  const sets = runsOf("layout.set").length;
  v.leave(cx);
  v.enter(b, cx);
  assert.equal(runsOf("layout.set").length, sets); // already shown: the layout is left alone
  assert.ok(!runsOf("agent.focus").length);
  ctl.layout = null;
  v.layoutTree = null;
  v.leave(cx);
  v.enter(a, cx); // no tree at all: the old way, never nothing
  assert.deepEqual(runsOf("agent.focus").pop(), ["agent.focus", { terminal: a.address }]);
});

test("inside a session, the shell keeps the session in the session view and the keyboard in the shell", async () => {
  const v = await open(),
    h = someHome();
  world2(h);
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  v.enter(e, cx);
  v.command("vigil.shell", cx);
  await settle();
  assert.equal(ctl.focused.pane, "pS1"); // the shell has the keyboard
  // the session view is a block on the session's own terminal: focusing the shell leaves it as it is
  assert.deepEqual(termBlock(), { terminal: e.address });
  assert.ok(!runsOf("agent.focus").length);
  v.command("vigil.shell", cx);
  assert.equal(v.shellOpen(), false);
});

test("no Shell space: one is made once, in your home folder, not shown", async () => {
  const v = await open(),
    h = someHome();
  v.command("vigil.shell", cx);
  await settle();
  assert.deepEqual(runsOf("space.new"), [["space.new", { name: "Shell", folder: h, focus: false }]]);
  assert.deepEqual(runsOf("pane.focus"), [["pane.focus", { pane: "pS1" }]]);
  v.command("vigil.shell", cx);
  v.command("vigil.shell", cx);
  await settle();
  assert.equal(runsOf("space.new").length, 1);
});

test("pane.focus goes out at most twice; then you are asked to click", async () => {
  const v = await open();
  world2(someHome());
  ctl.focusFails = true;
  v.command("vigil.shell", cx);
  await settle();
  assert.equal(runsOf("pane.focus").length, 2);
  assert.equal(v.flash.text, "Click the shell to type.");
});

test("in a shell pane: ⌘L is pane.go right, esc goes to its program, ⌘W closes the pane; the last one hides the window", async () => {
  const v = await open();
  world2(someHome());
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  v.enter(e, cx);
  v.command("vigil.shell", cx);
  await settle();
  v.command("vigil.lead", cx);
  assert.deepEqual(runsOf("pane.go"), [["pane.go", { direction: "right" }]]);
  assert.ok(!v.lead); // no lead key in the shell
  v.command("vigil.leave", cx);
  await settle();
  v.command("vigil.esc", cx);
  await settle();
  assert.deepEqual(ctl.hcs.slice(-2), [
    ["keys", "t60", "esc"],
    ["keys", "t60", "esc"],
  ]);
  assert.equal(v.inside, e.id); // esc did not leave the session
  v.command("vigil.close", cx);
  assert.deepEqual(runsOf("pane.close"), [["pane.close", { pane: "pS1" }]]);
  assert.ok(v.shellOpen()); // one left
  ctl.focused = { space: "spS", tab: "tbS", pane: "pS2", terminal: "t61" };
  v.command("vigil.close", cx);
  assert.deepEqual(runsOf("pane.close").at(-1), ["pane.close", { pane: "pS2" }]);
  assert.ok(!v.shellOpen()); // the last: the window went too
  assert.deepEqual(ctl.overlays.at(-1), ["close", "ov1"]);
  assert.ok(!runsOf("tab.close").length);
  // the session's terminal has the keyboard again: esc goes out, as always
  ctl.focused = { space: "spW", tab: "tbW", pane: null, terminal: e.address };
  v.command("vigil.leave", cx);
  assert.equal(v.inside, null);
});

test("outside the shell ⌘W closes the tab of the session you are in, never Herdr's current one; on the map nothing", async () => {
  const v = await open();
  world2(someHome());
  v.command("vigil.close", cx);
  assert.ok(!runsOf("tab.close").length); // the map: nothing
  v.command("vigil.shell", cx);
  await settle();
  ctl.focused = { space: "spS", tab: "tbW", pane: "pW", terminal: "t1" }; // the window is open, but your own pane has the keyboard
  v.command("vigil.close", cx);
  assert.ok(!runsOf("tab.close").length && !runsOf("pane.close").length);
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  ctl.panes = [...ctl.panes.filter((x) => x.terminal !== e.address), { pane: "pE", terminal: e.address, tab: "tbE" }];
  v.enter(e, cx);
  ctl.focused = { space: "spO", tab: "tbOther", pane: null, terminal: e.address }; // Herdr's current tab: another session's
  v.command("vigil.close", cx);
  assert.deepEqual(runsOf("tab.close"), [["tab.close", { id: "tbE" }]]);
  v.command("vigil.lead", cx);
  assert.ok(v.lead);
  assert.ok(!runsOf("pane.go").length);
});

test("esc out of a session gives the map the keyboard back, again when Herdr takes it a frame later", async () => {
  const v = await open();
  world2(someHome());
  let mine = true,
    asked = 0;
  v.h = {
    focus() {
      asked++;
      mine = true;
    },
    is_focused: () => mine,
  };
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  v.enter(e, cx);
  timers.length = 0;
  asked = 0;
  v.command("vigil.leave", cx);
  assert.equal(v.inside, null);
  assert.equal(asked, 1);
  mine = false; // the block hid and Herdr focused a pane of its own
  tick();
  tick();
  assert.ok(mine && asked >= 2);
  const n = asked;
  tick();
  assert.equal(asked, n); // still the map's: nothing to take
});

test("a reload closes a shell window left open and shows the tab from before", async () => {
  world2(someHome());
  ctl.shared["vigil.shell"] = { space: "spS", tab: "tbS", overlay: "ov9", back: { space: "spW", tab: "tbW" } };
  await open();
  assert.deepEqual(ctl.overlays, [["close", "ov9"]]);
  assert.deepEqual(
    ctl.runs.filter((r) => /select$/.test(r[0])),
    [
      ["space.select", { id: "spW" }],
      ["tab.select", { id: "tbW" }],
    ],
  );
  assert.equal(ctl.shared["vigil.shell"].overlay, null);
  // the title bar's copy going (a layout switch) marks the window shut
  ctl.shared["vigil.shell"] = { overlay: "ov3" };
  const sb = new Vigil();
  sb.init({ role: "shellbar", overlay: "ov3" }, cx);
  sb.close();
  assert.equal(ctl.shared["vigil.shell"].overlay, null);
});

// ------------------------------------------------------------------ ⌘T: a new session (atlas new)
const NEW = "9a9a9a9a-0000-4000-8000-00000000000a";
function newCx() {
  // a cx whose timers wait to be fired, to step through the refreshes
  const timers = [];
  const c = {
    ...cx,
    timer: { every() {}, after: (ms, f) => timers.push({ ms, f }) },
    spawn: (f) => pending.push(f(c)),
  };
  const fire = async () => {
    // the ⌘T retries only (not the flash's, nor focusTerm's)
    const due = timers.filter((t) => [700, 1000, 1300, 1500].includes(t.ms));
    timers.length = 0;
    for (const t of due) t.f(c);
    await settle();
    return due.length;
  };
  return { c, fire };
}
function fakeNew(v) {
  const calls = [];
  v.write = (args) => {
    if (args[0] !== "new") return Promise.resolve({ code: 0, stdout: "", stderr: "" }); // the map's own writes (place --batch)
    calls.push(args);
    return Promise.resolve({
      code: 0,
      stdout: JSON.stringify({ session: NEW, terminal: "t9", space: "sp1", tab: "tb1" }) + "\n",
      stderr: "",
    });
  };
  return calls;
}
const withNew = (region) => {
  const snap = JSON.parse(readFileSync(FX + "snapshot.json", "utf8"));
  snap.sessions.push({
    ...snap.sessions[0],
    id: NEW,
    title: "new session",
    project: "~/src/app",
    openPrs: [],
    liveTasks: [],
    plan: {},
    needs: null,
    turn: "your_move",
    map: { region, regionFrom: "placed", home: region },
    terminal: { kind: "herdr", sendable: true, address: "t9" },
  });
  return JSON.stringify(snap);
};

test("⌘T: a new session in the selected session's region and repo; goes in once it shows", async () => {
  const v = await open(),
    { c, fire } = newCx(),
    calls = fakeNew(v);
  const sel = v.model.ents.find((e) => !e.remote && e.region === "search" && e.s.project === "~/src/app");
  v.sel = sel.id;
  v.prov = "capital";
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls, [["new", "--region", "search", "--no-focus", "--folder", "~/src/app"]]);
  assert.equal(v.inside, null); // not on the map yet
  ctl.snapshot = withNew("search"); // the hook ran: atlas has it
  assert.equal(await fire(), 1);
  assert.equal(v.inside, NEW); // in, typing its first message
  assert.equal(v.awaitNew, null);
  const snaps = () => ctl.execs.filter((x) => x.includes("snapshot")).length,
    was = snaps();
  await fire();
  await fire();
  assert.equal(snaps(), was); // and no more refreshes for it
});

test("⌘T on the map starts it on the free hex under the pointer, a lake too; not on the Fallows, a taken hex or inside", async () => {
  const v = await open(),
    { c } = newCx(),
    calls = fakeNew(v),
    m = v.model;
  const sel = v.model.ents.find((e) => !e.remote && e.region === "search" && e.s.project === "~/src/app");
  const at = (cell) => {
    // the pointer on that hex, with the hex in the middle of the view
    v.cam = { x: cell.x, y: cell.y };
    const o = v.worldOrigin(),
      b = m.bounds;
    v.pointAt = { x: o.left + (cell.x - b.x0) * v.k, y: o.top + (cell.y - b.y0) * v.k };
  };
  const free = (id) => [...m.cells.values()].find((x) => x.prov && x.prov.id === id && !x.ent && !x.water);
  v.sel = sel.id;
  const cell = free("search");
  at(cell);
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), [
    "new",
    "--region",
    "search",
    "--x",
    String(cell.lq),
    "--y",
    String(cell.lr),
    "--no-focus",
    "--folder",
    "~/src/app",
  ]);
  const cap = free("capital"); // a region the selected session is not in: atlas new's own folder
  assert.ok(cap);
  at(cap);
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), [
    "new",
    "--region",
    "capital",
    "--x",
    String(cap.lq),
    "--y",
    String(cap.lr),
    "--no-focus",
  ]);
  at(sel.cell); // a taken hex: the usual rules
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "search", "--no-focus", "--folder", "~/src/app"]);
  const fal = free("fallows");
  assert.ok(fal);
  at(fal);
  v.command("vigil.new", c);
  await settle();
  assert.equal(calls.pop().includes("--x"), false);
  const lake = [...m.cells.values()].find((x) => x.water && x.prov && !x.prov.remote && x.prov.id !== "fallows");
  if (lake) {
    at(lake);
    v.command("vigil.new", c);
    await settle();
    assert.deepEqual(calls.pop().slice(0, 8), [
      "new",
      "--region",
      lake.prov.id,
      "--x",
      String(lake.lq),
      "--y",
      String(lake.lr),
      "--no-focus",
    ]);
  }
  at(cell);
  v.enter(sel, c); // inside: never the pointer
  v.command("vigil.new", c);
  await settle();
  assert.equal(calls.pop().includes("--x"), false);
});

test("⌘T from inside a session, from a province, and from nothing", async () => {
  const v = await open(),
    { c } = newCx(),
    calls = fakeNew(v);
  const site = v.model.ents.find((e) => !e.remote && e.region === "capital");
  v.enter(site, c);
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "capital", "--no-focus", "--folder", "~/src/site"]);
  v.leave(c);
  v.sel = null;
  v.prov = "search";
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "search", "--no-focus"]); // atlas new's folder: home
  v.prov = null;
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "landing", "--no-focus"]);
  v.prov = "fallows"; // never into the Fallows: that parks it
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "landing", "--no-focus"]);
  const theirs = v.model.byId[SEARCH]; // another player's session or province: your own Landing
  v.sel = theirs.id;
  v.prov = theirs.prov.id;
  v.command("vigil.new", c);
  await settle();
  assert.deepEqual(calls.pop(), ["new", "--region", "landing", "--no-focus"]);
});

test("⌘T: a parked session's new one starts in its home region", async () => {
  const v = await open();
  const e = {
    id: "p",
    parked: true,
    region: "fallows",
    s: { map: { home: "search" }, project: "/r", cwd: "/r/.claude/worktrees/x" },
  };
  const Starting = await import("../mods/vigil/model/starting.js");
  assert.equal(Starting.newRegion(v.model, e, null), "search");
  assert.equal(Starting.newRegion(v.model, { ...e, s: { map: { home: null } } }, "capital"), "capital");
  assert.equal(Starting.newFolder(e), "/r"); // the repo, not the worktree
  assert.equal(Starting.newFolder({ s: { project: "?", cwd: null } }), null);
});

test("⌘T: refreshed a few times; a session that never shows is said, and atlas new's refusal too", async () => {
  const v = await open(),
    { c, fire } = newCx();
  fakeNew(v);
  v.command("vigil.new", c);
  await settle();
  const before = ctl.execs.filter((x) => x.includes("snapshot")).length;
  let n = 0;
  while (await fire()) n++;
  assert.equal(n, 5); // ~6 s of retries
  assert.equal(ctl.execs.filter((x) => x.includes("snapshot")).length - before, 4);
  assert.equal(v.inside, null);
  assert.match(v.flash.text, /did not show/);
  assert.equal(v.flash.tone, "bad");
  v.write = () =>
    Promise.resolve({ code: 1, stdout: "", stderr: "atlas new: claudeCommand has no bypass flag (...)\n" });
  v.command("vigil.new", c);
  await settle();
  assert.match(v.flash.text, /^claudeCommand has no bypass flag/);
  assert.equal(v.awaitNew, null);
});

test("a crew member can be dropped on a lake", async () => {
  const v = await open(),
    m = v.model,
    writes = [];
  const lake = [...m.cells.values()].find((x) => x.water && x.prov && !x.prov.remote && x.prov.id !== "fallows");
  assert.ok(lake, "the fixture has a lake");
  const e = m.ents.find((x) => !x.remote && x.cell);
  v.write = (args, stdin) => {
    writes.push([args, stdin && JSON.parse(stdin)]);
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  };
  v.moveTo(e, lake, cx);
  await settle();
  assert.deepEqual(writes[0], [
    ["place", "--batch"],
    [{ session: e.id, region: lake.prov.id, x: lake.lq, y: lake.lr }],
  ]);
});

test("inside: the keyboard counts as taken when focused() names the terminal, with its tab pane (Herdr 0.1.16)", async () => {
  const v = await open(),
    e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  ctl.focused = { space: "spW", tab: "tbW", pane: "pW", terminal: e.address };
  const said = [];
  v.say = (msg) => said.push(msg);
  v.enter(e, cx);
  for (let i = 0; i < 15; i++) tick();
  assert.deepEqual(said, []); // no "did not take the keyboard"
});

test("inside: out only when the terminal is gone from Herdr's terminals at two looks, or from two snapshots", async () => {
  const v = await open(),
    e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  const live = [{ address: e.address, state: "live" }];
  ctl.terminals = live;
  ctl.agents = [];
  v.enter(e, cx);
  for (let i = 0; i < 4; i++) v.onLive(cx);
  assert.equal(v.inside, e.id); // not an agent Herdr reads (its Claude shows as zsh), but its terminal lives
  ctl.terminals = [];
  v.onLive(cx);
  assert.equal(v.inside, e.id); // missing once
  ctl.terminals = live;
  tick();
  assert.equal(v.inside, e.id); // back by the second look (1.5 s later): stays
  ctl.terminals = [];
  v.onLive(cx);
  tick();
  assert.equal(v.inside, null); // still gone at the second look: out, with no other event needed
  v.enter(e, cx);
  ctl.terminals = [];
  timers.length = 0;
  v.onLive(cx);
  ctl.terminals = live;
  v.onLive(cx);
  ctl.terminals = [];
  v.onLive(cx);
  assert.equal(v.inside, e.id); // back in between: the count starts again
  v.onLive(cx);
  assert.equal(v.inside, null);
  assert.equal(ctl.shared["vigil.leaves"].at(-1).why, "its terminal ended");
  ctl.terminals = [{ address: e.address, state: "finished" }];
  v.enter(e, cx);
  v.onLive(cx);
  v.onLive(cx);
  assert.equal(v.inside, null); // ended: out

  ctl.terminals = live;
  v.enter(e, cx);
  const snap = JSON.parse(ctl.snapshot);
  snap.sessions = snap.sessions.filter((s) => s.id !== e.id);
  ctl.snapshot = JSON.stringify(snap);
  v.refresh(cx);
  await settle();
  assert.equal(v.inside, e.id); // one snapshot without it
  v.rebuild();
  assert.equal(v.inside, e.id); // a rebuild of that same snapshot is not a second one
  v.refresh(cx);
  await settle();
  assert.equal(v.inside, null);
  assert.equal(ctl.shared["vigil.leaves"].at(-1).why, "it left the map");
  v.enter(e, cx);
  v.command("vigil.leave", cx);
  assert.equal(ctl.shared["vigil.leaves"].at(-1).why, "esc");
});

// ------------------------------------------------------------------ events, not polls
const flush = () => new Promise((r) => setImmediate(r)); // the signal's waiters run (the stub's sleep(0) is immediate)
function counted(base) {
  // a cx of its own, counting the draws asked of it
  const c = { ...base, n: 0 };
  c.notify = () => {
    c.n++;
  };
  c.spawn = (f) => {
    pending.push(f(c));
  };
  return c;
}

test("live: Herdr's status change reaches the map through its render, with no timer", async () => {
  const mc = counted(cx),
    v = new Vigil();
  v.init({ role: "map" }, mc);
  await settle();
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address && x.state !== "working");
  v.render(mc);
  await flush(); // the first reading is the baseline
  const drawn = mc.n;
  ctl.agents = [{ address: e.address, status: "working" }];
  v.render(mc);
  await flush();
  assert.equal(v.model.byId[e.id].state, "working");
  assert.ok(mc.n > drawn, "the map drew the change");
  const snaps = ctl.execs.filter((x) => x.includes("snapshot")).length;
  v.render(mc);
  await flush();
  assert.equal(ctl.execs.filter((x) => x.includes("snapshot")).length, snaps); // nothing new read: nothing done
});

test("wake: a click in another copy (the stats) draws the map at once", async () => {
  const mc = counted(cx),
    sc = counted(cx),
    v = new Vigil();
  v.init({ role: "map" }, mc);
  await settle();
  const before = mc.n;
  v.more = !v.more;
  v.redraw(sc); // what a stats button does: the map's state, through the stats' own cx
  await flush();
  assert.equal(sc.n, 1);
  assert.ok(mc.n > before, "the map drew too");
});

test("follow: the copies around the terminal draw after the map does, without a timer", async () => {
  const mc = counted(cx),
    v = new Vigil();
  v.init({ role: "map" }, mc);
  await settle();
  const e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  const ac = counted(cx),
    around = new Vigil();
  around.init({ role: "stats" }, ac);
  v.enter(e, mc);
  v.render(mc);
  await flush();
  const n = ac.n;
  assert.ok(n > 0, "the stats drew after the map");
  v.render(mc);
  await flush();
  assert.ok(ac.n > n, "and again after the next draw");
});

test("a key or a wheel writes no shared state (it would draw every Herdr mod)", async () => {
  const v = await open();
  v.command("vigil.next", cx);
  v.wheel({ delta: { x: 0, y: 4 }, modifiers: {}, position: { x: 300, y: 300 } }, cx);
  assert.equal(ctl.shared["vigil.debug"], undefined);
});

test("Shift+Esc that reaches the map puts things away; inside, it hands the keyboard back and sends Esc", async () => {
  const v = await open(),
    e = v.model.ents.find((x) => !x.remote && x.herdr && x.address && x.sendable);
  const shiftEsc = () =>
    v.onKey({ keystroke: "shift-escape", key: "escape", key_char: "", modifiers: { shift: true } }, cx);
  v.sel = e.id;
  shiftEsc();
  assert.equal(v.sel, null); // the card away
  v.enter(e, cx);
  shiftEsc();
  await settle();
  assert.equal(v.inside, e.id); // never leaves the session
  assert.deepEqual(ctl.hcs.at(-1), ["keys", e.address, "esc"]);
});

// ------------------------------------------------------------------ the accounts dropdown in the bar
function withAccounts() {
  const snap = JSON.parse(ctl.snapshot),
    win = [{ id: "weekly_all", label: "week", percent: 50, resetsAt: null, durationSec: null }];
  snap.usage = {
    fetchedAt: 1794683000,
    error: null,
    name: "Mine",
    windows: win,
    others: [
      { org: "o2", name: "Two", fetchedAt: 1794683000, windows: win },
      { org: "o3", name: "Three", fetchedAt: 1794683000, windows: win },
    ],
  };
  ctl.snapshot = JSON.stringify(snap);
  return snap;
}
const removed = (v) =>
  v
    .usage()
    .others.filter((o) => o.hidden)
    .map((o) => o.org);

test("the accounts dropdown: a popup under the bar's right end; again, or Esc, closes it and nothing else", async () => {
  withAccounts();
  const v = await open(),
    e = v.model.ents.find((x) => !x.remote && x.herdr && x.address);
  v.enter(e, cx);
  v.command("vigil.accounts", cx);
  const [what, spec] = ctl.overlays.at(-1);
  assert.deepEqual([what, spec.kind, spec.props, spec.at.x + spec.width], ["open", "popup", { role: "limits" }, 1386]);
  v.command("vigil.leave", cx);
  assert.deepEqual([ctl.overlays.at(-1)[0], v.limits, v.inside], ["close", null, e.id]); // still inside
  v.toggleLimits(cx); // the press that closed it is not also one that opens it
  assert.equal(v.limits, null);
  v.limitsShut = 0;
  v.toggleLimits(cx);
  const copy = new Vigil();
  copy.init({ role: "limits", overlay: v.limits }, cx);
  copy.close(); // Herdr closed it (a click beside it)
  assert.equal(v.limits, null);
});

test("× removes an account at once and through atlas; a refusal puts it back; show again restores every one", async () => {
  const snap = withAccounts(),
    v = await open(),
    writes = [];
  let code = 0;
  v.write = (args) => {
    if (args[0] === "usage") writes.push(args);
    return Promise.resolve({ code, stdout: "", stderr: "atlas: no\n" });
  };
  v.removeAccount("o2", cx);
  assert.deepEqual(removed(v), ["o2"]); // before atlas answered
  await settle();
  assert.deepEqual([writes, removed(v)], [[["usage", "remove", "o2"]], ["o2"]]); // a snapshot from before the write changes nothing
  snap.usage.others[0].hidden = true;
  ctl.snapshot = JSON.stringify(snap);
  v.refresh(cx);
  await settle();
  assert.deepEqual([v.usageSet.size, removed(v)], [0, ["o2"]]); // atlas says it now
  code = 1;
  v.removeAccount("o3", cx);
  await settle();
  assert.deepEqual([removed(v), v.flash.text], [["o2"], "no"]);
  code = 0;
  v.restoreAccounts(cx);
  assert.deepEqual([removed(v), writes.at(-1)], [[], ["usage", "restore"]]);
  await settle();
});

// ------------------------------------------------------------------ notifications
const show = async (p) => {
  const given = { overlay: "ov-1", level: "success", ...p },
    at = (f) => {
      ctl.props = given;
      try {
        return f();
      } finally {
        ctl.props = {};
      }
    };
  const t = new Vigil();
  at(() => t.init({}, cx));
  await settle();
  const el = () => at(() => t.render(cx));
  return {
    t,
    el,
    click: async () => {
      el().tree.calls.on_click[0]({}, cx);
      await settle();
    },
  };
};
// As Herdr does: its notification comes up, and what that puts up instead, if anything.
const toastOf = async (p) => {
  ctl.overlays.length = 0;
  const n = await show(p),
    card = ctl.overlays.find((x) => x[0] === "open");
  return card
    ? {
        ...(await show({ ...card[1].notification, overlay: "ov-2" })),
        card: card[1],
        calls: ctl.overlays.map((x) => x[0] + (x[0] === "close" ? " " + x[1] : "")),
      }
    : n;
};
const finished = (terminal) => ({
  title: "Claude Code finished",
  body: "SPACE / An old tab name cut",
  action: { name: "agent.focus", args: { terminal } },
});

test("a toast that shows a terminal names it; any other action is Herdr's", () => {
  const ps = [{ pane: "p1", terminal: "t9", tab: "tb" }];
  assert.equal(toastTarget({ name: "agent.focus", args: { terminal: "t5" } }, ps), "t5");
  assert.equal(toastTarget({ name: "pane.focus", args: { pane: "p1" } }, ps), "t9");
  assert.equal(toastTarget({ name: "pane.focus", args: { pane: "gone" } }, ps), null);
  assert.equal(toastTarget({ name: "app.update" }, ps), null);
  assert.equal(toastTarget(null, ps), null);
});

test("a notification names its session as the map does, and says its last words only once they are from this turn", async () => {
  const mine = (at, ask) => ({
    id: "c-t",
    session: "s-t",
    kind: "claude",
    title: "newt",
    was: null,
    project: "/x/engine",
    lastPrompt: "how far is it?",
    terminal: herdrAt("t41"),
    needs: {
      reason: "finished",
      waitFrom: at,
      ask,
      band: "hot",
      seen: false,
      slept: false,
      queued: true,
      lane: "main",
    },
  });
  const now = Date.now() / 1000;
  ctl.snapshot = snapWith(shellOf(mine(now - 900, "The turn before.")));
  const v = await open(),
    n = await toastOf(finished("t41")),
    e = v.model.byId["c-t"];
  assert.deepEqual(words(n.el()), ["newt", "finished", `${e.prov.name} · engine`, "you: how far is it?"]);
  ctl.snapshot = snapWith(shellOf(mine(now, "Half way, two tests left.")));
  v.refresh(cx);
  await settle();
  assert.equal(words(n.el()).at(-1), "Half way, two tests left.");
});

test("a session's notification is taken down and put up again larger, staying longer when it needs you", async () => {
  const v = await open(),
    { address } = v.model.ents.find((x) => !x.remote && x.address);
  const done = await toastOf(finished(address)),
    asks = await toastOf({ ...finished(address), title: "Claude Code needs you" });
  assert.deepEqual(done.calls, ["close ov-1", "open"]);
  assert.equal(done.card.kind, "toast");
  assert.ok(
    done.card.height > 72 &&
      done.card.notification.timeout > 5000 &&
      asks.card.notification.timeout > done.card.notification.timeout,
  );
  assert.equal((await toastOf(finished("t-stranger"))).card, undefined);
});

test("a notification about anything else keeps Herdr's words and runs its action", async () => {
  await open();
  const n = await toastOf({ title: "Update ready", body: "Restart to install", action: { name: "app.update" } });
  assert.deepEqual(words(n.el()), ["Update ready", "Restart to install"]);
  await n.click();
  assert.deepEqual(runsOf("app.update").length, 1);
  assert.deepEqual(words((await toastOf(finished("t-stranger"))).el()), [
    "Claude Code finished",
    "SPACE / An old tab name cut",
  ]);
});

test("a clicked notification goes into its session as Enter does, at once; a stranger terminal gets Herdr's command", async () => {
  const v = await open();
  const [a, b] = v.model.ents.filter((x) => !x.remote && x.address);
  v.enter(a, cx);
  ctl.runs.length = 0;
  await (await toastOf(finished(b.address))).click();
  assert.deepEqual([v.inside, v.sel, ctl.shared["vigil.inside"]], [b.id, b.id, b.id]);
  assert.deepEqual(runsOf("agent.focus"), []);
  await (await toastOf(finished("t-shell"))).click();
  assert.deepEqual(runsOf("agent.focus"), [["agent.focus", { terminal: "t-shell" }]]);
  assert.equal(v.inside, b.id);
});

test("a quick reply goes at once, outside the write queue; a second click while it's on its way is dropped", async () => {
  const v = await open(),
    e = v.model.ents.find((x) => !x.remote && x.herdr && x.sendable);
  const said = [],
    calls = [];
  let done;
  v.say = (msg) => said.push(msg);
  v.writes = new Promise(() => {}); // a write that never ends: the send doesn't wait behind it
  v.atlas = (args) => {
    calls.push(args);
    return args[0] === "send"
      ? new Promise((r) => {
          done = r;
        })
      : Promise.resolve({ code: 0, stdout: "{}", stderr: "" });
  };
  v.send(e, "We're done here.", cx);
  v.send(e, "We're done here.", cx);
  await settle();
  assert.deepEqual(
    calls.filter((a) => a[0] === "send"),
    [["send", "--busy", e.id, "We're done here."]],
  );
  assert.match(said.join("|"), /still sending/);
  done({ code: 0, stdout: "sent to t1", stderr: "" });
  await settle();
  v.send(e, "again", cx);
  await settle();
  assert.equal(calls.filter((a) => a[0] === "send").length, 2); // free again once it went
});

test("a load whose exec never settles is given up after its timeout: the map refreshes again, its late answer dropped", async () => {
  const v = await open();
  v.write = () => Promise.resolve({ code: 0, stdout: "", stderr: "" });
  const real = v.atlas.bind(v),
    loads = [];
  let hang = true,
    late;
  v.atlas = (args, stdin, timeout) => {
    if (!args.includes("snapshot")) return real(args, stdin, timeout);
    loads.push(timeout);
    if (hang) {
      hang = false;
      return new Promise((ok) => {
        late = ok;
      });
    } // lost: never answers by itself
    return real(args, stdin, timeout);
  };
  const now = Date.now,
    t0 = now();
  try {
    v.refresh(cx);
    v.refresh(cx); // while it is fresh: waits for it, no second load
    assert.equal(loads.length, 1);
    assert.ok(loads[0] > 0 && loads[0] <= 30000); // the snapshot runs with its own short timeout
    Date.now = () => t0 + 60000;
    v.refresh(cx);
    await settle(); // long past it: a new load (then the one asked for while it was fresh)
    assert.equal(loads.length, 3);
    assert.equal(v.loading, false);
    const rev = v.rev;
    late({ code: 0, stdout: "{not json", stderr: "" });
    await settle(); // the lost one answers after all: ignored
    assert.equal(v.rev, rev);
    assert.equal(v.err, null);
  } finally {
    Date.now = now;
  }
});

test("a write whose exec never settles stops holding the queue once past its timeout", async () => {
  const v = await open();
  const real = v.atlas.bind(v),
    seen = [];
  v.atlas = (args, stdin, timeout) => {
    seen.push(args[0]);
    return args[0] === "stuck" ? new Promise(() => {}) : real(args, stdin, timeout);
  };
  const now = Date.now,
    t0 = now();
  try {
    v.write(["stuck"], null, 1000);
    await new Promise((r) => setTimeout(r, 10));
    let done = false;
    v.write(["place"]).then(() => {
      done = true;
    });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(done, false); // queued behind it while it may still answer
    Date.now = () => t0 + 60000;
    const r = await v.write(["new"]);
    assert.equal(r.code, 0);
    assert.deepEqual(seen, ["stuck", "new"]);
  } finally {
    Date.now = now;
  }
});

test("the land is rendered once for a map, and again only when the map changes", async () => {
  bakes();
  const v = await open();
  await settle();
  assert.equal(baked.length, 1);
  assert.equal(v.land.man.n, 1);
  v.refresh(cx);
  await settle();
  assert.equal(baked.length, 1); // the same map: nothing to render
  const snap = JSON.parse(ctl.snapshot),
    one = snap.sessions[0];
  ctl.snapshot = JSON.stringify({
    ...snap,
    sessions: snap.sessions.map((s) => (s === one ? { ...s, mergedPrs: 40 } : s)),
  });
  v.refresh(cx);
  await settle();
  assert.equal(baked.length, 2); // a camp became a city
  assert.deepEqual(baked[1].cells, baked[0].cells); // its sprite is new, the ground is not
  assert.equal(v.land.man.n, 2);
});

test("a reload shows the land drawn last time before anything is rendered", async () => {
  bakes();
  await open();
  await settle();
  ctl.bake = null; // the baker never answers now
  const v = await open();
  assert.equal(v.land.man.n, 1);
});

test("a land that cannot be rendered is said once; the flat map stays", async () => {
  bakes({ code: 1, stdout: "", stderr: "vigil-bake: No such file or directory" });
  const v = await open();
  await settle();
  assert.equal(v.land, null);
  const said = () => logs.filter((l) => /the land was not rendered: .*No such file/.test(l)).length;
  assert.equal(said(), 1);
  v.refresh(cx);
  await settle();
  assert.equal(baked.length, 1);
  assert.equal(said(), 1);
});

const fullLand = async (v) => {
  // a manifest with everything that can stand on the land
  const { siteOf, siteKey } = await import("../mods/vigil/model/scene.js"),
    b = v.model.bounds;
  const towns = new Map(
    v.model.ents.map((e) => [siteKey(siteOf(e)), { ...siteOf(e), files: ["a", "b", "c"], glow: ["a", "b", "c"] }]),
  );
  const chunks = [0, 1, 2, 3].map((level) => ({ level, x: b.x0, y: b.y0, size: 60, file: level + ".png" }));
  v.land = {
    dir: "",
    man: {
      tilt: 0.8,
      ppu: 192,
      levels: 4,
      chunks,
      foam: [
        { x: b.x0, y: b.y0, size: 60, files: ["a", null] },
        { x: b.x0, y: b.y0, size: 60, files: ["a", "b"] },
      ],
      towns: [...towns.values()],
      span: 2.5,
      left: 1.1,
      up: 1.35,
      sea: "sea",
      glints: ["a", "b"],
      clouds: [
        ["a", "b"],
        ["a", "b"],
        ["a", "b"],
        ["a", "b"],
      ],
      mills: [[0, 0]],
      wild: { gulls: [[0, 0]], ships: [[1, 1]], clouds: [[2, 2]], rose: [3, 3] },
    },
  };
};
// How often Herdr draws a view that moves (its materialize.rs): each element asks, in drawing order, for the time it is due
// again, and gets a timer unless one that is due sooner is still running. A timer is a little late, a draw at the screen's next refresh.
function drawTimes(root, secs = 4) {
  const movers = [],
    refresh = 1000 / 120,
    late = 0.4,
    timers = [],
    draws = [];
  (function walk(el) {
    const c = el.tree.calls;
    if (c.frames) movers.push(c.frames[1]);
    if (c.loop) movers.push(0);
    el.tree.kids.forEach((k) => k?.tree && walk(k));
  })(root);
  let due = null;
  for (let now = 0; now < secs * 1000; ) {
    draws.push(now);
    for (const step of movers) {
      const at = step ? (Math.floor(now / step + 1e-6) + 1) * step : now + 1000 / 30;
      if (due === null || at < due - 1e-6) {
        due = at;
        timers.push(at);
      }
    }
    now = (Math.floor((Math.min(...timers) + late) / refresh) + 1) * refresh;
    timers.splice(0, Infinity, ...timers.filter((at) => at + late > now));
    if (due <= now) due = null;
  }
  return draws;
}

test("everything that moves on the map shares one even pulse, gears and all", async () => {
  bakes();
  const v = await open();
  await settle();
  await fullLand(v);
  for (const hex of [14, 50, 156]) {
    v.k = hex / Math.sqrt(3);
    const draws = drawTimes(v.render(cx)),
      gaps = draws.slice(1).map((t, i) => t - draws[i]);
    assert.ok(gaps.length > 60 && gaps.length <= 121, `hex ${hex}: ${gaps.length / 4} draws a second`);
    assert.ok(
      Math.max(...gaps) - Math.min(...gaps) < 9,
      `hex ${hex}: steps from ${Math.min(...gaps)} to ${Math.max(...gaps)} ms`,
    );
  }
});

test("the landscape draws at every zoom, by day and by night, with only what the app accepts", async () => {
  bakes();
  const v = await open();
  await settle();
  await fullLand(v);
  for (const tactic of [false, true])
    for (const hour of [12, 19, 23])
      for (const hex of [14, 30, 50, 156]) {
        v.tactic = tactic;
        v.hour = hour;
        v.k = hex / Math.sqrt(3);
        let said = null;
        try {
          v.render(cx);
        } catch (e) {
          said = e.message;
        }
        assert.equal(said, null, `${tactic ? "tactical, " : ""}hour ${hour}, hex ${hex}px`);
      }
});

test("a crew that cannot be rendered is logged, and the map still draws with the older one", async () => {
  bakes({ code: 1, stdout: "", stderr: "vigil-bake: No such file or directory" });
  const v = await open();
  await settle();
  assert.equal(logs.filter((l) => /the crew was not rendered: .*No such file/.test(l)).length, 1);
  assert.doesNotThrow(() => v.render(cx));
});

test("the tactical view is switched, and is still on after a reload", async () => {
  const v = await open();
  assert.equal(v.tactic, false);
  v.onKey({ keystroke: "t", key: "t", key_char: "t", modifiers: {} }, cx);
  assert.equal(v.tactic, true);
  assert.equal((await open()).tactic, true);
  v.toggleTactic(cx);
  assert.equal((await open()).tactic, false);
});

test("without the land, the flat map is built over several draws and is complete at the end", async () => {
  const snap = JSON.parse(ctl.snapshot);
  ctl.snapshot = JSON.stringify({ ...snap, sessions: snap.sessions.slice(1) }); // a map no test before this one has built
  const v = await open();
  await settle();
  assert.equal(v.land, null);
  const real = Date.now;
  let slow = 0;
  try {
    Date.now = () => real() + (slow += 5); // a machine so slow that every look at the clock costs 5 ms
    let draws = 0;
    do {
      v.render(cx);
      draws++;
    } while (v.untraced && draws < 200);
    assert.equal(v.untraced, false);
    assert.ok(draws > 1 && draws < 200, `${draws} draws`);
  } finally {
    Date.now = real;
  }
});

// ------------------------------------------------------------------ a character is a terminal
const herdrAt = (address) => ({ kind: "herdr", sendable: true, address });
const WAS = { session: "s-old", title: "Old work", endedAt: 1794672000, summary: "Fixed the ranking." };
const shellOf = (o = {}) => ({
  id: "c-sh",
  session: null,
  kind: "shell",
  title: "Old work",
  turn: "your_move",
  needs: null,
  doing: null,
  was: WAS,
  cwd: "/home/ada/projects/tiles",
  map: { region: "capital" },
  terminal: herdrAt("t20"),
  ...o,
});
// a harness with every Claude-only field null
const codexOf = (o = {}) => ({
  id: "c-cx",
  session: null,
  kind: "codex",
  title: null,
  turn: "your_move",
  needs: null,
  doing: null,
  was: null,
  project: null,
  cwd: null,
  context: null,
  openPrs: null,
  mergedPrs: null,
  liveTasks: null,
  plan: null,
  summary: null,
  waitingOn: null,
  map: { region: "capital" },
  terminal: herdrAt("t21"),
  ...o,
});
const snapWith = (...more) => {
  const snap = JSON.parse(readFileSync(FX + "snapshot.json", "utf8"));
  snap.sessions.push(...more);
  return JSON.stringify(snap);
};

test("a shell is idle and never calls, whatever Herdr says of its terminal", async () => {
  ctl.snapshot = snapWith(shellOf());
  ctl.agents = [{ address: "t20", status: "blocked" }];
  const v = await open(),
    e = v.model.byId["c-sh"];
  assert.deepEqual([e.state, e.lit, e.blocked, e.sendable, e.live], ["idle", false, false, false, null]);
  assert.ok(!v.model.ring.includes(e));
  const parked = (await import("../mods/vigil/model/model.js")).build(
    JSON.parse(snapWith(shellOf({ map: { region: "fallows", parked: true } }))),
    new Map(),
    1794684000,
  );
  assert.equal(parked.byId["c-sh"].state, "parked");
});

test("a harness's state follows Herdr's live status, with every Claude-only field null", async () => {
  ctl.snapshot = snapWith(codexOf());
  const v = await open();
  for (const [status, state] of [
    ["working", "working"],
    ["blocked", "needs"],
    ["done", "idle"],
    ["idle", "idle"],
  ]) {
    ctl.agents = [{ address: "t21", status }];
    v.rebuild();
    assert.equal(v.model.byId["c-cx"].state, state, status);
  }
  ctl.agents = [{ address: "t21", status: "blocked" }];
  v.rebuild();
  v.sel = "c-cx";
  v.render(cx); // its card draws while it calls
  assert.ok(v.model.ring.some((e) => e.id === "c-cx"));
});

test("a session id from outside finds the character it is in (goto, the team's signals)", async () => {
  ctl.snapshot = snapWith(shellOf({ kind: "claude", session: "s-now", was: null }));
  const v = await open();
  assert.equal(v.model.who("s-now").id, "c-sh");
  assert.equal(v.model.who("c-sh").id, "c-sh");
  assert.equal(v.model.who("s-gone"), null);
  v.goTo("s-now", cx, false);
  assert.equal(v.sel, "c-sh");
});

test("quitting Claude while inside keeps you in; the terminal's end still takes you out", async () => {
  ctl.snapshot = snapWith(shellOf({ kind: "claude", session: "s-now", was: null, needs: null }));
  ctl.terminals = [{ address: "t20", state: "live" }];
  const v = await open();
  v.enter(v.model.byId["c-sh"], cx);
  const cam = { ...v.cam };
  ctl.snapshot = snapWith(shellOf());
  v.refresh(cx);
  await settle();
  v.endedInside(cx);
  tick();
  assert.equal(v.inside, "c-sh");
  assert.equal(v.model.byId["c-sh"].shell, true);
  assert.deepEqual(v.cam, cam);
  ctl.terminals = [];
  v.endedInside(cx);
  tick();
  assert.equal(v.inside, null);
});

test("inside a shell: ⌘W closes its terminal's tab; ⌘L takes no key; nothing is sent to it", async () => {
  ctl.snapshot = snapWith(shellOf());
  const v = await open();
  ctl.panes = [{ pane: "pE", terminal: "t20", tab: "tbE" }];
  v.enter(v.model.byId["c-sh"], cx);
  assert.equal(v.inside, "c-sh");
  v.command("vigil.lead", cx);
  assert.ok(!v.lead);
  v.act(v.model.byId["c-sh"], "go", cx);
  await settle();
  assert.ok(!atlasCalls().some((x) => x.includes("send")));
  v.command("vigil.close", cx);
  assert.deepEqual(runsOf("tab.close"), [["tab.close", { id: "tbE" }]]);
});

test("a quick reply goes to the session in the character, not to the character's id", async () => {
  ctl.snapshot = snapWith(shellOf({ kind: "claude", session: "s-now", was: null }));
  const v = await open();
  v.act(v.model.byId["c-sh"], "go", cx);
  await settle();
  assert.deepEqual(
    atlasCalls()
      .find((x) => x.includes("send"))
      .slice(-4),
    ["send", "--busy", "s-now", "go"],
  );
});

test("⌥⌘T: atlas new --shell, placed as ⌘T places; goes in once it shows", async () => {
  const v = await open(),
    { c, fire } = newCx(),
    calls = [];
  v.write = (args) => {
    if (args[0] === "new") calls.push(args);
    return Promise.resolve({
      code: 0,
      stdout: JSON.stringify({ id: "c-sh", session: null, terminal: "t20" }),
      stderr: "",
    });
  };
  v.sel = v.model.ents.find((e) => !e.remote && e.region === "search" && e.s.project === "~/src/app").id;
  v.command("vigil.new_shell", c);
  await settle();
  assert.deepEqual(calls, [["new", "--region", "search", "--no-focus", "--folder", "~/src/app", "--shell"]]);
  ctl.snapshot = snapWith(shellOf({ map: { region: "search" } }));
  await fire();
  assert.equal(v.inside, "c-sh");
});

test("a terminal opened or closed reaches the map through its render", async () => {
  const mc = counted(cx),
    v = new Vigil();
  v.init({ role: "map" }, mc);
  await settle();
  v.render(mc);
  await flush();
  const snaps = () => ctl.execs.filter((x) => x.includes("snapshot")).length,
    was = snaps();
  ctl.terminals = [{ address: "t20", state: "live" }];
  v.render(mc);
  await flush();
  await settle();
  assert.equal(snaps(), was + 1);
});

test("shells and harnesses draw at every zoom in both views, with their card, menu and header", async () => {
  const Stats = await import("../mods/vigil/draw/stats.js");
  const Terminal = await import("../mods/vigil/draw/terminal.js");
  ctl.snapshot = snapWith(
    shellOf({ doing: "npm" }),
    shellOf({ id: "c-bare", was: null, terminal: herdrAt("t22") }),
    codexOf(),
  );
  const v = await open();
  for (const tactic of [false, true])
    for (const [band, hex] of [
      [0, 20],
      [1, 50],
      [2, 160],
    ])
      for (const id of ["c-sh", "c-bare", "c-cx"]) {
        Object.assign(v, { tactic, band, k: hex / Math.sqrt(3), sel: id, more: true });
        const e = v.model.byId[id];
        v.cam = { x: e.x, y: e.y };
        v.render(cx);
        Stats.stats(v, v.model, e);
        Terminal.termHead(v, e);
        Terminal.termFoot(v, e);
        v.openSessionMenu(e, { position: { x: 20, y: 20 } }, cx);
        v.render(cx);
        v.closeMenu(cx);
      }
});

// two sessions of yours in one tab, side by side, and a third in its own; the map open, Herdr acting on panes
const splitWorld = async () => {
  const v = await open(),
    [a, b, c] = v.model.ents.filter((x) => !x.remote && x.herdr && x.address);
  ctl.native = true;
  v.h = { focus() {}, is_focused: () => false };
  ctl.spaces = [{ id: "sp1", name: "work", tabs: [{ id: "tb1", active: true }, { id: "tb2" }] }];
  ctl.panes = [
    { pane: "pa", terminal: a.address, tab: "tb1" },
    { pane: "pc", terminal: c.address, tab: "tb2" },
  ];
  ctl.terminals = v.model.ents.filter((x) => x.address).map((x) => ({ address: x.address, state: "live" }));
  ctl.focused = { space: "sp1", tab: "tb2", pane: "pc", terminal: c.address };
  ctl.runs.length = 0;
  return { v, a, b, c };
};
const viewShown = () => runsOf("layout.select").at(-1)[1].child;

test("a session shows its own herdr tab; ⌘D and ⇧⌘D split the pane you are in; ⌘H J K L move only in a split", async () => {
  const { v, a } = await splitWorld();
  v.command("vigil.split_right", cx);
  v.command("vigil.go_left", cx);
  v.command("vigil.lead", cx);
  assert.deepEqual(runsOf("pane.split").concat(runsOf("pane.go")), []); // on the map: nothing, the tab is hidden
  v.enter(a, cx);
  assert.equal(viewShown(), "vigil-panes");
  assert.deepEqual(runsOf("tab.select").at(-1), ["tab.select", { id: "tb1" }]);
  assert.deepEqual([ctl.focused.pane, runsOf("layout.set").length], ["pa", 0]);
  v.command("vigil.go_up", cx);
  assert.deepEqual(runsOf("pane.go"), []); // one pane: nowhere to go, no error toast
  v.command("vigil.split_right", cx);
  v.onLive(cx);
  v.command("vigil.split_down", cx);
  v.onLive(cx);
  assert.deepEqual(
    runsOf("pane.split").map((r) => r[1]),
    [
      { pane: "pa", direction: "right" },
      { pane: "n2", direction: "down" },
    ],
  );
  assert.equal(v.inside, a.id); // plain terminals: still your
  for (const d of ["go_left", "go_down", "go_up", "lead"]) v.command("vigil." + d, cx);
  assert.deepEqual(
    runsOf("pane.go").map((r) => r[1].direction),
    ["left", "down", "up", "right"],
  );
  assert.ok(!v.lead);
});

test("in a split the pane you move to is the session you are in, and a click on the map's rail gives it the keyboard back", async () => {
  const { v, a, b } = await splitWorld();
  ctl.panes.push({ pane: "pb", terminal: b.address, tab: "tb1" }, { pane: "ps", terminal: "t-sh", tab: "tb1" });
  v.enter(a, cx);
  v.onLive(cx);
  assert.equal(v.inside, a.id);
  ctl.focused = { space: "sp1", tab: "tb1", pane: "pb", terminal: b.address };
  v.onLive(cx);
  assert.equal(v.inside, b.id);
  ctl.focused = { space: "sp1", tab: "tb1", pane: "ps", terminal: "t-sh" };
  v.onLive(cx);
  assert.equal(v.inside, b.id); // a plain shell has no character: you are still in b
  ctl.focused = { space: "sp1", tab: "tb1", pane: null, terminal: null };
  ctl.runs.length = 0;
  v.focusTerm(cx);
  assert.deepEqual(runsOf("pane.focus")[0], ["pane.focus", { pane: "ps" }]);
  v.onLive(cx);
  ctl.focused = { space: "sp1", tab: "tb2", pane: "pc", terminal: "x" }; // another tab came up from outside
  v.onLive(cx);
  assert.deepEqual([runsOf("tab.select").at(-1)[1].id, v.inside], ["tb1", b.id]);
});

test("entering the other session of a split is not undone by the pane that still has the keyboard", async () => {
  const { v, a, b } = await splitWorld();
  ctl.panes.push({ pane: "pb", terminal: b.address, tab: "tb1" });
  v.enter(a, cx);
  v.onLive(cx);
  ctl.focusFails = true; // the focus lands some frames later
  v.enter(b, cx);
  v.onLive(cx);
  assert.equal(v.inside, b.id);
  ctl.focusFails = false;
  tick();
  v.onLive(cx);
  assert.deepEqual([v.inside, ctl.focused.pane], [b.id, "pb"]);
});

test("⌘W closes one pane of a split, the tab with the last; closing your session's pane keeps you in the split", async () => {
  const { v, a, b } = await splitWorld();
  ctl.panes.push({ pane: "pb", terminal: b.address, tab: "tb1" });
  v.enter(a, cx);
  v.onLive(cx);
  v.command("vigil.close", cx);
  assert.deepEqual([runsOf("pane.close"), runsOf("tab.close")], [[["pane.close", { pane: "pa" }]], []]);
  ctl.terminals = ctl.terminals.filter((t) => t.address !== a.address);
  ctl.focused = { space: "sp1", tab: "tb1", pane: "pb", terminal: b.address };
  v.onLive(cx);
  v.onLive(cx);
  assert.equal(v.inside, b.id);
  v.command("vigil.close", cx);
  assert.deepEqual(runsOf("tab.close"), [["tab.close", { id: "tb1" }]]);
});

test("the shell's window over a split session: the session stays behind it as a block, its panes back after", async () => {
  const { v, a } = await splitWorld();
  ctl.userHome = someHome();
  ctl.spaces.push({ id: "spS", name: "Shell", named: true, folder: "/", tabs: [{ id: "tbS", active: true }] });
  ctl.panes.push({ pane: "pS1", terminal: "t60", tab: "tbS" });
  v.enter(a, cx);
  v.onLive(cx);
  v.command("vigil.shell", cx);
  await settle();
  assert.deepEqual([viewShown(), termBlock()], ["vigil-term", { terminal: a.address }]);
  v.onLive(cx);
  assert.equal(ctl.focused.tab, "tbS"); // not fought over
  v.command("vigil.shell", cx);
  assert.equal(viewShown(), "vigil-panes");
  assert.deepEqual([ctl.focused.tab, v.inside], ["tb1", a.id]);
});

// ------------------------------------------------------------------ the right panel folded (⌥⌘B)
const nodes = (el) => (el?.tree ? [el.tree, ...el.tree.kids.flatMap(nodes)] : []);
const words = (el) => (el?.tree ? el.tree.kids.flatMap(words) : el ? [String(el)] : []);
const byId = (el, id) => nodes(el).filter((n) => String((n.calls.id || [])[0]).startsWith(id));
const click = (node) => node.calls.on_click[0]({}, cx);
const planned = () => {
  const steps = Array.from({ length: 14 }, (_, i) => ({
    text: `Step number ${i + 1}`,
    status: i === 1 ? "dropped" : i < 10 ? "done" : i === 10 ? "active" : "todo",
  }));
  const openPrs = [
    { number: 25064, status: "ci_failing", title: "Prewarm typing", url: "https://x.test/25064" },
    { number: 25067, status: "green", title: "Reply path", url: "https://x.test/25067" },
  ];
  return shellOf({
    id: "c-plan",
    session: "s-plan",
    kind: "claude",
    title: "Planned",
    was: null,
    context: 12,
    openPrs,
    mergedPrs: 3,
    plan: { goal: "Ship it", steps },
    terminal: herdrAt("t30"),
  });
};
const sideWidth = () =>
  runsOf("layout.resize")
    .filter((r) => r[1].id === "vigil-side")
    .at(-1)?.[1].px;
const sideOfLayout = () => {
  const find = (n) => (n.id === "vigil-side" ? n : (n.children || []).map(find).find(Boolean));
  return find(JSON.parse(readFileSync(new URL("../layouts/vigil.json", import.meta.url), "utf8"))).size.px;
};
const insidePlanned = async (more = planned()) => {
  ctl.snapshot = snapWith(more);
  const v = await open();
  ctl.panes = [{ pane: "pP", terminal: more.terminal.address, tab: "tbP" }];
  v.h = { focus() {}, is_focused: () => false };
  v.enter(v.model.byId[more.id], cx);
  return v;
};

test("⌥⌘B inside folds the right panel and back, keeps the keyboard in the terminal, and is remembered", async () => {
  const v = await insidePlanned();
  assert.equal(sideWidth(), sideOfLayout());
  ctl.focused = null;
  ctl.runs.length = 0;
  v.command("vigil.side", cx);
  const narrow = sideWidth();
  assert.ok(narrow < sideOfLayout() / 2);
  assert.equal(ctl.focused.pane, "pP");
  assert.equal((await open()).sideOpen, false);
  v.command("vigil.side", cx);
  assert.equal(sideWidth(), sideOfLayout());
  assert.equal((await open()).sideOpen, true);
});

test("going into a session while the right panel is folded sets the narrow width", async () => {
  ctl.shared["vigil.sideOpen"] = false;
  await insidePlanned();
  assert.ok(sideWidth() < sideOfLayout() / 2);
});

test("⌥⌘B on the map does nothing", async () => {
  const v = await open();
  ctl.runs.length = 0;
  v.command("vigil.side", cx);
  assert.equal(sideWidth(), undefined);
  assert.equal(v.sideOpen, true);
  assert.equal(ctl.shared["vigil.sideOpen"], undefined);
});

test("folded: every open PR opens on a click, and one mark per plan step carries its text", async () => {
  const Stats = await import("../mods/vigil/draw/stats.js"),
    v = await insidePlanned(),
    e = v.model.byId["c-plan"];
  v.command("vigil.side", cx);
  const strip = Stats.stats(v, v.model, e),
    opened = [];
  v.openUrl = (url) => opened.push(url);
  byId(strip, "spr-").forEach(click);
  assert.deepEqual(opened, ["https://x.test/25064", "https://x.test/25067"]);
  const tips = byId(strip, "sj-").map((n) => n.calls.tooltip[0].split("\n"));
  assert.deepEqual(
    tips,
    e.s.plan.steps.map((s) => [s.text, s.status === "todo" ? "open" : s.status]),
  );
  assert.deepEqual(words(strip), ["#25064", "failing", "#25067", "green", "✓ 3", "⌥⌘B"]);
  click(byId(strip, "side-unfold")[0]);
  assert.equal(v.sideOpen, true);
  assert.equal(sideWidth(), sideOfLayout());
});

test("folded with no plan and no PR: only the unfold control and the key", async () => {
  const Stats = await import("../mods/vigil/draw/stats.js");
  const _Terminal = await import("../mods/vigil/draw/terminal.js");
  const v = await insidePlanned(shellOf());
  v.command("vigil.side", cx);
  const strip = Stats.stats(v, v.model, v.model.byId["c-sh"]);
  assert.deepEqual(words(strip), ["⌥⌘B"]);
  assert.equal(byId(strip, "sj-").length, 0);
  assert.equal(byId(strip, "side-unfold").length, 1);
});

test("the wide panel keeps its sections and folds from its own icon; ⌘L still sends while folded", async () => {
  const Stats = await import("../mods/vigil/draw/stats.js"),
    v = await insidePlanned(),
    e = v.model.byId["c-plan"];
  const wide = Stats.stats(v, v.model, e),
    said = words(wide);
  for (const t of ["PULL REQUESTS", "JOURNEY", "Ship it", "Reply path", "Step number 11"])
    assert.ok(said.includes(t), t);
  click(byId(wide, "side-fold")[0]);
  assert.equal(v.sideOpen, false);
  v.command("vigil.lead", cx);
  v.onKey({ key: "g", key_char: "g", keystroke: "g", modifiers: {} }, cx);
  await settle();
  assert.deepEqual(
    atlasCalls()
      .find((x) => x.includes("send"))
      .slice(-2),
    ["s-plan", "go"],
  );
  assert.equal(v.sideOpen, false);
});

test("a link opens a web page and nothing else", async () => {
  const v = await open();
  ctl.execs.length = 0;
  for (const url of ["file:///etc/hosts", "/Applications/Calculator.app", "-aCalculator", "x-thing://do", "", null])
    v.openUrl(url, cx);
  v.openUrl("https://example.test/pull/7", cx);
  await settle();
  assert.deepEqual(
    ctl.execs.filter(([cmd]) => cmd === "open"),
    [["open", "https://example.test/pull/7"]],
  );
});
