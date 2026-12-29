// Coming from elsewhere: a clicked notification, `atlas goto`, and the way back.
import { appHome, closeOverlay, panes, readTextFile, run, setShared } from "herdr";
import { toastTarget } from "../draw/toast.js";
import { MAP } from "./parts.js";
import * as Starting from "../model/starting.js";

// `atlas goto` (a clicked notification) leaves a request here and wakes us with vigil.goto.
export const GOTO_BOX = "/data/vigil/goto",
  GOTO_POLL_MS = 1000;

// Methods of the map (../main.js).
export const comingFrom = {
  // atlas writes request.json and wakes us (vigil.goto); the poll catches it too. The session is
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
        const req = Starting.gotoRequest(text, this.gotoSeen, Date.now());
        if (!req) return;
        this.gotoSeen = req.id;
        try {
          setShared("vigil.gotoSeen", req.id);
        } catch {} // a reload does not replay it
        this.goTo(req.session, cx, true);
      } finally {
        this.gotoReading = false;
        this.redraw(cx);
      }
    });
  },

  // A click on a notification, in its own copy: the map goes in (its tasks outlive the notification).
  clickToast(p) {
    const action = p.action || {},
      terminal = this.toastShows(p);
    if (terminal && MAP) {
      MAP.clicked = { terminal, action };
      MAP.wake.fire();
    } else if (action.name) {
      try {
        run(action.name, action.args || {});
      } catch {}
    }
    closeOverlay(p.overlay);
  },

  toastShows(p) {
    try {
      return toastTarget(p.action, panes());
    } catch {
      return null;
    }
  },

  toastOf(p) {
    const terminal = MAP && this.toastShows(p);
    return (terminal && MAP.mine(terminal)) || null;
  },

  // Into the clicked notification's session, as Enter does. A terminal that is no session of yours on the map
  // (a shell, a teammate's) gets Herdr's own command.
  goToast(cx) {
    const c = this.clicked;
    if (!c) return;
    this.clicked = null;
    const e = this.mine(c.terminal);
    if (!e) {
      try {
        run(c.action.name, c.action.args || {});
      } catch {}
      return;
    }
    this.showHelp = false;
    if (!this.onIsle(e)) this.isle = null;
    this.enter(e, cx);
  },

  mine(terminal) {
    return this.model?.ents.find((x) => x.address === terminal && !x.remote) || null;
  },

  goTo(id, cx, retry) {
    const e = this.model?.who(id); // a notification names a session
    if (!e) {
      if (retry) return this.refresh(cx, (cx) => this.goTo(id, cx, false));
      this.say("That session is not on the map (closed?).", "bad", cx);
      return this.redraw(cx);
    }
    if (this.inside) this.leave(cx, "went to another session");
    this.showHelp = false;
    if (!this.onIsle(e)) this.isle = null;
    this.select(e, cx, { zoom: true, centre: true });
    if (this.revealAfter) this.revealAfter = e.id; // the map is still narrow: once wide, this one stays in view
  },

  // vigil.back (⌃Tab): into the last session you were inside; again, back to the one before (like ⌘Tab).
  goBack(cx) {
    const e = this.prevIn && this.model.byId[this.prevIn],
      from = this.inside || this.sel;
    if (!e)
      return this.say(
        this.prevIn ? "The last session is gone from the map." : "No session to go back to yet.",
        "bad",
        cx,
      );
    if (e.remote) return this.say(`${e.nick} is ${e.player}'s: read-only here.`, "bad", cx);
    this.enter(e, cx);
    if (this.inside === e.id && from && from !== e.id) this.prevIn = from; // from the map: the one you were looking at
  },
};
