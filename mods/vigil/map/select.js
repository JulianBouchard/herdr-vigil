// Selecting, and moving from one to the next.
import { LAY } from "../draw/ui.js";

// Methods of the map (../main.js).
export const select = {
  select(e, cx, o = {}) {
    if (!e) return;
    this.sel = e.id;
    this.prov = e.prov.id;
    this.more = false;
    this.flag = null;
    this.monster = null;
    if (this.inside) return this.enter(e, cx);
    this.reveal(e, o.centre, o.zoom, cx);
    if (cx) this.redraw(cx);
  },

  // A flag in the harbour: its root's card, read-only, in place of a session's.
  selectFlag(id, cx) {
    this.flag = id;
    this.sel = null;
    this.more = false;
    this.monster = null;
    if (cx) this.redraw(cx);
  },

  boardRoot() {
    const f = this.flag && this.model?.board?.byId[this.flag];
    return f ? f.root : null;
  },

  cardShown() {
    return !!((this.sel && this.model?.byId[this.sel]) || this.boardRoot() || this.beast());
  },

  cardH() {
    return this.beast() ? 262 : LAY.card;
  }, // a monster's card is a little taller

  onIsle(e) {
    return !this.isle || e.prov.isle === this.isle;
  },

  railItems() {
    const m = this.model;
    if (!m) return [];
    return m.ring.filter((e) => e.id !== this.inside && this.onIsle(e));
  },

  // ⌥N: visit an island. The camera frames it and
  // Space, ⌘] and the rail keep to it; the same key again (or Esc on the map, or the rail's chip) goes back
  // to all islands and the whole world.
  visitIsle(n, cx) {
    const m = this.model,
      isl = n ? m.islands.find((x) => x.n === n) : null; // your islands only: the others' have no number
    if (n && !isl) return this.say(`There is no island ${n}.`, "bad", cx);
    if (this.inside) this.leave(cx, "an island");
    if (!isl || this.isle === isl.name) {
      this.isle = null;
      const b = m.bounds;
      return this.fly(this.kFit(), { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, cx, 300);
    }
    this.isle = isl.name;
    this.back = null;
    const sel = m.byId[this.sel];
    if (sel && !this.onIsle(sel)) this.sel = null;
    this.frameCells(isl.cells, cx);
    this.say(
      `${isl.name}: ${isl.lit ? isl.lit + " need you here" : "nothing needs you here"}. ${this.mods.isle}${isl.n} again for all islands.`,
      "ok",
      cx,
    );
  },

  cycle(dir, cx) {
    const list = this.railItems();
    if (!list.length)
      return this.say(this.isle ? `Nothing needs you on ${this.isle}. ✦` : "Nothing needs you. ✦", "ok", cx);
    if (this.inside) return this.select(list[dir > 0 ? 0 : list.length - 1], cx);
    const i = list.findIndex((e) => e.id === this.sel);
    const n = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    this.select(list[n], cx, { zoom: true });
  },

  step(dir, cx) {
    const m = this.model,
      wild = this.beast(),
      cur = wild || m.byId[this.sel];
    if (!cur) return this.cycle(1, cx);
    let best = null,
      score = 1e9;
    for (const e of wild ? m.wilds.monsters : m.ents) {
      if (e === cur) continue;
      const dx = e.x - cur.x,
        dy = e.y - cur.y,
        along = dx * dir[0] + dy * dir[1],
        across = Math.abs(dx * dir[1] - dy * dir[0]);
      if (along <= 0.05 || across > along * 1.75) continue;
      const sc = along + across * 1.6;
      if (sc < score) {
        score = sc;
        best = e;
      }
    }
    if (best) wild ? this.selectMonster(best.id, cx) : this.select(best, cx);
  },

  gotoProv(n, cx) {
    const p = this.model.provs.find((x) => x.n === n);
    if (!p) return;
    if (this.isle && p.isle !== this.isle) this.isle = null; // a province on another island: all islands again
    this.prov = p.id;
    this.more = false;
    this.flag = null;
    this.monster = null;
    const e = p.ents.find((x) => x.lit) || p.ents.find((x) => x.state === "needs") || p.ents[0];
    this.sel = e ? e.id : null;
    this.frameProv(p, cx);
    if (!e) this.say(`${p.name} is empty.`, "ok", cx);
    this.redraw(cx);
  },

  gotoNum(n, cx) {
    const m = this.model,
      p = m.provOf[this.prov] || m.byId[this.sel]?.prov;
    const e = p?.ents[n - 1];
    if (e) this.select(e, cx, { zoom: true });
  },
};
