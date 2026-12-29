// Tickets as monsters: the selected one and the overview (draw/cinders.js, draw/horde.js).
import { hasWilds, hitWilds } from "../draw/cinders.js";
import { crewH } from "../draw/crew.js";
import { HORDE_W } from "../draw/horde.js";
import { LAY } from "../draw/ui.js";
import * as G from "../model/geo.js";

// Methods of the map (../main.js).
export const tickets = {
  beast() {
    const w = this.model?.wilds;
    return (this.monster && w?.byId[this.monster]) || null;
  },

  // A monster: its card, and the camera comes when it is out of view (from Far, in to Mid).
  selectMonster(id, cx) {
    const w = this.model?.wilds,
      b = w?.byId[id];
    if (!b) return;
    this.monster = id;
    this.sel = null;
    this.flag = null;
    this.more = false;
    this.reveal(b, false, true, cx);
    if (cx) this.redraw(cx);
  },

  // The overview (v, or a click on the volcano): the camera frames the island beside it; again, both go back.
  toggleHorde(cx) {
    const w = this.model?.wilds;
    if (this.horde) return this.closeHorde(cx);
    if (!w)
      return this.say(
        this.alone ? "Tickets come with atlas." : "No tickets here yet: `atlas tickets` says how to set them up.",
        "bad",
        cx,
      );
    this.closeMenu(null);
    this.showHelp = false;
    this.sweep = null;
    this.horde = true;
    this.frameCells(w.cells, cx, HORDE_W + LAY.m);
    this.redraw(cx);
  },

  closeHorde(cx) {
    this.horde = false;
    if (cx) this.redraw(cx);
  },

  setHordeTab(tab, cx) {
    this.hordeTab = tab;
    this.redraw(cx);
  },

  goFighter(id, cx) {
    this.enter(this.model.byId[id], cx);
  },

  wildAt(lx, ly) {
    const w = this.model.wilds;
    if (!w || !hasWilds()) return null;
    const u = this.toUnit(lx, ly);
    if (u.x < w.x0 || u.x > w.x1 || u.y < w.y0 - 1 || u.y > w.y1) return null;
    return hitWilds(this, w, u.x, u.y, this.k, this.band === 0 ? this.k * 0.95 : crewH(this.k * G.SQ3));
  },

  clickWild(hit, twice, cx) {
    if (hit.fighter && twice) return this.enter(hit.fighter, cx);
    if (hit.fighter) {
      this.sel = hit.fighter.id;
      this.prov = hit.fighter.prov.id;
      this.monster = null;
      this.flag = null;
      return;
    } // its card; the camera stays at the fight
    if (hit.monster) return twice ? this.openUrl(hit.monster.url, cx) : this.selectMonster(hit.monster.id, cx);
    if (hit.camp) {
      const top = this.model.wilds.monsters
        .filter((b) => b.camp === hit.camp.id)
        .sort((a, b) => b.reports - a.reports)[0];
      return top && this.selectMonster(top.id, cx);
    }
    if (hit.peak && !twice) return this.toggleHorde(cx);
  },
};
