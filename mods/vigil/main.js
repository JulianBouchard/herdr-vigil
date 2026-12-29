// Vigil: the atlas map as a Herdr layout. The map is home; going in shows three islands: the rail (this
// copy, narrowed), the session's live terminal in the middle (a terminal block of the layout itself, so it
// takes the keyboard like any terminal) and the stats. Esc always goes back to the map; Shift+Esc goes to
// the session. Data: `atlas snapshot --map`; writes: atlas CLI.
// Keys: the `layout:vigil` section of keys.json.
import { div, View } from "gpui-kit";
import { closeOverlay, home, nextCommand, props, setAgentOrder, setShared, shared } from "herdr";
import { card } from "./draw/card.js";
import { face } from "./draw/cinders.js";
import { crew } from "./draw/crew.js";
import { edges } from "./draw/edges.js";
import { boardCard } from "./draw/harbour.js";
import { help } from "./draw/help.js";
import { askHorde, Overview } from "./draw/horde.js";
import { regionMenu, seaMenu, sessionMenu } from "./draw/menus.js";
import { minimap } from "./draw/minimap.js";
import { monsterCard } from "./draw/monster.js";
import { pulse } from "./draw/moving.js";
import { carried, dimmed, flashLine, noMapYet, veil } from "./draw/over.js";
import { rail } from "./draw/rail.js";
import { sweepPanel } from "./draw/sweep.js";
import { C } from "./draw/ui.js";
import { Under } from "./draw/under.js";
import { vignette } from "./draw/vista.js";
import { world } from "./draw/world.js";
import { acting } from "./map/acting.js";
import { camera, HEX_START } from "./map/camera.js";
import { copies } from "./map/copies.js";
import { data, SHARED_POLL_MS } from "./map/data.js";
import { comingFrom, GOTO_POLL_MS } from "./map/goto.js";
import { inside } from "./map/inside.js";
import { keyboard, modifiers } from "./map/keys.js";
import { landscape } from "./map/landscape.js";
import { live } from "./map/live.js";
import { mouse } from "./map/mouse.js";
import { DRAWN, MAP, setMap, SHELL } from "./map/parts.js";
import { regions } from "./map/regions.js";
import { rendererCard } from "./map/renderer.js";
import { select } from "./map/select.js";
import { shell } from "./map/shell.js";
import { Signal } from "./map/signal.js";
import { tickets } from "./map/tickets.js";
import * as G from "./model/geo.js";
import * as Words from "./model/words.js";

const POLL_MS = 10000;

export default class Vigil extends View {
  init(p, cx) {
    const given = { ...(props() || {}), ...(p || {}) };
    this.role = given.role || (given.overlay && "title" in given ? "toast" : "map"); // Herdr opens a notification with its own props
    if (this.role !== "map") return this.startCopy(given, cx);
    setMap(this);
    this.h = cx.focus_handle();
    this.h.focus();
    this.reset();
    this.shutOldShell();
    this.layoutOut(); // a reload or a restart while inside: the layout's clicks still show the inside
    this.overview = cx.new(Overview); // the tickets' panel (horde.js)
    this.under = cx.new(Under); // the borders and the tactical ground: they draw on their own (under.js)
    this.readLayout(cx);
    this.refresh(cx);
    this.openLand(cx);
    this.readTeam(cx);
    this.startLoops(cx);
  }

