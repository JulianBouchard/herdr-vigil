// The mouse, the wheel and the pinch.
import { HORDE_W } from "../draw/horde.js";
import { LAY } from "../draw/ui.js";
import { movable } from "./parts.js";
import * as G from "../model/geo.js";

const ZOOM_RATE = 0.0035; // ⌘+scroll: k *= exp(-dy · rate), about ×2.4 for a 250 px swipe

// Methods of the map (../main.js).
export const mouse = {
  overIsland(lx, ly) {
    const L = LAY,
      W = this.size.width,
      H = this.size.height;
    if (lx <= L.m + this.railW() + 4) return true;
    if (lx >= W - L.m - L.miniW - 4 && ly >= H - L.m - L.miniH - 4) return true;
    if (this.cardShown() && ly >= H - L.m - this.cardH() && lx > this.railW() + 2 * L.m && lx < W - L.miniW - 2 * L.m)
      return true;
    if (this.horde && lx >= W - L.m - HORDE_W - 4) return true;
    return (
      (this.showHelp || !!this.sweep) && ly > 60 && lx > this.railW() + 2 * L.m + 20 && lx < W - L.miniW - 2 * L.m - 20
    ); // the keys sheet or the sweep (they may scroll)
  },

  local(ev) {
    if (ev.local_position && ev.position)
      this.origin = { x: ev.position.x - ev.local_position.x, y: ev.position.y - ev.local_position.y };
    return ev.local_position || { x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y };
  },

  miniPress(ev, cx) {
    this.mdrag = true;
    this.miniMove(ev, cx);
  },

  miniMove(ev, cx) {
    const mi = this.mini,
      b = this.model.bounds; // the minimap frames the whole world
    if (!mi) return;
    const lx = ev.position.x - this.origin.x - mi.x,
      ly = ev.position.y - this.origin.y - mi.y;
    const ux = b.x0 + (lx - mi.ox) / mi.k,
      uy = b.y0 + (ly - mi.oy) / mi.k;
    this.stopFly();
    this.cam = { x: ux, y: uy };
    this.clampCam();
    this.glideUntil = 0;
    this.redraw(cx);
  },

  mouseDown(ev, cx) {
    try {
      this.h.focus();
    } catch {}
    if (!this.model) return;
    if (this.menu) return this.closeMenu(cx); // a press outside the menu closes it, nothing else
    const p = this.local(ev),
      again = ev.click_count === 2 ? this.wildHit : null; // the second click means what the first one hit: the camera may have moved since
    this.wildPress = this.wildHit = null;
    if (this.inside) return this.leave(cx, "a click on the map"); // a click on the dimmed map goes out
    const c = again ? null : this.cellAt(p.x, p.y);
    if (c && ev.modifiers?.shift && movable(c.prov)) return this.regionPress(c.prov, ev); // ⇧-drag the land
    if (c?.ent) {
      if (ev.click_count >= 2) return this.enter(c.ent, cx);
      this.press = { id: c.ent.id, x: p.x, y: p.y, remote: !!c.ent.remote };
    } else {
      const hit = again || (c ? null : this.wildAt(p.x, p.y));
      this.wildHit = hit;
      this.wildPress = hit && { hit, twice: !!again, x: p.x, y: p.y };
      this.stopFly();
      this.pan = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y };
    }
  },

  // Right-click: closes an open menu; on a crew member of your own opens its menu, on the sea (outside every
  // province) "New region here".
  rightDown(ev, cx) {
    if (this.menu) return this.closeMenu(cx);
    if (!this.model || this.inside) return;
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    const c = this.cellAt(p.x, p.y);
    if (c?.ent && !c.ent.remote) return this.openSessionMenu(c.ent, ev, cx);
    if (c) return;
    const u = this.toUnit(p.x, p.y);
    if (this.model.wilds?.on.has(G.key(...G.pxToHex(u.x, u.y)))) return; // no region on the volcano's island
    this.openSeaMenu(G.pxToHex(u.x, u.y), ev, cx);
  },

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
      const s = this.scale(),
        w = this.wildPress;
      if (w && Math.hypot(p.x - w.x, p.y - w.y) < 6) return;
      this.wildPress = this.wildHit = null;
      this.cam = { x: this.pan.cx - (p.x - this.pan.x) / s, y: this.pan.cy - (p.y - this.pan.y) / s };
      this.clampCam();
      this.glideUntil = 0;
      return this.redraw(cx);
    }
    if (this.inside) {
      this.pointAt = null;
      return;
    }
    const c = this.overIsland(p.x, p.y) ? null : this.cellAt(p.x, p.y);
    this.pointAt = c ? { x: p.x, y: p.y } : null; // ⌘T starts a new session on the hex there (measured when pressed)
    const h = c?.ent ? c : null,
      wild = c || this.overIsland(p.x, p.y) ? null : this.wildAt(p.x, p.y),
      hw = wild?.monster ? wild.monster.id : null;
    if (h !== this.hover || hw !== this.hoverWild) {
      this.hover = h;
      this.hoverWild = hw;
      this.redraw(cx);
    }
  },

  mouseUp(ev, cx) {
    this.mdrag = false;
    if (this.rpress) return this.regionDrop(cx);
    if (this.inside) this.focusTerm(cx); // after a click on the rail or the stats, typing goes back to the session
    const press = this.press,
      drag = this.drag,
      wild = this.wildPress;
    this.press = null;
    this.drag = null;
    this.pan = null;
    this.wildPress = null;
    if (!this.model) return;
    if (wild) this.clickWild(wild.hit, wild.twice, cx);
    if (press) {
      const e = this.model.byId[press.id];
      if (e && drag) {
        const p = this.local(ev);
        if (!this.overIsland(p.x, p.y)) this.moveTo(e, this.cellAt(p.x, p.y), cx);
      } else if (e) this.select(e, cx);
    }
    this.redraw(cx);
  },

  // A trackpad pinch zooms at the fingers: each step scales k by (1 + delta), as Herdr reports it.
  pinch(ev, cx) {
    if (!this.model || this.inside || !ev.delta) return;
    if (this.menu) this.closeMenu(cx);
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    this.stopFly();
    this.glideUntil = 0;
    this.zoomAt(this.k * Math.max(0.5, 1 + ev.delta), p);
    this.redraw(cx);
  },

  // Two fingers pan; ⌘ (or ⌃) + two fingers zoom at the pointer, in proportion to the distance.
  wheel(ev, cx) {
    const mo = ev.modifiers || {},
      d = ev.delta || { x: 0, y: 0 };
    if (!this.model || this.inside) return;
    if (this.menu) this.closeMenu(cx);
    const p = this.local(ev);
    if (this.overIsland(p.x, p.y)) return;
    this.stopFly();
    this.glideUntil = 0;
    if (mo.platform || mo.control) {
      if (!d.y) return;
      this.zoomAt(this.k * Math.exp(-d.y * ZOOM_RATE), p);
    } else {
      this.cam = { x: this.cam.x - d.x / this.k, y: this.cam.y - d.y / this.k };
      this.clampCam();
    }
    this.redraw(cx);
  },
};
