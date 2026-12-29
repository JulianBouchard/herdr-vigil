// The landscape: the baked land and what moves on it. The land, its settlements, the sea and the clouds are
// pictures rendered on this computer by renderer/ from the scene (scene.js); this file lays them out for the
// camera and gives them life with Herdr's native loops, so nothing here redraws on a timer.
// Without a baked land (`v.land` null) world.js draws its flat hexes instead.
import { div, svg } from "gpui-kit";
import { siteOf, siteKey } from "../model/scene.js";
import { LAP, box, pic } from "./pic.js";
import { sweep, turning } from "./moving.js";

const ART = "mods/vigil/art/";
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const swing = (from, to, period, easing = "ease-in-out") => ({ from, to, period, easing });

// The hour's light: 0 by day, 1 at night, with the warm half hours between.
function skyAt(hour) {
  const night = hour < 5 ? 1 : hour < 7 ? (7 - hour) / 2 : hour < 17.5 ? 0 : hour < 19.5 ? (hour - 17.5) / 2 : 1;
  return { night, dusk: 1 - Math.abs(night * 2 - 1) };
}
const hourNow = (v) => {
  if (v.hour != null) return v.hour;
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

// Which baked size suits the zoom: its pixels per unit against the screen's (two per point).
export const levelFor = (man, s) => {
  for (let l = man.levels - 1; l > 0; l--) if (man.ppu / 2 ** l >= s * 2 * 0.8) return l;
  return 0;
};

function sea(v, man, s, view, night) {
  const U = 2 ** Math.round(Math.log2(760 / s)),
    size = U * s,
    out = [],
    drift = size * 0.16;
  const tiles = (file, pad) => {
    const els = [];
    for (let i = Math.floor(view.x0 / U - pad); i * U < view.x1 + pad * U; i++)
      for (let j = Math.floor(view.y0 / U - pad); j * U < view.y1 + pad * U; j++) {
        els.push(pic(v.land.dir + file, (i * U - view.bx) * s, (j * U - view.by) * s, size + LAP, size + LAP, 1024));
      }
    return els;
  };
  const layer = (els) => box(div(), 0, 0, 1, 1).children(els);
  out.push(layer(tiles(man.sea, 0)));
  const k = 1 - 0.45 * night;
  out.push(
    layer(tiles(man.glints[0], 0.16))
      .loop("left", swing(-drift, drift, 34000))
      .loop("opacity", swing(0.25 * k, 0.9 * k, 7300)),
  );
  out.push(
    layer(tiles(man.glints[1], 0.16))
      .loop("left", swing(drift, -drift, 41000))
      .loop("top", swing(-drift * 0.3, drift * 0.3, 23000))
      .loop("opacity", swing(0.9 * k, 0.25 * k, 5900)),
  );
  return out;
}

const inView = (c, view, pad = 0) =>
  c.x < view.x1 + pad && c.x + c.size > view.x0 - pad && c.y < view.y1 + pad && c.y + c.size > view.y0 - pad;
function ground(v, man, s, view) {
  const at = levelFor(man, s),
    chunkPx = (man.ppu * man.chunks[0].size) / 2 ** man.chunks[0].level,
    out = [],
    put = (c) =>
      out.push(
        pic(v.land.dir + c.file, (c.x - view.bx) * s, (c.y - view.by) * s, c.size * s + LAP, c.size * s + LAP, chunkPx),
      );
  // a coarse picture of the whole world stays below: a finer one appears over it once it is read
  // (the coarsest is the minimap's, so it is always read already)
  const under = at < man.levels - 2 ? man.levels - 2 : man.levels - 1;
  const was = v.landWas && Date.now() < v.landWas.until ? v.landWas.man : null;
  if (was && was.ppu === man.ppu) for (const c of was.chunks) if (c.level === at && inView(c, view)) put(c);
  if (at < under) for (const c of man.chunks) if (c.level === under && inView(c, view)) put(c);
  for (const c of man.chunks) if (c.level === at && inView(c, view)) put(c);
  if (s < 9) return out;
  const far = s <= 23 && man.foam.some((f) => f.level) ? 1 : 0,
    foam = man.foam.filter((f) => (f.level || 0) === far && inView(f, view));
  const surf = [
    [0.12, 1, 5200],
    [1, 0.05, 5200],
  ];
  surf.forEach(([from, to, period], phase) => {
    const els = foam
      .filter((f) => f.files[phase])
      .map((f) =>
        pic(v.land.dir + f.files[phase], (f.x - view.bx) * s, (f.y - view.by) * s, f.size * s, f.size * s, 720),
      );
    if (els.length)
      out.push(
        box(div(), 0, 0, 1, 1)
          .children(els)
          .loop("opacity", swing(from, to, period)),
      );
  });
  return out;
}

// ------------------------------------------------------------------ settlements
const BUILT = { of: null, map: new Map() };
function builtOf(man, e) {
  if (BUILT.of !== man) {
    BUILT.of = man;
    BUILT.map = new Map(man.towns.map((t) => [siteKey(t), t]));
  }
  const t = siteOf(e);
  for (let level = t.level; level >= 0; level--) {
    const b = BUILT.map.get(siteKey({ ...t, level }));
    if (b) return b;
  } // until its own is baked: the next smaller one
  return null;
}
const smokes = (e) => e.state === "working";
function towns(v, m, man, s, X, Y, seen, sky) {
  if (v.band === 0) return []; // under the sessions' markers there
  const out = [],
    i = s >= 62 ? 0 : s >= 30 ? 1 : 2,
    w = man.span * s,
    px = (man.span * man.ppu) / 2 ** i,
    dragged = v.drag?.moved ? v.drag.id : null;
  for (const e of m.ents.slice().sort((a, b) => a.y - b.y)) {
    if (!seen(X(e.x), Y(e.y))) continue;
    const b = builtOf(man, e);
    if (!b) continue;
    const x = X(e.x) - man.left * s,
      y = Y(e.y) - man.up * s,
      awake = e.state !== "dormant" && e.state !== "parked",
      faint = dragged === e.id ? 0.35 : e.asleep ? 0.6 : 1;
    out.push(pic(v.land.dir + b.files[i], x, y, w, w, px).opacity(faint));
    // a camp's fire burns by day too (lamps() lights the windows at night); out where nobody is awake
    const lit = awake && sky.night < 0.5 && b.level === 0 ? 0.75 * faint : 0;
    if (lit > 0.02) {
      out.push(
        pic(v.land.dir + b.glow[i], x, y, w, w, px).loop(
          "opacity",
          swing(lit * 0.62, lit, 1900 + (e.cell.seed % 1300)),
        ),
      );
    }
    // chimney smoke while it works: puffs swelling and sinking back, each at its own pace, larger the higher
    if (smokes(e) && s >= 34) {
      const puffX = X(e.x) + s * (0.02 + 0.12 * (((e.cell.seed >>> 4) % 3) - 1)),
        py = Y(e.y) - s * (b.level ? 0.56 : 0.2),
        dim = 1 - 0.45 * sky.night;
      for (let i = 0; i < 4; i++) {
        const d = s * (0.11 + 0.055 * i),
          at = py - s * 0.115 * i;
        out.push(
          pic(ART + "puff.svg", puffX + s * 0.035 * i - d / 2, at - d / 2, d, d)
            .loop("top", swing(at - d / 2 + s * 0.05, at - d / 2 - s * 0.07, 2300 + i * 610))
            .loop("opacity", swing((0.3 - 0.05 * i) * dim, (0.85 - 0.16 * i) * dim, 1900 + i * 470)),
        );
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ what else lives here: gulls, ships, mills, clouds, a compass
// The baker picks where they live (renderer/src/wild.rs); here they only move.
function wildlife(man, s, X, Y, seen, sky) {
  const at = man.wild,
    out = [];
  if (at.rose && s < 60) {
    const r = s * 3.1;
    out.push(
      box(svg(ART + "compass.svg"), X(at.rose[0]) - r / 2, Y(at.rose[1]) - r / 2, r, r)
        .text_color("#cfe6f0")
        .opacity(0.3),
    );
  }
  if (s >= 14)
    at.ships.forEach(([px, py], i) => {
      const w = Math.max(16, s * 0.62),
        h = w * (60 / 64),
        x = X(px),
        y = Y(py),
        way = s * (0.8 + 0.25 * (i % 3)) * (i % 2 ? -1 : 1);
      if (!seen(x, y)) return;
      out.push(
        box(div(), 0, 0, w, h)
          .loop("left", swing(x - w / 2 - way, x - w / 2 + way, 64000 + i * 9000))
          .loop("top", swing(y - h / 2 - s * 0.1, y - h / 2 + s * 0.1, 29000 + i * 5000))
          .child(pic(ART + "ship.svg", 0, 0, w, h).loop("top", swing(-h * 0.02, h * 0.03, 2600 + i * 310))),
      );
    });
  // gulls glide on a slow figure of eight and beat their wings; over land and sea, under everything you read
  if (s >= 20 && sky.night < 0.6)
    at.gulls.forEach(([px, py], i) => {
      const r = Math.max(34, Math.min(78, s * 0.62)),
        x = X(px) - r / 2,
        y = Y(py) - r / 2,
        way = s * (0.9 + 0.2 * (i % 3)) * (i % 2 ? -1 : 1),
        beat = 1100 + (i % 4) * 170;
      if (!seen(x, y)) return;
      out.push(
        box(div(), x, y, r, r)
          .loop("left", swing(x - way, x + way, 15000 + i * 1900))
          .loop("top", swing(y - s * 0.35, y + s * 0.35, 9100 + i * 1300))
          .children(
            sweep(
              [0, 1, 2, 3, 4].map((n) => box(svg(`${ART}gull-${n}.svg`), 0, 0, r, r).text_color("#ffffff")),
              beat,
            ),
          ),
      );
    });
  return out;
}
// The edges of the view fall off a little into the dark, like a table's.
export function vignette(v) {
  const W = v.size.width,
    H = v.size.height,
    out = [];
  for (let x = 0; x < W; x += 2400)
    out.push(
      pic(ART + "shade-top.svg", x, 0, 2400, 120, 800),
      pic(ART + "shade-bottom.svg", x, H - 120, 2400, 120, 800),
    );
  for (let y = 0; y < H; y += 1600)
    out.push(pic(ART + "shade-left.svg", 0, y, 200, 1600, 50), pic(ART + "shade-right.svg", W - 200, y, 200, 1600, 50));
  return out;
}
function mills(man, s, X, Y, seen) {
  if (s < 36) return []; // smaller, nobody sees them turn
  const r = s * 0.34;
  return (man.mills || [])
    .filter(([x, y]) => seen(X(x), Y(y)))
    .map(([x, y]) => turning("sails", X(x) - r / 2, Y(y) - r / 2, r, "#f3ead6"));
}
// Clouds drift over the open country and thin out as the camera comes down through them; their shadows stay.
function clouds(v, man, s, X, Y, seen, sky) {
  const out = [],
    over = clamp((78 - s) / 46) * (0.92 - 0.45 * sky.night),
    under = 0.3 * (1 - 0.8 * sky.night);
  man.wild.clouds.forEach(([px, py], i) => {
    const [file, dark] = man.clouds[i % man.clouds.length],
      w = s * (3.4 + 0.9 * (i % 3)),
      h = w * (560 / 960),
      x = X(px) - w / 2,
      y = Y(py) - h / 2,
      way = s * 1.3 * (i % 2 ? -1 : 1),
      t = 210000 + i * 17000;
    if (!seen(x + w / 2, y + h / 2, w)) return;
    if (under > 0.02)
      out.push(
        pic(v.land.dir + dark, 0, y + s * 0.95, w, h, 240)
          .opacity(under)
          .loop("left", swing(x + s * 0.8 - way, x + s * 0.8 + way, t)),
      );
    if (over > 0.02)
      out.push(
        pic(v.land.dir + file, 0, y, w, h, 960)
          .opacity(over)
          .loop("left", swing(x - way, x + way, t)),
      );
  });
  return out;
}
// The Fallows lie under a slow mist.
function mist(v, m, man, s, X, Y, seen) {
  const out = [];
  for (const p of m.provs)
    if (p.kind === "fallows")
      for (let i = 0; i < 4; i++) {
        const w = s * (3.6 + (i % 2)),
          h = w * 0.5,
          x = X(p.x) + s * Math.cos(i * 1.7) * 1.5 - w / 2,
          y = Y(p.y) + s * Math.sin(i * 1.7) * 1.0 - h / 2;
        if (!seen(x + w / 2, y + h / 2, w)) continue;
        out.push(
          pic(v.land.dir + man.clouds[(i + 1) % man.clouds.length][0], 0, y, w, h, 960)
            .loop("left", swing(x - s * 0.7, x + s * 0.7, 46000 + i * 9000))
            .loop("opacity", swing(0.1, 0.34, 15000 + i * 3100)),
        );
      }
  return out;
}

// Everything under the units, bottom to top; null while there is no baked land.
export function vista(v, m, under, seen) {
  const man = v.land.man;
  const s = v.k,
    b = m.bounds,
    { left, top } = v.worldOrigin(),
    X = (x) => (x - b.x0) * s,
    Y = (y) => (y - b.y0) * s,
    sky = skyAt(hourNow(v));
  const pad = Date.now() < v.glideUntil ? 700 : 40; // a glide slides the world: lay out what it passes too
  const view = {
    x0: b.x0 + (-left - pad) / s,
    y0: b.y0 + (-top - pad) / s,
    x1: b.x0 + (v.size.width - left + pad) / s,
    y1: b.y0 + (v.size.height - top + pad) / s,
    bx: b.x0,
    by: b.y0,
  };
  const near = (x, y, r = 0) =>
    seen(x, y) ||
    (x + left > -r - 170 &&
      x + left < v.size.width + r + 170 &&
      y + top > -r - 170 &&
      y + top < v.size.height + r + 170);
  const out = [...sea(v, man, s, view, sky.night), ...ground(v, man, s, view), under];
  const hex2 = (a) =>
    Math.round(clamp(a) * 255)
      .toString(16)
      .padStart(2, "0");
  const veil = (color) => box(div(), -left - 900, -top - 900, v.size.width + 1800, v.size.height + 1800).bg(color);
  out.push(...wildlife(man, s, X, Y, near, sky));
  out.push(...mills(man, s, X, Y, near), ...towns(v, m, man, s, X, Y, near, sky));
  if (sky.night < 0.98) out.push(veil("#0b1826" + hex2(0.17 * (1 - sky.night)))); // the land steps back a little behind the people
  out.push(...mist(v, m, man, s, X, Y, near), ...clouds(v, man, s, X, Y, near, sky));
  if (sky.night > 0.02) out.push(veil("#081434" + hex2(0.46 * sky.night)));
  if (sky.dusk > 0.02) out.push(veil("#ff7a2e" + hex2(0.13 * sky.dusk)));
  if (sky.night > 0.02) out.push(...lamps(v, m, man, s, X, Y, near, sky));
  return out;
}
// At night the windows are drawn again over the dark, so they shine through it.
function lamps(v, m, man, s, X, Y, seen, sky) {
  if (v.band === 0) return [];
  const out = [],
    i = s >= 62 ? 0 : s >= 30 ? 1 : 2,
    w = man.span * s;
  for (const e of m.ents) {
    if (!seen(X(e.x), Y(e.y))) continue;
    const b = builtOf(man, e),
      up = (e.state === "dormant" || e.state === "parked" ? 0.5 : 1) * sky.night; // asleep: only a few embers
    if (b)
      out.push(
        pic(
          v.land.dir + b.glow[i],
          X(e.x) - man.left * s,
          Y(e.y) - man.up * s,
          w,
          w,
          (man.span * man.ppu) / 2 ** i,
        ).loop("opacity", swing(0.72 * up, up, 2300 + (e.cell.seed % 1500))),
      );
  }
  return out;
}
