// The mod's other copies: the top bar, the blocks around the terminal, a notification, two small windows. Each
// draws from the map copy and redraws when what it shows has changed there.
import { div } from "gpui-kit";
import { ScrollHandle } from "gpui-base";
import { closeOverlay, openOverlay, props, run, setShared, shared, theme } from "herdr";
import { BAR, follow, MAP, SHELL } from "./parts.js";
import { bar, shellBar, usageMenu, usageRows } from "../draw/bar.js";
import { stats } from "../draw/stats.js";
import { termFoot, termHead, termRead } from "../draw/terminal.js";
import { cardFor, plainToast, sessionCard } from "../draw/toast.js";
import { C } from "../draw/ui.js";
import * as Words from "../model/words.js";

// What each copy shows, as a string: it redraws when that changes.
const SHOWN = {
  toast: (v) => String(v.loadedAt), // what the session said comes with the snapshot after its turn
  limits: (v) => `${v.loadedAt}:${v.usageRev}`,
  bar: (v) => {
    const counts = v.model ? Words.countsTip(Words.sessionCounts(v.model)) : ""; // live status changes them between snapshots
    const minute = Math.floor(Date.now() / 60000);
    return `${v.loadedAt}:${!!v.sweep}:${v.limits || ""}:${v.usageRev}:${minute}:${counts}`;
  },
};
const aroundTerminal = (v) => (v.inside ? `${v.rev}:${v.inside}` : "");

// Methods of the map (../main.js).
export const copies = {
  startCopy(given, cx) {
    this.overlay = given.overlay || null;
    if (this.role === "shellbar") return; // it redraws on setShared
    const card = this.role === "toast" && cardFor(given, this.toastOf(given), Date.now() / 1000);
    if (card) {
      this.closed = true;
      closeOverlay(given.overlay);
      openOverlay(card);
      return;
    }
    this.scroll = { handle: ScrollHandle.new(), at: null };
    this.sig = "";
    const shown = SHOWN[this.role] || aroundTerminal;
    const check = (cx) => {
      const sig = MAP ? shown(MAP) : "";
      if (sig === this.sig) return;
      this.sig = sig;
      cx.notify();
    };
    follow(cx, check, () => !this.closed);
    if (this.role === "bar") cx.timer.every(60000, check); // the limits' clock
  },

  closeCopy() {
    if (this.role === "limits" && MAP) MAP.limitsClosed(this.overlay);
    // the shell's window went some other way (a layout switch): it is not open now
    const sh = this.role === "shellbar" && this.overlay ? shared(SHELL.key) : null;
    if (sh && sh.overlay === this.overlay) {
      try {
        setShared(SHELL.key, { ...sh, overlay: null });
      } catch {}
    }
  },

  drawCopy() {
    if (this.role === "bar") return this.drawBar();
    if (this.role === "toast") return this.drawToast();
    if (this.role === "limits") {
      const rows = MAP && usageRows(MAP.usage(), Date.now() / 1000);
      const remove = (org, cx) => MAP?.removeAccount(org, cx);
      return usageMenu(rows, remove, (cx) => MAP?.restoreAccounts(cx));
    }
    if (this.role === "shellbar") {
      return shellBar("Shell · " + (shared(SHELL.key)?.folder || "~"), (cx) => {
        if (MAP) return MAP.hideShell(cx);
        try {
          closeOverlay(String(this.overlay));
        } catch {}
      });
    }
    return this.drawAround();
  },

  drawBar() {
    const sweep = () => {
      try {
        run("vigil.sweep", {});
      } catch {}
    };
    return bar(MAP, BAR.w, sweep).on_size_change((s, cx) => {
      if (s.width === BAR.w) return;
      BAR.w = s.width;
      cx.notify();
    });
  },

  drawToast() {
    if (this.closed) return div().size_full().bg(C.panel); // the card takes its place
    const p = props() || {},
      e = p.card && this.toastOf(p);
    const copy = (text, cx) => {
      cx.write_to_clipboard(text);
      this.copied = true;
      cx.notify();
    };
    const el = e ? sessionCard(p, e) : plainToast(p, theme(), this.copied, copy);
    return el.id("toast").on_click(() => this.clickToast(p));
  },

  // The blocks around the terminal: the session's head, reader, foot and stats.
  drawAround() {
    const v = MAP,
      e = v?.inside && v.model?.byId[v.inside];
    const root = div()
      .id("around-" + this.role)
      .size_full()
      .relative()
      .bg(this.role === "stats" ? C.ink : C.term);
    if (!e) return root;
    if (this.role === "head") return root.child(termHead(v, e));
    if (this.role === "foot") return root.child(termFoot(v, e));
    if (this.role === "read") return root.child(termRead(v, e, this.scroll));
    if (this.role !== "stats") return root;
    return root.on_mouse_up("left", (_ev, cx) => v.focusTerm(cx)).child(stats(v, v.model, e));
  },
};
