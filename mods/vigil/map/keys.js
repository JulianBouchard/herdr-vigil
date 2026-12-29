// Keys and commands.
import { hc, keys, run } from "herdr";
import { turnPage } from "../draw/help.js";
import * as Replies from "../model/replies.js";

const ARROW = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], h: [-1, 0], l: [1, 0], k: [0, -1], j: [0, 1] };
// The province / session modifiers follow Herdr's own space.select / tab.select bindings.
export function modifiers() {
  const SIGN = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" },
    ORDER = Object.keys(SIGN);
  const name = (k) =>
    k
      .split("-")
      .slice(0, -1)
      .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      .map((x) => SIGN[x] || x)
      .join("");
  try {
    const ks = keys();
    const big = ks.find((b) => b.section === "layout:vigil" && /^vigil\.big1$/.test(b.action));
    const small = ks.find((b) => b.section === "layout:vigil" && /^vigil\.small1$/.test(b.action));
    const isle = ks.find((b) => b.section === "layout:vigil" && /^vigil\.isle1$/.test(b.action));
    const lead = ks.find((b) => b.section === "layout:vigil" && b.action === "vigil.lead");
    // keys of your own for one kind of session: "vigil.new_codex"
    const kinds = ks.flatMap((b) => {
      const k = b.section === "layout:vigil" && /^vigil\.new_([a-z]+)$/.exec(b.action);
      return k && k[1] !== "shell" ? [{ keys: name(b.keys) + b.keys.split("-").pop().toUpperCase(), kind: k[1] }] : [];
    });
    return {
      kinds,
      big: big ? name(big.keys) : "⌃",
      small: small ? name(small.keys) : "⌘",
      isle: isle ? name(isle.keys) : "⌥",
      lead: lead ? name(lead.keys) + lead.keys.split("-").pop().toUpperCase() : "⌘L",
    };
  } catch {
    return { kinds: [], big: "⌃", small: "⌘", isle: "⌥", lead: "⌘L" };
  }
}

