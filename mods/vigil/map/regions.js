// Regions: their menu, their size, moving them by hand.
import { InputState } from "gpui-base";
import { movable } from "./parts.js";
import * as G from "../model/geo.js";
import * as M from "../model/model.js";
import * as Placing from "../model/placing.js";

// Methods of the map (../main.js).
export const regions = {
  openMenu(p, ev, cx) {
    if (!movable(p) || this.inside) return;
    this.closeMenu(null);
    this.menu = { id: p.id, x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y, sub: null, text: null };
    this.prov = p.id;
    this.redraw(cx);
  },

  closeMenu(cx) {
    const t = this.menu?.text;
    if (t) {
      try {
        t.state.release();
      } catch {}
    }
    this.menu = null;
    if (t) {
      try {
        this.h.focus();
      } catch {}
    }
    if (cx) this.redraw(cx);
  },

  menuSub(sub, cx) {
    if (this.menu && this.menu.sub !== sub) {
      this.menu.sub = sub;
      this.redraw(cx);
    }
  },

  // Right-click on a crew member: what the keys do to it (go in, seen, sleep, park, its PR, a line to send,
  // we're done here), each row with its key.
  openSessionMenu(e, ev, cx) {
    this.closeMenu(null);
    this.menu = {
      ent: e.id,
      x: ev.position.x - this.origin.x,
      y: ev.position.y - this.origin.y,
      sub: null,
      text: null,
    };
    this.sel = e.id;
    this.prov = e.prov.id;
    this.flag = null;
    this.more = false; // its card, the camera stays
    this.redraw(cx);
  },

  // Right-click on the sea (any hex outside every province): a small menu with "New region here".
  openSeaMenu(at, ev, cx) {
    this.closeMenu(null);
    this.menu = { sea: at, x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y, sub: null, text: null };
    this.redraw(cx);
  },

  // Rename, New island and New region take a line of text, typed in the menu itself.
  menuText(kind, cx) {
    const m = this.menu,
      p = m && !m.sea && this.model.provOf[m.id];
    if (!p && !(m?.sea && kind === "region")) return;
    const state = InputState.new(
      kind === "rename"
        ? { value: p.name, placeholder: "Region name" }
        : { placeholder: kind === "region" ? "Region name" : "Island name" },
    );
    state.on("submit", (_e, cx) => {
      const v = state.value().trim();
      if (!v) return;
      this.closeMenu(cx);
      if (kind === "region") this.newRegion(m.sea, v, cx);
      else if (kind === "rename") {
        if (v !== p.name) this.run(["region", "rename", p.id, v], cx, { ok: `${p.name} is ${v} now.` });
      } else this.regionIsland(p, v, cx);
    });
    m.text = { kind, state };
    m.sub = null;
    this.redraw(cx);
    cx.timer.after(30, () => {
      try {
        state.focus();
      } catch {}
    });
  },

  // A new region centred on hex `at` (the sea you right-clicked): `atlas region add`, then pinned there with
  // `atlas region move` (and `atlas region island` when the nearest land is another island's), all through
  // the write queue. Refused when its default size would cover another province. Until the pin is read
  // back, the map does not pin it anywhere else.
  newRegion(at, name, cx) {
    const R = 2,
      m = this.model,
      x = this.clashAt(null, at, R);
    if (x) return this.say(`A region there would cover ${x.name}: right-click open sea further out.`, "bad", cx);
    const [ux, uy] = G.px(at[0], at[1]);
    let isle = m.islands[0],
      best = Infinity;
    for (const isl of m.islands)
      if (!isl.remote)
        for (const c of isl.cells) {
          const d = (c.x - ux) ** 2 + (c.y - uy) ** 2;
          if (d < best) {
            best = d;
            isle = isl;
          }
        }
    const guess =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "region"; // atlas's id for it
    this.placing.add(guess);
    cx.spawn(async (cx) => {
      const fail = (r) => {
        this.say(
          (r.stderr || r.stdout || "atlas failed")
            .trim()
            .split("\n")
            .pop()
            .replace(/^atlas: /, ""),
          "bad",
          cx,
        );
      };
      const r = await this.write(["region", "add", name]);
      const id = r.code === 0 ? (r.stdout || "").trim().split("\n").pop().trim() : "";
      if (!id) {
        this.placing.delete(guess);
        fail(r);
        this.redraw(cx);
        return this.refresh(cx);
      }
      this.placing.add(id);
      const steps = [
        ...(isle !== m.islands[0] ? [["region", "island", id, isle.name]] : []),
        ["region", "move", id, String(at[0]), String(at[1])],
      ];
      for (const args of steps) {
        const w = await this.write(args);
        if (w.code !== 0) {
          this.placing.delete(id);
          this.placing.delete(guess);
          fail(w);
          this.redraw(cx);
          return this.refresh(cx);
        }
      }
      if (guess !== id) this.placing.delete(guess);
      this.say(`${name}: a new region, pinned here.` + (isle !== m.islands[0] ? ` (on ${isle.name})` : ""), "ok", cx);
      this.redraw(cx);
      this.refresh(cx);
    });
  },

  // A province's discs: the one that would share a hex with a disc of radius R at c.
  clashAt(p, c, R) {
    return this.model.provs.find((x) => x !== p && G.hdist(c[0] - x.c[0], c[1] - x.c[1]) <= R + x.R) || null;
  },

  regionSize(p, d, cx) {
    const R = p.R + d;
    this.closeMenu(cx);
    if (!Placing.SIZES.includes(R))
      return this.say(`${p.name} is as ${d > 0 ? "large" : "small"} as a region gets.`, "bad", cx);
    if (d > 0) {
      const x = this.clashAt(p, p.c, R);
      if (x) return this.say(`${p.name} would cover ${x.name}: move it first.`, "bad", cx);
    } else {
      const plan = this.shrinkPlan(p, R);
      if (plan.err) return this.say(plan.err, "bad", cx);
      if (plan.moves.length) {
        // the rim's sessions first (their new hexes are inside it today too), then the size
        const n = plan.moves.length;
        return this.runAll(
          [
            { args: ["place", "--batch"], stdin: JSON.stringify(plan.moves.map(({ nick, ...x }) => x)) },
            ["region", "size", p.id, String(R)],
          ],
          cx,
          `${p.name}: size ${R}; ${n > 1 ? n + " sessions" : plan.moves[0].nick} moved in from the rim.`,
        );
      }
    }
    this.run(["region", "size", p.id, String(R)], cx, { ok: `${p.name}: size ${R}.` });
  },

  // Shrinking a region to radius R: the sessions on the rim it loses move to the nearest free hex that stays
  // (nearest first, ties by the session's then the hex's row and column), the rest stay where they stand.
  // Hexes that stay are worked out by laying the map out at the new size (a lake may appear where the rim
  // was inland); lakes hold no crew member. Refused only when the sessions do not fit.
  shrinkPlan(p, R) {
    const snap = { ...this.snap, regions: this.snap.regions.map((r) => (r.id === p.id ? { ...r, size: R } : r)) };
    const q = M.build(snap, this.liveMap(), Date.now() / 1000).provOf[p.id];
    const mine = p.ents.filter((e) => e.region === p.id),
      at = (e) => G.key(e.cell.lq, e.cell.lr);
    const stay = mine.filter((e) => G.hdist(e.cell.lq, e.cell.lr) <= R),
      cut = mine.filter((e) => G.hdist(e.cell.lq, e.cell.lr) > R);
    if (!cut.length || !q) return { moves: [] };
    const held = new Set(stay.map(at));
    const keep = q.cells.filter((c) => !c.lake || held.has(G.key(c.lq, c.lr))); // hexes a crew member can stand on
    const free = keep.filter((c) => !held.has(G.key(c.lq, c.lr)));
    if (mine.length > keep.length)
      return {
        err: `${p.name} has ${mine.length} sessions but would have ${keep.length} free hex${keep.length === 1 ? "" : "es"}.`,
      };
    const pairs = [];
    cut.forEach((e, i) => {
      const [x0, y0] = G.px(e.cell.lq, e.cell.lr);
      free.forEach((c, j) => {
        const [x, y] = G.px(c.lq, c.lr);
        pairs.push([Math.round(((x - x0) ** 2 + (y - y0) ** 2) * 1e6), i, c.lr, c.lq, j]);
      });
    });
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
    const done = new Set(),
      used = new Set(),
      moves = [];
    for (const [, i, , , j] of pairs) {
      if (done.has(i) || used.has(j)) continue;
      done.add(i);
      used.add(j);
      moves.push({ session: cut[i].id, region: p.id, x: free[j].lq, y: free[j].lr, nick: cut[i].nick });
    }
    return { moves };
  },

  // A number swaps: every region keeps the number it shows now (stored first), then the two trade.
  regionNumber(p, n, cx) {
    this.closeMenu(cx);
    if (p.n === n) return;
    const m = this.model,
      h = m.provs.find((x) => x.n === n),
      list = [];
    for (const x of m.provs) if (movable(x) && !x.number && x.n) list.push(["region", "number", x.id, String(x.n)]);
    list.push(["region", "number", p.id, String(n)]);
    if (h && movable(h) && p.n) list.push(["region", "number", h.id, String(p.n)]);
    this.runAll(
      list,
      cx,
      `${p.name} is ${this.mods.big}${n} now` + (h && p.n ? `, ${h.name} ${this.mods.big}${p.n}.` : "."),
    );
  },

  regionRemove(p, cx) {
    this.closeMenu(cx);
    const n = p.ents.length;
    if (n)
      return this.say(
        `${p.name} still has ${n} session${n > 1 ? "s" : ""}: move ${n > 1 ? "them" : "it"} out first.`,
        "bad",
        cx,
      );
    this.run(["region", "rm", p.id], cx, { ok: `${p.name} removed.` });
  },

  regionColor(p, cx) {
    this.closeMenu(cx);
    this.run(["region", "color", p.id], cx, { ok: `${p.name} has a new colour.` });
  },

  regionBiome(p, b, cx) {
    this.closeMenu(cx);
    this.run(["region", "biome", p.id, ...(b ? [b] : [])], cx, {
      ok: b ? `${p.name}: ${b}.` : `${p.name}: the map's nature again.`,
    });
  },

  // To another island: its first free spot there (a new island: right of all land), pinned at once.
  regionIsland(p, name, cx) {
    this.closeMenu(cx);
    const m = this.model,
      main = m.islands[0].name;
    if (name === p.isle) return;
    const c = Placing.spotOn(m, name, p.R, p);
    this.runAll(
      [
        ["region", "island", p.id, ...(name === main ? [] : [name])],
        ["region", "move", p.id, String(c[0]), String(c[1])],
      ],
      cx,
      `${p.name} moved to ${name}.`,
    );
  },

  park(e, cx) {
    if (this.theirs(e, cx)) return;
    this.run([e.parked ? "unpark" : "park", e.id], cx, {
      ok: e.parked ? `${e.nick} is back from the Fallows.` : `${e.nick} parked on the Fallows.`,
    });
  },

  // Drop a crew member on a hex: a swap when it is taken. Into the Fallows parks it, out of it unparks it (atlas
  // does both with the placement).
  moveTo(e, c, cx) {
    if (!c || !e.cell || c === e.cell || this.theirs(e, cx)) return;
    if (c.prov.remote) return this.say(`That is ${c.prov.player}'s island.`, "bad", cx);
    const items = [{ session: e.id, region: c.prov.id, x: c.lq, y: c.lr }],
      other = c.ent;
    if (other && other !== e) items.push({ session: other.id, region: e.cell.prov.id, x: e.cell.lq, y: e.cell.lr });
    this.run(["place", "--batch"], cx, {
      stdin: JSON.stringify(items),
      ok: `${e.nick} → ${c.prov.name}` + (other ? ` (swapped with ${other.nick})` : ""),
    });
  },

  carry(dir, cx) {
    const e = this.model.byId[this.sel];
    if (!e) return;
    const d = dir[0]
      ? dir[0] > 0
        ? [1, 0]
        : [-1, 0]
      : dir[1] < 0
        ? e.cell.r % 2
          ? [0, -1]
          : [1, -1]
        : e.cell.r % 2
          ? [-1, 1]
          : [0, 1];
    const c = this.model.cells.get(G.key(e.cell.q + d[0], e.cell.r + d[1]));
    if (!c) return this.say("Sea. Sessions live on land.", "bad", cx);
    this.moveTo(e, c, cx);
  },

  // Drag a region by its name (or ⇧-drag its land) to a new spot: its sessions keep their hexes in it. A
  // drop on another island's water or land moves it to that island. A drop that would cover another
  // province is refused; nothing else ever moves. Writes `atlas region move` (and `atlas region island`)
  // through the write queue.
  // fromChild: the press came from the region's name label, whose local_position is relative to the
  // label, not the map; measure from the window position instead and leave the map origin alone.
  regionPress(p, ev, fromChild) {
    if (!this.model || this.inside || !movable(p)) return;
    if (this.menu) this.closeMenu(null);
    const pt = fromChild ? { x: ev.position.x - this.origin.x, y: ev.position.y - this.origin.y } : this.local(ev),
      u = this.toUnit(pt.x, pt.y),
      [q, r] = G.pxToHex(u.x, u.y);
    this.stopFly();
    this.rpress = { id: p.id, off: [q - p.c[0], r - p.c[1]], x: pt.x, y: pt.y };
    this.rdrag = null;
  },

  regionMove(pt, cx) {
    const rp = this.rpress,
      p = this.model.provOf[rp.id];
    if (!p) {
      this.rpress = null;
      return;
    }
    if (!this.rdrag && Math.hypot(pt.x - rp.x, pt.y - rp.y) < 6) return;
    const u = this.toUnit(pt.x, pt.y),
      [q, r] = G.pxToHex(u.x, u.y),
      c = [q - rp.off[0], r - rp.off[1]];
    if (this.rdrag && this.rdrag.c[0] === c[0] && this.rdrag.c[1] === c[1]) return;
    this.rdrag = { id: p.id, c, ...this.regionTarget(p, c) };
    this.redraw(cx);
  },

  // Where a region would land with its centre on hex c: its hexes, whether they are free, and its island
  // (the one with land nearest to c, its own hexes aside).
  regionTarget(p, c) {
    const m = this.model,
      cells = G.disc(p.R).map(([a, b]) => [c[0] + a, c[1] + b]);
    const hit = cells.map(([q, r]) => m.cells.get(G.key(q, r))).find((x) => x && x.prov !== p);
    const [cx0, cy0] = G.px(c[0], c[1]);
    let isle = null,
      best = Infinity;
    for (const isl of m.islands)
      for (const x of isl.remote ? [] : isl.cells) {
        // never onto another player's island
        if (x.prov === p) continue;
        const d = (x.x - cx0) ** 2 + (x.y - cy0) ** 2;
        if (d < best) {
          best = d;
          isle = isl;
        }
      }
    isle = isle || m.islands.find((x) => x.name === p.isle);
    return { cells, ok: !hit, clash: hit ? hit.prov : null, isle };
  },

  regionDrop(cx) {
    const rp = this.rpress,
      t = this.rdrag,
      m = this.model;
    this.rpress = null;
    this.rdrag = null;
    this.redraw(cx);
    const p = t && m.provOf[rp.id];
    if (!p) return;
    if (!t.ok) return this.say(`${p.name} would cover ${t.clash.name}: drop it on open ground or sea.`, "bad", cx);
    const moveIsle = t.isle && t.isle.name !== p.isle;
    if (!moveIsle && t.c[0] === p.c[0] && t.c[1] === p.c[1]) return;
    this.runAll(
      [
        ...(moveIsle ? [["region", "island", p.id, ...(t.isle === m.islands[0] ? [] : [t.isle.name])]] : []),
        ["region", "move", p.id, String(t.c[0]), String(t.c[1])],
      ],
      cx,
      `${p.name} moved` + (moveIsle ? ` to ${t.isle.name}` : "") + ".",
    );
  },

  railClick(e, ev, cx) {
    if (this.inside) return this.enter(e, cx);
    if (ev && ev.click_count >= 2) return this.enter(e, cx);
    this.select(e, cx, { zoom: true });
  },
};