  reset() {
    this.rev = 0;
    this.size = { width: 1400, height: 860 };
    this.origin = { x: 0, y: 30 }; // the map's top left in the window (the bar above it), learned from the pointer
    this.k = HEX_START / G.SQ3;
    this.band = null;
    this.cam = { x: 0, y: 0 };
    this.glideUntil = 0;
    this.back = null;
    this.isle = null;
    this.setBand();
    this.snap = null;
    this.model = null;
    this.err = null;
    this.loading = false;
    this.again = false;
    this.loadedAt = 0;
    this.sel = null;
    this.prov = null;
    this.hover = null;
    this.inside = null;
    this.more = false;
    this.showHelp = false;
    this.sweep = null;
    this.open = {};
    this.keysShown = false;
    this.cmdHeld = false;
    this.flash = null;
    this.press = null;
    this.drag = null;
    this.pan = null;
    this.mdrag = false;
    this.rpress = null;
    this.rdrag = null;
    this.menu = null;
    this.pinTried = new Set();
    this.placing = new Set();
    this.overlapSaid = "";
    this.fullSaid = 0;
    this.homeDir = home();
    this.team = { world: null, signals: null, dismissed: new Set(), board: null, lobby: null };
    this.teamText = { w: null, s: null, b: null, l: null };
    this.alarming = new Set();
    this.flag = null; // the board's root whose card shows (a flag in the harbour, clicked)
    this.monster = null;
    this.hoverWild = null;
    this.wildPress = null;
    this.horde = false;
    this.hordeTab = "biggest"; // the Cinders (cinders.js): the selected monster, the overview
    this.limits = null;
    this.limitsShut = 0;
    this.usageSet = new Map();
    this.usageRev = 0;
    this.alone = null; // Herdr's own data (alone.js), once atlas is known not to be installed
    this.liveSig = null;
    this.wrote = new Set();
    this.mods = modifiers();
    this.placedOnce = false;
    this.tails = {};
    this.railOpen = shared("vigil.railOpen") !== false;
    this.sideOpen = shared("vigil.sideOpen") !== false;
    this.tactic = shared("vigil.tactic") === true;
    this.land = null;
    this.offer = null;
    this.landWas = null;
    this.landText = null;
    this.landBusy = true;
    this.cleared = new Set();
    this.gotoSeen = shared("vigil.gotoSeen") || null;
    this.prevIn = null; // the last session you were inside (vigil.back)
    this.live = new Signal();
    this.wake = new Signal();
    this.asked = [];
  }

  // The shell's window from before a reload: shut, and the tab shown before it back.
  shutOldShell() {
    const sh = shared(SHELL.key);
    if (!sh?.overlay) return;
    try {
      closeOverlay(String(sh.overlay));
    } catch {}
    this.shellBack(sh);
    setShared(SHELL.key, { ...sh, overlay: null, back: null });
  }

  startLoops(cx) {
    cx.timer.every(POLL_MS, (cx) => this.refresh(cx));
    cx.timer.every(GOTO_POLL_MS, (cx) => this.pollGoto(cx)); // in case `herdr-app do vigil.goto` never reaches us
    cx.timer.every(SHARED_POLL_MS, (cx) => this.readTeam(cx));
    // Herdr's live status and a terminal ending arrive as events: the render reads them
    // (Herdr renders the map when they change) and fires `live`; this task acts outside the render.
    cx.spawn(async (cx) => {
      for (;;) {
        await this.live.next();
        await cx.sleep(0);
        this.onLive(cx);
      }
    });
    // A click in another copy (the stats, the head, a notification) changed the map's state: draw it now.
    cx.spawn(async (cx) => {
      for (;;) {
        await this.wake.next();
        await cx.sleep(0);
        for (const f of this.asked.splice(0))
          try {
            f(cx);
          } catch (e) {
            console.log("vigil: " + (e?.message || e));
          }
        this.goToast(cx);
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        try {
          this.command(String(c), cx);
        } catch (e) {
          this.say("vigil: " + (e.message || e), "bad", cx);
        }
        this.redraw(cx);
      }
    });
  }

  close() {
    this.closed = true;
    if (this.role !== "map") this.closeCopy();
    else if (MAP === this) setMap(null);
  }

