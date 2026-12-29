// The shell window (⌃`).
import { closeOverlay, focused, hc, home, openOverlay, panes, run, setShared, shared, spaces } from "herdr";
import { NODE, SHELL } from "./parts.js";
import * as Words from "../model/words.js";

// Methods of the map (../main.js).
export const shell = {
  // A window over the map (or a session) showing a real herdr tab: the tab of a space named "Shell", its
  // shells native panes, so your own pane keys split, move, zoom and close them. Opening shows that tab
  // (space.select, tab.select), opens the window on it ({tab: "active"}) and focuses the pane that had
  // the keyboard last; hiding closes the window, shows the tab from before again and gives the keyboard
  // back to the map or the session. A model pane can take the keyboard from code; a terminal in a window
  // or a layout terminal block can't, or can't take pane keys.
  shellState() {
    return shared(SHELL.key) || {};
  },

  setShellState(patch) {
    setShared(SHELL.key, { ...this.shellState(), ...patch });
  },

  shellOpen() {
    return !!this.shellState().overlay;
  },

  // The Shell space and its tab: the remembered ones, else a space named "Shell" (its shown tab).
  shellPlace() {
    const st = this.shellState(),
      S = spaces() || [];
    const sp = S.find((x) => x.id === st.space) || S.find((x) => x.named && x.name === SHELL.name);
    if (!sp) return null;
    const tab = sp.tabs.find((t) => t.id === st.tab) || sp.tabs.find((t) => t.active) || sp.tabs[0];
    return { space: sp.id, tab: tab ? tab.id : null, folder: sp.folder };
  },

  // Made once (a space with one shell in your home folder, not shown); again when you closed it all.
  async shellEnsure(cx) {
    let p = this.shellPlace();
    if (p?.tab) return p;
    if (p) run("tab.new", { space: p.space, folder: home(), focus: false });
    else run("space.new", { name: SHELL.name, folder: home(), focus: false });
    for (let i = 0; i < 40 && !p?.tab; i++) {
      await cx.sleep(50);
      p = this.shellPlace();
    }
    if (!p?.tab) throw new Error("the Shell space did not appear");
    return p;
  },

  // The shell pane that has the keyboard, or null (the window shut, or the map, a session or another tab has it).
  shellPane() {
    const st = this.shellState();
    if (!st.overlay || !st.tab) return null;
    try {
      if (this.h?.is_focused?.()) return null;
      const f = focused();
      return (f?.pane && (panes() || []).find((x) => x.pane === f.pane && x.tab === st.tab)) || null;
    } catch {
      return null;
    }
  },

  toggleShell(cx) {
    if (this.shellOpen()) return this.hideShell(cx);
    if (this.shellBusy) return;
    this.shellBusy = true;
    cx.spawn(async (cx) => {
      try {
        const f = focused() || {},
          back = { space: f.space || null, tab: f.tab || null };
        const p = await this.shellEnsure(cx),
          h = home(),
          e = this.inside && this.model.byId[this.inside];
        if (e?.herdr && e.address) {
          this.showTerm(e.address);
          this.layoutIn(e);
          run("layout.select", { stack: NODE.view, child: NODE.term });
        } // its tab gives way to the shell's
        run("space.select", { id: p.space });
        run("tab.select", { id: p.tab });
        const overlay = openOverlay({
          kind: "window",
          key: "vigil-shell",
          width: 0.6,
          height: 0.5,
          layout: {
            type: "column",
            children: [
              { type: "block", size: { px: 28 }, content: { mod: "vigil", props: { role: "shellbar" } } },
              {
                type: "block",
                background: SHELL.nord,
                padding: 6,
                content: {
                  tab: "active",
                  pane: {
                    gap: 6,
                    radius: 6,
                    background: SHELL.nord,
                    border: { width: 1, color: SHELL.line },
                    focus: { width: 1, color: SHELL.accent },
                  },
                },
              },
            ],
          },
        });
        this.setShellState({ space: p.space, tab: p.tab, folder: Words.tilde(p.folder || h, h), overlay, back });
        await this.focusShell(cx);
      } catch (e) {
        this.say("Shell: " + String(e?.message || e), "bad", cx);
      } finally {
        this.shellBusy = false;
        this.redraw(cx);
      }
    });
  },

  // The pane that had the keyboard last, else the tab's first: a frame after the window opens, at most
  // twice (a failed command shows Herdr's toast), then a click is asked for.
  async focusShell(cx) {
    const id = (this.focusId = (this.focusId || 0) + 1); // stops a focusTerm retry too
    for (let n = 0; n < 3; n++) {
      await cx.sleep(n ? 120 : 50);
      if (this.focusId !== id || !this.shellOpen() || this.shellPane()) return;
      if (n === 2) break;
      const st = this.shellState(),
        ps = (panes() || []).filter((x) => x.tab === st.tab),
        to = ps.find((x) => x.pane === st.pane) || ps[0];
      if (to) {
        try {
          run("pane.focus", { pane: to.pane });
        } catch {}
      }
    }
    this.say("Click the shell to type.", "bad", cx);
    this.redraw(cx);
  },

  // The space and tab shown before the shell, when they are still there.
  shellBack(st) {
    const b = st.back,
      sp = b && b.space !== st.space && (spaces() || []).find((x) => x.id === b.space);
    if (!sp) return;
    try {
      run("space.select", { id: sp.id });
    } catch {}
    if (b.tab && sp.tabs.some((t) => t.id === b.tab)) {
      try {
        run("tab.select", { id: b.tab });
      } catch {}
    }
  },

  hideShell(cx) {
    const st = this.shellState(),
      sp = this.shellPane();
    if (st.overlay) {
      try {
        closeOverlay(String(st.overlay));
      } catch {}
    }
    this.shellBack(st);
    this.setShellState({ overlay: null, back: null, ...(sp ? { pane: sp.pane } : {}) });
    this.focusId = (this.focusId || 0) + 1;
    const e = this.inside && this.model?.byId[this.inside];
    if (e) {
      this.layoutIn(e);
      this.focusTerm(cx);
    } else {
      try {
        this.h.focus();
      } catch {}
    }
    if (cx) this.redraw(cx);
  },

  // Vigil's keys that would take a shell pane's own: esc (and ⇧esc) go to its program, ⌘L is pane.go right
  // (as ⌘H J K are), ⌘W closes the pane, not the tab (the last one hides the window too: the next ⌃` makes
  // a fresh shell).
  // ⌘W outside the shell closes the pane you are in, and with the last one the session's tab, by its id: never a
  // bare tab.close, Herdr's current tab can be another session's. On the map it does nothing.
  closeSession(cx) {
    const e = this.inside && this.model?.byId[this.inside];
    if (!e?.address) return;
    if (e.remote) return this.say(`${e.nick} is ${e.player}'s: read-only here.`, "bad", cx);
    const p = this.herePane() || this.paneOf(e);
    if (!p) return this.say(`${e.nick} has no tab in Herdr to close.`, "bad", cx);
    const [what, args] = this.tabPanes().length > 1 ? ["pane.close", { pane: p.pane }] : ["tab.close", { id: p.tab }];
    try {
      run(what, args);
    } catch (err) {
      this.say(`${what}: ${err}`, "bad", cx);
    }
  },

  inShell(what, sp, cx) {
    if (what === "lead") {
      try {
        run("pane.go", { direction: "right" });
      } catch {}
      return;
    }
    if (what === "close") {
      const last = (panes() || []).filter((x) => x.tab === sp.tab).length <= 1;
      if (last) {
        this.hideShell(cx);
        this.setShellState({ pane: null });
      }
      try {
        run("pane.close", { pane: sp.pane });
      } catch {}
      return;
    }
    if (!sp.terminal) return;
    cx.spawn(async (cx) => {
      const r = await hc(["keys", sp.terminal, "esc"]).catch((err) => ({ code: 1, stderr: String(err) }));
      if (r.code !== 0) {
        this.say((r.stderr || "hc keys failed").trim(), "bad", cx);
        this.redraw(cx);
      }
    });
  },
};
