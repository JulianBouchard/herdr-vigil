// The camera: zoom, flight, what is in view, and the markers at its edge.
import { run, setShared } from "herdr";
import { HORDE_W } from "../draw/horde.js";
import { LAY } from "../draw/ui.js";
import { NODE } from "./parts.js";
import * as G from "../model/geo.js";

// Zoom: every size is a hex's width on screen, in px.
const BANDS = [28, 70]; // Far below the first, Mid between, Near above
const HYST = 1.08; // a band changes 8% past its line, so a slow zoom does not flicker
export const HEX_MIN = 16,
  HEX_MAX = 260,
  HEX_START = 156,
  HEX_REVEAL = 56,
  HEX_FRAME = 200;
const ZOOM_STEP = 1.25; // ⌘+ / ⌘-
const EDGE_INSET = 30,
  EDGE_NEAR = 36,
  EDGE_MAX = 12; // off-screen markers: px in from the edge, merge distance, how many

// Methods of the map (../main.js).
export const camera = {
  // Free zoom: `k` is a hex's circumradius in px (its width on screen is k·√3), anywhere between kMin and
  // kMax. What a hex shows follows its width on screen: Far below 28 px, Mid to 70, Near above,
  // with a margin either side of each line so a slow zoom does not flicker between bands.
  // The rail folds to a strip (⌘B, Herdr's sidebar key); everything that sits beside it asks for its width.
  railW() {
    return this.railOpen ? LAY.rail : LAY.railMin;
  },

  toggleRail(cx) {
    this.railOpen = !this.railOpen;
    try {
      setShared("vigil.railOpen", this.railOpen);
    } catch {}
    if (this.inside) {
      try {
        run("layout.resize", { id: NODE.map, px: this.railW() + 2 * LAY.m });
      } catch {}
    }
    if (cx) this.redraw(cx);
  },

  // The stats block folds to the same strip (⌥⌘B), inside a session only; the terminal keeps the keyboard.
  sizeSide() {
    try {
      run("layout.resize", { id: NODE.side, px: (this.sideOpen ? LAY.stats : LAY.railMin) + 2 * LAY.m });
    } catch {}
  },

  toggleSide(cx) {
    this.sideOpen = !this.sideOpen;
    try {
      setShared("vigil.sideOpen", this.sideOpen);
    } catch {}
    this.sizeSide();
    if (!this.lead && !this.shellPane()) this.focusTerm(cx);
    this.redraw(cx);
  },

  toggleTactic(cx) {
    this.tactic = !this.tactic;
    try {
      setShared("vigil.tactic", this.tactic);
    } catch {}
    this.dip(cx);
  },

  // From one view to the other through the dark sea: over the map at once, then it clears.
  dip(cx) {
    const mine = (this.veil = { on: true });
    this.redraw(cx);
    if (cx)
      cx.spawn(async (cx) => {
        for (const [ms, then] of [
          [
            70,
            () => {
              mine.on = false;
            },
          ],
          [
            320,
            () => {
              this.veil = null;
            },
          ],
        ]) {
          await cx.sleep(ms);
          if (this.veil !== mine) return;
          then();
          this.redraw(cx);
        }
      });
  },

  kFit() {
    const b = this.model.bounds,
      vw = this.size.width - this.railW() - 2 * LAY.m - 48,
      vh = this.size.height - 80; // the whole world, the team included
    return Math.min(vw / (b.x1 - b.x0), vh / (b.y1 - b.y0));
  },

  kMin() {
    return Math.min(this.kFit(), HEX_MIN / G.SQ3);
  }, // the whole world fits, and Far is always reachable

  kMax() {
    return HEX_MAX / G.SQ3;
  },

  clampK(k) {
    return Math.max(this.kMin(), Math.min(this.kMax(), k));
  },

  setBand() {
    const hex = this.k * G.SQ3;
    let z = this.band == null ? (hex < BANDS[0] ? 0 : hex < BANDS[1] ? 1 : 2) : this.band;
    for (let i = 0; i < 2; i++) {
      if (z < 2 && hex >= BANDS[z] * HYST) z++;
      else if (z > 0 && hex < BANDS[z - 1] / HYST) z--;
    }
    this.band = z;
  },

  scale() {
    return this.k;
  },

  viewCentre() {
    const x0 = this.railW() + 2 * LAY.m;
    return { x: x0 + (this.size.width - x0) / 2, y: this.size.height / 2 };
  },

  worldOrigin() {
    const s = this.k,
      b = this.model.bounds,
      v = this.viewCentre(),
      c = this.cam;
    return { left: v.x - (c.x - b.x0) * s, top: v.y - (c.y - b.y0) * s };
  },

  toUnit(lx, ly) {
    const s = this.k,
      b = this.model.bounds,
      o = this.worldOrigin();
    return { x: (lx - o.left) / s + b.x0, y: (ly - o.top) / s + b.y0 };
  },

  cellAt(lx, ly) {
    const u = this.toUnit(lx, ly),
      [q, r] = G.pxToHex(u.x, u.y);
    return this.model.cells.get(G.key(q, r)) || null;
  },

  // The world cannot be lost: the middle of the view always stays over it.
  clampCam(cam = this.cam) {
    const b = this.model.bounds;
    cam.x = Math.max(b.x0, Math.min(b.x1, cam.x));
    cam.y = Math.max(b.y0, Math.min(b.y1, cam.y));
    return cam;
  },

  // Zoom to k keeping the world point under `at` (local px) where it is; without `at`, around the view's middle.
  zoomAt(k, at) {
    k = this.clampK(k);
    if (at) {
      const u = this.toUnit(at.x, at.y),
        v = this.viewCentre();
      this.cam = { x: u.x - (at.x - v.x) / k, y: u.y - (at.y - v.y) / k };
    }
    this.k = k;
    this.clampCam();
    this.setBand();
  },

  zoomStep(dir, cx) {
    this.zoomBy(dir > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, cx);
  },

  stopFly() {
    this.flyId = (this.flyId || 0) + 1;
    this.flyTo = null;
  },

  // The camera goes to (k, cam). Same zoom: one native glide of the world container. A zoom change: a short
  // eased tween of k and the centre, one render per frame.
  fly(k, cam, cx, ms = 260) {
    k = this.clampK(k);
    cam = this.clampCam({ ...cam });
    this.stopFly();
    if (Math.abs(k / this.k - 1) < 0.004) {
      this.cam = cam;
      this.glideUntil = Date.now() + 420;
      if (cx) this.redraw(cx);
      return;
    }
    if (!cx) {
      this.k = k;
      this.cam = cam;
      this.setBand();
      return;
    }
    const id = this.flyId,
      k0 = this.k,
      c0 = { ...this.cam },
      t0 = Date.now();
    this.flyTo = { k, cam };
    this.glideUntil = 0;
    const step = (cx) => {
      if (this.flyId !== id) return;
      const t = Math.min(1, (Date.now() - t0) / ms),
        e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.k = k0 * (k / k0) ** e;
      this.cam = { x: c0.x + (cam.x - c0.x) * e, y: c0.y + (cam.y - c0.y) * e };
      this.setBand();
      this.redraw(cx);
      if (t < 1) cx.timer.after(16, step);
      else this.flyTo = null;
    };
    step(cx);
  },

  // ⌘+ / ⌘- and the minimap's buttons: a step around the middle of the view (a repeat builds on the last).
  zoomBy(f, cx) {
    if (!this.model) return;
    const base = this.flyTo || { k: this.k, cam: this.cam };
    this.fly(base.k * f, base.cam, cx, 200);
  },

  // ⌘0: the whole world, and again back to where you were.
  fitToggle(cx) {
    const b = this.model.bounds,
      kf = this.clampK(this.kFit());
    if (this.back && Math.abs(this.k / kf - 1) < 0.02) {
      const t = this.back;
      this.back = null;
      return this.fly(t.k, t.cam, cx, 300);
    }
    this.back = { k: this.k, cam: { ...this.cam } };
    this.fly(kf, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, cx, 300);
  },

  // A province (or an island) fills the part of the view the panels leave free.
  frameProv(p, cx) {
    this.frameCells(p.cells, cx);
  },

  frameCells(cells, cx, right = 0) {
    const xs = cells.map((c) => c.x),
      ys = cells.map((c) => c.y);
    const ux0 = Math.min(...xs) - 1.2,
      ux1 = Math.max(...xs) + 1.2,
      uy0 = Math.min(...ys) - 1.8,
      uy1 = Math.max(...ys) + 1.6;
    const L = LAY,
      x0 = L.rail + 2 * L.m + 40,
      x1 = this.size.width - 40 - right,
      y0 = 40,
      y1 = this.size.height - (this.cardShown() ? this.cardH() + 2 * L.m : 40);
    const k = this.clampK(Math.min((x1 - x0) / (ux1 - ux0), (y1 - y0) / (uy1 - uy0), HEX_FRAME / G.SQ3));
    const v = this.viewCentre(),
      sx = (x0 + x1) / 2,
      sy = (y0 + y1) / 2;
    this.fly(k, { x: (ux0 + ux1) / 2 - (sx - v.x) / k, y: (uy0 + uy1) / 2 - (sy - v.y) / k }, cx, 300);
  },

  // The camera moves only when it must: a session outside the comfortable part of the view comes to the
  // middle, a little above it so the card does not cover it. `zoom`: from Far, come in to Mid.
  // `still`: jump without the glide (coming out of a session, where the map has just widened under it).
  reveal(e, force, zoom, cx, still) {
    if (!e) return;
    if (zoom && this.band === 0) {
      const k = Math.max(this.k, HEX_REVEAL / G.SQ3);
      return this.fly(k, { x: e.x, y: e.y + 70 / k }, cx, 320);
    }
    const s = this.k,
      o = this.worldOrigin(),
      b = this.model.bounds;
    const sx = o.left + (e.x - b.x0) * s,
      sy = o.top + (e.y - b.y0) * s;
    const x0 = this.railW() + 2 * LAY.m + 90,
      x1 = this.size.width - 90 - (this.horde ? HORDE_W : 0),
      y0 = 110,
      y1 = this.size.height - this.cardH() - 60;
    if (force || sx < x0 || sx > x1 || sy < y0 || sy > y1) {
      this.stopFly();
      this.cam = this.clampCam({ x: e.x, y: e.y + 70 / s });
      this.glideUntil = still ? 0 : Date.now() + 420;
    }
  },

  // The part of the map the islands leave free, in local px: right of the rail, above the card (when it
  // shows), and without the corner of the minimap (a bottom card is taller than the
  // minimap alone).
  freeArea() {
    const L = LAY,
      W = this.size.width,
      H = this.size.height,
      card = this.cardShown(),
      horde = this.horde ? HORDE_W + L.m : 0;
    return {
      x0: this.railW() + 2 * L.m,
      y0: L.m,
      x1: W - L.m - horde,
      y1: H - L.m - (card ? this.cardH() + L.m : 0),
      mini: horde || card ? null : { x: W - 2 * L.m - L.miniW, y: H - 2 * L.m - L.miniH },
    };
  },

  // A session out of view that needs you gets a marker on the free area's border, where the ray from the
  // view's middle to it crosses (inset so the marker and its arrow fit). Markers within EDGE_NEAR px merge
  // into one, the most urgent on top (the queue's order). The merge lane: smaller green ones, only where no
  // marker already stands. At most EDGE_MAX. Each: {x, y, ux, uy (the way out), ents, merge}.
  edgeMarks() {
    const m = this.model;
    if (!m || this.inside || this.showHelp || this.sweep) return [];
    const a = this.freeArea(),
      I = EDGE_INSET,
      s = this.k,
      b = m.bounds,
      o = this.worldOrigin();
    const r = { x0: a.x0 + I, y0: a.y0 + I, x1: a.x1 - I, y1: a.y1 - I };
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return [];
    const mini = a.mini && { x: a.mini.x - I, y: a.mini.y - I };
    const vc = this.viewCentre(),
      c = { x: Math.max(r.x0, Math.min(r.x1, vc.x)), y: Math.max(r.y0, Math.min(r.y1, vc.y)) };
    const shown = (x, y) =>
      x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1 && !(a.mini && x >= a.mini.x && y >= a.mini.y);
    const out = [];
    const place = (e, merge) => {
      const sx = o.left + (e.x - b.x0) * s,
        sy = o.top + (e.y - b.y0) * s;
      if (shown(sx, sy)) return;
      const dx = sx - c.x,
        dy = sy - c.y,
        len = Math.hypot(dx, dy);
      if (len < 1) return;
      let t = Infinity;
      if (dx > 0) t = Math.min(t, (r.x1 - c.x) / dx);
      else if (dx < 0) t = Math.min(t, (r.x0 - c.x) / dx);
      if (dy > 0) t = Math.min(t, (r.y1 - c.y) / dy);
      else if (dy < 0) t = Math.min(t, (r.y0 - c.y) / dy);
      let x = c.x + dx * t,
        y = c.y + dy * t;
      if (mini && x > mini.x && y > mini.y) {
        // into the minimap's corner: stop where the ray meets it
        const te = Math.max(c.x >= mini.x ? 0 : (mini.x - c.x) / dx, c.y >= mini.y ? 0 : (mini.y - c.y) / dy);
        if (te > 0) {
          x = c.x + dx * te;
          y = c.y + dy * te;
        }
      }
      const near = out.find((k) => Math.hypot(k.x - x, k.y - y) < EDGE_NEAR);
      if (near) {
        if (near.merge === merge) near.ents.push(e);
        return;
      }
      if (out.length < EDGE_MAX) out.push({ x, y, ux: dx / len, uy: dy / len, ents: [e], merge });
    };
    for (const e of m.main) if (this.onIsle(e)) place(e, false);
    for (const e of m.merge) if (this.onIsle(e)) place(e, true);
    return out;
  },

  // A marker's click: the session comes into view (from Far, in to Mid) and is selected.
  edgeGo(e, cx) {
    this.select(e, cx, { zoom: true });
  },
};
