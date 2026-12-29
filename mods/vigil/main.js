// Vigil: the atlas map as a Herdr layout. The map is home; going in shows three islands: the rail (this
// copy, narrowed), the session's live terminal in the middle (a terminal block of the layout itself, so it
// takes the keyboard like any terminal) and the stats. Esc always goes back to the map; Shift+Esc goes to
// the session. Data: `atlas snapshot --map`; writes: atlas CLI.
// Keys: the `layout:vigil` section of keys.json.
import { View, div } from "gpui-kit";
import { h_flex, ScrollHandle, InputState, EditorState } from "gpui-base";
import { agents, terminals, exec, hc, home, appHome, run, openOverlay, closeOverlay, focused, spaces, panes, nextCommand, setAgentOrder, shared, setShared, props, keys, readTextFile, writeTextFile, theme, layout } from "herdr";
import * as G from "./geo.js";
import * as M from "./model.js";
import * as T from "./team.js";
import { sceneOf } from "./scene.js";
import { hasCrew, setCrew, undrawn } from "./people.js";
import { declineRenderer, fetchRenderer, rendererCard, rendererOffer } from "./renderer.js";
import { pulse } from "./moving.js";
import { vignette } from "./vista.js";
import { SEA } from "./tactic.js";
import { Signal } from "./signal.js";
import { Under } from "./under.js";
import { cardFor, plainToast, sessionCard, toastTarget } from "./toast.js";
import { face, hasWilds, hitWilds, setWilds } from "./cinders.js";
import { Alone } from "./alone.js";
import { help, turnPage, whoIsWho } from "./help.js";
import { askHorde, monsterCard, HORDE_W, Overview } from "./horde.js";
import { C, LAY, MONO, world, minimap, rail, card, edges, termHead, termRead, termFoot, stats, crew, crewH, boardCard, regionMenu, seaMenu, sessionMenu, bar, usageRows, usageMenu, usageMenuH, USAGE_W, shellBar, sweepPanel, lookView, lookIsland, ARM_MS } from "./draw.js";

// Zoom: every size is a hex's width on screen, in px.
const BANDS = [28, 70];  // Far below the first, Mid between, Near above
const HYST = 1.08;       // a band changes 8% past its line, so a slow zoom does not flicker
const HEX_MIN = 16, HEX_MAX = 260, HEX_START = 156, HEX_REVEAL = 56, HEX_FRAME = 200;
const ZOOM_RATE = 0.0035; // ⌘+scroll: k *= exp(-dy · rate), about ×2.4 for a 250 px swipe
const ZOOM_STEP = 1.25;   // ⌘+ / ⌘-
const POLL_MS = 10000;
const LOAD_TIMEOUT_MS = 20000; // a snapshot takes about a second; one that has not answered by then is retried
const LOST_MS = 10000; // an atlas call still unsettled this long past its own timeout never will be: given up
const NEW_TRIES = [700, 1000, 1300, 1500, 1500]; // ⌘T: refresh until the new session shows, ~6 s in all
const EDGE_INSET = 30, EDGE_NEAR = 36, EDGE_MAX = 12; // off-screen markers: px in from the edge, merge distance, how many
// The layout's nodes for going in (layouts/vigil.json).
const NODE = { map: "vigil-map", mid: "vigil-mid", side: "vigil-side", view: "vigil-view", panes: "vigil-panes", term: "vigil-term", read: "vigil-read", look: "vigil-look" };
// A layout node by id, in a layout tree.
const findNode = (n, id) => {
  if (!n || typeof n !== "object") return null;
  if (n.id === id) return n;
  for (const c of n.children || []) { const f = findNode(c, id); if (f) return f; }
  return null;
};
// `atlas look` (atlas/look.py) leaves a request here and wakes us with vigil.look; we answer in `ack`.
const LOOK_BOX = "/data/vigil/look", LOOK_POLL_MS = 1000;
// `atlas goto` (a clicked notification, atlas/goto.py) leaves a request here and wakes us with vigil.goto.
const GOTO_BOX = "/data/vigil/goto";
const LAND = "data/vigil/land/", BAKER = "/data/vigil/bin/vigil-bake", BAKE_MS = 180000, A_FEW = 5; // the rendered land, and what renders it (renderer/)
// vigil-daemon writes the team's world and its signals here (atomic renames) and reads the
// player's actions from actions/; the board (board.json) and the Slack lobby (lobby.json) too.
// Read once a second; nothing changes on the map while it is empty.
const SHARED_BOX = "/data/vigil/shared", SHARED_POLL_MS = 1000;
// The map copy. The copies around the terminal (head, foot, reader, stats) draw from it: one model, one
// selection. Set in the map's init, so a reload points every copy at the new build's map.
let MAP = null;
const DRAWN = new Signal(); // the map drew: the copies around it redraw if what they show changed
const BAR = { w: 1400 }; // the bar's width, learned from its size
// A copy's loop: run `check` after every map draw, and once at start; it ends with the copy's build, or
// once `alive` says no (a popup's copy, closed).
function follow(cx, check, alive = () => true) {
  check(cx);
  cx.spawn(async (cx) => { for (;;) { await DRAWN.next(); if (!alive()) return; check(cx); } });
}
// The shell (⌃`): a herdr space named "Shell", its tab shown in a window over the map or a session. Shared
// as `vigil.shell`: { space, tab, pane (the one that had the keyboard last), folder, overlay (the open
// window), back (the space and tab shown before it) }.
const SHELL = { name: "Shell", key: "vigil.shell", nord: "#2e3440", line: "#434c5e", accent: "#88c0d0" };
const ARROW = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], h: [-1, 0], l: [1, 0], k: [0, -1], j: [0, 1] };

// Regions you can move: every one, the Landing and the Fallows too (not another player's).
const movable = (p) => !!p && (p.kind === "region" || p.kind === "capital");

// The look view's code: each copy that draws it keeps its own EditorState in `o` (made outside render, as
// EditorState must be), rebuilt when the file, raw/rendered or whole/from-the-line changes. Rendered
// markdown, images and the rest need none.
function syncLookCode(o, L) {
  const wants = !!L && L.text != null && (L.kind === "text" || (L.kind === "markdown" && L.raw));
  const key = wants ? `${L.id}:${!!L.raw}:${!!L.whole}` : "";
  if (o.codeKey === key) return;
  try { if (o.code) o.code.release(); } catch {}
  o.code = null; o.codeKey = key;
  if (!wants) return;
  const from = M.lookFrom(L), t = theme() || {};
  o.code = EditorState.new({ language: L.kind === "markdown" ? "md" : M.lookLang(L.name), readonly: true, value: M.lookValue(L.text, from),
    line_numbers: from === 1, font_family: MONO, font_size: 13,
    syntax: { keyword: t.ansi5 || "#b59fd6", string: t.ansi2 || "#86c29b", comment: C.dim, function: t.ansi4 || "#80aad6",
      type: t.ansi3 || "#d8bb7f", number: t.ansi1 || "#e48b80", constant: t.ansi6 || "#72bfc7" } });
}

// The province / session modifiers follow Herdr's own space.select / tab.select bindings.
function modifiers() {
  const SIGN = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" }, ORDER = Object.keys(SIGN);
  const name = (k) => k.split("-").slice(0, -1).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((x) => SIGN[x] || x).join("");
  try {
    const ks = keys();
    const big = ks.find((b) => b.section === "layout:vigil" && /^vigil\.big1$/.test(b.action));
    const small = ks.find((b) => b.section === "layout:vigil" && /^vigil\.small1$/.test(b.action));
    const isle = ks.find((b) => b.section === "layout:vigil" && /^vigil\.isle1$/.test(b.action));
    const lead = ks.find((b) => b.section === "layout:vigil" && b.action === "vigil.lead");
    // keys of your own for one kind of session: "vigil.new_codex"
    const kinds = ks.flatMap((b) => { const k = b.section === "layout:vigil" && /^vigil\.new_([a-z]+)$/.exec(b.action); return k && k[1] !== "shell" ? [{ keys: name(b.keys) + b.keys.split("-").pop().toUpperCase(), kind: k[1] }] : []; });
    return { kinds, big: big ? name(big.keys) : "⌃", small: small ? name(small.keys) : "⌘", isle: isle ? name(isle.keys) : "⌥",
      lead: lead ? name(lead.keys) + lead.keys.split("-").pop().toUpperCase() : "⌘L" };
  } catch {
    return { kinds: [], big: "⌃", small: "⌘", isle: "⌥", lead: "⌘L" };
  }
}

