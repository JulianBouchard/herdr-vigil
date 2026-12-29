// Acting: a new session, a reply, the quick actions, the sweep.
import { exec } from "herdr";
import { ARM_MS } from "../draw/sweep.js";
import { LOST_MS, movable } from "./parts.js";
import * as M from "../model/model.js";
import * as Replies from "../model/replies.js";
import * as Starting from "../model/starting.js";
import * as Words from "../model/words.js";

const NEW_TRIES = [700, 1000, 1300, 1500, 1500]; // ⌘T: refresh until the new session shows, ~6 s in all

// Methods of the map (../main.js).
export const acting = {
  // Every atlas write goes through one queue: map.json is read, changed and saved without a lock.
  // A write whose exec never settles would hold every later one (⌘T included) for good: once it is LOST_MS
  // past its timeout, the queue goes on without it.
  write(args, stdin, timeout = 60000) {
    const busy = this.writeBusy,
      lost = busy && Date.now() - busy.since > busy.timeout + LOST_MS;
    const next = (lost ? Promise.resolve() : this.writes || Promise.resolve())
      .then(() => {
        const w = (this.writeBusy = { since: Date.now(), timeout });
        return this.atlas(args, stdin, timeout).finally(() => {
          if (this.writeBusy === w) this.writeBusy = null;
        });
      })
      .catch((e) => ({ code: 1, stderr: String(e?.message || e), stdout: "" }));
    this.writes = next;
    return next;
  },

  run(args, cx, o = {}) {
    cx.spawn(async (cx) => {
      const r = await this.write(args, o.stdin);
      if (r.code !== 0)
        this.say(
          (r.stderr || r.stdout || "atlas failed")
            .trim()
            .split("\n")
            .pop()
            .replace(/^atlas: /, ""),
          "bad",
          cx,
        );
      else if (!o.quiet) this.say(o.ok || r.stdout.trim(), "ok", cx);
      if (r.code !== 0 && o.failed) o.failed();
      this.redraw(cx);
      this.refresh(cx, o.then);
    });
  },

  // Several writes in order, one refresh after; the first failure stops the rest and is said.
  // An item is the args, or {args, stdin}.
  runAll(list, cx, ok) {
    cx.spawn(async (cx) => {
      for (const it of list) {
        const r = it.args ? await this.write(it.args, it.stdin) : await this.write(it);
        if (r.code !== 0) {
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
          return this.refresh(cx);
        }
      }
      if (ok) this.say(ok, "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
  },

  // ⌘T: a new session (`atlas new`), in the selected session's region and repo, else the focused province,
  // else the Landing (and your home folder). Claude Code writes nothing until the first message, but atlas
  // registers it and the map shows it once its hook runs: going in as soon as a refresh has it, so you can
  // type its first message. Refreshed a few times over ~6 s; if it never shows, said.
  newSession(cx, kind) {
    // kind: none (the usual agent), "shell", or an agent's name
    const m = this.model,
      e = m?.byId[this.inside || this.sel];
    const own = e && !e.remote ? e : null;
    // On the map with the pointer on a free hex of your own land (not the Fallows): exactly there. Its folder:
    // the selected session's when that one is in the same region, else atlas new's default.
    const pt = !this.inside && this.pointAt,
      c = pt && !this.overIsland(pt.x, pt.y) ? this.cellAt(pt.x, pt.y) : null;
    const at = c && !c.ent && c.prov && Starting.newRegion(m, null, c.prov.id) === c.prov.id ? c : null;
    const region = at ? at.prov.id : Starting.newRegion(m, own, this.prov);
    const folder = !at || (own && Starting.newRegion(m, own, null) === region) ? Starting.newFolder(own) : null;
    const args = [
      "new",
      "--region",
      region,
      ...(at ? ["--x", String(at.lq), "--y", String(at.lr)] : []),
      "--no-focus",
      ...(folder ? ["--folder", folder] : []),
      ...(kind ? ["--" + kind] : []),
    ];
    this.say(
      `starting a new ${kind === "shell" ? "shell" : kind ? `${kind} session` : "session"} in ${m.provOf[region] ? m.provOf[region].name : region}…`,
      "ok",
      cx,
    );
    cx.spawn(async (cx) => {
      const r = await this.write(args);
      let sid = null;
      try {
        const out = r.code === 0 ? JSON.parse(r.stdout) : {};
        sid = out.id || out.session;
      } catch {}
      if (!sid) {
        this.say(
          (r.stderr || r.stdout || "atlas new failed")
            .trim()
            .split("\n")
            .pop()
            .replace(/^atlas new: /, ""),
          "bad",
          cx,
        );
        this.redraw(cx);
        return;
      }
      const want = (this.awaitNew = { id: sid });
      const step = (cx, i) => {
        if (this.awaitNew !== want) return; // arrived (and went in), or a newer ⌘T
        if (i >= NEW_TRIES.length) {
          this.awaitNew = null;
          this.say(
            "The new session did not show on the map yet: its tab is open in herdr, it shows once it starts.",
            "bad",
            cx,
          );
          this.redraw(cx);
          return;
        }
        this.refresh(cx);
        cx.timer.after(NEW_TRIES[i], (cx) => step(cx, i + 1));
      };
      step(cx, 0);
    });
  },

  // after every refresh: the session ⌘T started, on the map now, is gone into
  arrived(cx) {
    const want = this.awaitNew,
      e = want && this.model?.who(want.id);
    if (!e) return;
    this.awaitNew = null;
    this.enter(e, cx);
  },

  // Not in the write queue (a send changes no map state): it never waits behind other writes, nor they
  // behind it. One at a time per session: a click while one is on its way is dropped, not queued.
  send(e, text, cx) {
    if (!e.sendable) return this.say(`${e.nick} runs outside Herdr: read-only. Nothing was typed.`, "bad", cx);
    this.sending = this.sending || new Set();
    if (this.sending.has(e.id)) return this.say(`still sending to ${e.nick}`, "ok", cx);
    this.sending.add(e.id);
    cx.spawn(async (cx) => {
      let r;
      try {
        r = await this.atlas(["send", "--busy", e.s.session || e.id, text]);
      } catch (err) {
        r = { code: 1, stderr: String(err?.message || err), stdout: "" };
      }
      this.sending.delete(e.id);
      if (r.code !== 0)
        this.say(
          (r.stderr || r.stdout || "atlas failed")
            .trim()
            .split("\n")
            .pop()
            .replace(/^atlas: /, ""),
          "bad",
          cx,
        );
      else this.say(`sent “${Words.clip(text, 40)}” to ${e.nick}`, "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
    if (this.inside === e.id)
      cx.timer.after(120, (cx) => {
        if (this.inside === e.id) this.focusTerm(cx);
      });
  },

  act(e, id, cx) {
    const a = Replies.ACT[id];
    if (!a || !e || this.theirs(e, cx)) return;
    if (a.open) {
      const p = Words.prOf(e);
      if (!p) return this.say("No open PR on this session.", "bad", cx);
      return this.openUrl(p.url, cx);
    }
    if (e.kind !== "claude")
      return this.say(
        `${e.nick} is ${e.shell ? "a shell" : e.kind}: go in and type, quick replies reach Claude only.`,
        "bad",
        cx,
      );
    // "we're done here" ends the session: a second press within 4 s confirms it
    if (id === "done") {
      const now = Date.now();
      if (!this.doneArm || this.doneArm.id !== e.id || now - this.doneArm.at > 4000) {
        this.doneArm = { id: e.id, at: now };
        return this.say(
          `Press ${a.k} again: ${e.nick} wraps up, checks nothing is lost, then closes itself.`,
          "ok",
          cx,
        );
      }
      this.doneArm = null;
    }
    this.send(e, a.send, cx);
  },

  // Web pages only: `open` would start a program or a file just as well.
  openUrl(url, cx) {
    if (!/^https?:\/\//i.test(url || "")) return;
    cx.spawn(async () => {
      try {
        await exec("open", [url]);
      } catch {}
    });
  },

  // z: asleep where it is (dormant, out of the queue, no light) until its next news; z again wakes it.
  sleepToggle(e, cx) {
    if (this.theirs(e, cx)) return;
    if (e.slept) return this.run(["wake", e.id], cx, { ok: `${e.nick} is awake.` });
    if (!M.canSleep(e))
      return this.say(
        `${e.nick} ${e.state === "working" ? "is working" : "has no news"}: nothing to sleep through.`,
        "bad",
        cx,
      );
    this.run(["sleep", e.id], cx, { ok: `${e.nick} sleeps until its next news.` });
  },

  markSeen(e, cx) {
    if (this.theirs(e, cx)) return;
    if (e.state !== "needs" && e.state !== "merge") return;
    this.run(["seen", e.id], cx, { ok: `${e.nick}: seen. It stands idle until its next news.` });
  },

  // The panel lists the safe worktrees and the stale ones; Clean and Clean all safe arm on the first press
  // and run `atlas worktree clean` on the second (within ARM_MS), which re-checks each one live, removes only
  // safe ones and never forces. Its result line shows, then the map reads atlas again.
  toggleSweep(cx) {
    if (this.sweep) return this.closeSweep(cx);
    if (this.inside) this.leave(cx, "the sweep");
    this.closeMenu(null);
    this.showHelp = false;
    this.sweep = { arm: null, busy: null, result: null };
    if (cx) this.redraw(cx);
  },

  closeSweep(cx) {
    this.sweep = null;
    if (cx) this.redraw(cx);
  },

  sweepClean(paths, key, cx) {
    const S = this.sweep;
    if (!S || S.busy) return;
    if (!S.arm || S.arm.key !== key || Date.now() - S.arm.at > ARM_MS) {
      const arm = (S.arm = { key, at: Date.now() });
      cx.timer.after(ARM_MS + 50, (cx) => {
        if (this.sweep && this.sweep.arm === arm) {
          this.sweep.arm = null;
          this.redraw(cx);
        }
      });
      return this.redraw(cx);
    }
    S.arm = null;
    S.result = null;
    S.busy = paths ? "cleaning…" : "cleaning every safe worktree, one by one…";
    this.redraw(cx);
    cx.spawn(async (cx) => {
      const r = await this.write(["worktree", "clean", ...(paths || ["--all-safe"])], null, 600000);
      const lines = (r.stdout || "")
        .split("\n")
        .map((x) => x.trim().replace(/\s{2,}/g, " "))
        .filter(Boolean);
      const err = (r.stderr || "")
        .trim()
        .split("\n")
        .pop()
        .replace(/^atlas: /, "");
      let text;
      if (paths || lines.length <= 1) text = lines.pop() || err || (r.code === 0 ? "done" : "atlas failed");
      else {
        const n = (w) => lines.filter((x) => x.startsWith(w + " ")).length,
          first = lines.find((x) => !x.startsWith("removed "));
        text =
          `removed ${n("removed")}` +
          (n("refused") ? `, refused ${n("refused")}` : "") +
          (n("failed") ? `, failed ${n("failed")}` : "") +
          (first ? ` · ${first}` : "");
      }
      if (this.sweep === S) {
        S.busy = null;
        S.result = { text, tone: r.code === 0 ? "ok" : "bad" };
      }
      this.redraw(cx);
      this.refresh(cx);
    });
  },

  // A muted region's sessions stay on the map, quiet, out of the queue (`atlas region mute`).
  toggleMute(p, cx) {
    if (!movable(p)) return this.say(`${p ? p.name : "That"} cannot be muted: only regions can.`, "bad", cx);
    this.run(["region", p.muted ? "unmute" : "mute", p.id], cx, {
      ok: p.muted ? `${p.name} unmuted: its sessions call you again.` : `${p.name} muted: its sessions won't call you.`,
    });
  },
};
