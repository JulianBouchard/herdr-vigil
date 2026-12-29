// The program that paints the map (renderer.js): offered where it is missing, fetched only with a yes, kept only if
// it is the very file; and the people it draws one by one (main.js muster). curl is a copy from a folder here.
import { registerHooks } from "node:module";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STUB = { herdr: "./stubs/herdr.mjs", "gpui-kit": "./stubs/gpui.mjs", "gpui-base": "./stubs/gpui.mjs" };
registerHooks({
  resolve: (spec, ctx, next) =>
    STUB[spec] ? { url: new URL(STUB[spec], import.meta.url).href, shortCircuit: true } : next(spec, ctx),
});
const { ctl } = await import("./stubs/herdr.mjs");
const { declineRenderer, fetchRenderer, rendererOffer } = await import("../mods/vigil/map/renderer.js");
const Vigil = (await import("../mods/vigil/main.js")).default;

const PROGRAM = "#!/bin/sh\necho painted\n",
  sha = (t) => createHash("sha256").update(t).digest("hex"),
  PATH = process.env.PATH;
const MACHINE = execFileSync("uname", ["-sm"], { encoding: "utf8" }).trim();
let web, baker;
const release = (files) =>
  writeFileSync(
    join(ctl.home, "mods/vigil/renderer.json"),
    JSON.stringify({ version: "1", from: "https://example.test/v1/", files }),
  );
const pinned = (text = PROGRAM) => ({ [MACHINE]: { name: "vigil-bake", sha256: sha(text), bytes: 1400000 } });

const pending = [],
  timers = [];
const cx = {
  timer: { every() {}, after: (_ms, f) => timers.push(f) },
  sleep: async () => {},
  spawn: (f) => pending.push(f(cx)),
  notify() {},
  new: (C) => new C(),
  focus_handle: () => ({ focus() {} }),
  window: () => ({ on() {} }),
};
const idle = async () => {
  do await new Promise((r) => setTimeout(r, 1));
  while (ctl.io);
};
const settle = async () => {
  do await Promise.race([Promise.all(pending.splice(0)).then(idle), idle()]);
  while (pending.length);
};
async function open() {
  const v = new Vigil();
  v.init({ role: "map" }, cx);
  await settle();
  await settle();
  assert.equal(v.err, null);
  return v;
}

const asked = []; // the people asked of the renderer, run by run
let refuses = null;
beforeEach(() => {
  const box = mkdtempSync(join(tmpdir(), "vigil-renderer-"));
  Object.assign(ctl, { home: join(box, "app"), userHome: box, shared: {}, execs: [], io: 0 });
  web = join(box, "web");
  baker = join(ctl.home, "data/vigil/bin/vigil-bake");
  for (const d of [join(ctl.home, "mods/vigil"), web, join(box, "bin")]) mkdirSync(d, { recursive: true });
  writeFileSync(
    join(box, "bin/curl"),
    `#!/bin/sh\nfor a; do case "$last" in -o) to=$a;; esac; last=$a; done\nexec cp "${web}/$(basename "$last")" "$to"\n`,
  );
  chmodSync(join(box, "bin/curl"), 0o755);
  process.env.PATH = join(box, "bin") + ":" + PATH;
  writeFileSync(join(web, "vigil-bake"), PROGRAM);
  const session = (i) => ({
    id: `0a0a0a0a-0000-4000-8000-0000000000${10 + i}`,
    title: "s" + i,
    project: "~/w/a",
    branch: "main",
    turn: "working",
    since: 1_800_000_000,
    needs: null,
    openPrs: [],
    liveTasks: [],
    plan: { goal: "", steps: [] },
    map: { region: "landing", x: null, y: null },
    terminal: { kind: "herdr", sendable: true, address: "t" + i },
  });
  ctl.snapshot = JSON.stringify({
    generatedAt: 1_800_000_000,
    regions: [{ id: "landing", name: "The Landing", biome: "landing" }],
    sessions: Array.from({ length: 12 }, (_, i) => session(i)),
    edges: { spawned: [], messaged: [], stacked: [], shared: [] },
    families: [],
  });
  asked.length = 0;
  refuses = null;
  pending.length = 0;
  ctl.bake = async (args) => {
    if (!/ crew /.test(args[1])) return { code: 1, stdout: "", stderr: "no land here" };
    const list = join(args[4], "crew.json"),
      who = args.slice(5);
    asked.push(who);
    if (refuses) return { code: 1, stdout: "", stderr: refuses };
    mkdirSync(args[4], { recursive: true });
    const had = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")).who : [];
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
  };
});