// Methods of the map (../main.js).
export const keyboard = {
  command(c, cx) {
    if (/^(?:vigil\.)?shell$/.test(c)) return this.toggleShell(cx);
    const own = /^(?:vigil\.)?(leave|esc|lead|close)$/.exec(c),
      sp = own && this.shellPane();
    if (this.limits && own && own[1] === "leave") return this.closeLimits(cx); // the accounts dropdown first
    if (sp) return this.inShell(own[1], sp, cx);
    if (own && own[1] === "close") return this.closeSession(cx);
    if (/^(?:vigil\.)?goto$/.test(c)) return this.pollGoto(cx);
    const m = /^(?:vigil\.)?([a-z_]+?)[:]?(\d)?$/.exec(c) || [];
    const name = m[1] || c,
      n = m[2] ? +m[2] : 0,
      e = this.model?.byId[this.sel];
    if (!this.model) return;
    switch (name) {
      case "leave": // Esc: always back to the map; on the map it puts the card (or the legend) away
        if (this.lead) return this.endLead(cx);
        if (this.menu) return this.closeMenu(cx);
        if (this.inside) return this.leave(cx, "esc");
        if (this.sweep) return this.closeSweep(cx);
        if (this.showHelp) {
          this.showHelp = false;
          return;
        }
        if (this.more) {
          this.more = false;
          return;
        }
        if (this.flag) {
          this.flag = null;
          return;
        }
        if (this.monster) {
          this.monster = null;
          return;
        }
        if (this.horde) return this.closeHorde(cx);
        if (this.sel) {
          this.sel = null;
          return;
        }
        if (this.isle) return this.visitIsle(null, cx);
        return;
      case "out":
        return this.inside ? this.leave(cx, "⌘.") : undefined;
      case "accounts":
        return this.toggleLimits(cx);
      case "back":
        return this.goBack(cx);
      case "lead":
        return this.tabPanes().length > 1 ? this.goPane("right") : this.startLead(cx); // ⌘L: right in a split
      case "split_right":
        return this.split("right", cx);
      case "split_down":
        return this.split("down", cx);
      case "go_left":
      case "go_right":
      case "go_up":
      case "go_down":
        return this.goPane(name.slice(3));
      case "swap_left":
      case "swap_right":
      case "swap_up":
      case "swap_down":
        return this.goPane(name.slice(5), true);
      case "rail":
        return this.toggleRail(cx);
      case "side":
        return this.inside ? this.toggleSide(cx) : undefined;
      case "esc": {
        // Shift+Esc with the map's keyboard: Esc to the session through hc
        const x = this.inside && this.model.byId[this.inside];
        if (!x?.sendable || !x.address) return;
        const what =
          x.live === "working" || x.state === "working"
            ? `interrupted ${x.nick}`
            : x.blocked
              ? `cancelled ${x.nick}'s prompt`
              : `Esc sent to ${x.nick}`;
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
        if (this.inside) {
          const it = this.railItems()[n - 1];
          return it ? this.enter(it, cx) : undefined;
        }
        return this.gotoNum(n, cx);
      case "isle":
        return this.visitIsle(n, cx);
      case "next":
        return this.cycle(1, cx);
      case "prev":
        return this.cycle(-1, cx);
      case "zoom_in":
        return this.inside ? run("app.zoom_in", {}) : this.zoomStep(1, cx);
      case "zoom_out":
        return this.inside ? run("app.zoom_out", {}) : this.zoomStep(-1, cx);
      case "world":
        return this.inside ? run("app.zoom_reset", {}) : this.fitToggle(cx);
      case "enter":
        return this.enter(e, cx);
      case "sweep":
        return this.toggleSweep(cx); // the bar's chip
      case "new":
        return this.newSession(cx); // ⌘T: a new session, here
      case "new_shell":
        return this.newSession(cx, "shell"); // ⌥⌘T: a plain shell
      default:
        return name.startsWith("new_") ? this.newSession(cx, name.slice(4)) : undefined; // a key of your own: new_codex
    }
  },

  // Inside, the terminal has the keyboard, so a quick reply takes a lead key first (⌘L, then the
  // letter): the lead takes the keyboard for one key (or 3 s), then gives it back to the terminal.
  startLead(cx) {
    const x = this.inside && this.model?.byId[this.inside];
    if (x?.kind !== "claude") return;
    const lead = (this.lead = { id: x.id });
    this.focusId = (this.focusId || 0) + 1; // stop a focusTerm retry from taking the keyboard back
    try {
      this.h.focus();
    } catch {}
    this.rev++;
    cx.timer.after(3000, (cx) => {
      if (this.lead === lead) {
        this.endLead(cx);
        this.redraw(cx);
      }
    });
  },

  endLead(cx) {
    this.lead = null;
    this.rev++;
    this.focusTerm(cx);
  },

  leadKey(ev, cx) {
    const x = this.model.byId[this.lead.id],
      ch = ev.key_char || "";
    if (!ch) return; // a bare modifier
    this.endLead(cx);
    const a = Replies.replies(this.alone).find((y) => y.k === ch);
    if (ch === ";") {
      this.more = !this.more;
      this.rev++;
    } else if (!a) this.say(`No quick reply on “${ch}”.`, "bad", cx);
    else if (x) this.act(x, a.id, cx);
    this.redraw(cx);
  },

  onKey(ev, cx) {
    if (!this.model) return;
    const k = ev.keystroke,
      mods = ev.modifiers || {},
      e = this.model.byId[this.sel];
    if (mods.platform || mods.control || mods.alt) return;
    // Shift+Esc is not bound in Vigil's keys: inside a session Herdr passes it straight to Claude. It lands
    // here only when the map has the keyboard: on the map it puts things away like Esc; inside, the keyboard
    // goes back to the session and the Esc goes through hc (which waits while the mouse moves over it).
    if (ev.key === "escape" && mods.shift) {
      if (!this.inside || this.lead || this.menu) return this.command("leave", cx);
      this.focusTerm(cx);
      return this.command("esc", cx);
    }
    if (this.menu?.text) return; // typed into the menu's text field
    if (ev.key === "escape" && this.menu) return this.closeMenu(cx);
    if (this.inside && this.lead) return this.leadKey(ev, cx);
    if (this.inside) return this.focusTerm(cx); // bare keys belong to the session
    if (this.showHelp && (k === "left" || k === "right"))
      return this.showPage(turnPage(this.helpPage, k === "left" ? -1 : 1, this.alone), cx);
    if (this.showHelp) return this.toggleHelp(cx); // any other key only puts it away: a letter would be typed into an agent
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
    if (ch === "M") return this.toggleMute(this.model.provOf[this.prov] || e?.prov, cx);
    if (!e) return;
    if (ch === ";") {
      this.more = !this.more;
      return this.redraw(cx);
    }
    if (ch === ".") return this.markSeen(e, cx);
    if (ch === "p") return this.park(e, cx);
    if (ch === "z") return this.sleepToggle(e, cx);
    const a = Replies.replies(this.alone).find((x) => x.k === ch);
    if (a) return this.act(e, a.id, cx);
  },

  toggleHelp(cx) {
    this.showHelp = !this.showHelp;
    this.helpPage = "keys";
    this.sweep = null;
    this.redraw(cx);
    cx.spawn((cx) => this.muster(cx));
  },

  showPage(id, cx) {
    this.helpPage = id;
    this.redraw(cx);
  },
};
