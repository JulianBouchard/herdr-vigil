// The regions' borders, and in the tactical view their ground: a view of its own under the map. Painting a
// path costs the app about as much as fifty other elements, and these paths are in % of the world, so they
// follow every pan and zoom by themselves; the view draws again only when what it shows changes.
import { div, PathBuilder, View } from "gpui-kit";
import * as G from "../model/geo.js";
import { bannerOf } from "../model/scene.js";
import { Signal } from "../map/signal.js";
import { HEX, ROUND } from "./tactic.js";

const LAND = "#141f2a",
  LAKE = "#153345";
const TRACE_MS = 12; // the app cuts a draw off after about 50 ms: past this the rest waits for the next one
const WANT = { m: null },
  ASKED = new Signal(); // what the map asks for (askUnder), and that it did
const MADE = { of: null, loops: new Map(), edge: new Map(), last: new Map(), tiles: new Map() }; // last: a region's lines as drawn before, kept until those of a new zoom step are traced
let drawn = null,
  ids = new Set(); // the key of what stands complete; the regions asked for last

const dull = (p) => p.asleep || p.muted || p.kind === "fallows";
const lineStep = (s) => (s < 14 ? 0 : s < 32 ? 1 : s < 70 ? 2 : 3);

export const behind = () => !!WANT.m && drawn !== WANT.key;

// Called by the map's draw: which regions, at which zoom step. A region counts from half a screen away, so
// its lines are there before it is; during a glide those it left stay.
export function askUnder(v, m, mapKey) {
  const s = v.k,
    b = m.bounds,
    { left, top } = v.worldOrigin(),
    dx = v.size.width / 2,
    dy = v.size.height / 2,
    step = lineStep(s);
  const x0 = b.x0 + (-left - dx) / s,
    x1 = b.x0 + (v.size.width - left + dx) / s,
    y0 = b.y0 + (-top - dy) / s,
    y1 = b.y0 + (v.size.height - top + dy) / s;
  const gliding = Date.now() < v.glideUntil;
  const regions = m.provs.filter(
    (p) => (gliding && ids.has(p.id)) || p.cells.some((c) => c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1),
  );
  ids = new Set(regions.map((p) => p.id));
  const key = [
    mapKey,
    step,
    v.prov,
    !!v.tactic,
    regions.map((p) => p.id + (p.asleep ? "z" : p.muted ? "m" : "") + bannerOf(p)).join(),
  ].join("|");
  Object.assign(WANT, { key, mapKey, m, regions, step, focus: v.prov, tactic: !!v.tactic });
  if (behind()) ASKED.fire();
}

function paths() {
  const { m, regions, step, focus, tactic } = WANT,
    out = [],
    began = Date.now(),
    late = () => Date.now() - began > TRACE_MS;
  if (MADE.of !== WANT.mapKey)
    Object.assign(MADE, { of: WANT.mapKey, loops: new Map(), edge: new Map(), last: new Map(), tiles: new Map() });
  const b = m.bounds,
    bw = b.x1 - b.x0,
    bh = b.y1 - b.y0,
    P = ([x, y]) => [`${(((x - b.x0) / bw) * 100).toFixed(3)}%`, `${(((y - b.y0) / bh) * 100).toFixed(3)}%`];
  const put = (path, color) =>
    out.push(globalThis.window.paint_path(path, color).absolute().left(0).top(0).size_full());
  const loopsOf = (p) => MADE.loops.get(p.id) || MADE.loops.set(p.id, G.groundLoops(p.cells)).get(p.id);
  let whole = true;
  if (tactic)
    for (const p of regions) {
      // the board: a region's ground, and on it its hexes in its colour
      if (!MADE.tiles.has(p.id)) {
        if (late()) {
          whole = false;
          continue;
        }
        let base = PathBuilder.fill(),
          land = PathBuilder.fill(),
          wet = null;
        for (const loop of loopsOf(p)) base = base.add_polygon(loop.map(P), true);
        for (const c of p.cells) {
          const hex = G.softened(G.hexPoints(c.x, c.y, HEX), ROUND).map(P);
          if (c.water) wet = (wet || PathBuilder.fill()).add_polygon(hex, true);
          else land = land.add_polygon(hex, true);
        }
        MADE.tiles.set(p.id, { base: base.build(), land: land.build(), wet: wet?.build() });
      }
      const t = MADE.tiles.get(p.id);
      put(t.base, LAND);
      put(t.land, bannerOf(p) + (dull(p) ? "1a" : p.id === focus ? "4d" : "33"));
      if (t.wet) put(t.wet, LAKE);
    }
  else
    for (const p of regions)
      if (p.asleep) {
        // an island whose player is away lies in shade
        let pb = PathBuilder.fill();
        for (const loop of loopsOf(p)) pb = pb.add_polygon(loop.map(P), true);
        put(pb.build(), "#0a162673");
      }
  // each region's border: a bright line with its colour glowing inward, brightest for the region in focus
  // (on the board one clean line round the hexes, whose ground has the colour already)
  const w = [1.6, 2.2, 3, 3.6][step] * (tactic ? 0.75 : 1);
  for (const p of regions) {
    if (p.kind === "harbour") continue;
    const on = p.id === focus,
      id = p.id + ":" + step + (on ? "+" : "") + (tactic ? "t" : "");
    if (!MADE.edge.has(id) && late()) whole = false;
    else {
      const line = (inset, width) => {
        let pb = PathBuilder.stroke(width);
        for (const loop of loopsOf(p)) {
          const l = G.insetLoop(loop, inset);
          pb = pb.add_polygon((tactic ? G.softened(l, ROUND) : l).map(P), true);
        }
        return pb.build();
      };
      if (!MADE.edge.has(id))
        MADE.edge.set(
          id,
          tactic
            ? [[line(0.012, w), on ? "ff" : "b3"]]
            : [
                [line(0.05 + (2.8 * w) / 90, w * 3.4), on ? "5c" : "36"],
                [line(0.05, w + 2), null],
                [line(0.05, w * (on ? 1.15 : 0.9)), on ? "ff" : "d9"],
              ],
        );
      MADE.last.set(p.id, MADE.edge.get(id));
    }
    const color = dull(p) ? "#a9a296" : bannerOf(p);
    for (const [path, alpha] of MADE.last.get(p.id) || []) put(path, alpha ? color + alpha : "#0a121a8c");
  }
  return { out, whole };
}

export class Under extends View {
  // It redraws itself. From the map, cx.notify(view) throws until Herdr has painted a frame with the view in it
  // ("expects a live Entity from the current application"), which ended the task that asked, and with it every
  // later redraw: the borders stayed where the map had first been.
  init(_p, cx) {
    const draw = (cx) => {
      if (behind()) cx.notify();
    };
    cx.spawn(async (cx) => {
      for (;;) {
        await ASKED.next();
        await cx.sleep(0);
        draw(cx);
      }
    });
    cx.timer.every(1000, draw); // in case a call is lost
  }
  render() {
    const { out, whole } = WANT.m ? paths() : { out: [], whole: true },
      el = div().size_full().relative().children(out);
    drawn = whole && WANT.m ? WANT.key : null; // only now: a draw the app cut off on the way counts for nothing
    if (!whole) ASKED.fire();
    return el;
  }
}