  render() {
    if (this.role !== "map") return this.drawCopy();
    this.rev++;
    this.readLive();
    DRAWN.fire(); // the copies around it check after this draw (outside the render: they sleep(0) first)
    const m = this.model,
      root = this.listening();
    if (!m) return root.child(noMapYet(this));
    // ⌘] / ⌘[ follow the queue, the way the rail lists it
    try {
      setAgentOrder(m.ring.filter((e) => e.address && this.onIsle(e)).map((e) => e.address));
    } catch {}
    const inside = this.inside && m.byId[this.inside];
    if (inside)
      root.child(rail(this, m)); // this block is the rail's width now; the terminal is beside it
    else this.drawMap(root, m);
    const held = this.drag?.moved && m.byId[this.drag.id];
    if (held) root.child(carried(this, held));
    if (this.flash && !inside) root.child(flashLine(this));
    return root;
  }

  // The root element, with everything the map listens to.
  listening() {
    return div()
      .id("root")
      .size_full()
      .relative()
      .overflow_hidden()
      .bg(C.ink)
      .track_focus(this.h)
      .on_size_change((sz, cx) => this.sized(sz, cx))
      .on_key_down((ev, cx) => this.onKey(ev, cx))
      .on_modifiers_changed((ev, cx) => {
        const held = !!(ev.modifiers && (this.mods.small === "⌘" ? ev.modifiers.platform : ev.modifiers.control));
        if (held !== this.cmdHeld) {
          this.cmdHeld = held;
          this.redraw(cx);
        }
      })
      .on_scroll_wheel((ev, cx) => this.wheel(ev, cx))
      .on_pinch((ev, cx) => this.pinch(ev, cx))
      .on_mouse_down("left", (ev, cx) => this.mouseDown(ev, cx))
      .on_mouse_move((ev, cx) => this.mouseMove(ev, cx))
      .on_mouse_up("left", (ev, cx) => this.mouseUp(ev, cx))
      .on_mouse_down("right", (ev, cx) => this.rightDown(ev, cx))
      .on_hover((over, cx) => {
        if (!over) this.pointAt = null;
        if (!over && (this.pan || this.press || this.mdrag || this.rpress)) {
          this.pan = this.press = this.drag = this.rpress = this.rdrag = this.wildPress = null;
          this.mdrag = false;
          this.redraw(cx);
        }
      });
  }

  // From the back to the front.
  drawMap(root, m) {
    const e = m.byId[this.sel],
      painted = this.land && !this.tactic;
    if (painted) root.child(pulse());
    root.child(world(this, m));
    if (painted) root.children(vignette(this));
    if (this.veil) root.child(veil(this.veil.on));
    if (this.untraced) this.wake.fire(); // the rest comes with the next draw: one may only take so long
    if (this.showHelp || this.sweep) root.child(dimmed());
    root.child(rail(this, m));
    if (this.land || !this.untraced) root.child(minimap(this, m));
    if (this.offer && !e && !this.showHelp) root.child(rendererCard(this, this.offer));
    if (e) root.child(card(this, m, e));
    else if (this.boardRoot()) root.child(boardCard(this, this.boardRoot()));
    else if (this.beast()) root.child(this.beastCard(m));
    if (this.horde && m.wilds) root.child(askHorde(this, face));
    root.children(edges(this));
    if (this.showHelp) root.child(help(this));
    else if (this.sweep) root.child(sweepPanel(this));
    const menu = this.menu;
    if (menu?.sea) root.child(seaMenu(this));
    else if (menu?.ent && m.byId[menu.ent]) root.child(sessionMenu(this, m.byId[menu.ent]));
    else if (menu && m.provOf[menu.id]) root.child(regionMenu(this, m, m.provOf[menu.id]));
  }

  beastCard(m) {
    const beast = this.beast();
    const fighters = beast.foes.map(({ e, why }) => ({
      id: e.id,
      nick: e.nick,
      state: Words.stateWords(e),
      why,
      element: crew(e, 15, 28, 30, { still: true }),
    }));
    return monsterCard(this, m.wilds.t, beast, face, fighters);
  }
}
Object.assign(
  Vigil.prototype,
  copies,
  data,
  landscape,
  live,
  camera,
  select,
  tickets,
  inside,
  comingFrom,
  shell,
  acting,
  regions,
  keyboard,
  mouse,
);
