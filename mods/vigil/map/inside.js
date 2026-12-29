// Going into a session and out again: the layout's blocks, the keyboard, splits.
import { appHome, focused, layout, panes, readTextFile, run, setShared, shared, spaces } from "herdr";
import { LAY } from "../draw/ui.js";
import { findNode, NODE } from "./parts.js";

// Methods of the map (../main.js).
export const inside = {
  // In: the map's block narrows to the rail, the middle (head, terminal or reader, foot) and the stats show.
  layoutIn(e) {
    const r = (name, args) => {
        try {
          run(name, args);
        } catch {}
      },
      view = this.viewOf(e);
    if (view === NODE.panes) this.showTab(this.tab);
    if (view === NODE.term) this.showTerm(e.address); // first: layout.set replaces the whole tree, sizes and hidden flags too
    r("layout.resize", { id: NODE.map, px: this.railW() + 2 * LAY.m });
    r("layout.select", { stack: NODE.view, child: view });
    this.sizeSide();
    r("layout.show", { id: NODE.mid });
    r("layout.show", { id: NODE.side });
  },

  // The session view is the session's own herdr tab ({tab: "active"}), so its panes split and take the pane
  // keys. A terminal block instead for a terminal in no tab, and while the shell's window (⌃`) shows its own tab.
  viewOf(e) {
    return !(e.herdr && e.address) ? NODE.read : this.tab && !this.shellOpen() ? NODE.panes : NODE.term;
  },

  showTab(tab) {
    try {
      const f = focused();
      if (f && f.tab === tab) return;
      const sp = (spaces() || []).find((s) => s.tabs.some((t) => t.id === tab));
      if (sp) run("space.select", { id: sp.id });
      run("tab.select", { id: tab });
    } catch {}
  },

  tabPanes() {
    try {
      return this.tab ? (panes() || []).filter((x) => x.tab === this.tab) : [];
    } catch {
      return [];
    }
  },

  paneOf(e) {
    try {
      return (e.herdr && e.address && (panes() || []).find((x) => x.terminal === e.address)) || null;
    } catch {
      return null;
    }
  },

  // The pane of the session view you type in, or typed in last.
  herePane() {
    const ps = this.tabPanes();
    let f = null;
    try {
      f = focused();
    } catch {}
    return ps.find((x) => f && x.pane === f.pane) || ps.find((x) => x.pane === this.pane) || ps[0] || null;
  },

  // You moved to another pane of the split: a character of its own there is the one you are in now; a plain shell
  // belongs to the one you came from. Another tab shown from outside: your own again.
  followPane(cx) {
    if (!this.inside || !this.tab || this.shellBusy || this.shellOpen()) return;
    let f = null;
    try {
      f = focused();
    } catch {}
    if (!f || (this.wantPane && f.pane !== this.wantPane)) return;
    this.wantPane = null;
    if (f.tab !== this.tab) {
      if (this.tabPanes().length) {
        this.showTab(this.tab);
        this.focusTerm(cx);
      }
      return;
    }
    if (f.pane) this.pane = f.pane;
    const e = f.terminal && this.mine(f.terminal);
    if (e && e.id !== this.inside) this.enter(e, cx);
  },

  split(direction, cx) {
    if (this.shellPane()) {
      try {
        run("pane.split", { direction });
      } catch {}
      return;
    }
    if (!this.inside) return this.say("Go into a session first (Enter): that splits there.", "bad", cx);
    const p = !this.shellOpen() && this.herePane();
    if (!p) return this.say("This one has no terminal in Herdr to split.", "bad", cx);
    try {
      run("pane.split", { pane: p.pane, direction });
    } catch (err) {
      this.say(`pane.split: ${err}`, "bad", cx);
    }
  },

  // Only where there is a split: on the map the shown tab is hidden, and moving there would type into it unseen.
  goPane(direction, swap) {
    if (this.shellPane() || (this.inside && this.tabPanes().length > 1)) {
      try {
        run(swap ? "pane.swap" : "pane.go", { direction });
      } catch {}
    }
  },

  // The session view as a terminal block: point it at this terminal (layout.set on Vigil's own layout, which
  // keeps every other block as it is). Never an {agent: "focused"} block: that shows only terminals whose
  // program reports a status to Herdr, so for a Claude Herdr reads as zsh it kept showing the last agent,
  // another session. The tree is Herdr's (layout()), else the layout file read at start.
  showTerm(address) {
    let tree = null;
    try {
      const l = layout();
      if (l && findNode(l, NODE.term)) tree = l;
    } catch {}
    tree = JSON.parse(JSON.stringify(tree || this.layoutTree || null));
    const node = tree && findNode(tree, NODE.term);
    if (!node) {
      try {
        run("agent.focus", { terminal: address });
      } catch {}
      return;
    } // no tree yet: the old way
    if (node.content && node.content.terminal === address) return;
    node.content = { terminal: address };
    try {
      run("layout.set", { layout: tree });
      this.layoutTree = tree;
    } catch (err) {
      console.log("vigil: layout.set failed: " + String(err?.message || err));
      try {
        run("agent.focus", { terminal: address });
      } catch {}
    }
  },

  readLayout(cx) {
    cx.spawn(async () => {
      try {
        const t = JSON.parse(await readTextFile(appHome() + "/layouts/vigil.json"));
        if (findNode(t, NODE.term)) this.layoutTree = t;
      } catch {}
    });
  },

  layoutOut() {
    const r = (name, args) => {
      try {
        run(name, args);
      } catch {}
    };
    r("layout.hide", { id: NODE.mid });
    r("layout.hide", { id: NODE.side });
    r("layout.resize", { id: NODE.map, weight: 1 });
  },

  // Give the session's terminal block the keyboard, and make sure it took: pane.focus {terminal} prefers a
  // visible layout terminal block showing that address. The block shows only once the layout has applied
  // the change, so try again on the next frames until focused() names that terminal. (Herdr 0.1.16 may name
  // its tab pane there too; the keyboard reaches the same terminal either way.) Nothing else takes the
  // keyboard while inside: the map's own handle is only focused by a press on the map, and a release there
  // calls this again.
  focusTerm(cx, tries = 10) {
    const e = this.inside && this.model?.byId[this.inside];
    if (!e?.herdr || !e.address || !cx) return;
    const id = (this.focusId = (this.focusId || 0) + 1);
    const view = this.viewOf(e),
      ps = this.tabPanes(),
      p = view === NODE.panes ? ps.find((x) => x.pane === this.pane) || ps[0] : null;
    const to = p ? { pane: p.pane } : { terminal: e.address };
    this.wantPane = p ? p.pane : null;
    const has = () => {
      try {
        const f = focused();
        return !!f && (p ? f.pane === p.pane && !this.h.is_focused() : f.terminal === e.address);
      } catch {
        return false;
      }
    };
    const go = (cx, n) => {
      if (this.focusId !== id || this.inside !== e.id) return;
      if (has()) {
        this.wantPane = null;
        return;
      }
      try {
        run("pane.focus", to);
      } catch {}
      if (n > 0) cx.timer.after(n > 6 ? 40 : 120, (cx) => go(cx, n - 1));
      else
        cx.timer.after(150, (cx) => {
          if (this.focusId === id && this.inside === e.id && !has()) {
            this.wantPane = null;
            this.say(`${e.nick}'s terminal did not take the keyboard: click it.`, "bad", cx);
            this.redraw(cx);
          }
        });
    };
    go(cx, tries);
  },

  // Out of a session the map takes the keyboard back, so Enter goes straight in again. Hiding the session's
  // block lands a frame later, and Herdr then gives the keyboard to a pane of its own: so take it again on the
  // next frames whenever the map has lost it (about half a second, until you do something else).
  focusMap(cx, tries = 8) {
    try {
      this.h.focus();
    } catch {}
    if (!cx?.timer) return;
    const id = this.focusId;
    const go = (cx, n) => {
      if (this.focusId !== id || this.inside) return;
      let has = true;
      try {
        has = this.h.is_focused();
      } catch {}
      if (!has) {
        try {
          this.h.focus();
        } catch {}
      }
      if (n > 0) cx.timer.after(n > 4 ? 40 : 100, (cx) => go(cx, n - 1));
    };
    cx.timer.after(16, (cx) => go(cx, tries));
  },

  enter(e, cx) {
    e = e || this.model?.byId[this.sel];
    if (!e) return this.cycle(1, cx);
    if (this.theirs(e, cx)) return;
    if (!e.cell) return this.say(`${e.nick} has no hex: the map is full. Close or park a few.`, "bad", cx);
    this.revealAfter = null;
    if (this.inside && this.inside !== e.id) this.prevIn = this.inside;
    this.inside = e.id;
    this.sel = e.id;
    this.prov = e.prov.id;
    this.more = false;
    this.showHelp = false;
    this.flag = null;
    this.monster = null;
    const at = this.paneOf(e);
    this.tab = at?.tab;
    this.pane = at?.pane;
    if (at && this.shellOpen())
      this.setShellState({
        back: { space: (spaces() || []).find((s) => s.tabs.some((t) => t.id === at.tab))?.id || null, tab: at.tab },
      });
    this.layoutIn(e);
    this.rev++;
    setShared("vigil.inside", e.id); // the blocks around the terminal draw at once
    this.focusTerm(cx);
    const again = !!this.tails[e.id];
    if (e.outside && cx && !again) this.loadTail(e, cx);
    if ((e.state === "needs" || e.state === "merge") && !e.seen && cx) this.run(["seen", e.id], cx, { quiet: true }); // looking is `atlas seen`
    if (cx) this.redraw(cx);
  },

  // A session outside Herdr has no terminal here: read its recent conversation from the transcript instead.
  loadTail(e, cx) {
    this.tails[e.id] = this.tails[e.id] || { loading: true, items: [] };
    cx.spawn(async (cx) => {
      let r;
      try {
        r = await this.atlas(["tail", e.s.session || e.id, "--turns", "16"]);
      } catch (err) {
        r = { code: 1, stderr: String(err) };
      }
      let items = [];
      try {
        if (r.code === 0) items = JSON.parse(r.stdout);
      } catch {}
      this.tails[e.id] = { loading: false, items, failed: r.code !== 0 };
      this.rev++;
      this.redraw(cx);
    });
  },

  // Why each of the last 20 exits from a session happened (shared.json, "vigil.leaves"): an exit you did not
  // ask for can then be traced.
  logLeave(why) {
    const at = new Date().toISOString(),
      log = Array.isArray(shared("vigil.leaves")) ? shared("vigil.leaves") : [];
    try {
      setShared("vigil.leaves", [...log, { at, session: this.inside, why }].slice(-20));
    } catch {}
  },

  leave(cx, why = "asked") {
    const was = this.inside;
    if (was) this.logLeave(why);
    if (was) {
      this.layoutOut();
      setShared("vigil.inside", null);
      this.prevIn = was;
    }
    this.inside = null;
    this.tab = null;
    this.pane = null;
    this.wantPane = null;
    this.more = false;
    this.lead = null;
    this.focusId = (this.focusId || 0) + 1;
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
  },

  sized(sz, cx) {
    this.size = sz;
    if (this.revealAfter && !this.inside && !this.narrow()) {
      const e = this.model?.byId[this.revealAfter];
      this.revealAfter = null;
      if (e) this.reveal(e, false, false, cx, true);
    }
    this.redraw(cx);
  },

  narrow() {
    return this.size.width < this.railW() + 2 * LAY.m + 200;
  }, // the map's block is still the rail
};
