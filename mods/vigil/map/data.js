// Where the map's data comes from: atlas or Herdr alone, the plan limits, the team's shared world.
import { agents, appHome, closeOverlay, exec, home, openOverlay, readTextFile, setShared, shared } from "herdr";
import { USAGE_W, usageMenuH, usageRows } from "../draw/bar.js";
import { Alone } from "./alone.js";
import { BAR, LOST_MS } from "./parts.js";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";
import * as T from "../model/team.js";

const LOAD_TIMEOUT_MS = 20000; // a snapshot takes about a second; one that has not answered by then is retried
// The team add-on writes the team's world and its signals here (atomic renames) and reads the
// player's actions from actions/; the board (board.json) and the team's chat (lobby.json) too.
// Read once a second; nothing changes on the map while it is empty.
export const SHARED_BOX = "/data/vigil/shared",
  SHARED_POLL_MS = 1000;

const hasAtlasFolder = async () =>
  (await exec("/bin/sh", ["-c", '[ -d "$1" ]', "sh", home() + "/.local/state/atlas"], { timeout: 5000 })).code === 0;

// Methods of the map (../main.js).
export const data = {
  // atlas when it is installed, else Herdr alone (alone.js): decided by the first snapshot, until the next reload.
  // Other programs are called atlas too (two database tools): ours has its folder, without it none is ever run.
  async atlas(args, stdin, timeout = 60000) {
    if (!this.alone && !this.snap && !(await hasAtlasFolder())) this.goAlone();
    if (this.alone) return this.alone.call(args, stdin);
    const bin = home() + "/.local/bin/atlas";
    if (stdin != null)
      return exec(
        "/bin/sh",
        ["-c", 'd="$1"; b="$2"; shift 2; printf "%s" "$d" | "$b" "$@"', "sh", stdin, bin, ...args],
        { timeout },
      );
    try {
      return await exec(bin, args, { timeout });
    } catch {}
    try {
      return await exec("atlas", args, { timeout });
    } catch (e) {
      if (this.snap || !(await this.noAtlas(bin, e))) throw e;
      this.goAlone();
      return this.alone.call(args, stdin);
    }
  },

  goAlone() {
    this.alone = new Alone();
    if (shared("vigil.sideOpen") == null) this.sideOpen = false; // the right panel is atlas's, mostly
  },

  // Not installed, rather than a laptop too busy to start it (then the map waits for atlas, as ever).
  async noAtlas(bin, e) {
    if (/temporar|too many|timed? ?out/i.test(String(e?.message || e))) return false;
    return (await readTextFile(bin).catch(() => "a program")) === null;
  },

  // One load at a time. A load whose exec never settles (seen: the map froze for good, ⌘T timed out and its
  // pointer hex still looked free) is given up after LOAD_TIMEOUT_MS + LOST_MS, and its late answer dropped.
  refresh(cx, then) {
    if (then) (this.afterLoad = this.afterLoad || []).push(then); // once a load that started after this call ends
    if (this.loading && Date.now() - this.loadingSince < LOAD_TIMEOUT_MS + LOST_MS) {
      this.again = true;
      return;
    }
    const gen = (this.loadGen = (this.loadGen || 0) + 1);
    this.loading = true;
    this.loadingSince = Date.now();
    cx.spawn(async (cx) => {
      try {
        const r = await this.atlas(["snapshot", "--map"], null, LOAD_TIMEOUT_MS);
        if (gen !== this.loadGen) return; // given up on: a newer load owns the state
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `atlas exited ${r.code}`);
        this.snap = JSON.parse(r.stdout);
        this.usageSettled();
        this.err = null;
        this.loadedAt = Date.now();
        this.rev++;
        this.rebuild();
        this.survey(cx);
        this.muster(cx);
        this.hatch(cx);
        this.writeBack(cx);
        this.pin(cx);
        this.growFallows(cx);
        this.warnOverlap(cx);
        this.warnFull(cx);
        this.arrived(cx);
      } catch (e) {
        if (gen !== this.loadGen) return;
        this.err = String(e?.message || e);
      }
      this.loading = false;
      this.redraw(cx);
      if (this.again) {
        this.again = false;
        this.refresh(cx);
      } else for (const f of (this.afterLoad || []).splice(0)) f(cx);
    });
  },

  // The accounts in the bar (atlas usage): the dropdown, a Herdr popup at the bar's right end, and the ones
  // removed. A click shows at once (`usageSet`: org -> removed), until a snapshot says the same.
  usage() {
    const u = this.snap?.usage;
    if (!u?.others || !this.usageSet.size) return u;
    return {
      ...u,
      others: u.others.map((o) => (this.usageSet.has(o.org) ? { ...o, hidden: this.usageSet.get(o.org) } : o)),
    };
  },

  usageSettled() {
    const others = this.snap.usage?.others || [];
    for (const [org, gone] of this.usageSet) {
      const o = others.find((x) => x.org === org);
      if (!o || !!o.hidden === gone) this.usageSet.delete(org);
    }
  },

  toggleLimits(cx) {
    if (this.limits) return this.closeLimits(cx);
    if (Date.now() - this.limitsShut < 300) return; // the press on the chip already closed it
    const r = usageRows(this.usage(), Date.now() / 1000);
    if (!r) return;
    this.limits = openOverlay({
      mod: "vigil",
      kind: "popup",
      frame: "none",
      width: USAGE_W,
      height: Math.min(usageMenuH(r), this.size.height - 24),
      at: { x: Math.max(8, BAR.w - USAGE_W - 14), y: 32 },
      props: { role: "limits" },
    });
    this.redraw(cx);
  },

  closeLimits(cx) {
    const id = this.limits;
    this.limitsClosed(id);
    try {
      closeOverlay(String(id));
    } catch {}
    if (this.inside) this.focusTerm(cx);
    this.redraw(cx);
  },

  limitsClosed(id) {
    // also when Herdr closed it (Esc, a click beside it)
    if (!this.limits || (id && id !== this.limits)) return;
    this.limits = null;
    this.limitsShut = Date.now();
    if (this.wake) this.wake.fire();
  },

  setUsage(orgs, gone, args, cx) {
    for (const org of orgs) this.usageSet.set(org, gone);
    this.usageRev++;
    this.redraw(cx);
    cx.spawn(async (cx) => {
      const r = await this.write(args);
      if (r.code !== 0) {
        for (const org of orgs) this.usageSet.delete(org);
        this.usageRev++;
        this.say(
          (r.stderr || r.stdout || "atlas failed")
            .trim()
            .split("\n")
            .pop()
            .replace(/^atlas: /, ""),
          "bad",
          cx,
        );
        this.redraw(cx);
      }
      this.refresh(cx);
    });
  },

  removeAccount(org, cx) {
    this.setUsage([org], true, ["usage", "remove", org], cx);
  },

  restoreAccounts(cx) {
    const u = this.usage();
    this.setUsage(
      (u?.others || []).filter((o) => o.hidden).map((o) => o.org),
      false,
      ["usage", "restore"],
      cx,
    );
  },

  // The shared world: world.json and signals.json, and the board and the lobby, read
  // again only when one changed.
  readTeam(cx) {
    if (this.teamReading || !cx || this.alone) return;
    this.teamReading = true;
    const box = appHome() + SHARED_BOX;
    cx.spawn(async (cx) => {
      try {
        // absent: null; failed (unreadable, over 1 MiB): undefined
        const read = (f) =>
          readTextFile(box + "/" + f).then(
            (x) => x,
            () => undefined,
          );
        const [w, s, b, l] = await Promise.all([
          read("world.json"),
          read("signals.json"),
          read("board.json"),
          read("lobby.json"),
        ]);
        const was = this.teamText;
        if (w === was.w && s === was.s && b === was.b && l === was.l) return;
        this.teamText = { w, s, b, l };
        const t = this.team,
          W = T.accept(t.world, w),
          S = T.accept(t.signals, s),
          Bo = T.accept(t.board, b),
          L = T.accept(t.lobby, l);
        t.world = W.value;
        t.signals = S.value;
        t.board = Bo.value;
        t.lobby = L.value; // a bad read keeps the last good one
        const bad = [
          W.bad && "world.json " + W.bad,
          S.bad && "signals.json " + S.bad,
          Bo.bad && "board.json " + Bo.bad,
          L.bad && "lobby.json " + L.bad,
        ]
          .filter(Boolean)
          .join(", ");
        if (bad && bad !== this.teamBad) console.log("vigil: kept the last good shared world: " + bad);
        this.teamBad = bad;
        const open = new Set(T.collisions(t.signals).map((c) => c.id)); // a false alarm stays hidden until the daemon drops it
        for (const id of t.dismissed) if (!open.has(id)) t.dismissed.delete(id);
        this.rev++;
        this.rebuild();
        this.redraw(cx);
      } finally {
        this.teamReading = false;
      }
    });
  },

  // "Not a conflict": one action file for the daemon, written whole in shared/ then renamed into
  // actions/<unique>.json; the line goes at once. One write per collision, however often it is clicked.
  falseAlarm(r, cx) {
    const t = this.team;
    if (!r || t.dismissed.has(r.id) || this.alarming.has(r.id)) return;
    this.alarming.add(r.id);
    const dir = appHome() + SHARED_BOX,
      name = `fa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    cx.spawn(async (cx) => {
      const res = await exec(
        "/bin/sh",
        [
          "-c",
          'mkdir -p "$1/actions" && printf "%s" "$2" > "$1/.$3.tmp" && mv -f "$1/.$3.tmp" "$1/actions/$3.json"',
          "sh",
          dir,
          T.falseAlarm(r.id),
          name,
        ],
        { timeout: 5000 },
      ).catch((e) => ({ code: 1, stderr: String(e?.message || e) }));
      this.alarming.delete(r.id);
      if (res.code !== 0) this.say("Could not mark it: " + (res.stderr || "").trim().split("\n").pop(), "bad", cx);
      else {
        t.dismissed.add(r.id);
        this.rebuild();
        this.say(`Not a conflict: ${r.to.player}'s ${Words.clip(r.to.title, 40)}.`, "ok", cx);
      }
      this.redraw(cx);
    });
  },

  // Another player's session is read-only here: nothing goes in, is typed, moved or marked.
  theirs(e, cx) {
    if (!e?.remote) return false;
    this.say(`${e.nick} is ${e.player}'s: read-only here.`, "ok", cx);
    if (cx) this.redraw(cx);
    return true;
  },

  liveMap() {
    const m = new Map();
    for (const a of agents()) m.set(a.address, a.status);
    return m;
  },

  rebuild() {
    if (!this.snap) return;
    const now = Date.now() / 1000;
    // the tickets or the shared world must never cost you your own map: without them, said once in the log
    const live = this.liveMap(),
      isle = shared("vigil.cinders"),
      bare = { ...this.snap, tickets: null };
    const ways = [
      ["", this.snap, this.team],
      ["the tickets were", bare, this.team],
      ["the shared world was", this.snap, null],
      ["the shared world and the tickets were", bare, null],
    ];
    let left = null;
    for (const [i, [what, snap, team]] of ways.entries()) {
      try {
        this.model = M.build(snap, live, now, team, Array.isArray(isle) ? isle : null);
      } catch (err) {
        if (i === ways.length - 1) throw err;
        if (!i) left = String(err?.message || err);
        continue;
      }
      if (what && this.leftOut !== left) console.log(`vigil: ${what} left out: ${left}`);
      this.leftOut = left;
      break;
    }
    const m = this.model;
    if (m.wilds && String(m.wilds.c) !== String(isle)) {
      try {
        setShared("vigil.cinders", m.wilds.c);
      } catch {}
    } // it stays there while that is clear
    if (this.sel && !(m.byId[this.sel] && m.byId[this.sel].cell)) this.sel = null;
    if (this.flag && !m.board?.byId[this.flag]) this.flag = null; // its root left the board
    if (this.monster && !m.wilds?.byId[this.monster]) this.monster = null; // slain, or no longer among those shown
    if (this.horde && !m.wilds) this.horde = false;
    // The session left the map (closed): out, but only once a second snapshot agrees, so a reading that
    // missed it for a moment never throws you out of a session you are typing in.
    if (this.inside && m.byId[this.inside]) this.missFrom = null;
    else if (this.inside && this.tabPanes().length) {
      // its pane of the split was closed: you are in the one that is left
      const left = this.tabPanes().map((x) => x.terminal),
        heir = m.ents.find((x) => !x.remote && x.address && left.includes(x.address));
      if (heir) this.enter(heir, null);
    } else if (this.inside && !this.missFrom) this.missFrom = this.loadedAt || 1;
    else if (this.inside && this.missFrom !== this.loadedAt) this.leave(null, "it left the map");
    if (this.isle && !m.islands.some((x) => x.name === this.isle)) this.isle = null;
    if (this.menu && (this.menu.ent ? !m.byId[this.menu.ent] : !this.menu.sea && !m.provOf[this.menu.id]))
      this.closeMenu(null);
    if (!this.placedOnce) {
      // open close, framing the hottest cluster (else the capital)
      this.placedOnce = true;
      const p = M.hottest(m);
      this.prov = p.id;
      this.frameProv(p, null);
    } else {
      this.k = this.clampK(this.k);
      this.clampCam();
      this.setBand();
    }
  },
};
