// What changes between two snapshots: Herdr's live status, a terminal that ended, what is written back.
import { agents, focused, terminals } from "herdr";
import { MAP } from "./parts.js";
import * as Words from "../model/words.js";

// Methods of the map (../main.js).
export const live = {
  // Herdr status changed (an agent started, stopped, asks): redraw from it now, and ask atlas again.
  readLive() {
    let live = "",
      ended = "",
      terms = "",
      all = [];
    try {
      live = agents()
        .map((a) => a.address + ":" + a.status)
        .join(",");
    } catch {}
    try {
      all = terminals();
      terms = all.map((t) => t.address).join(",");
    } catch {} // a terminal opened or closed: a character comes or goes
    const e = this.inside && this.model?.byId[this.inside];
    if (e?.address) {
      const t = all.find((x) => x.address === e.address);
      ended = t ? String(t.state || "") : "gone";
    }
    let at = "";
    if (this.inside && this.tab) {
      try {
        const f = focused();
        at = f ? `${f.tab}/${f.pane}` : "";
      } catch {}
    }
    const sig = `${live}|${terms}|${ended}|${at}`;
    if (sig === this.extSig) return;
    this.extSig = sig;
    this.liveNow = `${live}|${terms}`;
    if (this.live) this.live.fire();
  },

  // The map's state changed: draw it, and wake the other copies' checks (they follow the map's draws).
  redraw(cx) {
    cx.notify();
    if (MAP?.wake) MAP.wake.fire();
  },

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
  },

  // The terminal of the session you are in ended: out. Herdr's terminals, not its agents: a Claude whose
  // status Herdr does not read (its program shows as zsh) is never among the agents. Two checks in a row
  // (3 s), so one odd reading never throws you out. With a pane left in its split you stay: the character is
  // that pane's at the next snapshot.
  endedInside(cx) {
    const e = this.inside && this.model?.byId[this.inside];
    let all = null;
    try {
      all = terminals();
    } catch {}
    if (!e?.address || !Array.isArray(all)) {
      this.gone = 0;
      return;
    }
    const t = all.find((x) => x.address === e.address),
      gone = (!t || (!!t.state && t.state !== "live")) && !this.tabPanes().some((x) => x.terminal !== e.address);
    this.gone = gone ? (this.gone || 0) + 1 : 0;
    if (this.gone === 1) cx.timer.after(1500, (cx) => this.endedInside(cx));
    if (this.gone >= 2) {
      this.gone = 0;
      this.leave(cx, "its terminal ended");
      this.redraw(cx);
    }
  },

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
      else {
        this.say("Could not save positions: " + (r.stderr || "").trim().split("\n").pop(), "bad", cx);
        this.redraw(cx);
      }
    });
  },

  // Regions never move by themselves: one the map laid out (the first time, or a new one) is pinned at
  // once where it is drawn, in one `atlas region move --batch` (the Landing and the Fallows too).
  pin(cx) {
    const m = this.model;
    for (const id of this.placing) if (m.provOf[id]?.at) this.placing.delete(id); // a new region, pinned where you asked
    const items = m.pins.filter((x) => !this.pinTried.has(`${x.id}@${x.q},${x.r}`) && !this.placing.has(x.id));
    if (!items.length || this.pinning) return;
    this.pinning = true;
    cx.spawn(async (cx) => {
      const r = await this.write(["region", "move", "--batch"], JSON.stringify(items));
      this.pinning = false;
      items.forEach((x) => this.pinTried.add(`${x.id}@${x.q},${x.r}`)); // tried once: a failure is said, not retried
      if (r.code !== 0) {
        this.say("Could not pin regions: " + (r.stderr || "").trim().split("\n").pop(), "bad", cx);
        this.redraw(cx);
      } else this.refresh(cx);
    });
  },

  // More parked than the Fallows holds: it grows one size (atlas region size, so it is saved and shared), once per size.
  growFallows(cx) {
    const R = this.model.grow;
    if (!R || this.grew === R) return;
    this.grew = R;
    this.run(["region", "size", "fallows", String(R)], cx, { quiet: true });
  },

  // Two regions sharing hexes (only a hand-edited arrangement can): both are drawn; said once.
  warnOverlap(cx) {
    const o = this.model.overlaps,
      sig = o.map(([a, b]) => a.id + "/" + b.id).join(",");
    if (sig === this.overlapSaid) return;
    this.overlapSaid = sig;
    if (o.length)
      this.say(
        `${o[0][0].name} and ${o[0][1].name} overlap: drag one apart.` +
          (o.length > 1 ? ` (${o.length - 1} more)` : ""),
        "bad",
        cx,
      );
  },

  // Every region is at its largest and there are still more terminals than hexes: said when the number changes.
  warnFull(cx) {
    const n = this.model.homeless;
    if (n === this.fullSaid) return;
    this.fullSaid = n;
    if (n) this.say(`The map is full: ${n} of your terminals ${n > 1 ? "are" : "is"} not on it.`, "bad", cx);
  },

  staleWords() {
    if (!this.loadedAt) return "";
    const s = Math.round((Date.now() - this.loadedAt) / 1000);
    return this.loading ? "reading…" : s < 20 ? "" : `${Words.ago(s)} old`;
  },

  say(text, tone, cx) {
    const f = (this.flash = { text, tone: tone || "ok" });
    this.rev = (this.rev || 0) + 1;
    if (cx)
      cx.timer.after(4500, (cx) => {
        if (this.flash === f) {
          this.flash = null;
          this.redraw(cx);
        }
      });
  },

  later(f) {
    this.asked.push(f);
    this.wake.fire();
  }, // from another view: done here, with the map's own cx
};