export default class Vigil extends View {
  init(p, cx) {
    const given = { ...(props() || {}), ...(p || {}) };
    this.role = given.role || (given.overlay && "title" in given ? "toast" : "map"); // Herdr opens a notification with its own props
    if (this.role === "toast") {
      const card = cardFor(given, this.toastOf(given), Date.now() / 1000);
      if (card) { this.closed = true; closeOverlay(given.overlay); openOverlay(card); return; }
      this.sig = "";
      follow(cx, (cx) => { // what the session said comes with the snapshot after its turn
        const sig = MAP ? String(MAP.loadedAt) : "";
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      }, () => !this.closed);
      return;
    }
    if (this.role === "bar") { // the counts, the limits and the sweep chip, from the map copy's model: redraw when they change, and each minute
      this.sig = "";
      const check = (cx) => {
        const v = MAP, c = v && v.model ? M.sessionCounts(v.model) : null; // live status changes the counts between snapshots
        const sig = v ? `${v.loadedAt}:${!!v.sweep}:${v.limits || ""}:${v.usageRev}:${Math.floor(Date.now() / 60000)}:${c ? M.countsTip(c) : ""}` : "";
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      };
      follow(cx, check);
      cx.timer.every(60000, check); // the limits' clock
      return;
    }
    if (this.role === "shellbar") { // the shell window's title bar (it redraws on setShared)
      this.overlay = { ...(props() || {}), ...(p || {}) }.overlay || null;
      return;
    }
    if (this.role === "limits") { // the accounts dropdown, a popup under the bar
      this.overlay = { ...(props() || {}), ...(p || {}) }.overlay || null; this.sig = "";
      follow(cx, (cx) => {
        const v = MAP, sig = v ? `${v.loadedAt}:${v.usageRev}` : "";
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      }, () => !this.closed);
      return;
    }
    if (this.role === "look") { // the look view inside a session (the vigil-look block of the view stack)
      this.o = { code: null, codeKey: "", box: null }; this.sig = "";
      follow(cx, (cx) => {
        const v = MAP, L = v && v.inside ? v.look : null;
        syncLookCode(this.o, L);
        const sig = L ? `${v.lookRev}:${this.o.codeKey}` : "";
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      });
      return;
    }
    if (this.role !== "map") { // a block around the terminal: redraw when the map changes (a cheap check)
      this.scroll = { handle: ScrollHandle.new(), at: null }; this.sig = "";
      follow(cx, (cx) => {
        const v = MAP, sig = v && v.inside ? `${v.rev}:${v.inside}` : "";
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      });
      return;
    }
    MAP = this; this.rev = 0;
    this.h = cx.focus_handle();
    this.h.focus();
    this.size = { width: 1400, height: 860 };
    this.origin = { x: 0, y: 30 }; // the map's top left in the window (the bar above it), learned from the pointer
    this.k = HEX_START / G.SQ3; this.band = null; this.cam = { x: 0, y: 0 }; this.glideUntil = 0; this.back = null; this.isle = null; this.setBand();
    this.snap = null; this.model = null; this.err = null; this.loading = false; this.again = false; this.loadedAt = 0;
    this.sel = null; this.prov = null; this.hover = null; this.inside = null; this.more = false; this.showHelp = false; this.sweep = null;
    this.open = {}; this.keysShown = false; this.cmdHeld = false; this.flash = null;
    this.press = null; this.drag = null; this.pan = null; this.mdrag = false; this.rpress = null; this.rdrag = null;
    this.menu = null; this.pinTried = new Set(); this.placing = new Set(); this.overlapSaid = "";
    this.look = null; this.lookSeen = null; this.lookLast = null; this.lookRev = 0; this.o = { code: null, codeKey: "", box: null }; this.homeDir = home();
    this.team = { world: null, signals: null, dismissed: new Set(), board: null, lobby: null }; this.teamText = { w: null, s: null, b: null, l: null }; this.alarming = new Set();
    this.flag = null; // the board's root whose card shows (a flag in the harbour, clicked)
    this.monster = null; this.hoverWild = null; this.wildPress = null; this.horde = false; this.hordeTab = "biggest"; // the Cinders (cinders.js): the selected monster, the overview
    this.limits = null; this.limitsShut = 0; this.usageSet = new Map(); this.usageRev = 0;
    this.alone = null; // Herdr's own data (alone.js), once atlas is known not to be installed
    this.liveSig = null; this.wrote = new Set(); this.mods = modifiers(); this.placedOnce = false; this.tails = {}; this.railOpen = shared("vigil.railOpen") !== false; this.sideOpen = shared("vigil.sideOpen") !== false; this.tactic = shared("vigil.tactic") === true;
    // a terminal window left by an earlier build of this mod would float orphaned
    const old = shared("vigil.overlay");
    if (old) { try { closeOverlay(String(old)); } catch {} setShared("vigil.overlay", null); }
    const win = shared("vigil.shellOverlay"); // a shell window from an earlier build
    if (win) { try { closeOverlay(String(win)); } catch {} setShared("vigil.shellOverlay", null); }
    const sh = shared(SHELL.key); // the shell's window from before a reload: shut, and the tab shown before it back
    if (sh && sh.overlay) { try { closeOverlay(String(sh.overlay)); } catch {} this.shellBack(sh); setShared(SHELL.key, { ...sh, overlay: null, back: null }); }
    for (const k of ["vigil.isles", "vigil.fixed", "vigil.debug"]) if (shared(k) != null) { try { setShared(k, null); } catch {} } // kept by earlier builds: atlas and the world say now
    this.layoutOut(); // a reload or a restart while inside: the layout's clicks still show the inside
    this.land = null; this.offer = null; this.landWas = null; this.landText = null; this.landBusy = true; this.cleared = new Set();
    this.readLayout(cx);
    this.refresh(cx);
    this.openLand(cx);
    cx.timer.every(POLL_MS, (cx) => this.refresh(cx));
    // Herdr's live status and a terminal ending arrive as events: the render reads them
    // (Herdr renders the map when they change) and fires `live`; this task acts outside the render.
    this.live = new Signal();
    cx.spawn(async (cx) => { for (;;) { await this.live.next(); await cx.sleep(0); this.onLive(cx); } });
    // A click in another copy (the stats, the head, a notification) changed the map's state: draw it now.
    this.wake = new Signal(); this.asked = [];
    cx.spawn(async (cx) => { for (;;) { await this.wake.next(); await cx.sleep(0); for (const f of this.asked.splice(0)) try { f(cx); } catch (e) { console.log("vigil: " + ((e && e.message) || e)); } this.goToast(cx); cx.notify(); } });
    this.overview = cx.new(Overview); // the tickets' panel (horde.js)
    this.under = cx.new(Under); // the borders and the tactical ground: they draw on their own (under.js)
    cx.timer.every(LOOK_POLL_MS, (cx) => this.pollLook(cx)); // in case `herdr-app do vigil.look` never reaches us
    this.gotoSeen = shared("vigil.gotoSeen") || null; this.prevIn = null; // the last session you were inside (vigil.back)
    cx.timer.every(LOOK_POLL_MS, (cx) => this.pollGoto(cx)); // and `herdr-app do vigil.goto`
    this.readTeam(cx);
    cx.timer.every(SHARED_POLL_MS, (cx) => this.readTeam(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        try { this.command(String(c), cx); } catch (e) { this.say("vigil: " + (e.message || e), "bad", cx); }
        this.redraw(cx);
      }
    });
  }

  close() {
    if (this.role === "map" && MAP === this) MAP = null;
    this.closed = true;
    if (this.role === "limits" && MAP) MAP.limitsClosed(this.overlay);
    // the shell's window went some other way (a layout switch): no longer open
    const sh = this.role === "shellbar" && this.overlay ? shared(SHELL.key) : null;
    if (sh && sh.overlay === this.overlay) { try { setShared(SHELL.key, { ...sh, overlay: null }); } catch {} }
  }

  // ---------------------------------------------------------------- data
  // atlas when it is installed, else Herdr alone (alone.js): decided by the first snapshot, until the next reload.
  async atlas(args, stdin, timeout = 60000) {
    if (this.alone) return this.alone.call(args, stdin);
    const bin = home() + "/.local/bin/atlas";
    if (stdin != null) return exec("/bin/sh", ["-c", 'd="$1"; b="$2"; shift 2; printf "%s" "$d" | "$b" "$@"', "sh", stdin, bin, ...args], { timeout });
    try { return await exec(bin, args, { timeout }); } catch {}
    try { return await exec("atlas", args, { timeout }); } catch (e) {
      if (this.snap || !(await this.noAtlas(bin, e))) throw e;
      this.alone = new Alone();
      if (shared("vigil.sideOpen") == null) this.sideOpen = false; // the right panel is atlas's, mostly
      return this.alone.call(args, stdin);
    }
  }
  // Not installed, rather than a laptop too busy to start it (then the map waits for atlas, as ever).
  async noAtlas(bin, e) {
    if (/temporar|too many|timed? ?out/i.test(String((e && e.message) || e))) return false;
    return (await readTextFile(bin).catch(() => "a program")) === null;
  }

  // One load at a time. A load whose exec never settles (seen: the map froze for good, ⌘T timed out and its
  // pointer hex still looked free) is given up after LOAD_TIMEOUT_MS + LOST_MS, and its late answer dropped.
  refresh(cx, then) {
    if (then) (this.afterLoad = this.afterLoad || []).push(then); // once a load that started after this call ends
    if (this.loading && Date.now() - this.loadingSince < LOAD_TIMEOUT_MS + LOST_MS) { this.again = true; return; }
    const gen = (this.loadGen = (this.loadGen || 0) + 1);
    this.loading = true; this.loadingSince = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await this.atlas(["snapshot", "--map"], null, LOAD_TIMEOUT_MS);
        if (gen !== this.loadGen) return; // given up on: a newer load owns the state
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `atlas exited ${r.code}`);
        this.snap = JSON.parse(r.stdout);
        this.usageSettled();
        this.err = null; this.loadedAt = Date.now(); this.rev++;
        this.rebuild();
        this.survey(cx);
        this.muster(cx);
        this.hatch(cx);
        this.writeBack(cx);
        this.pin(cx);
        this.growFallows(cx);
        this.warnOverlap(cx);
        this.arrived(cx);
      } catch (e) {
        if (gen !== this.loadGen) return;
        this.err = String((e && e.message) || e);
      }
      this.loading = false;
      this.redraw(cx);
      if (this.again) { this.again = false; this.refresh(cx); }
      else for (const f of (this.afterLoad || []).splice(0)) f(cx);
    });
  }

  // The accounts in the bar (atlas usage): the dropdown, a Herdr popup at the bar's right end, and the ones
  // removed. A click shows at once (`usageSet`: org -> removed), until a snapshot says the same.
  usage() {
    const u = this.snap && this.snap.usage;
    if (!u || !u.others || !this.usageSet.size) return u;
    return { ...u, others: u.others.map((o) => (this.usageSet.has(o.org) ? { ...o, hidden: this.usageSet.get(o.org) } : o)) };
  }
  usageSettled() {
    const others = (this.snap.usage && this.snap.usage.others) || [];
    for (const [org, gone] of this.usageSet) {
      const o = others.find((x) => x.org === org);
      if (!o || !!o.hidden === gone) this.usageSet.delete(org);
    }
  }
  toggleLimits(cx) {
    if (this.limits) return this.closeLimits(cx);
    if (Date.now() - this.limitsShut < 300) return; // the press on the chip already closed it
    const r = usageRows(this.usage(), Date.now() / 1000);
    if (!r) return;
    this.limits = openOverlay({ mod: "vigil", kind: "popup", frame: "none", width: USAGE_W, height: Math.min(usageMenuH(r), this.size.height - 24),
      at: { x: Math.max(8, BAR.w - USAGE_W - 14), y: 32 }, props: { role: "limits" } });
    this.redraw(cx);
  }
  closeLimits(cx) {
    const id = this.limits;
    this.limitsClosed(id);
    try { closeOverlay(String(id)); } catch {}
    if (this.inside && !this.look) this.focusTerm(cx);
    this.redraw(cx);
  }
  limitsClosed(id) { // also when Herdr closed it (Esc, a click beside it)
    if (!this.limits || (id && id !== this.limits)) return;
    this.limits = null; this.limitsShut = Date.now();
    if (this.wake) this.wake.fire();
  }
  setUsage(orgs, gone, args, cx) {
    for (const org of orgs) this.usageSet.set(org, gone);
    this.usageRev++;
    this.redraw(cx);
    cx.spawn(async (cx) => {
      const r = await this.write(args);
      if (r.code !== 0) {
        for (const org of orgs) this.usageSet.delete(org);
        this.usageRev++;
        this.say((r.stderr || r.stdout || "atlas failed").trim().split("\n").pop().replace(/^atlas: /, ""), "bad", cx);
        this.redraw(cx);
      }
      this.refresh(cx);
    });
  }
  removeAccount(org, cx) { this.setUsage([org], true, ["usage", "remove", org], cx); }
  restoreAccounts(cx) {
    const u = this.usage();
    this.setUsage(((u && u.others) || []).filter((o) => o.hidden).map((o) => o.org), false, ["usage", "restore"], cx);
  }

  // The shared world: world.json and signals.json, and the board and the lobby, read
  // again only when one changed.
  readTeam(cx) {
    if (this.teamReading || !cx || this.alone) return;
    this.teamReading = true;
    const box = appHome() + SHARED_BOX;
    cx.spawn(async (cx) => {
      try {
        // absent: null; failed (unreadable, over 1 MiB): undefined
        const read = (f) => readTextFile(box + "/" + f).then((x) => x, () => undefined);
        const [w, s, b, l] = await Promise.all([read("world.json"), read("signals.json"), read("board.json"), read("lobby.json")]);
        const was = this.teamText;
        if (w === was.w && s === was.s && b === was.b && l === was.l) return;
        this.teamText = { w, s, b, l };
        const t = this.team, W = T.accept(t.world, w), S = T.accept(t.signals, s), Bo = T.accept(t.board, b), L = T.accept(t.lobby, l);
        t.world = W.value; t.signals = S.value; t.board = Bo.value; t.lobby = L.value; // a bad read keeps the last good one
        const bad = [W.bad && "world.json " + W.bad, S.bad && "signals.json " + S.bad, Bo.bad && "board.json " + Bo.bad, L.bad && "lobby.json " + L.bad].filter(Boolean).join(", ");
        if (bad && bad !== this.teamBad) console.log("vigil: kept the last good shared world: " + bad);
        this.teamBad = bad;
        const open = new Set(T.collisions(t.signals).map((c) => c.id)); // a false alarm stays hidden until the daemon drops it
        for (const id of t.dismissed) if (!open.has(id)) t.dismissed.delete(id);
        this.rev++;
        this.rebuild();
        this.redraw(cx);
      } finally { this.teamReading = false; }
    });
  }
  // "Not a conflict": one action file for the daemon, written whole in shared/ then renamed into
  // actions/<unique>.json; the line goes at once. One write per collision, however often it is clicked.
  falseAlarm(r, cx) {
    const t = this.team;
    if (!r || t.dismissed.has(r.id) || this.alarming.has(r.id)) return;
    this.alarming.add(r.id);
    const dir = appHome() + SHARED_BOX, name = `fa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    cx.spawn(async (cx) => {
      const res = await exec("/bin/sh", ["-c", 'mkdir -p "$1/actions" && printf "%s" "$2" > "$1/.$3.tmp" && mv -f "$1/.$3.tmp" "$1/actions/$3.json"', "sh", dir, T.falseAlarm(r.id), name], { timeout: 5000 })
        .catch((e) => ({ code: 1, stderr: String((e && e.message) || e) }));
      this.alarming.delete(r.id);
      if (res.code !== 0) this.say("Could not mark it: " + (res.stderr || "").trim().split("\n").pop(), "bad", cx);
      else {
        t.dismissed.add(r.id);
        this.rebuild();
        this.say(`Not a conflict: ${r.to.player}'s ${M.clip(r.to.title, 40)}.`, "ok", cx);
      }
      this.redraw(cx);
    });
  }
  // Another player's session is read-only here: nothing goes in, is typed, moved or marked.
  theirs(e, cx) {
    if (!e || !e.remote) return false;
    this.say(`${e.nick} is ${e.player}'s: read-only here.`, "ok", cx);
    if (cx) this.redraw(cx);
    return true;
  }

  liveMap() {
    const m = new Map();
    for (const a of agents()) m.set(a.address, a.status);
    return m;
  }

  rebuild() {
    if (!this.snap) return;
    const now = Date.now() / 1000;
    // the tickets or the shared world must never cost you your own map: without them, said once in the log
    const live = this.liveMap(), isle = shared("vigil.cinders"), bare = { ...this.snap, tickets: null };
    const ways = [["", this.snap, this.team], ["the tickets were", bare, this.team], ["the shared world was", this.snap, null], ["the shared world and the tickets were", bare, null]];
    let left = null;
    for (const [i, [what, snap, team]] of ways.entries()) {
      try { this.model = M.build(snap, live, now, team, Array.isArray(isle) ? isle : null); }
      catch (err) { if (i === ways.length - 1) throw err; if (!i) left = String((err && err.message) || err); continue; }
      if (what && this.leftOut !== left) console.log(`vigil: ${what} left out: ${left}`);
      this.leftOut = left;
      break;
    }
    const m = this.model;
    if (m.wilds && String(m.wilds.c) !== String(isle)) { try { setShared("vigil.cinders", m.wilds.c); } catch {} } // it stays there while that is clear
    if (this.sel && !(m.byId[this.sel] && m.byId[this.sel].cell)) this.sel = null;
    if (this.flag && !(m.board && m.board.byId[this.flag])) this.flag = null; // its root left the board
    if (this.monster && !(m.wilds && m.wilds.byId[this.monster])) this.monster = null; // slain, or no longer among those shown
    if (this.horde && !m.wilds) this.horde = false;
    // The session left the map (closed): out, but only once a second snapshot agrees, so a reading that
    // missed it for a moment never throws you out of a session you are typing in.
    if (this.inside && m.byId[this.inside]) this.missFrom = null;
    else if (this.inside && this.tabPanes().length) { // its pane of the split was closed: you are in the one that is left
      const left = this.tabPanes().map((x) => x.terminal), heir = m.ents.find((x) => !x.remote && x.address && left.includes(x.address));
      if (heir) this.enter(heir, null);
    } else if (this.inside && !this.missFrom) this.missFrom = this.loadedAt || 1;
    else if (this.inside && this.missFrom !== this.loadedAt) this.leave(null, "it left the map");
    if (this.isle && !m.islands.some((x) => x.name === this.isle)) this.isle = null;
    if (this.menu && (this.menu.ent ? !m.byId[this.menu.ent] : !this.menu.sea && !m.provOf[this.menu.id])) this.closeMenu(null);
    if (!this.placedOnce) { // open close, framing the hottest cluster (else the capital)
      this.placedOnce = true;
      const p = M.hottest(m);
      this.prov = p.id;
      this.frameProv(p, null);
    } else { this.k = this.clampK(this.k); this.clampCam(); this.setBand(); }
  }

  // ---------------------------------------------------------------- the land (renderer/, vista.js)
  // The land drawn last time, at once; then whether it still fits.
  openLand(cx) {
    cx.spawn(async (cx) => {
      const read = async (f) => { try { return JSON.parse(await readTextFile(`${appHome()}/${LAND}${f}`)); } catch { return null; } }; // none yet: the first bake writes them
      const scene = await read("scene.json"), man = await read("land.json");
      setCrew(LAND, await read("crew.json"));
      setWilds(LAND, await read("wilds.json"));
      for (const c of (scene && scene.cells) || []) if (c.clear) this.cleared.add(G.key(c.q, c.r));
      if (man && man.wild && Math.abs(man.tilt - G.TILT) < 1e-4) this.land = { dir: LAND, man };
      this.landBusy = false;
      const file = await rendererOffer(appHome() + BAKER);
      this.offer = file && { file };
      this.survey(cx);
      this.redraw(cx);
      await this.muster(cx);
    });
  }
  // The person's yes to the renderer: fetched, then everything is painted. A no is remembered for this version of it.
  paintIt(cx) {
    const { file } = this.offer;
    this.offer = { file, busy: true }; this.redraw(cx);
    cx.spawn(async (cx) => {
      try { await fetchRenderer(appHome() + BAKER, file); this.offer = null; } catch (e) { this.offer = { file, why: String((e && e.message) || e) }; }
      if (!this.offer) { this.landText = null; this.mustered = null; this.survey(cx); this.muster(cx); }
      this.redraw(cx);
    });
  }
  stayFlat(cx) { declineRenderer(this.offer.file); this.offer = null; this.redraw(cx); }
  // The people (people.js): the baker renders those on the map who were never seen before, a few at a time, so
  // they turn up one after the other. What it could not render is asked again only when somebody else is missing.
  async muster(cx) {
    if (this.mustering || !this.model) return;
    this.mustering = true;
    const wanted = () => undrawn([...this.model.ents, ...(this.showHelp ? whoIsWho(this.alone) : [])]).sort();
    for (let who = wanted(); (!hasCrew() || who.length) && this.mustered !== who.join(" "); who = wanted()) {
      this.mustered = who.join(" ");
      try {
        const r = await exec("/bin/sh", ["-c", 'baker=$1; shift; exec nice -n 10 "$baker" crew "$@"', "sh", appHome() + BAKER, `${appHome()}/${LAND}`, ...who.slice(0, A_FEW)], { timeout: BAKE_MS });
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
        setCrew(LAND, JSON.parse(await readTextFile(`${appHome()}/${LAND}crew.json`)));
        this.redraw(cx);
      } catch (e) { console.log("vigil: the crew was not rendered: " + String((e && e.message) || e)); }
    }
    this.mustering = false;
  }
  // The monsters (cinders.js), the same way, once there are tickets to show.
  async hatch(cx) {
    if (this.hatched || !this.model || !this.model.wilds) return;
    this.hatched = true;
    try {
      const r = await exec("/bin/sh", ["-c", 'exec nice -n 10 "$1" wilds "$2"', "sh", appHome() + BAKER, `${appHome()}/${LAND}`], { timeout: BAKE_MS });
      if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
      setWilds(LAND, JSON.parse(await readTextFile(`${appHome()}/${LAND}wilds.json`)));
      this.redraw(cx);
    } catch (e) { console.log("vigil: the monsters were not rendered: " + String((e && e.message) || e)); }
  }
  // The map's shape or its settlements changed: render what is new, in the background, and swap it in. One
  // bake at a time; a change meanwhile is seen at the next snapshot. A bake that fails is said once and tried
  // again only when the map changes: until one succeeds the flat hexes stand in.
  survey(cx) {
    if (!cx || !this.model || this.landBusy) return;
    for (const e of this.model.ents) this.cleared.add(G.key(e.cell.q, e.cell.r));
    const text = JSON.stringify(sceneOf(this.model, this.cleared));
    if (text === this.landText) return;
    this.landText = text; this.landBusy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/bin/sh", ["-c", 'mkdir -p "$1" && printf "%s" "$2" > "$1/scene.json" && exec nice -n 10 "$3" "$1/scene.json" "$1"', "sh", `${appHome()}/${LAND}`, text, appHome() + BAKER], { timeout: BAKE_MS });
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
        const man = JSON.parse(await readTextFile(`${appHome()}/${LAND}land.json`));
        this.landWas = this.land && { man: this.land.man, until: Date.now() + 4000 }; // the old pictures stay below while the new ones are read
        this.land = { dir: LAND, man };
      } catch (e) {
        const why = String((e && e.message) || e);
        console.log("vigil: the land was not rendered: " + why);
        if (!this.land && !this.alone && !this.offer) this.say("The land could not be rendered (README: build the renderer): " + why, "bad", cx);
      }
      this.landBusy = false;
      this.redraw(cx);
    });
  }

  // Herdr status changed (an agent started, stopped, asks): redraw from it now, and ask atlas again.
  readLive() {
    let live = "", ended = "", terms = "", all = [];
    try { live = agents().map((a) => a.address + ":" + a.status).join(","); } catch {}
    try { all = terminals(); terms = all.map((t) => t.address).join(","); } catch {} // a terminal opened or closed: a character comes or goes
    const e = this.inside && this.model && this.model.byId[this.inside];
    if (e && e.address) { const t = all.find((x) => x.address === e.address); ended = t ? String(t.state || "") : "gone"; }
    let at = "";
    if (this.inside && this.tab) { try { const f = focused(); at = f ? `${f.tab}/${f.pane}` : ""; } catch {} }
    const sig = `${live}|${terms}|${ended}|${at}`;
    if (sig === this.extSig) return;
    this.extSig = sig; this.liveNow = `${live}|${terms}`;
    if (this.live) this.live.fire();
  }
  // The map's state changed: draw it, and wake the other copies' checks (they follow the map's draws).
  redraw(cx) {
    cx.notify();
    if (MAP && MAP.wake) MAP.wake.fire();
  }
  // What the render read from Herdr changed (`live`): the terminal you are in ended, an
  // agent's status moved.
  onLive(cx) {
    this.followPane(cx);
    this.endedInside(cx);
    const sig = this.liveNow;
    if (sig === this.liveSig) return;
    const first = this.liveSig === null; // the first reading is the baseline the model was built with
    this.liveSig = sig;
    if (first) return;
    this.rebuild();
    this.redraw(cx);
    this.refresh(cx);
  }
  // The terminal of the session you are in ended: out. Herdr's terminals, not its agents: a Claude whose
  // status Herdr does not read (its program shows as zsh) is never among the agents. Two checks in a row
  // (3 s), so one odd reading never throws you out. With a pane left in its split you stay: the character is
  // that pane's at the next snapshot.
  endedInside(cx) {
    const e = this.inside && this.model && this.model.byId[this.inside];
    let all = null;
    try { all = terminals(); } catch {}
    if (!e || !e.address || !Array.isArray(all)) { this.gone = 0; return; }
    const t = all.find((x) => x.address === e.address), gone = (!t || (!!t.state && t.state !== "live")) && !this.tabPanes().some((x) => x.terminal !== e.address);
    this.gone = gone ? (this.gone || 0) + 1 : 0;
    if (this.gone === 1) cx.timer.after(1500, (cx) => this.endedInside(cx));
    if (this.gone >= 2) { this.gone = 0; this.leave(cx, "its terminal ended"); this.redraw(cx); }
  }

  // Sessions atlas has no position for are placed once by the map and written back, so nothing moves later.
  writeBack(cx) {
    const items = this.model.unplaced.filter((x) => !this.wrote.has(x.session));
    if (!items.length) return;
    if (this.writingBack) return;
    this.writingBack = true;
    cx.spawn(async (cx) => {
      const r = await this.write(["place", "--batch"], JSON.stringify(items));
      this.writingBack = false;
      if (r.code === 0) items.forEach((x) => this.wrote.add(x.session));
      else { this.say("Could not save positions: " + (r.stderr || "").trim().split("\n").pop(), "bad", cx); this.redraw(cx); }
    });
  }

  // Regions never move by themselves: one the map laid out (the first time, or a new one) is pinned at
  // once where it is drawn, in one `atlas region move --batch` (the Landing and the Fallows too).
  pin(cx) {
    const m = this.model;
    for (const id of this.placing) if (m.provOf[id] && m.provOf[id].at) this.placing.delete(id); // a new region, pinned where you asked
    const items = m.pins.filter((x) => !this.pinTried.has(`${x.id}@${x.q},${x.r}`) && !this.placing.has(x.id));
    if (!items.length || this.pinning) return;
    this.pinning = true;
    cx.spawn(async (cx) => {
      const r = await this.write(["region", "move", "--batch"], JSON.stringify(items));
      this.pinning = false;
      items.forEach((x) => this.pinTried.add(`${x.id}@${x.q},${x.r}`)); // tried once: a failure is said, not retried
      if (r.code !== 0) { this.say("Could not pin regions: " + (r.stderr || "").trim().split("\n").pop(), "bad", cx); this.redraw(cx); }
      else this.refresh(cx);
    });
  }
  // More parked than the Fallows holds: it grows one size (atlas region size, so it is saved and shared), once per size.
  growFallows(cx) {
    const R = this.model.grow;
    if (!R || this.grew === R) return;
    this.grew = R;
    this.run(["region", "size", "fallows", String(R)], cx, { quiet: true });
  }
  // Two regions sharing hexes (only old data can): both are drawn; said once.
  warnOverlap(cx) {
    const o = this.model.overlaps, sig = o.map(([a, b]) => a.id + "/" + b.id).join(",");
    if (sig === this.overlapSaid) return;
    this.overlapSaid = sig;
    if (o.length) this.say(`${o[0][0].name} and ${o[0][1].name} overlap: drag one apart.` + (o.length > 1 ? ` (${o.length - 1} more)` : ""), "bad", cx);
  }

  staleWords() {
    if (!this.loadedAt) return "";
    const s = Math.round((Date.now() - this.loadedAt) / 1000);
    return this.loading ? "reading…" : s < 20 ? "" : `${M.ago(s)} old`;
  }

  say(text, tone, cx) {
    const f = (this.flash = { text, tone: tone || "ok" });
    this.rev = (this.rev || 0) + 1;
    if (cx) cx.timer.after(4500, (cx) => { if (this.flash === f) { this.flash = null; this.redraw(cx); } });
  }

  // ---------------------------------------------------------------- camera
  // Free zoom: `k` is a hex's circumradius in px (its width on screen is k·√3), anywhere between kMin and
  // kMax. What a hex shows follows its width on screen: Far below 28 px, Mid to 70, Near above,
  // with a margin either side of each line so a slow zoom does not flicker between bands.
  // The rail folds to a strip (⌘B, Herdr's sidebar key); everything that sits beside it asks for its width.
  railW() { return this.railOpen ? LAY.rail : LAY.railMin; }
  toggleRail(cx) {
    this.railOpen = !this.railOpen;
    try { setShared("vigil.railOpen", this.railOpen); } catch {}
    if (this.inside) { try { run("layout.resize", { id: NODE.map, px: this.railW() + 2 * LAY.m }); } catch {} }
    if (cx) this.redraw(cx);
  }
  // The stats block folds to the same strip (⌥⌘B), inside a session only; the terminal keeps the keyboard.
  sizeSide() { try { run("layout.resize", { id: NODE.side, px: (this.sideOpen ? LAY.stats : LAY.railMin) + 2 * LAY.m }); } catch {} }
  toggleSide(cx) {
    this.sideOpen = !this.sideOpen;
    try { setShared("vigil.sideOpen", this.sideOpen); } catch {}
    this.sizeSide();
    if (!this.lead && !this.shellPane()) this.focusTerm(cx);
    this.redraw(cx);
  }
  toggleTactic(cx) {
    this.tactic = !this.tactic;
    try { setShared("vigil.tactic", this.tactic); } catch {}
    this.dip(cx);
  }
  // From one view to the other through the dark sea: over the map at once, then it clears.
  dip(cx) {
    const mine = (this.veil = { on: true });
    this.redraw(cx);
    if (cx) cx.spawn(async (cx) => {
      for (const [ms, then] of [[70, () => { mine.on = false; }], [320, () => { this.veil = null; }]]) {
        await cx.sleep(ms);
        if (this.veil !== mine) return;
        then();
        this.redraw(cx);
      }
    });
  }
  kFit() {
    const b = this.model.bounds, vw = this.size.width - this.railW() - 2 * LAY.m - 48, vh = this.size.height - 80; // the whole world, the team included
    return Math.min(vw / (b.x1 - b.x0), vh / (b.y1 - b.y0));
  }
  kMin() { return Math.min(this.kFit(), HEX_MIN / G.SQ3); } // the whole world fits, and Far is always reachable
  kMax() { return HEX_MAX / G.SQ3; }
  clampK(k) { return Math.max(this.kMin(), Math.min(this.kMax(), k)); }
  setBand() {
    const hex = this.k * G.SQ3;
    let z = this.band == null ? (hex < BANDS[0] ? 0 : hex < BANDS[1] ? 1 : 2) : this.band;
    for (let i = 0; i < 2; i++) {
      if (z < 2 && hex >= BANDS[z] * HYST) z++;
      else if (z > 0 && hex < BANDS[z - 1] / HYST) z--;
    }
    this.band = z;
  }
  scale() { return this.k; }
  viewCentre() {
    const x0 = this.railW() + 2 * LAY.m;
    return { x: x0 + (this.size.width - x0) / 2, y: this.size.height / 2 };
  }
  worldOrigin() {
    const s = this.k, b = this.model.bounds, v = this.viewCentre(), c = this.cam;
    return { left: v.x - (c.x - b.x0) * s, top: v.y - (c.y - b.y0) * s };
  }
  toUnit(lx, ly) {
    const s = this.k, b = this.model.bounds, o = this.worldOrigin();
    return { x: (lx - o.left) / s + b.x0, y: (ly - o.top) / s + b.y0 };
  }
  cellAt(lx, ly) {
    const u = this.toUnit(lx, ly), [q, r] = G.pxToHex(u.x, u.y);
    return this.model.cells.get(G.key(q, r)) || null;
  }
  // The world cannot be lost: the middle of the view always stays over it.
  clampCam(cam = this.cam) {
    const b = this.model.bounds;
    cam.x = Math.max(b.x0, Math.min(b.x1, cam.x));
    cam.y = Math.max(b.y0, Math.min(b.y1, cam.y));
    return cam;
  }
  // Zoom to k keeping the world point under `at` (local px) where it is; without `at`, around the view's middle.
  zoomAt(k, at) {
    k = this.clampK(k);
    if (at) {
      const u = this.toUnit(at.x, at.y), v = this.viewCentre();
      this.cam = { x: u.x - (at.x - v.x) / k, y: u.y - (at.y - v.y) / k };
    }
    this.k = k;
    this.clampCam();
    this.setBand();
  }
  zoomStep(dir, cx) { this.zoomBy(dir > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, cx); }
  stopFly() { this.flyId = (this.flyId || 0) + 1; this.flyTo = null; }
  // The camera goes to (k, cam). Same zoom: one native glide of the world container. A zoom change: a short
  // eased tween of k and the centre, one render per frame.
  fly(k, cam, cx, ms = 260) {
    k = this.clampK(k);
    cam = this.clampCam({ ...cam });
    this.stopFly();
    if (Math.abs(k / this.k - 1) < 0.004) {
      this.cam = cam; this.glideUntil = Date.now() + 420;
      if (cx) this.redraw(cx);
      return;
    }
    if (!cx) { this.k = k; this.cam = cam; this.setBand(); return; }
    const id = this.flyId, k0 = this.k, c0 = { ...this.cam }, t0 = Date.now();
    this.flyTo = { k, cam };
    this.glideUntil = 0;
    const step = (cx) => {
      if (this.flyId !== id) return;
      const t = Math.min(1, (Date.now() - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.k = k0 * Math.pow(k / k0, e);
      this.cam = { x: c0.x + (cam.x - c0.x) * e, y: c0.y + (cam.y - c0.y) * e };
      this.setBand();
      this.redraw(cx);
      if (t < 1) cx.timer.after(16, step); else this.flyTo = null;
    };
    step(cx);
  }
  // ⌘+ / ⌘- and the minimap's buttons: a step around the middle of the view (a repeat builds on the last).
  zoomBy(f, cx) {
    if (!this.model) return;
    const base = this.flyTo || { k: this.k, cam: this.cam };
    this.fly(base.k * f, base.cam, cx, 200);
  }
  // ⌘0: the whole world, and again back to where you were.
  fitToggle(cx) {
    const b = this.model.bounds, kf = this.clampK(this.kFit());
    if (this.back && Math.abs(this.k / kf - 1) < 0.02) { const t = this.back; this.back = null; return this.fly(t.k, t.cam, cx, 300); }
    this.back = { k: this.k, cam: { ...this.cam } };
    this.fly(kf, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, cx, 300);
  }
  // A province (or an island) fills the part of the view the panels leave free.
  frameProv(p, cx) { this.frameCells(p.cells, cx); }
  frameCells(cells, cx, right = 0) {
    const xs = cells.map((c) => c.x), ys = cells.map((c) => c.y);
    const ux0 = Math.min(...xs) - 1.2, ux1 = Math.max(...xs) + 1.2, uy0 = Math.min(...ys) - 1.8, uy1 = Math.max(...ys) + 1.6;
    const L = LAY, x0 = L.rail + 2 * L.m + 40, x1 = this.size.width - 40 - right, y0 = 40, y1 = this.size.height - (this.cardShown() ? this.cardH() + 2 * L.m : 40);
    const k = this.clampK(Math.min((x1 - x0) / (ux1 - ux0), (y1 - y0) / (uy1 - uy0), HEX_FRAME / G.SQ3));
    const v = this.viewCentre(), sx = (x0 + x1) / 2, sy = (y0 + y1) / 2;
    this.fly(k, { x: (ux0 + ux1) / 2 - (sx - v.x) / k, y: (uy0 + uy1) / 2 - (sy - v.y) / k }, cx, 300);
  }
  // The camera moves only when it must: a session outside the comfortable part of the view comes to the
  // middle, a little above it so the card does not cover it. `zoom`: from Far, come in to Mid.
  // `still`: jump without the glide (coming out of a session, where the map has just widened under it).
  reveal(e, force, zoom, cx, still) {
    if (!e) return;
    if (zoom && this.band === 0) {
      const k = Math.max(this.k, HEX_REVEAL / G.SQ3);
      return this.fly(k, { x: e.x, y: e.y + 70 / k }, cx, 320);
    }
    const s = this.k, o = this.worldOrigin(), b = this.model.bounds;
    const sx = o.left + (e.x - b.x0) * s, sy = o.top + (e.y - b.y0) * s;
    const x0 = this.railW() + 2 * LAY.m + 90, x1 = this.size.width - 90 - (this.horde ? HORDE_W : 0), y0 = 110, y1 = this.size.height - this.cardH() - 60;
    if (force || sx < x0 || sx > x1 || sy < y0 || sy > y1) {
      this.stopFly();
      this.cam = this.clampCam({ x: e.x, y: e.y + 70 / s });
      this.glideUntil = still ? 0 : Date.now() + 420;
    }
  }

  // ---------------------------------------------------------------- edge markers
  // The part of the map the islands leave free, in local px: right of the rail, above the card (when it
  // shows), and without the corner of the minimap (a bottom card is taller than the
  // minimap alone).
  freeArea() {
    const L = LAY, W = this.size.width, H = this.size.height, card = this.cardShown(), horde = this.horde ? HORDE_W + L.m : 0;
    return { x0: this.railW() + 2 * L.m, y0: L.m, x1: W - L.m - horde, y1: H - L.m - (card ? this.cardH() + L.m : 0),
      mini: horde || card ? null : { x: W - 2 * L.m - L.miniW, y: H - 2 * L.m - L.miniH } };
  }
  // A session out of view that needs you gets a marker on the free area's border, where the ray from the
  // view's middle to it crosses (inset so the marker and its arrow fit). Markers within EDGE_NEAR px merge
  // into one, the most urgent on top (the queue's order). The merge lane: smaller green ones, only where no
  // marker already stands. At most EDGE_MAX. Each: {x, y, ux, uy (the way out), ents, merge}.
  edgeMarks() {
    const m = this.model;
    if (!m || this.inside || this.showHelp || this.sweep || this.look) return [];
    const a = this.freeArea(), I = EDGE_INSET, s = this.k, b = m.bounds, o = this.worldOrigin();
    const r = { x0: a.x0 + I, y0: a.y0 + I, x1: a.x1 - I, y1: a.y1 - I };
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return [];
    const mini = a.mini && { x: a.mini.x - I, y: a.mini.y - I };
    const vc = this.viewCentre(), c = { x: Math.max(r.x0, Math.min(r.x1, vc.x)), y: Math.max(r.y0, Math.min(r.y1, vc.y)) };
    const shown = (x, y) => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1 && !(a.mini && x >= a.mini.x && y >= a.mini.y);
    const out = [];
    const place = (e, merge) => {
      const sx = o.left + (e.x - b.x0) * s, sy = o.top + (e.y - b.y0) * s;
      if (shown(sx, sy)) return;
      const dx = sx - c.x, dy = sy - c.y, len = Math.hypot(dx, dy);
      if (len < 1) return;
      let t = Infinity;
      if (dx > 0) t = Math.min(t, (r.x1 - c.x) / dx); else if (dx < 0) t = Math.min(t, (r.x0 - c.x) / dx);
      if (dy > 0) t = Math.min(t, (r.y1 - c.y) / dy); else if (dy < 0) t = Math.min(t, (r.y0 - c.y) / dy);
      let x = c.x + dx * t, y = c.y + dy * t;
      if (mini && x > mini.x && y > mini.y) { // into the minimap's corner: stop where the ray meets it
        const te = Math.max(c.x >= mini.x ? 0 : (mini.x - c.x) / dx, c.y >= mini.y ? 0 : (mini.y - c.y) / dy);
        if (te > 0) { x = c.x + dx * te; y = c.y + dy * te; }
      }
      const near = out.find((k) => Math.hypot(k.x - x, k.y - y) < EDGE_NEAR);
      if (near) { if (near.merge === merge) near.ents.push(e); return; }
      if (out.length < EDGE_MAX) out.push({ x, y, ux: dx / len, uy: dy / len, ents: [e], merge });
    };
    for (const e of m.main) if (this.onIsle(e)) place(e, false);
    for (const e of m.merge) if (this.onIsle(e)) place(e, true);
    return out;
  }
  // A marker's click: the session comes into view (from Far, in to Mid) and is selected.
  edgeGo(e, cx) { this.select(e, cx, { zoom: true }); }

  // ---------------------------------------------------------------- selection and moving around
  select(e, cx, o = {}) {
    if (!e) return;
    this.sel = e.id; this.prov = e.prov.id; this.more = false; this.flag = null; this.monster = null;
    if (this.inside) return this.enter(e, cx);
    this.reveal(e, o.centre, o.zoom, cx);
    if (cx) this.redraw(cx);
  }
  // A flag in the harbour: its root's card, read-only, in place of a session's.
  selectFlag(id, cx) {
    this.flag = id; this.sel = null; this.more = false; this.monster = null;
    if (cx) this.redraw(cx);
  }
  boardRoot() { const f = this.flag && this.model && this.model.board && this.model.board.byId[this.flag]; return f ? f.root : null; }
  cardShown() { return !!((this.sel && this.model && this.model.byId[this.sel]) || this.boardRoot() || this.beast()); }

  cardH() { return this.beast() ? 262 : LAY.card; } // a monster's card is a little taller

  // ---------------------------------------------------------------- the Cinders: tickets as monsters (cinders.js, horde.js)
  beast() { const w = this.model && this.model.wilds; return (this.monster && w && w.byId[this.monster]) || null; }
  // A monster: its card, and the camera comes when it is out of view (from Far, in to Mid).
  selectMonster(id, cx) {
    const w = this.model && this.model.wilds, b = w && w.byId[id];
    if (!b) return;
    this.monster = id; this.sel = null; this.flag = null; this.more = false;
    this.reveal(b, false, true, cx);
    if (cx) this.redraw(cx);
  }
  // The overview (v, or a click on the volcano): the camera frames the island beside it; again, both go back.
  toggleHorde(cx) {
    const w = this.model && this.model.wilds;
    if (this.horde) return this.closeHorde(cx);
    if (!w) return this.say(this.alone ? "Tickets come with atlas." : "No tickets here yet: `atlas tickets` says how to set them up.", "bad", cx);
    this.closeMenu(null); this.showHelp = false; this.sweep = null; this.horde = true;
    this.frameCells(w.cells, cx, HORDE_W + LAY.m);
    this.redraw(cx);
  }
  closeHorde(cx) { this.horde = false; if (cx) this.redraw(cx); }
  later(f) { this.asked.push(f); this.wake.fire(); } // from another view: done here, with the map's own cx
  setHordeTab(tab, cx) { this.hordeTab = tab; this.redraw(cx); }
  goFighter(id, cx) { this.enter(this.model.byId[id], cx); }
  wildAt(lx, ly) {
    const w = this.model.wilds;
    if (!w || !hasWilds()) return null;
    const u = this.toUnit(lx, ly);
    if (u.x < w.x0 || u.x > w.x1 || u.y < w.y0 - 1 || u.y > w.y1) return null;
    return hitWilds(this, w, u.x, u.y, this.k, this.band === 0 ? this.k * 0.95 : crewH(this.k * G.SQ3));
  }
  clickWild(hit, twice, cx) {
    if (hit.fighter && twice) return this.enter(hit.fighter, cx);
    if (hit.fighter) { this.sel = hit.fighter.id; this.prov = hit.fighter.prov.id; this.monster = null; this.flag = null; return; } // its card; the camera stays at the fight
    if (hit.monster) return twice ? this.openUrl(hit.monster.url, cx) : this.selectMonster(hit.monster.id, cx);
    if (hit.camp) { const top = this.model.wilds.monsters.filter((b) => b.camp === hit.camp.id).sort((a, b) => b.reports - a.reports)[0]; return top && this.selectMonster(top.id, cx); }
    if (hit.peak && !twice) return this.toggleHorde(cx);
  }
  onIsle(e) { return !this.isle || e.prov.isle === this.isle; }
  railItems() {
    const m = this.model;
    if (!m) return [];
    return m.ring.filter((e) => e.id !== this.inside && this.onIsle(e));
  }
  // ⌥N: visit an island. The camera frames it and
  // Space, ⌘] and the rail keep to it; the same key again (or Esc on the map, or the rail's chip) goes back
  // to all islands and the whole world.
  visitIsle(n, cx) {
    const m = this.model, isl = n ? m.islands.find((x) => x.n === n) : null; // your islands only: the others' have no number
    if (n && !isl) return this.say(`There is no island ${n}.`, "bad", cx);
    if (this.inside) this.leave(cx, "an island");
    if (!isl || this.isle === isl.name) {
      this.isle = null;
      const b = m.bounds;
      return this.fly(this.kFit(), { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, cx, 300);
    }
    this.isle = isl.name; this.back = null;
    const sel = m.byId[this.sel];
    if (sel && !this.onIsle(sel)) this.sel = null;
    this.frameCells(isl.cells, cx);
    this.say(`${isl.name}: ${isl.lit ? isl.lit + " need you here" : "nothing needs you here"}. ${this.mods.isle}${isl.n} again for all islands.`, "ok", cx);
  }
  cycle(dir, cx) {
    const list = this.railItems();
    if (!list.length) return this.say(this.isle ? `Nothing needs you on ${this.isle}. ✦` : "Nothing needs you. ✦", "ok", cx);
    if (this.inside) return this.select(list[dir > 0 ? 0 : list.length - 1], cx);
    const i = list.findIndex((e) => e.id === this.sel);
    const n = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    this.select(list[n], cx, { zoom: true });
  }
  step(dir, cx) {
    const m = this.model, wild = this.beast(), cur = wild || m.byId[this.sel];
    if (!cur) return this.cycle(1, cx);
    let best = null, score = 1e9;
    for (const e of wild ? m.wilds.monsters : m.ents) {
      if (e === cur) continue;
      const dx = e.x - cur.x, dy = e.y - cur.y, along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1] - dy * dir[0]);
      if (along <= 0.05 || across > along * 1.75) continue;
      const sc = along + across * 1.6;
      if (sc < score) { score = sc; best = e; }
    }
    if (best) wild ? this.selectMonster(best.id, cx) : this.select(best, cx);
  }
  gotoProv(n, cx) {
    const p = this.model.provs.find((x) => x.n === n);
    if (!p) return;
    if (this.isle && p.isle !== this.isle) this.isle = null; // a province on another island: all islands again
    this.prov = p.id; this.more = false; this.flag = null; this.monster = null;
    const e = p.ents.find((x) => x.lit) || p.ents.find((x) => x.state === "needs") || p.ents[0];
    this.sel = e ? e.id : null;
    this.frameProv(p, cx);
    if (!e) this.say(`${p.name} is empty.`, "ok", cx);
    this.redraw(cx);
  }
  gotoNum(n, cx) {
    const m = this.model, p = m.provOf[this.prov] || (m.byId[this.sel] || {}).prov;
    const e = p && p.ents[n - 1];
    if (e) this.select(e, cx, { zoom: true });
  }

  // ---------------------------------------------------------------- going in and out
  // In: the map's block narrows to the rail, the middle (head, terminal or reader, foot) and the stats show.
  layoutIn(e) {
    const r = (name, args) => { try { run(name, args); } catch {} }, view = this.viewOf(e);
    if (view === NODE.panes) this.showTab(this.tab);
    if (view === NODE.term) this.showTerm(e.address); // first: layout.set replaces the whole tree, sizes and hidden flags too
    r("layout.resize", { id: NODE.map, px: this.railW() + 2 * LAY.m });
    r("layout.select", { stack: NODE.view, child: view });
    this.sizeSide();
    r("layout.show", { id: NODE.mid });
    r("layout.show", { id: NODE.side });
  }
  // The session view is the session's own herdr tab ({tab: "active"}), so its panes split and take the pane
  // keys. A terminal block instead for a terminal in no tab, and while the shell's window (⌃`) shows its own tab.
  viewOf(e) { return !(e.herdr && e.address) ? NODE.read : this.tab && !this.shellOpen() ? NODE.panes : NODE.term; }
  showTab(tab) {
    try {
      const f = focused();
      if (f && f.tab === tab) return;
      const sp = (spaces() || []).find((s) => s.tabs.some((t) => t.id === tab));
      if (sp) run("space.select", { id: sp.id });
      run("tab.select", { id: tab });
    } catch {}
  }
  tabPanes() { try { return this.tab ? (panes() || []).filter((x) => x.tab === this.tab) : []; } catch { return []; } }
  paneOf(e) { try { return (e.herdr && e.address && (panes() || []).find((x) => x.terminal === e.address)) || null; } catch { return null; } }
  // The pane of the session view you type in, or typed in last.
  herePane() {
    const ps = this.tabPanes();
    let f = null;
    try { f = focused(); } catch {}
    return ps.find((x) => f && x.pane === f.pane) || ps.find((x) => x.pane === this.pane) || ps[0] || null;
  }
  // You moved to another pane of the split: a character of its own there is the one you are in now; a plain shell
  // belongs to the one you came from. Another tab shown from outside: your own again.
  followPane(cx) {
    if (!this.inside || !this.tab || this.look || this.shellBusy || this.shellOpen()) return;
    let f = null;
    try { f = focused(); } catch {}
    if (!f || (this.wantPane && f.pane !== this.wantPane)) return;
    this.wantPane = null;
    if (f.tab !== this.tab) {
      if (this.tabPanes().length) { this.showTab(this.tab); this.focusTerm(cx); }
      return;
    }
    if (f.pane) this.pane = f.pane;
    const e = f.terminal && this.mine(f.terminal);
    if (e && e.id !== this.inside) this.enter(e, cx);
  }
  split(direction, cx) {
    if (this.shellPane()) { try { run("pane.split", { direction }); } catch {} return; }
    if (!this.inside) return this.say("Go into a session first (Enter): that splits there.", "bad", cx);
    const p = !this.look && !this.shellOpen() && this.herePane();
    if (!p) return this.say("This one has no terminal in Herdr to split.", "bad", cx);
    try { run("pane.split", { pane: p.pane, direction }); } catch (err) { this.say(`pane.split: ${err}`, "bad", cx); }
  }
  // Only where there is a split: on the map the shown tab is hidden, and moving there would type into it unseen.
  goPane(direction, swap) {
    if (this.shellPane() || (this.inside && !this.look && this.tabPanes().length > 1)) { try { run(swap ? "pane.swap" : "pane.go", { direction }); } catch {} }
  }
  // The session view as a terminal block: point it at this terminal (layout.set on Vigil's own layout, which
  // keeps every other block as it is). Never an {agent: "focused"} block: that shows only terminals whose
  // program reports a status to Herdr, so for a Claude Herdr reads as zsh it kept showing the last agent,
  // another session. The tree is Herdr's (layout()), else the layout file read at start.
  showTerm(address) {
    let tree = null;
    try { const l = layout(); if (l && findNode(l, NODE.term)) tree = l; } catch {}
    tree = JSON.parse(JSON.stringify(tree || this.layoutTree || null));
    const node = tree && findNode(tree, NODE.term);
    if (!node) { try { run("agent.focus", { terminal: address }); } catch {} return; } // no tree yet: the old way
    if (node.content && node.content.terminal === address) return;
    node.content = { terminal: address };
    try { run("layout.set", { layout: tree }); this.layoutTree = tree; }
    catch (err) { console.log("vigil: layout.set failed: " + String((err && err.message) || err)); try { run("agent.focus", { terminal: address }); } catch {} }
  }
  readLayout(cx) {
    cx.spawn(async () => {
      try { const t = JSON.parse(await readTextFile(appHome() + "/layouts/vigil.json")); if (findNode(t, NODE.term)) this.layoutTree = t; } catch {}
    });
  }
  layoutOut() {
    const r = (name, args) => { try { run(name, args); } catch {} };
    r("layout.hide", { id: NODE.mid });
    r("layout.hide", { id: NODE.side });
    r("layout.resize", { id: NODE.map, weight: 1 });
  }
  // Give the session's terminal block the keyboard, and make sure it took: pane.focus {terminal} prefers a
  // visible layout terminal block showing that address. The block shows only once the layout has applied
  // the change, so try again on the next frames until focused() names that terminal. (Herdr 0.1.16 may name
  // its tab pane there too; the keyboard reaches the same terminal either way.) Nothing else takes the
  // keyboard while inside: the map's own handle is only focused by a press on the map, and a release there
  // calls this again.
  focusTerm(cx, tries = 10) {
    const e = this.inside && this.model && this.model.byId[this.inside];
    if (!e || !e.herdr || !e.address || !cx || this.look) return; // a shown file hides the terminal: keep the keyboard off it
    const id = (this.focusId = (this.focusId || 0) + 1);
    const view = this.viewOf(e), ps = this.tabPanes(), p = view === NODE.panes ? ps.find((x) => x.pane === this.pane) || ps[0] : null;
    const to = p ? { pane: p.pane } : { terminal: e.address };
    this.wantPane = p ? p.pane : null;
    const has = () => {
      try { const f = focused(); return !!f && (p ? f.pane === p.pane && !this.h.is_focused() : f.terminal === e.address); } catch { return false; }
    };
    const go = (cx, n) => {
      if (this.focusId !== id || this.inside !== e.id) return;
      if (has()) { this.wantPane = null; return; }
      try { run("pane.focus", to); } catch {}
      if (n > 0) cx.timer.after(n > 6 ? 40 : 120, (cx) => go(cx, n - 1));
      else cx.timer.after(150, (cx) => { if (this.focusId === id && this.inside === e.id && !has()) { this.wantPane = null; this.say(`${e.nick}'s terminal did not take the keyboard: click it.`, "bad", cx); this.redraw(cx); } });
    };
    go(cx, tries);
  }
  // Out of a session the map takes the keyboard back, so Enter goes straight in again. Hiding the session's
  // block lands a frame later, and Herdr then gives the keyboard to a pane of its own: so take it again on the
  // next frames whenever the map has lost it (about half a second, until you do something else).
  focusMap(cx, tries = 8) {
    try { this.h.focus(); } catch {}
    if (!cx || !cx.timer) return;
    const id = this.focusId;
    const go = (cx, n) => {
      if (this.focusId !== id || this.inside) return;
      let has = true;
      try { has = this.h.is_focused(); } catch {}
      if (!has) { try { this.h.focus(); } catch {} }
      if (n > 0) cx.timer.after(n > 4 ? 40 : 100, (cx) => go(cx, n - 1));
    };
    cx.timer.after(16, (cx) => go(cx, tries));
  }
  enter(e, cx) {
    e = e || (this.model && this.model.byId[this.sel]);
    if (!e) return this.cycle(1, cx);
    if (this.theirs(e, cx)) return;
    this.revealAfter = null;
    if (this.inside && this.inside !== e.id) this.prevIn = this.inside;
    this.inside = e.id; this.sel = e.id; this.prov = e.prov.id; this.more = false; this.showHelp = false; this.flag = null; this.monster = null;
    if (this.look) { this.look = null; this.lookChanged(null); }
    const at = this.paneOf(e);
    this.tab = at && at.tab; this.pane = at && at.pane;
    if (at && this.shellOpen()) this.setShellState({ back: { space: ((spaces() || []).find((s) => s.tabs.some((t) => t.id === at.tab)) || {}).id || null, tab: at.tab } });
    this.layoutIn(e);
    this.rev++;
    setShared("vigil.inside", e.id); // the blocks around the terminal draw at once
    this.focusTerm(cx);
    const again = !!this.tails[e.id];
    if (e.outside && cx && !again) this.loadTail(e, cx);
    if ((e.state === "needs" || e.state === "merge") && !e.seen && cx) this.run(["seen", e.id], cx, { quiet: true }); // looking is `atlas seen`
    if (cx) this.redraw(cx);
  }
  // A session outside Herdr has no terminal here: read its recent conversation from the transcript instead.
  loadTail(e, cx) {
    this.tails[e.id] = this.tails[e.id] || { loading: true, items: [] };
    cx.spawn(async (cx) => {
      let r;
      try { r = await this.atlas(["tail", e.s.session || e.id, "--turns", "16"]); } catch (err) { r = { code: 1, stderr: String(err) }; }
      let items = [];
      try { if (r.code === 0) items = JSON.parse(r.stdout); } catch {}
      this.tails[e.id] = { loading: false, items, failed: r.code !== 0 };
      this.rev++;
      this.redraw(cx);
    });
  }
  // Why each of the last 20 exits from a session happened (shared.json, "vigil.leaves"): an exit you did not
  // ask for can then be traced.
  logLeave(why) {
    const at = new Date().toISOString(), log = Array.isArray(shared("vigil.leaves")) ? shared("vigil.leaves") : [];
    try { setShared("vigil.leaves", [...log, { at, session: this.inside, why }].slice(-20)); } catch {}
  }
  leave(cx, why = "asked") {
    const was = this.inside;
    if (was) this.logLeave(why);
    if (was) { this.layoutOut(); setShared("vigil.inside", null); this.prevIn = was; }
    if (was && this.look) { this.look = null; this.lookChanged(null); }
    this.inside = null; this.tab = null; this.pane = null; this.wantPane = null;
    this.more = false; this.lead = null; this.focusId = (this.focusId || 0) + 1;
    this.focusMap(cx);
    // Out of a session the map's block widens again, but this.size still holds the narrow rail until the
    // next on_size_change. Measuring now would always move the camera, and the widening would then slide
    // it from the middle. So the camera stays where it was before going in (the view is as you left it),
    // and only a session out of that view is brought in, at once, once the size is the real one.
    this.glideUntil = 0;
    if (was && this.model && cx) {
      if (this.narrow()) this.revealAfter = was;
      else this.reveal(this.model.byId[was], false, false, cx, true);
    }
    if (cx) this.redraw(cx);
  }
  sized(sz, cx) {
    this.size = sz;
    if (this.revealAfter && !this.inside && !this.narrow()) {
      const e = this.model && this.model.byId[this.revealAfter];
      this.revealAfter = null;
      if (e) this.reveal(e, false, false, cx, true);
    }
    this.redraw(cx);
  }
  narrow() { return this.size.width < this.railW() + 2 * LAY.m + 200; } // the map's block is still the rail

  // ---------------------------------------------------------------- the look view (atlas look)
  // A file clicked in a terminal: atlas/look.py writes request.json and wakes us (vigil.look); the poll
  // catches it too. Shown over the map, or inside a session as a third view in place of the terminal.
  // Esc closes it and returns to where you were; inside, it never leaves the session.
  pollLook(cx) {
    if (this.lookReading || !cx || this.alone) return;
    this.lookReading = true;
    const box = appHome() + LOOK_BOX;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(box + "/request.json").catch(() => null);
        if (text == null || text === this.lookLast) return;
        this.lookLast = text;
        const req = M.lookRequest(text, this.lookSeen, Date.now());
        if (!req) return;
        this.lookSeen = req.id;
        try { const prev = await readTextFile(box + "/ack"); await writeTextFile(box + "/ack", req.id, prev); } catch {}
        this.openLook(req, cx);
        exec("open", ["-b", "dev.herdr.app"], { timeout: 5000 }).catch(() => {}); // clicked in another app: bring the file forward
      } finally { this.lookReading = false; this.redraw(cx); }
    });
  }
  openLook(req, cx) {
    this.look = { ...req, text: null, err: null, raw: false, whole: false };
    this.showHelp = false; this.sweep = null; this.more = false;
    if (this.menu) this.closeMenu(null);
    if (this.inside) {
      try { run("layout.select", { stack: NODE.view, child: NODE.look }); } catch {}
      this.focusId = (this.focusId || 0) + 1; // stop a focusTerm retry; the hidden terminal must not keep typing
      this.lead = null;
    }
    try { this.h.focus(); } catch {}
    this.lookChanged(cx);
    if (req.kind !== "markdown" && req.kind !== "text") return;
    const id = req.id;
    cx.spawn(async (cx) => {
      let text = null, err = null;
      try { text = await readTextFile(req.file); if (text == null) err = "This file is no longer there."; }
      catch (e) { err = "Couldn't read it here: " + String((e && e.message) || e); }
      if (!this.look || this.look.id !== id) return;
      this.look.text = text; this.look.err = err;
      this.lookChanged(cx);
    });
  }
  lookChanged(cx) {
    this.lookRev++; this.rev++;
    syncLookCode(this.o, this.look && !this.inside ? this.look : null);
    if (cx) this.redraw(cx);
  }
  lookToggle(what, cx) {
    if (!this.look) return;
    this.look[what] = !this.look[what];
    this.lookChanged(cx);
  }
  lookExec(what, cx) {
    const L = this.look;
    if (!L) return;
    const argv = what === "ql" ? ["/bin/sh", ["-c", 'qlmanage -p "$1" >/dev/null 2>&1 &', "sh", L.file]]
      : what === "reveal" ? ["open", ["-R", L.file]] : ["open", ["-a", "Cursor", L.file]];
    cx.spawn(async (cx) => {
      const r = await exec(argv[0], argv[1], { timeout: 10000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) { this.say((r.stderr || "it did not open").trim().split("\n").pop(), "bad", cx); this.redraw(cx); }
    });
  }
  closeLook(cx) {
    if (!this.look) return;
    this.look = null;
    const e = this.inside && this.model && this.model.byId[this.inside];
    if (e) { try { run("layout.select", { stack: NODE.view, child: this.viewOf(e) }); } catch {} }
    this.lookChanged(cx);
    if (e) this.focusTerm(cx);
  }

  // ---------------------------------------------------------------- atlas goto (a clicked notification)
  // atlas/goto.py writes request.json and wakes us (vigil.goto); the poll catches it too. The session is
  // selected and brought to the middle (from Far, in to Mid), its card shows; never entered (a teammate's
  // too: selecting is read-only). Not on the map yet: one refresh, then a word.
  pollGoto(cx) {
    if (this.gotoReading || !cx || this.alone) return;
    this.gotoReading = true;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(appHome() + GOTO_BOX + "/request.json").catch(() => null);
        if (text == null || text === this.gotoLast) return;
        this.gotoLast = text;
        const req = M.gotoRequest(text, this.gotoSeen, Date.now());
        if (!req) return;
        this.gotoSeen = req.id;
        try { setShared("vigil.gotoSeen", req.id); } catch {} // a reload does not replay it
        this.goTo(req.session, cx, true);
      } finally { this.gotoReading = false; this.redraw(cx); }
    });
  }
  // A click on a notification, in its own copy: the map goes in (its tasks outlive the notification).
  clickToast(p) {
    const action = p.action || {}, terminal = this.toastShows(p);
    if (terminal && MAP) { MAP.clicked = { terminal, action }; MAP.wake.fire(); }
    else if (action.name) { try { run(action.name, action.args || {}); } catch {} }
    closeOverlay(p.overlay);
  }
  toastShows(p) { try { return toastTarget(p.action, panes()); } catch { return null; } }
  toastOf(p) { const terminal = MAP && this.toastShows(p); return (terminal && MAP.mine(terminal)) || null; }
  // Into the clicked notification's session, as Enter does. A terminal that is no session of yours on the map
  // (a shell, a teammate's) gets Herdr's own command.
  goToast(cx) {
    const c = this.clicked;
    if (!c) return;
    this.clicked = null;
    const e = this.mine(c.terminal);
    if (!e) { try { run(c.action.name, c.action.args || {}); } catch {} return; }
    if (this.look) this.closeLook(cx);
    this.showHelp = false;
    if (!this.onIsle(e)) this.isle = null;
    this.enter(e, cx);
  }
  mine(terminal) { return (this.model && this.model.ents.find((x) => x.address === terminal && !x.remote)) || null; }
  goTo(id, cx, retry) {
    const e = this.model && this.model.who(id); // a notification names a session
    if (!e) {
      if (retry) return this.refresh(cx, (cx) => this.goTo(id, cx, false));
      this.say("That session is not on the map (closed?).", "bad", cx);
      return this.redraw(cx);
    }
    if (this.inside) this.leave(cx, "went to another session");
    if (this.look) this.closeLook(cx);
    this.showHelp = false;
    if (!this.onIsle(e)) this.isle = null;
    this.select(e, cx, { zoom: true, centre: true });
    if (this.revealAfter) this.revealAfter = e.id; // the map is still narrow: once wide, this one stays in view
  }
  // vigil.back (⌃Tab): into the last session you were inside; again, back to the one before (like ⌘Tab).
  goBack(cx) {
    const e = this.prevIn && this.model.byId[this.prevIn], from = this.inside || this.sel;
    if (!e) return this.say(this.prevIn ? "The last session is gone from the map." : "No session to go back to yet.", "bad", cx);
    if (e.remote) return this.say(`${e.nick} is ${e.player}'s: read-only here.`, "bad", cx);
    this.enter(e, cx);
    if (this.inside === e.id && from && from !== e.id) this.prevIn = from; // from the map: the one you were looking at
  }
  // ---------------------------------------------------------------- the shell (⌃`)
  // A window over the map (or a session) showing a real herdr tab: the tab of a space named "Shell", its
  // shells native panes, so your own pane keys split, move, zoom and close them. Opening shows that tab
  // (space.select, tab.select), opens the window on it ({tab: "active"}) and focuses the pane that had
  // the keyboard last; hiding closes the window, shows the tab from before again and gives the keyboard
  // back to the map or the session. A model pane can take the keyboard from code; a terminal in a window
  // or a layout terminal block can't, or can't take pane keys.
  async shellDir() {
    const h = home();
    try { return M.ghosttyDir(await readTextFile(h + "/.config/ghostty/config"), h) || h; } catch { return h; }
  }
  shellState() { return shared(SHELL.key) || {}; }
  setShellState(patch) { setShared(SHELL.key, { ...this.shellState(), ...patch }); }
  shellOpen() { return !!this.shellState().overlay; }
  // The Shell space and its tab: the remembered ones, else a space named "Shell" (its shown tab).
  shellPlace() {
    const st = this.shellState(), S = spaces() || [];
    const sp = S.find((x) => x.id === st.space) || S.find((x) => x.named && x.name === SHELL.name);
    if (!sp) return null;
    const tab = sp.tabs.find((t) => t.id === st.tab) || sp.tabs.find((t) => t.active) || sp.tabs[0];
    return { space: sp.id, tab: tab ? tab.id : null, folder: sp.folder };
  }
  // Made once (a space with one shell in Ghostty's folder, not shown); again when you closed it all.
  async shellEnsure(cx) {
    let p = this.shellPlace();
    if (p && p.tab) return p;
    const dir = await this.shellDir();
    if (p) run("tab.new", { space: p.space, folder: dir, focus: false });
    else run("space.new", { name: SHELL.name, folder: dir, focus: false });
    for (let i = 0; i < 40 && !(p && p.tab); i++) { await cx.sleep(50); p = this.shellPlace(); }
    if (!(p && p.tab)) throw new Error("the Shell space did not appear");
    return p;
  }
  // The shell pane that has the keyboard, or null (the window shut, or the map, a session or another tab has it).
  shellPane() {
    const st = this.shellState();
    if (!st.overlay || !st.tab) return null;
    try {
      if (this.h && this.h.is_focused && this.h.is_focused()) return null;
      const f = focused();
      return (f && f.pane && (panes() || []).find((x) => x.pane === f.pane && x.tab === st.tab)) || null;
    } catch { return null; }
  }
  toggleShell(cx) {
    if (this.shellOpen()) return this.hideShell(cx);
    if (this.shellBusy) return;
    this.shellBusy = true;
    cx.spawn(async (cx) => {
      try {
        const f = focused() || {}, back = { space: f.space || null, tab: f.tab || null };
        const p = await this.shellEnsure(cx), h = home(), e = this.inside && this.model.byId[this.inside];
        if (e && e.herdr && e.address) { this.showTerm(e.address); this.layoutIn(e); run("layout.select", { stack: NODE.view, child: NODE.term }); } // its tab gives way to the shell's
        run("space.select", { id: p.space });
        run("tab.select", { id: p.tab });
        const overlay = openOverlay({ kind: "window", key: "vigil-shell", width: 0.6, height: 0.5,
          layout: { type: "column", children: [
            { type: "block", size: { px: 28 }, content: { mod: "vigil", props: { role: "shellbar" } } },
            { type: "block", background: SHELL.nord, padding: 6, content: { tab: "active", pane: { gap: 6, radius: 6, background: SHELL.nord,
              border: { width: 1, color: SHELL.line }, focus: { width: 1, color: SHELL.accent } } } },
          ] } });
        this.setShellState({ space: p.space, tab: p.tab, folder: M.tilde(p.folder || h, h), overlay, back });
        await this.focusShell(cx);
      } catch (e) { this.say("Shell: " + String((e && e.message) || e), "bad", cx); }
      finally { this.shellBusy = false; this.redraw(cx); }
    });
  }
  // The pane that had the keyboard last, else the tab's first: a frame after the window opens, at most
  // twice (a failed command shows Herdr's toast), then a click is asked for.
  async focusShell(cx) {
    const id = (this.focusId = (this.focusId || 0) + 1); // stops a focusTerm retry too
    for (let n = 0; n < 3; n++) {
      await cx.sleep(n ? 120 : 50);
      if (this.focusId !== id || !this.shellOpen() || this.shellPane()) return;
      if (n === 2) break;
      const st = this.shellState(), ps = (panes() || []).filter((x) => x.tab === st.tab), to = ps.find((x) => x.pane === st.pane) || ps[0];
      if (to) { try { run("pane.focus", { pane: to.pane }); } catch {} }
    }
    this.say("Click the shell to type.", "bad", cx);
    this.redraw(cx);
  }
  // The space and tab shown before the shell, when they are still there.
  shellBack(st) {
    const b = st.back, sp = b && b.space !== st.space && (spaces() || []).find((x) => x.id === b.space);
    if (!sp) return;
    try { run("space.select", { id: sp.id }); } catch {}
    if (b.tab && sp.tabs.some((t) => t.id === b.tab)) { try { run("tab.select", { id: b.tab }); } catch {} }
  }
  hideShell(cx) {
    const st = this.shellState(), sp = this.shellPane();
    if (st.overlay) { try { closeOverlay(String(st.overlay)); } catch {} }
    this.shellBack(st);
    this.setShellState({ overlay: null, back: null, ...(sp ? { pane: sp.pane } : {}) });
    this.focusId = (this.focusId || 0) + 1;
    const e = this.inside && this.model && this.model.byId[this.inside];
    if (e && !this.look) { this.layoutIn(e); this.focusTerm(cx); }
    else { try { this.h.focus(); } catch {} }
    if (cx) this.redraw(cx);
  }
  // Vigil's keys that would take a shell pane's own: esc (and ⇧esc) go to its program, ⌘L is pane.go right
  // (as ⌘H J K are), ⌘W closes the pane, not the tab (the last one hides the window too: the next ⌃` makes
  // a fresh shell).
  // ⌘W outside the shell closes the pane you are in, and with the last one the session's tab, by its id: never a
  // bare tab.close, Herdr's current tab can be another session's. On the map it does nothing.
  closeSession(cx) {
    const e = this.inside && this.model && this.model.byId[this.inside];
    if (!e || !e.address) return;
    if (e.remote) return this.say(`${e.nick} is ${e.player}'s: read-only here.`, "bad", cx);
    const p = this.herePane() || this.paneOf(e);
    if (!p) return this.say(`${e.nick} has no tab in Herdr to close.`, "bad", cx);
    const [what, args] = this.tabPanes().length > 1 ? ["pane.close", { pane: p.pane }] : ["tab.close", { id: p.tab }];
    try { run(what, args); } catch (err) { this.say(`${what}: ${err}`, "bad", cx); }
  }
  inShell(what, sp, cx) {
    if (what === "lead") { try { run("pane.go", { direction: "right" }); } catch {} return; }
    if (what === "close") {
      const last = (panes() || []).filter((x) => x.tab === sp.tab).length <= 1;
      if (last) { this.hideShell(cx); this.setShellState({ pane: null }); }
      try { run("pane.close", { pane: sp.pane }); } catch {}
      return;
    }
    if (!sp.terminal) return;
    cx.spawn(async (cx) => {
      const r = await hc(["keys", sp.terminal, "esc"]).catch((err) => ({ code: 1, stderr: String(err) }));
      if (r.code !== 0) { this.say((r.stderr || "hc keys failed").trim(), "bad", cx); this.redraw(cx); }
    });
  }

  // ---------------------------------------------------------------- acting through atlas
  // Every atlas write goes through one queue: map.json is read, changed and saved without a lock.
  // A write whose exec never settles would hold every later one (⌘T included) for good: once it is LOST_MS
  // past its timeout, the queue goes on without it.
  write(args, stdin, timeout = 60000) {
    const busy = this.writeBusy, lost = busy && Date.now() - busy.since > busy.timeout + LOST_MS;
    const next = (lost ? Promise.resolve() : this.writes || Promise.resolve()).then(() => {
      const w = (this.writeBusy = { since: Date.now(), timeout });
      return this.atlas(args, stdin, timeout).finally(() => { if (this.writeBusy === w) this.writeBusy = null; });
    }).catch((e) => ({ code: 1, stderr: String((e && e.message) || e), stdout: "" }));
    this.writes = next;
    return next;
  }
  run(args, cx, o = {}) {
    cx.spawn(async (cx) => {
      const r = await this.write(args, o.stdin);
      if (r.code !== 0) this.say((r.stderr || r.stdout || "atlas failed").trim().split("\n").pop().replace(/^atlas: /, ""), "bad", cx);
      else if (!o.quiet) this.say(o.ok || r.stdout.trim(), "ok", cx);
      if (r.code !== 0 && o.failed) o.failed();
      this.redraw(cx);
      this.refresh(cx, o.then);
    });
  }
  // Several writes in order, one refresh after; the first failure stops the rest and is said.
  // An item is the args, or {args, stdin}.
  runAll(list, cx, ok) {
    cx.spawn(async (cx) => {
      for (const it of list) {
        const r = it.args ? await this.write(it.args, it.stdin) : await this.write(it);
        if (r.code !== 0) {
          this.say((r.stderr || r.stdout || "atlas failed").trim().split("\n").pop().replace(/^atlas: /, ""), "bad", cx);
          this.redraw(cx);
          return this.refresh(cx);
        }
      }
      if (ok) this.say(ok, "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
  }
  // ⌘T: a new session (`atlas new`), in the selected session's region and repo, else the focused province,
  // else the Landing (and Ghostty's folder). Claude Code writes nothing until the first message, but atlas
  // registers it and the map shows it once its hook runs: going in as soon as a refresh has it, so you can
  // type its first message. Refreshed a few times over ~6 s; if it never shows, said.
  newSession(cx, kind) { // kind: none (the usual agent), "shell", or an agent's name
    const m = this.model, e = m && m.byId[this.inside || this.sel];
    const own = e && !e.remote ? e : null;
    // On the map with the pointer on a free hex of your own land (not the Fallows): exactly there. Its folder:
    // the selected session's when that one is in the same region, else atlas new's default.
    const pt = !this.inside && this.pointAt, c = pt && !this.overIsland(pt.x, pt.y) ? this.cellAt(pt.x, pt.y) : null;
    const at = c && !c.ent && c.prov && M.newRegion(m, null, c.prov.id) === c.prov.id ? c : null;
    const region = at ? at.prov.id : M.newRegion(m, own, this.prov);
    const folder = !at || (own && M.newRegion(m, own, null) === region) ? M.newFolder(own) : null;
    const args = ["new", "--region", region, ...(at ? ["--x", String(at.lq), "--y", String(at.lr)] : []), "--no-focus", ...(folder ? ["--folder", folder] : []), ...(kind ? ["--" + kind] : [])];
    this.say(`starting a new ${kind === "shell" ? "shell" : kind ? `${kind} session` : "session"} in ${m.provOf[region] ? m.provOf[region].name : region}…`, "ok", cx);
    cx.spawn(async (cx) => {
      const r = await this.write(args);
      let sid = null;
      try { const out = r.code === 0 ? JSON.parse(r.stdout) : {}; sid = out.id || out.session; } catch {}
      if (!sid) { this.say((r.stderr || r.stdout || "atlas new failed").trim().split("\n").pop().replace(/^atlas new: /, ""), "bad", cx); this.redraw(cx); return; }
      const want = (this.awaitNew = { id: sid });
      const step = (cx, i) => {
        if (this.awaitNew !== want) return; // arrived (and went in), or a newer ⌘T
        if (i >= NEW_TRIES.length) {
          this.awaitNew = null;
          this.say("The new session did not show on the map yet: its tab is open in herdr, it shows once it starts.", "bad", cx);
          this.redraw(cx);
          return;
        }
        this.refresh(cx);
        cx.timer.after(NEW_TRIES[i], (cx) => step(cx, i + 1));
      };
      step(cx, 0);
    });
  }
  // after every refresh: the session ⌘T started, on the map now, is gone into
  arrived(cx) {
    const want = this.awaitNew, e = want && this.model && this.model.who(want.id);
    if (!e) return;
    this.awaitNew = null;
    this.enter(e, cx);
  }
  // Not in the write queue (a send changes no map state): it never waits behind other writes, nor they
  // behind it. One at a time per session: a click while one is on its way is dropped, not queued.
  send(e, text, cx) {
    if (!e.sendable) return this.say(`${e.nick} runs outside Herdr: read-only. Nothing was typed.`, "bad", cx);
    this.sending = this.sending || new Set();
    if (this.sending.has(e.id)) return this.say(`still sending to ${e.nick}`, "ok", cx);
    this.sending.add(e.id);
    cx.spawn(async (cx) => {
      let r;
      try { r = await this.atlas(["send", "--busy", e.s.session || e.id, text]); } catch (err) { r = { code: 1, stderr: String((err && err.message) || err), stdout: "" }; }
      this.sending.delete(e.id);
      if (r.code !== 0) this.say((r.stderr || r.stdout || "atlas failed").trim().split("\n").pop().replace(/^atlas: /, ""), "bad", cx);
      else this.say(`sent “${M.clip(text, 40)}” to ${e.nick}`, "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
    if (this.inside === e.id) cx.timer.after(120, (cx) => { if (this.inside === e.id) this.focusTerm(cx); });
  }
  act(e, id, cx) {
    const a = M.ACT[id];
    if (!a || !e || this.theirs(e, cx)) return;
    if (a.open) {
      const p = M.prOf(e);
      if (!p) return this.say("No open PR on this session.", "bad", cx);
      return this.openUrl(p.url, cx);
    }
    if (e.kind !== "claude") return this.say(`${e.nick} is ${e.shell ? "a shell" : e.kind}: go in and type, quick replies reach Claude only.`, "bad", cx);
    // "we're done here" ends the session: a second press within 4 s confirms it
    if (id === "done") {
      const now = Date.now();
      if (!this.doneArm || this.doneArm.id !== e.id || now - this.doneArm.at > 4000) {
        this.doneArm = { id: e.id, at: now };
        return this.say(`Press ${a.k} again: ${e.nick} wraps up, checks nothing is lost, then closes itself.`, "ok", cx);
      }
      this.doneArm = null;
    }
    this.send(e, a.send, cx);
  }
  openUrl(url, cx) {
    if (!url) return;
    cx.spawn(async () => { try { await exec("open", [url]); } catch {} });
  }
  // z: asleep where it is (dormant, out of the queue, no light) until its next news; z again wakes it.
  sleepToggle(e, cx) {
    if (this.theirs(e, cx)) return;
    if (e.slept) return this.run(["wake", e.id], cx, { ok: `${e.nick} is awake.` });
    if (!M.canSleep(e)) return this.say(`${e.nick} ${e.state === "working" ? "is working" : "has no news"}: nothing to sleep through.`, "bad", cx);
    this.run(["sleep", e.id], cx, { ok: `${e.nick} sleeps until its next news.` });
  }
  markSeen(e, cx) {
    if (this.theirs(e, cx)) return;
    if (e.state !== "needs" && e.state !== "merge") return;
    this.run(["seen", e.id], cx, { ok: `${e.nick}: seen. It stands idle until its next news.` });
  }
  // ---------------------------------------------------------------- the sweep (the bar's "N to sweep")
  // The panel lists the safe worktrees and the stale ones; Clean and Clean all safe arm on the first press
  // and run `atlas worktree clean` on the second (within ARM_MS), which re-checks each one live, removes only
  // safe ones and never forces. Its result line shows, then the map reads atlas again.
  toggleSweep(cx) {
    if (this.sweep) return this.closeSweep(cx);
    if (this.inside) this.leave(cx, "the sweep");
    this.closeMenu(null); this.showHelp = false;
    this.sweep = { arm: null, busy: null, result: null };
    if (cx) this.redraw(cx);
  }
  closeSweep(cx) { this.sweep = null; if (cx) this.redraw(cx); }
  sweepClean(paths, key, cx) {
    const S = this.sweep;
    if (!S || S.busy) return;
    if (!S.arm || S.arm.key !== key || Date.now() - S.arm.at > ARM_MS) {
      const arm = (S.arm = { key, at: Date.now() });
      cx.timer.after(ARM_MS + 50, (cx) => { if (this.sweep && this.sweep.arm === arm) { this.sweep.arm = null; this.redraw(cx); } });
      return this.redraw(cx);
    }
    S.arm = null; S.result = null;
    S.busy = paths ? "cleaning…" : "cleaning every safe worktree, one by one…";
    this.redraw(cx);
    cx.spawn(async (cx) => {
      const r = await this.write(["worktree", "clean", ...(paths || ["--all-safe"])], null, 600000);
      const lines = (r.stdout || "").split("\n").map((x) => x.trim().replace(/\s{2,}/g, " ")).filter(Boolean);
      const err = (r.stderr || "").trim().split("\n").pop().replace(/^atlas: /, "");
      let text;
      if (paths || lines.length <= 1) text = lines.pop() || err || (r.code === 0 ? "done" : "atlas failed");
      else {
        const n = (w) => lines.filter((x) => x.startsWith(w + " ")).length, first = lines.find((x) => !x.startsWith("removed "));
        text = `removed ${n("removed")}` + (n("refused") ? `, refused ${n("refused")}` : "") + (n("failed") ? `, failed ${n("failed")}` : "") + (first ? ` · ${first}` : "");
      }
      if (this.sweep === S) { S.busy = null; S.result = { text, tone: r.code === 0 ? "ok" : "bad" }; }
      this.redraw(cx);
      this.refresh(cx);
    });
  }
  // A muted region's sessions stay on the map, quiet, out of the queue (`atlas region mute`).
  toggleMute(p, cx) {
    if (!movable(p)) return this.say(`${p ? p.name : "That"} cannot be muted: only regions can.`, "bad", cx);
    this.run(["region", p.muted ? "unmute" : "mute", p.id], cx, { ok: p.muted ? `${p.name} unmuted: its sessions call you again.` : `${p.name} muted: its sessions won't call you.` });
  }
  // ---------------------------------------------------------------- a region's menu (right-click its name)
  openMenu(p, ev, cx) {
    if (!movable(p) || this.inside) return;
    this.closeMenu(null);
    this.menu = { id: p.id, x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y, sub: null, text: null };
    this.prov = p.id;
    this.redraw(cx);
  }
  closeMenu(cx) {
    const t = this.menu && this.menu.text;
    if (t) { try { t.state.release(); } catch {} }
    this.menu = null;
    if (t) { try { this.h.focus(); } catch {} }
    if (cx) this.redraw(cx);
  }
  menuSub(sub, cx) { if (this.menu && this.menu.sub !== sub) { this.menu.sub = sub; this.redraw(cx); } }
  // Right-click on a crew member: what the keys do to it (go in, seen, sleep, park, its PR, a line to send,
  // we're done here), each row with its key.
  openSessionMenu(e, ev, cx) {
    this.closeMenu(null);
    this.menu = { ent: e.id, x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y, sub: null, text: null };
    this.sel = e.id; this.prov = e.prov.id; this.flag = null; this.more = false; // its card, the camera stays
    this.redraw(cx);
  }
  // Right-click on the sea (any hex outside every province): a small menu with "New region here".
  openSeaMenu(at, ev, cx) {
    this.closeMenu(null);
    this.menu = { sea: at, x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y, sub: null, text: null };
    this.redraw(cx);
  }
  // Rename, New island and New region take a line of text, typed in the menu itself.
  menuText(kind, cx) {
    const m = this.menu, p = m && !m.sea && this.model.provOf[m.id];
    if (!p && !(m && m.sea && kind === "region")) return;
    const state = InputState.new(kind === "rename" ? { value: p.name, placeholder: "Region name" } : { placeholder: kind === "region" ? "Region name" : "Island name" });
    state.on("submit", (_e, cx) => {
      const v = state.value().trim();
      if (!v) return;
      this.closeMenu(cx);
      if (kind === "region") this.newRegion(m.sea, v, cx);
      else if (kind === "rename") { if (v !== p.name) this.run(["region", "rename", p.id, v], cx, { ok: `${p.name} is ${v} now.` }); }
      else this.regionIsland(p, v, cx);
    });
    m.text = { kind, state }; m.sub = null;
    this.redraw(cx);
    cx.timer.after(30, () => { try { state.focus(); } catch {} });
  }
  // A new region centred on hex `at` (the sea you right-clicked): `atlas region add`, then pinned there with
  // `atlas region move` (and `atlas region island` when the nearest land is another island's), all through
  // the write queue. Refused when its default size would cover another province. Until the pin is read
  // back, the map does not pin it anywhere else.
  newRegion(at, name, cx) {
    const R = 2, m = this.model, x = this.clashAt(null, at, R);
    if (x) return this.say(`A region there would cover ${x.name}: right-click open sea further out.`, "bad", cx);
    const [ux, uy] = G.px(at[0], at[1]);
    let isle = m.islands[0], best = Infinity;
    for (const isl of m.islands) if (!isl.remote) for (const c of isl.cells) { const d = (c.x - ux) ** 2 + (c.y - uy) ** 2; if (d < best) { best = d; isle = isl; } }
    const guess = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "region"; // atlas's id for it
    this.placing.add(guess);
    cx.spawn(async (cx) => {
      const fail = (r) => { this.say((r.stderr || r.stdout || "atlas failed").trim().split("\n").pop().replace(/^atlas: /, ""), "bad", cx); };
      const r = await this.write(["region", "add", name]);
      const id = r.code === 0 ? (r.stdout || "").trim().split("\n").pop().trim() : "";
      if (!id) { this.placing.delete(guess); fail(r); this.redraw(cx); return this.refresh(cx); }
      this.placing.add(id);
      const steps = [...(isle !== m.islands[0] ? [["region", "island", id, isle.name]] : []), ["region", "move", id, String(at[0]), String(at[1])]];
      for (const args of steps) {
        const w = await this.write(args);
        if (w.code !== 0) { this.placing.delete(id); this.placing.delete(guess); fail(w); this.redraw(cx); return this.refresh(cx); }
      }
      if (guess !== id) this.placing.delete(guess);
      this.say(`${name}: a new region, pinned here.` + (isle !== m.islands[0] ? ` (on ${isle.name})` : ""), "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
  }
  // A province's discs: the one that would share a hex with a disc of radius R at c.
  clashAt(p, c, R) {
    return this.model.provs.find((x) => x !== p && G.hdist(c[0] - x.c[0], c[1] - x.c[1]) <= R + x.R) || null;
  }
  regionSize(p, d, cx) {
    const R = p.R + d;
    this.closeMenu(cx);
    if (!M.SIZES.includes(R)) return this.say(`${p.name} is as ${d > 0 ? "large" : "small"} as a region gets.`, "bad", cx);
    if (d > 0) {
      const x = this.clashAt(p, p.c, R);
      if (x) return this.say(`${p.name} would cover ${x.name}: move it first.`, "bad", cx);
    } else {
      const plan = this.shrinkPlan(p, R);
      if (plan.err) return this.say(plan.err, "bad", cx);
      if (plan.moves.length) { // the rim's sessions first (their new hexes are inside it today too), then the size
        const n = plan.moves.length;
        return this.runAll([{ args: ["place", "--batch"], stdin: JSON.stringify(plan.moves.map(({ nick, ...x }) => x)) }, ["region", "size", p.id, String(R)]], cx,
          `${p.name}: size ${R}; ${n > 1 ? n + " sessions" : plan.moves[0].nick} moved in from the rim.`);
      }
    }
    this.run(["region", "size", p.id, String(R)], cx, { ok: `${p.name}: size ${R}.` });
  }
  // Shrinking a region to radius R: the sessions on the rim it loses move to the nearest free hex that stays
  // (nearest first, ties by the session's then the hex's row and column), the rest stay where they stand.
  // Hexes that stay are worked out by laying the map out at the new size (a lake may appear where the rim
  // was inland); lakes hold no crew member. Refused only when the sessions do not fit.
  shrinkPlan(p, R) {
    const snap = { ...this.snap, regions: this.snap.regions.map((r) => (r.id === p.id ? { ...r, size: R } : r)) };
    const q = M.build(snap, this.liveMap(), Date.now() / 1000).provOf[p.id];
    const mine = p.ents.filter((e) => e.region === p.id), at = (e) => G.key(e.cell.lq, e.cell.lr);
    const stay = mine.filter((e) => G.hdist(e.cell.lq, e.cell.lr) <= R), cut = mine.filter((e) => G.hdist(e.cell.lq, e.cell.lr) > R);
    if (!cut.length || !q) return { moves: [] };
    const held = new Set(stay.map(at));
    const keep = q.cells.filter((c) => !c.lake || held.has(G.key(c.lq, c.lr))); // hexes a crew member can stand on
    const free = keep.filter((c) => !held.has(G.key(c.lq, c.lr)));
    if (mine.length > keep.length) return { err: `${p.name} has ${mine.length} sessions but would have ${keep.length} free hex${keep.length === 1 ? "" : "es"}.` };
    const pairs = [];
    cut.forEach((e, i) => {
      const [x0, y0] = G.px(e.cell.lq, e.cell.lr);
      free.forEach((c, j) => { const [x, y] = G.px(c.lq, c.lr); pairs.push([Math.round(((x - x0) ** 2 + (y - y0) ** 2) * 1e6), i, c.lr, c.lq, j]); });
    });
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
    const done = new Set(), used = new Set(), moves = [];
    for (const [, i, , , j] of pairs) {
      if (done.has(i) || used.has(j)) continue;
      done.add(i); used.add(j);
      moves.push({ session: cut[i].id, region: p.id, x: free[j].lq, y: free[j].lr, nick: cut[i].nick });
    }
    return { moves };
  }
  // A number swaps: every region keeps the number it shows now (stored first), then the two trade.
  regionNumber(p, n, cx) {
    this.closeMenu(cx);
    if (p.n === n) return;
    const m = this.model, h = m.provs.find((x) => x.n === n), list = [];
    for (const x of m.provs) if (movable(x) && !x.number && x.n) list.push(["region", "number", x.id, String(x.n)]);
    list.push(["region", "number", p.id, String(n)]);
    if (h && movable(h) && p.n) list.push(["region", "number", h.id, String(p.n)]);
    this.runAll(list, cx, `${p.name} is ${this.mods.big}${n} now` + (h && p.n ? `, ${h.name} ${this.mods.big}${p.n}.` : "."));
  }
  regionRemove(p, cx) {
    this.closeMenu(cx);
    const n = p.ents.length;
    if (n) return this.say(`${p.name} still has ${n} session${n > 1 ? "s" : ""}: move ${n > 1 ? "them" : "it"} out first.`, "bad", cx);
    this.run(["region", "rm", p.id], cx, { ok: `${p.name} removed.` });
  }
  regionColor(p, cx) {
    this.closeMenu(cx);
    this.run(["region", "color", p.id], cx, { ok: `${p.name} has a new colour.` });
  }
  regionBiome(p, b, cx) {
    this.closeMenu(cx);
    this.run(["region", "biome", p.id, ...(b ? [b] : [])], cx, { ok: b ? `${p.name}: ${b}.` : `${p.name}: the map's nature again.` });
  }
  // To another island: its first free spot there (a new island: right of all land), pinned at once.
  regionIsland(p, name, cx) {
    this.closeMenu(cx);
    const m = this.model, main = m.islands[0].name;
    if (name === p.isle) return;
    const c = M.spotOn(m, name, p.R, p);
    this.runAll([["region", "island", p.id, ...(name === main ? [] : [name])], ["region", "move", p.id, String(c[0]), String(c[1])]], cx, `${p.name} moved to ${name}.`);
  }
  park(e, cx) {
    if (this.theirs(e, cx)) return;
    this.run([e.parked ? "unpark" : "park", e.id], cx, { ok: e.parked ? `${e.nick} is back from the Fallows.` : `${e.nick} parked on the Fallows.` });
  }
  // Drop a crew member on a hex: a swap when it is taken. Into the Fallows parks it, out of it unparks it (atlas
  // does both with the placement).
  moveTo(e, c, cx) {
    if (!c || !e.cell || c === e.cell || this.theirs(e, cx)) return;
    if (c.prov.remote) return this.say(`That is ${c.prov.player}'s island.`, "bad", cx);
    const items = [{ session: e.id, region: c.prov.id, x: c.lq, y: c.lr }], other = c.ent;
    if (other && other !== e) items.push({ session: other.id, region: e.cell.prov.id, x: e.cell.lq, y: e.cell.lr });
    this.run(["place", "--batch"], cx, { stdin: JSON.stringify(items), ok: `${e.nick} → ${c.prov.name}` + (other ? ` (swapped with ${other.nick})` : "") });
  }
  carry(dir, cx) {
    const e = this.model.byId[this.sel];
    if (!e) return;
    const d = dir[0] ? (dir[0] > 0 ? [1, 0] : [-1, 0]) : dir[1] < 0 ? (e.cell.r % 2 ? [0, -1] : [1, -1]) : (e.cell.r % 2 ? [-1, 1] : [0, 1]);
    const c = this.model.cells.get(G.key(e.cell.q + d[0], e.cell.r + d[1]));
    if (!c) return this.say("Sea. Sessions live on land.", "bad", cx);
    this.moveTo(e, c, cx);
  }

  // ---------------------------------------------------------------- keys
  command(c, cx) {
    if (/^(?:vigil\.)?look(?::|$)/.test(c)) return this.pollLook(cx);
    if (/^(?:vigil\.)?shell$/.test(c)) return this.toggleShell(cx);
    const own = /^(?:vigil\.)?(leave|esc|lead|close)$/.exec(c), sp = own && this.shellPane();
    if (this.limits && own && own[1] === "leave") return this.closeLimits(cx); // the accounts dropdown first
    if (sp) return this.inShell(own[1], sp, cx);
    if (own && own[1] === "close") return this.closeSession(cx);
    if (this.look && /^(?:vigil\.)?leave$/.test(c)) return this.closeLook(cx);
    if (/^(?:vigil\.)?goto$/.test(c)) return this.pollGoto(cx);
    const m = /^(?:vigil\.)?([a-z_]+?)[:]?(\d)?$/.exec(c) || [];
    const name = m[1] || c, n = m[2] ? +m[2] : 0, e = this.model && this.model.byId[this.sel];
    if (!this.model) return;
    switch (name) {
      case "leave": // Esc: always back to the map; on the map it puts the card (or the legend) away
        if (this.look) return this.closeLook(cx); // a file shown (atlas look) closes first, inside or out
        if (this.lead) return this.endLead(cx);
        if (this.menu) return this.closeMenu(cx);
        if (this.inside) return this.leave(cx, "esc");
        if (this.sweep) return this.closeSweep(cx);
        if (this.showHelp) { this.showHelp = false; return; }
        if (this.more) { this.more = false; return; }
        if (this.flag) { this.flag = null; return; }
        if (this.monster) { this.monster = null; return; }
        if (this.horde) return this.closeHorde(cx);
        if (this.sel) { this.sel = null; return; }
        if (this.isle) return this.visitIsle(null, cx);
        return;
      case "out": return this.inside ? this.leave(cx, "⌘.") : undefined;
      case "accounts": return this.toggleLimits(cx);
      case "back": return this.goBack(cx);
      case "lead": return this.tabPanes().length > 1 && !this.look ? this.goPane("right") : this.startLead(cx); // ⌘L: right in a split
      case "split_right": return this.split("right", cx);
      case "split_down": return this.split("down", cx);
      case "go_left": case "go_right": case "go_up": case "go_down": return this.goPane(name.slice(3));
      case "swap_left": case "swap_right": case "swap_up": case "swap_down": return this.goPane(name.slice(5), true);
      case "rail": return this.toggleRail(cx);
      case "side": return this.inside ? this.toggleSide(cx) : undefined;
      case "esc": { // Shift+Esc with the map's keyboard: Esc to the session through hc
        const x = this.inside && this.model.byId[this.inside];
        if (!x || !x.sendable || !x.address) return;
        const what = x.live === "working" || x.state === "working" ? `interrupted ${x.nick}` : x.blocked ? `cancelled ${x.nick}'s prompt` : `Esc sent to ${x.nick}`;
        cx.spawn(async (cx) => {
          const r = await hc(["keys", x.address, "esc"]).catch((err) => ({ code: 1, stderr: String(err) }));
          this.say(r.code === 0 ? what : (r.stderr || "hc keys failed").trim(), r.code === 0 ? "ok" : "bad", cx);
          this.redraw(cx);
        });
        return;
      }
      case "big": // the province modifier: fly to a province (from inside: out first)
        if (this.inside) this.leave(cx, "a region key");
        return this.gotoProv(n, cx);
      case "small": // the session modifier: a session in the province; inside, the rail
        if (this.inside) { const it = this.railItems()[n - 1]; return it ? this.enter(it, cx) : undefined; }
        return this.gotoNum(n, cx);
      case "isle": return this.visitIsle(n, cx);
      case "next": return this.cycle(1, cx);
      case "prev": return this.cycle(-1, cx);
      case "zoom_in": return this.inside ? run("app.zoom_in", {}) : this.zoomStep(1, cx);
      case "zoom_out": return this.inside ? run("app.zoom_out", {}) : this.zoomStep(-1, cx);
      case "world": return this.inside ? run("app.zoom_reset", {}) : this.fitToggle(cx);
      case "enter": return this.enter(e, cx);
      case "sweep": return this.toggleSweep(cx); // the bar's chip
      case "new": return this.newSession(cx); // ⌘T: a new session, here
      case "new_shell": return this.newSession(cx, "shell"); // ⌥⌘T: a plain shell
      default: return name.startsWith("new_") ? this.newSession(cx, name.slice(4)) : undefined; // a key of your own: new_codex
    }
  }

  // Inside, the terminal has the keyboard, so a quick reply takes a lead key first (⌘L, then the
  // letter): the lead takes the keyboard for one key (or 3 s), then gives it back to the terminal.
  startLead(cx) {
    const x = this.inside && this.model && this.model.byId[this.inside];
    if (!x || x.kind !== "claude") return;
    const lead = (this.lead = { id: x.id });
    this.focusId = (this.focusId || 0) + 1; // stop a focusTerm retry from taking the keyboard back
    try { this.h.focus(); } catch {}
    this.rev++;
    cx.timer.after(3000, (cx) => { if (this.lead === lead) { this.endLead(cx); this.redraw(cx); } });
  }
  endLead(cx) {
    this.lead = null; this.rev++;
    this.focusTerm(cx);
  }
  leadKey(ev, cx) {
    const x = this.model.byId[this.lead.id], ch = ev.key_char || "";
    if (!ch) return; // a bare modifier
    this.endLead(cx);
    const a = M.replies(this.alone).find((y) => y.k === ch);
    if (ch === ";") { this.more = !this.more; this.rev++; }
    else if (!a) this.say(`No quick reply on “${ch}”.`, "bad", cx);
    else if (x) this.act(x, a.id, cx);
    this.redraw(cx);
  }

  onKey(ev, cx) {
    if (!this.model) return;
    const k = ev.keystroke, mods = ev.modifiers || {}, e = this.model.byId[this.sel];
    if (mods.platform || mods.control || mods.alt) return;
    // Shift+Esc is not bound in Vigil's keys: inside a session Herdr passes it straight to Claude. It lands
    // here only when the map has the keyboard: on the map it puts things away like Esc; inside, the keyboard
    // goes back to the session and the Esc goes through hc (which waits while the mouse moves over it).
    if (ev.key === "escape" && mods.shift) {
      if (!this.inside || this.look || this.lead || this.menu) return this.command("leave", cx);
      this.focusTerm(cx);
      return this.command("esc", cx);
    }
    if (this.menu && this.menu.text) return; // typed into the menu's text field
    if (this.look) return; // a file is shown: esc closes it, other keys do nothing
    if (ev.key === "escape" && this.menu) return this.closeMenu(cx);
    if (this.inside && this.lead) return this.leadKey(ev, cx);
    if (this.inside) return this.focusTerm(cx); // bare keys belong to the session
    if (this.showHelp && (k === "left" || k === "right")) return this.showPage(turnPage(this.helpPage, k === "left" ? -1 : 1, this.alone), cx);
    if (this.showHelp && k !== "shift-/") { this.showHelp = false; this.redraw(cx); }
    const arrow = ARROW[ev.key];
    if (k === "space") return this.cycle(1, cx);
    if (k === "shift-space") return this.cycle(-1, cx);
    if (k === "enter" && this.beast()) return this.openUrl(this.beast().url, cx);
    if (k === "enter") return this.enter(e, cx);
    if (arrow && !mods.shift) return this.step(arrow, cx);
    if (arrow && mods.shift && ev.key.length > 1) return this.carry(arrow, cx);
    const ch = ev.key_char || "";
    if (ch === "?") return this.toggleHelp(cx);
    if (ch === "t") return this.toggleTactic(cx);
    if (ch === "v") return this.toggleHorde(cx);
    if (ch === "M") return this.toggleMute(this.model.provOf[this.prov] || (e && e.prov), cx);
    if (!e) return;
    if (ch === ";") { this.more = !this.more; return this.redraw(cx); }
    if (ch === ".") return this.markSeen(e, cx);
    if (ch === "p") return this.park(e, cx);
    if (ch === "z") return this.sleepToggle(e, cx);
    const a = M.replies(this.alone).find((x) => x.k === ch);
    if (a) return this.act(e, a.id, cx);
  }

  toggleHelp(cx) { this.showHelp = !this.showHelp; this.helpPage = "keys"; this.sweep = null; this.redraw(cx); this.muster(cx); }
  showPage(id, cx) { this.helpPage = id; this.redraw(cx); }

  // ---------------------------------------------------------------- mouse
  overIsland(lx, ly) {
    const L = LAY, W = this.size.width, H = this.size.height;
    if (lx <= L.m + this.railW() + 4) return true;
    if (lx >= W - L.m - L.miniW - 4 && ly >= H - L.m - L.miniH - 4) return true;
    if (this.cardShown() && ly >= H - L.m - this.cardH() && lx > this.railW() + 2 * L.m && lx < W - L.miniW - 2 * L.m) return true;
    if (this.look) return true; // the shown file covers the map: no map clicks or panning under it
    if (this.horde && lx >= W - L.m - HORDE_W - 4) return true;
    return (this.showHelp || !!this.sweep) && ly > 60 && lx > this.railW() + 2 * L.m + 20 && lx < W - L.miniW - 2 * L.m - 20; // the keys sheet or the sweep (they may scroll)
  }
  local(ev) {
    if (ev.local_position && ev.position) this.origin = { x: ev.position.x - ev.local_position.x, y: ev.position.y - ev.local_position.y };
    return ev.local_position || { x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y };
  }
  miniPress(ev, cx) {
    this.mdrag = true;
    this.miniMove(ev, cx);
  }
  miniMove(ev, cx) {
    const mi = this.mini, b = this.model.bounds; // the minimap frames the whole world
    if (!mi) return;
    const lx = ev.position.x - this.origin.x - mi.x, ly = ev.position.y - this.origin.y - mi.y;
    const ux = b.x0 + (lx - mi.ox) / mi.k, uy = b.y0 + (ly - mi.oy) / mi.k;
    this.stopFly();
    this.cam = { x: ux, y: uy }; this.clampCam(); this.glideUntil = 0;
    this.redraw(cx);
  }
  mouseDown(ev, cx) {
    try { this.h.focus(); } catch {}
    if (!this.model) return;
    if (this.menu) return this.closeMenu(cx); // a press outside the menu closes it, nothing else
    const p = this.local(ev), again = ev.click_count === 2 ? this.wildHit : null; // the second click means what the first one hit: the camera may have moved since
    this.wildPress = this.wildHit = null;
    if (this.inside) return this.leave(cx, "a click on the map"); // a click on the dimmed map goes out
    if (this.look) return this.closeLook(cx); // a click on the map around a shown file closes it
    const c = again ? null : this.cellAt(p.x, p.y);
    if (c && ev.modifiers && ev.modifiers.shift && movable(c.prov)) return this.regionPress(c.prov, ev, cx); // ⇧-drag the land
    if (c && c.ent) {
      if (ev.click_count >= 2) return this.enter(c.ent, cx);
      this.press = { id: c.ent.id, x: p.x, y: p.y, remote: !!c.ent.remote };
    } else {
      const hit = again || (c ? null : this.wildAt(p.x, p.y));
      this.wildHit = hit;
      this.wildPress = hit && { hit, twice: !!again, x: p.x, y: p.y };
      this.stopFly(); this.pan = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y };
    }
  }
  // Right-click: closes an open menu; on a crew member of your own opens its menu, on the sea (outside every
  // province) "New region here".
  rightDown(ev, cx) {
    if (this.menu) return this.closeMenu(cx);
    if (!this.model || this.inside) return;
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    const c = this.cellAt(p.x, p.y);
    if (c && c.ent && !c.ent.remote) return this.openSessionMenu(c.ent, ev, cx);
    if (c) return;
    const u = this.toUnit(p.x, p.y);
    if (this.model.wilds && this.model.wilds.on.has(G.key(...G.pxToHex(u.x, u.y)))) return; // no region on the volcano's island
    this.openSeaMenu(G.pxToHex(u.x, u.y), ev, cx);
  }
  mouseMove(ev, cx) {
    if (!this.model) return;
    const p = this.local(ev);
    if (this.mdrag) return this.miniMove(ev, cx);
    if (this.rpress) return this.regionMove(p, cx);
    if (this.press) {
      if (!this.drag && Math.hypot(p.x - this.press.x, p.y - this.press.y) < 6) return;
      if (this.press.remote) return; // another player's crew member stays where they put it
      this.drag = { id: this.press.id, x: p.x, y: p.y, moved: true };
      return this.redraw(cx);
    }
    if (this.pan) {
      const s = this.scale(), w = this.wildPress;
      if (w && Math.hypot(p.x - w.x, p.y - w.y) < 6) return;
      this.wildPress = this.wildHit = null;
      this.cam = { x: this.pan.cx - (p.x - this.pan.x) / s, y: this.pan.cy - (p.y - this.pan.y) / s };
      this.clampCam(); this.glideUntil = 0;
      return this.redraw(cx);
    }
    if (this.inside) { this.pointAt = null; return; }
    const c = this.overIsland(p.x, p.y) ? null : this.cellAt(p.x, p.y);
    this.pointAt = c ? { x: p.x, y: p.y } : null; // ⌘T starts a new session on the hex there (measured when pressed)
    const h = c && c.ent ? c : null, wild = c || this.overIsland(p.x, p.y) ? null : this.wildAt(p.x, p.y), hw = wild && wild.monster ? wild.monster.id : null;
    if (h !== this.hover || hw !== this.hoverWild) { this.hover = h; this.hoverWild = hw; this.redraw(cx); }
  }
  mouseUp(ev, cx) {
    this.mdrag = false;
    if (this.rpress) return this.regionDrop(cx);
    if (this.inside) this.focusTerm(cx); // after a click on the rail or the stats, typing goes back to the session
    const press = this.press, drag = this.drag, wild = this.wildPress;
    this.press = null; this.drag = null; this.pan = null; this.wildPress = null;
    if (!this.model) return;
    if (wild) this.clickWild(wild.hit, wild.twice, cx);
    if (press) {
      const e = this.model.byId[press.id];
      if (e && drag) { const p = this.local(ev); if (!this.overIsland(p.x, p.y)) this.moveTo(e, this.cellAt(p.x, p.y), cx); }
      else if (e) this.select(e, cx);
    }
    this.redraw(cx);
  }
  // A trackpad pinch zooms at the fingers: each step scales k by (1 + delta), as Herdr reports it.
  pinch(ev, cx) {
    if (!this.model || this.inside || !ev.delta) return;
    if (this.menu) this.closeMenu(cx);
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    this.stopFly(); this.glideUntil = 0;
    this.zoomAt(this.k * Math.max(0.5, 1 + ev.delta), p);
    this.redraw(cx);
  }
  // Two fingers pan; ⌘ (or ⌃) + two fingers zoom at the pointer, in proportion to the distance.
  wheel(ev, cx) {
    const mo = ev.modifiers || {}, d = ev.delta || { x: 0, y: 0 };
    if (!this.model || this.inside) return;
    if (this.menu) this.closeMenu(cx);
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    this.stopFly(); this.glideUntil = 0;
    if (mo.platform || mo.control) {
      if (!d.y) return;
      this.zoomAt(this.k * Math.exp(-d.y * ZOOM_RATE), p);
    } else {
      this.cam = { x: this.cam.x - d.x / this.k, y: this.cam.y - d.y / this.k };
      this.clampCam();
    }
    this.redraw(cx);
  }
  // ---------------------------------------------------------------- arranging regions
  // Drag a region by its name (or ⇧-drag its land) to a new spot: its sessions keep their hexes in it. A
  // drop on another island's water or land moves it to that island. A drop that would cover another
  // province is refused; nothing else ever moves. Writes `atlas region move` (and `atlas region island`)
  // through the write queue.
  // fromChild: the press came from the region's name label, whose local_position is relative to the
  // label, not the map; measure from the window position instead and leave the map origin alone.
  regionPress(p, ev, cx, fromChild) {
    if (!this.model || this.inside || !movable(p)) return;
    if (this.menu) this.closeMenu(null);
    const pt = fromChild ? { x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y } : this.local(ev), u = this.toUnit(pt.x, pt.y), [q, r] = G.pxToHex(u.x, u.y);
    this.stopFly();
    this.rpress = { id: p.id, off: [q - p.c[0], r - p.c[1]], x: pt.x, y: pt.y };
    this.rdrag = null;
  }
  regionMove(pt, cx) {
    const rp = this.rpress, p = this.model.provOf[rp.id];
    if (!p) { this.rpress = null; return; }
    if (!this.rdrag && Math.hypot(pt.x - rp.x, pt.y - rp.y) < 6) return;
    const u = this.toUnit(pt.x, pt.y), [q, r] = G.pxToHex(u.x, u.y), c = [q - rp.off[0], r - rp.off[1]];
    if (this.rdrag && this.rdrag.c[0] === c[0] && this.rdrag.c[1] === c[1]) return;
    this.rdrag = { id: p.id, c, ...this.regionTarget(p, c) };
    this.redraw(cx);
  }
  // Where a region would land with its centre on hex c: its hexes, whether they are free, and its island
  // (the one with land nearest to c, its own hexes aside).
  regionTarget(p, c) {
    const m = this.model, cells = G.disc(p.R).map(([a, b]) => [c[0] + a, c[1] + b]);
    const hit = cells.map(([q, r]) => m.cells.get(G.key(q, r))).find((x) => x && x.prov !== p);
    const [cx0, cy0] = G.px(c[0], c[1]);
    let isle = null, best = Infinity;
    for (const isl of m.islands) for (const x of isl.remote ? [] : isl.cells) { // never onto another player's island
      if (x.prov === p) continue;
      const d = (x.x - cx0) ** 2 + (x.y - cy0) ** 2;
      if (d < best) { best = d; isle = isl; }
    }
    isle = isle || m.islands.find((x) => x.name === p.isle);
    return { cells, ok: !hit, clash: hit ? hit.prov : null, isle };
  }
  regionDrop(cx) {
    const rp = this.rpress, t = this.rdrag, m = this.model;
    this.rpress = null; this.rdrag = null;
    this.redraw(cx);
    const p = t && m.provOf[rp.id];
    if (!p) return;
    if (!t.ok) return this.say(`${p.name} would cover ${t.clash.name}: drop it on open ground or sea.`, "bad", cx);
    const moveIsle = t.isle && t.isle.name !== p.isle;
    if (!moveIsle && t.c[0] === p.c[0] && t.c[1] === p.c[1]) return;
    this.runAll([...(moveIsle ? [["region", "island", p.id, ...(t.isle === m.islands[0] ? [] : [t.isle.name])]] : []),
      ["region", "move", p.id, String(t.c[0]), String(t.c[1])]], cx, `${p.name} moved` + (moveIsle ? ` to ${t.isle.name}` : "") + ".");
  }

  railClick(e, ev, cx) {
    if (this.inside) return this.enter(e, cx);
    if (ev && ev.click_count >= 2) return this.enter(e, cx);
    this.select(e, cx, { zoom: true });
  }

  // ---------------------------------------------------------------- render
  // The blocks around the terminal (head, reader, foot, stats) draw the map copy's state of the session.
  renderAround() {
    const v = MAP, e = v && v.inside && v.model && v.model.byId[v.inside];
    if (this.role === "look") return div().id("around-look").size_full().bg(C.term).when(!!(v && v.inside && v.look), (el) => el.child(lookView(v, v.look, this.o)));
    const root = div().id("around-" + this.role).size_full().relative().bg(this.role === "stats" ? C.ink : C.term);
    if (!e) return root;
    if (this.role === "head") return root.child(termHead(v, e));
    if (this.role === "foot") return root.child(termFoot(v, e));
    if (this.role === "read") return root.child(termRead(v, e, this.scroll));
    if (this.role === "stats") return root.on_mouse_up("left", (_ev, cx) => v.focusTerm(cx)).child(stats(v, v.model, e));
    return root;
  }
  render(cx) {
    if (this.role === "bar") {
      return bar(MAP, BAR.w, () => { try { run("vigil.sweep", {}); } catch {} })
        .on_size_change((s, cx) => { if (s.width !== BAR.w) { BAR.w = s.width; cx.notify(); } });
    }
    if (this.role === "limits") {
      const r = MAP && usageRows(MAP.usage(), Date.now() / 1000);
      return usageMenu(r, (org, cx) => MAP && MAP.removeAccount(org, cx), (cx) => MAP && MAP.restoreAccounts(cx));
    }
    if (this.role === "toast") {
      if (this.closed) return div().size_full().bg(C.panel); // the card takes its place
      const p = props() || {}, e = p.card && this.toastOf(p);
      const el = e ? sessionCard(p, e) : plainToast(p, theme(), this.copied, (text, cx) => { cx.write_to_clipboard(text); this.copied = true; cx.notify(); });
      return el.id("toast").on_click(() => this.clickToast(p));
    }
    if (this.role === "shellbar") {
      return shellBar("Shell · " + ((shared(SHELL.key) || {}).folder || "~"), (cx) => { if (MAP) MAP.hideShell(cx); else try { closeOverlay(String(this.overlay)); } catch {} });
    }
    if (this.role !== "map") return this.renderAround();
    this.rev++;
    this.readLive();
    DRAWN.fire(); // the copies around it check after this draw (outside the render: they sleep(0) first)
    const m = this.model;
    const root = div().id("root").size_full().relative().overflow_hidden().bg(C.ink).track_focus(this.h)
      .on_size_change((sz, cx) => this.sized(sz, cx))
      .on_key_down((ev, cx) => this.onKey(ev, cx))
      .on_modifiers_changed((ev, cx) => {
        const held = !!(ev.modifiers && (this.mods.small === "⌘" ? ev.modifiers.platform : ev.modifiers.control));
        if (held !== this.cmdHeld) { this.cmdHeld = held; this.redraw(cx); }
      })
      .on_scroll_wheel((ev, cx) => this.wheel(ev, cx))
      .on_pinch((ev, cx) => this.pinch(ev, cx))
      .on_mouse_down("left", (ev, cx) => this.mouseDown(ev, cx))
      .on_mouse_move((ev, cx) => this.mouseMove(ev, cx))
      .on_mouse_up("left", (ev, cx) => this.mouseUp(ev, cx))
      .on_mouse_down("right", (ev, cx) => this.rightDown(ev, cx))
      .on_hover((over, cx) => { if (!over) this.pointAt = null; if (!over && (this.pan || this.press || this.mdrag || this.rpress)) { this.pan = this.press = this.drag = this.rpress = this.rdrag = this.wildPress = null; this.mdrag = false; this.redraw(cx); } });
    if (!m) {
      return root.child(div().absolute().inset_0().flex().items_center().justify_center()
        .child(div().text_size(15).text_color(this.err ? C.red : C.mut).child(this.err ? (this.alone ? "" : "atlas: ") + this.err : "Reading the atlas… (a cold start takes a few seconds)")))
        .when(!!this.look, (el) => el.child(lookIsland(this, this.look, this.o)));
    }
    // ⌘] / ⌘[ follow the queue, the way the rail lists it
    try { setAgentOrder(m.ring.filter((e) => e.address && this.onIsle(e)).map((e) => e.address)); } catch {}
    const e = m.byId[this.sel], inside = this.inside && m.byId[this.inside];
    if (inside) root.child(rail(this, m)); // this block is the rail's width now; the terminal is beside it
    else {
      if (this.land && !this.tactic) root.child(pulse());
      root.child(world(this, m));
      if (this.land && !this.tactic) root.children(vignette(this));
      if (this.veil) root.child(div().id("veil").absolute().inset_0().bg(SEA).opacity(this.veil.on ? 1 : 0).transition("opacity", { duration: 280, easing: "ease-out" }));
      if (this.untraced) this.wake.fire(); // the rest comes with the next draw: one may only take so long
      if (this.showHelp || this.sweep) root.child(div().absolute().inset_0().bg("#070c1273")); // the keys sheet, the sweep: the map dims behind
      root.child(rail(this, m));
      if (this.land || !this.untraced) root.child(minimap(this, m));
      if (this.offer && !e && !this.showHelp) root.child(rendererCard(this, this.offer));
      if (e) root.child(card(this, m, e));
      else if (this.boardRoot()) root.child(boardCard(this, this.boardRoot()));
      else if (this.beast()) root.child(monsterCard(this, m.wilds.t, this.beast(), face, this.beast().foes.map((f) => ({ id: f.e.id, nick: f.e.nick, state: M.stateWords(f.e), why: f.why, element: crew(f.e, 15, 28, 30, { still: true }) }))));
      if (this.horde && m.wilds) root.child(askHorde(this, face));
      root.children(edges(this));
      if (this.showHelp) root.child(help(this));
      else if (this.sweep) root.child(sweepPanel(this));
      if (this.look) root.child(div().absolute().inset_0().bg("#070c12a6")).child(lookIsland(this, this.look, this.o));
      if (this.menu && this.menu.sea) root.child(seaMenu(this));
      else if (this.menu && this.menu.ent && m.byId[this.menu.ent]) root.child(sessionMenu(this, m.byId[this.menu.ent]));
      else if (this.menu && m.provOf[this.menu.id]) root.child(regionMenu(this, m, m.provOf[this.menu.id]));
    }
    if (this.drag && this.drag.moved) { // the crew member follows the hand
      const d = m.byId[this.drag.id];
      if (d) {
        const kh = this.band === 0 ? 32 : crewH(this.k * G.SQ3);
        root.child(div().absolute().left(this.drag.x - kh * 0.4).top(this.drag.y - kh * 0.8).w(kh * 0.8).h(kh).opacity(0.85)
          .child(crew(d, kh * 0.4, kh * (56 / 60), kh)));
      }
    }
    if (this.flash && !inside) {
      root.child(h_flex().absolute().top(14).left(this.railW() + 2 * LAY.m).right(LAY.m).justify_center()
        .child(div().px(14).py(7).rounded(10).bg("#0e151cf2").border(1).border_color(this.flash.tone === "bad" ? "#ff6b5a88" : "#3a5166")
          .text_size(13).text_color(this.flash.tone === "bad" ? "#ffb4a8" : C.text).child(this.flash.text)));
    }
    return root;
  }
}