test("it is offered where it is missing, and nowhere else", async () => {
  assert.equal(await rendererOffer(baker), null); // built from source: no release beside the mod
  release({ "Plan9 mips": pinned()[MACHINE] });
  assert.equal(await rendererOffer(baker), null); // nothing for this computer
  release(pinned());
  const file = await rendererOffer(baker);
  assert.equal(file.url, "https://example.test/v1/vigil-bake");
  declineRenderer(file);
  assert.equal(await rendererOffer(baker), null);
  release(pinned("a later one"));
  assert.ok(await rendererOffer(baker)); // the no was to the other one
});

test("one the person built is left alone; one fetched for an earlier version is offered the new one", async () => {
  release(pinned("a later one"));
  mkdirSync(join(ctl.home, "data/vigil/bin"), { recursive: true });
  writeFileSync(baker, PROGRAM);
  chmodSync(baker, 0o755);
  assert.equal(await rendererOffer(baker), null);
  release(pinned());
  await fetchRenderer(baker, { url: "https://example.test/v1/vigil-bake", sha256: sha(PROGRAM) });
  release(pinned("a later one"));
  assert.ok(await rendererOffer(baker));
});

test("a fetched file is kept only if it is the one released, and then it runs", async () => {
  release(pinned("something else"));
  await assert.rejects(fetchRenderer(baker, await rendererOffer(baker)), /not the file this version/);
  assert.deepEqual(readdirSync(join(ctl.home, "data/vigil/bin")), []);
  release(pinned());
  await fetchRenderer(baker, await rendererOffer(baker));
  assert.ok(statSync(baker).mode & 0o100);
  assert.equal(await rendererOffer(baker), null); // it is there now
});

test("a yes on the map fetches it and paints; a failure says why and can be tried again", async () => {
  release(pinned());
  writeFileSync(join(web, "vigil-bake"), "tampered");
  refuses = "vigil-bake: No such file or directory";
  const v = await open();
  assert.ok(v.offer && !v.offer.busy);
  v.paintIt(cx);
  assert.equal(v.offer.busy, true);
  await settle();
  assert.match(v.offer.why, /not the file/);
  assert.doesNotThrow(() => v.render(cx));
  writeFileSync(join(web, "vigil-bake"), PROGRAM);
  refuses = null;
  asked.length = 0;
  v.paintIt(cx);
  await settle();
  await settle();
  assert.equal(v.offer, null);
  assert.equal(asked.flat().length, new Set(asked.flat()).size);
  assert.ok(asked.flat().length > 1);
});

test("people are drawn when they first stand on the map, a few at a time and each once", async () => {
  const v = await open();
  await settle();
  assert.deepEqual(asked[0], []); // the set's list first: how many outfits there are
  assert.ok(asked.every((who) => who.length <= 5));
  const all = asked.flat();
  assert.equal(all.length, new Set(all).size);
  assert.equal(all.length, new Set(v.model.ents.map((e) => `${e.outfit % 30}-${e.tint}`)).size);
  asked.length = 0;
  await open();
  await settle();
  assert.deepEqual(asked, []); // all there from last time
});

test("a drawing that fails is not tried over and over", async () => {
  refuses = "no room on the disk";
  const v = await open();
  await settle();
  v.refresh(cx);
  await settle();
  v.refresh(cx);
  await settle();
  assert.equal(asked.length, 1);
});

test("opening the help draws whoever it shows, after the key press is long over", async () => {
  const v = await open(),
    before = asked.length,
    logs = [],
    log = console.log;
  let pressed = true;
  const ofThePress = {
    ...cx,
    notify() {
      if (!pressed) throw new Error("cx is no longer valid");
    },
  };
  console.log = (line) => logs.push(line);
  v.toggleHelp(ofThePress);
  pressed = false;
  await settle();
  console.log = log;
  assert.ok(asked.length > before);
  assert.deepEqual(logs, []);
});
