// The Cinders drawn: the volcano, the camps, the monsters and who fights them. Pictures are
// rendered once by renderer/ (`vigil-bake wilds`); where everything stands is wilds.js. Read it like this: big is
// many reports, flames and a red number are reports that grow, a figure striking beside it is a session at work.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";
import { hdist, key, pxToHex, TILT } from "../model/geo.js";
import { PULSE, film, steps, sweep, track } from "./moving.js";
import { box, pic } from "./pic.js";
import { isDrawn, person } from "./people.js";
import { nameLines } from "./units.js";
import { nextTone, trendMark } from "./horde.js";

const ART = "mods/vigil/art/",
  SERIF = "Iowan Old Style",
  MONO = "JetBrains Mono",
  NIGHT = "#0a1420";
export const HOT = "#ff5d73"; // reports that grow: never amber, which is "needs you"
export const KIN = {
  slime: "#8fe862",
  rock: "#a987f0",
  air: "#f0609f",
  wood: "#eadfc2",
  ice: "#93cdfb",
  lava: "#ea7550",
}; // a camp's colour

let SET = null; // wilds.json, its dir made whole
export const setWilds = (dir, man) => {
  SET = man?.film ? { ...man, dir: dir + man.dir } : null;
};
export const hasWilds = () => !!SET;

const swing = (from, to, period, easing = "ease-in-out") => ({ from, to, period, easing });
const AGE = ["pup", "pup", "grown", "grown", "boss", "boss"];

const fit = (sizes, w) =>
  Math.max(
    0,
    sizes.findLastIndex((px) => px >= w * 2 * 0.85),
  );
function shot(name, gx, gy, u, set = SET) {
  const w = set.span * u,
    i = fit(set.sizes, w);
  return pic(`${SET.dir}${name}-${i}.png`, gx - w / 2, gy - set.foot * w, w, w, set.sizes[i]);
}
// A movement's film, cut to the part of the picture that anything is drawn in.
function reel(name, gx, gy, u, beats, pulses) {
  const { n, left, top, w, h, sizes } = SET.film,
    high = Math.max(1, Math.round(SET.span * u * h)),
    k = high / h;
  return film(
    image(`${SET.dir}${name}-${fit(sizes, k)}.png`),
    n,
    beats,
    gx + (left - 0.5) * k,
    gy + (top - SET.foot) * k,
    w * k,
    high,
    pulses,
  );
}

// How tall a monster is against a crew member: by its reports, so 5, 50 and 500 are told apart at a glance.
export const bulk = (m) => 0.62 + 1.12 * Math.min(1, Math.log10(m.reports + 1) / 2.7) ** 2.2;
export const poseOf = (m) =>
  m.foes.some((f) => f.e.state === "working")
    ? "fight"
    : m.mover && m.trend !== "down" && m.r24 >= 3
      ? "rage"
      : m.trend === "quiet"
        ? "sleep"
        : "idle";

// How each movement goes, in beats of so many `pulses` (moving.js). Breath and rage swing to and fro; a blow is drawn
// back slowly, held, struck and let out slowly. All slow enough that every drawing shows: one left out is a jerk.
// `spread`: beats by which one monster's is longer than another's, so they never fall into step.
const HIT = 26,
  FIGHT = 54,
  BLOW = [
    [0, 0.34],
    [16, 0],
    [HIT - 5, 0],
    [HIT, 1],
    [32, 0.86],
    [FIGHT, 0.34],
  ];
const there = (half) => [
  [0, 0],
  [half, 1],
  [2 * half, 0],
];
const MOVES = {
  idle: { pulses: 4, spread: 4, stops: (d) => there(27 + d) },
  rage: { pulses: 2, spread: 4, stops: (d) => there(27 + d) },
  fight: { pulses: 2, spread: 1, stops: () => BLOW },
};
const STRIKE = { period: FIGHT * PULSE, from: 0.1, to: 0.9 }; // the figure beside it, twice as often: a quick swing, then a rest
const SPARK = Array.from({ length: FIGHT }, (_, i) => (i >= HIT && i < HIT + 6 ? 1 + Math.floor((i - HIT) / 2) : 0)); // nothing, then its three drawings
const TRACKS = new Map(),
  AHEAD = 35;
function trackOf(name, seed, drawings) {
  // the same few for all monsters, made once
  const at = seed % AHEAD,
    id = name + at;
  if (!TRACKS.has(id)) TRACKS.set(id, track(drawings(), at * 5));
  return TRACKS.get(id);
}

// One monster, `u` px tall, its feet at (gx, gy).
export function beast(m, gx, gy, u, o = {}) {
  const pose = o.pose || poseOf(m),
    name = `${m.species}-${AGE[m.tier] || "pup"}-${pose}`;
  if (pose === "sleep")
    return box(div(), 0, 0, 1, 1)
      .child(shot(name, gx, gy, u))
      .opacity(o.still ? 1 : 0.86);
  return o.still
    ? shot(name + "-still", gx, gy, u)
    : reel(
        name,
        gx,
        gy,
        u,
        trackOf(pose, m.seed, () => steps(SET.film.n, MOVES[pose].stops(m.seed % MOVES[pose].spread))),
        MOVES[pose].pulses,
      );
}
// Its picture in a panel, on a disc of its camp's colour.
export function face(m, size) {
  const tint = KIN[m.species] || KIN.lava,
    el = div()
      .relative()
      .size(size)
      .flex_none()
      .rounded(size * 0.24)
      .overflow_hidden()
      .bg("#1b1416")
      .border(1)
      .border_color(tint + "66");
  return SET
    ? el.child(
        beast({ ...m, foes: m.foes || [] }, size / 2, size * 0.9, size * 0.8, {
          still: true,
          pose: m.pose || (m.trend === "quiet" ? "sleep" : "idle"),
        }),
      )
    : el.bg(tint + "55");
}

// Where a fought monster and its fighters stand on their hex: it steps aside, they are at its right.
const pair = (m, s) => (m.foes.length ? -0.34 * s : 0);
const post = (m, s, kh, i) => pair(m, s) + kh * (0.44 * bulk(m) + 0.42 + 0.46 * i); // fighter i, clear of its reach
const ROOMY = 27; // from this zoom on every number has room; below, only the biggest and the fastest say theirs
const feet = 0.34; // of a unit below a hex's middle, like the crew

// From afar only the bigger ones are drawn, the fastest, the fought and the chosen one.
const showing = (v, b) =>
  v.band !== 0 || b.tier >= 3 || (b.mover && b.mover <= 5) || b.foes.length > 0 || v.monster === b.id;

// Which monster, camp or part of the island is at (x, y), in map units? Front ones first; a tall one is hit by its
// body, on the tactical board by its hex. Only what is drawn is hit.
export function hitWilds(v, w, x, y, s, kh) {
  if (v.tactic) {
    const [q, r] = pxToHex(x, y),
      on = (e) => e.key === key(q, r),
      m = w.monsters.find(on),
      k = w.camps.find(on);
    return m ? { monster: m } : k ? { camp: k } : hdist(q - w.c[0], r - w.c[1]) < 2 ? { peak: true } : null;
  }
  for (const m of w.monsters.filter((b) => showing(v, b)).sort((a, b) => b.y - a.y)) {
    const u = (kh * bulk(m)) / s,
      gx = m.x + pair(m, s) / s,
      gy = m.y + feet;
    if (v.band !== 0)
      for (const [i, f] of m.foes.slice(0, 3).entries())
        if (Math.abs(x - m.x - post(m, s, kh, i) / s) < (0.3 * kh) / s && y < gy + 0.1 && y > gy - kh / s)
          return { fighter: f.e, monster: m };
    if (Math.abs(x - gx) < u * 0.45 && y < gy + 0.16 && y > gy - u) return { monster: m };
  }
  for (const k of w.camps) if (Math.abs(x - k.x) < 0.8 && Math.abs(y - k.y) < 0.62) return { camp: k };
  return ((x - w.x) / 2.9) ** 2 + ((y - w.y + 0.4) / 2.3) ** 2 < 1 ? { peak: true } : null;
}

const plate = (edge, on) =>
  h_flex()
    .items_center()
    .gap(5)
    .px(6)
    .py(2)
    .rounded(7)
    .bg(on ? NIGHT : NIGHT + "cc")
    .border(on ? 1.5 : 1)
    .border_color(on ? "#ffffff" : edge)
    .shadow_md();
const text = (t, size, color, weight = 650) =>
  div().text_size(size).line_height(1.18).font_weight(weight).text_color(color).whitespace_nowrap().child(t);
const num = (t, size, color) => text(t, size, color, 700).font_family(MONO);
const middle = (el, x, top, w = 320) =>
  h_flex()
    .absolute()
    .left(x - w / 2)
    .top(top)
    .w(w)
    .justify_center()
    .items_center()
    .child(el);

const SMOKE = {
  calm: { n: 2, up: 0.16, dim: 0.42, pace: 9000 },
  smoke: { n: 4, up: 0.3, dim: 0.72, pace: 7000 },
  fire: { n: 6, up: 0.36, dim: 0.95, pace: 5200 },
};
function volcano(w, s, X, Y, z) {
  const set = SET.volcano,
    mood = w.t.totals.mood || "smoke",
    u = s * 2,
    gx = X(w.x),
    gy = Y(w.y),
    out = [shot("volcano-" + mood, gx, gy, u, set)];
  if (mood !== "calm")
    out.push(
      ...sweep(
        ["lava-0", "lava-1"].map((n) => shot(n, gx, gy, u, set)),
        mood === "fire" ? 4200 : 6400,
      ).map((el) =>
        box(div(), 0, 0, 1, 1)
          .opacity(mood === "fire" ? 1 : 0.55)
          .child(el),
      ),
    );
  if (z === 0 && s < 9) return out;
  const { n, up, dim, pace } = SMOKE[mood],
    top = gy - (set.foot - set.rim) * set.span * u;
  for (let i = 0; i < n; i++) {
    // smoke: each puff larger, thinner and further along the wind
    const d = s * (0.62 + 0.3 * i),
      x = gx + s * 0.1 * i * i,
      y = top - s * (0.25 + up * 1.5 * i);
    out.push(
      box(svg(ART + "smoke.svg"), x - d / 2, y - d / 2, d, d)
        .text_color(i < 1 && mood === "fire" ? "#8a4a3a" : i < 3 ? "#4d4a50" : "#6b6a72")
        .loop("top", swing(y - d / 2 + s * 0.1, y - d / 2 - s * 0.14, pace + i * 530))
        .loop("opacity", swing((0.45 - 0.05 * i) * dim, (0.95 - 0.11 * i) * dim, pace * 0.8 + i * 410)),
    );
  }
  if (mood === "fire" && s >= 20)
    for (let i = 0; i < 7; i++) {
      // embers thrown up and falling back
      const a = -Math.PI / 2 + (i - 3) * 0.27,
        r = s * (0.55 + 0.16 * ((i * 5) % 4)),
        d = Math.max(1.6, s * 0.038),
        x = gx + Math.cos(a) * r * 0.9,
        y = top + Math.sin(a) * r;
      out.push(
        box(div(), x, y, d, d)
          .rounded_full()
          .bg(i % 2 ? "#ffb35c" : "#ff7038")
          .loop("left", swing(gx, x, 2600 + i * 380, "linear"))
          .loop("top", swing(top + s * 0.05, y, 2600 + i * 380, "ease-out"))
          .loop("opacity", swing(1.2, 0.1, 2600 + i * 380)),
      );
    }
  return out;
}

// A camp: its tents, a flag in its colour, and small ones around it for the tickets that are not shown one by one.
function camp(w, k, s, X, Y, kh, z) {
  const x = X(k.x),
    y = Y(k.y) + s * feet,
    out = [],
    rest = k.open - w.monsters.filter((m) => m.camp === k.id).length,
    crowd = Math.min(9, Math.round(Math.sqrt(Math.max(0, rest)) * 0.62));
  out.push(shot("den-" + k.level, x, y - s * 0.04, Math.max(18, s * (0.8 + 0.13 * k.level))));
  if (z && s >= 22)
    for (let i = 0; i < crowd; i++) {
      const a = Math.PI * (0.06 + (0.88 * (i + 0.5)) / crowd),
        px = x + Math.cos(a) * s * 0.8,
        py = y + s * (0.02 + 0.26 * Math.sin(a)),
        u = kh * (0.34 + 0.05 * (i % 3));
      out.push(shot(`${k.species}-pup-idle-still`, px, py, u));
    }
  return out;
}

// A camp's flag; from Mid the number of its open tickets stands on it. Near, a banner across it with its name too:
// a name at its feet would go under the heads of whoever stands in front.
function flag(k, s, X, Y, z) {
  if (z === 2)
    return [
      middle(
        h_flex()
          .px(6)
          .rounded(3)
          .gap(5)
          .items_center()
          .bg(KIN[k.species])
          .child(num(compact(k.open), 12.5, "#15100f"))
          .child(text(k.name, 11.5, "#15100f", 650)),
        X(k.x),
        Y(k.y) + s * (feet - 0.62),
        200,
      ),
    ];
  const n = compact(k.open),
    fs = 11,
    h = Math.max(9, s * 0.74),
    x = X(k.x) + s * 0.5,
    y = Y(k.y) + s * (feet - 0.04) - h,
    mast = Math.max(1.2, s * 0.03),
    w = z ? n.length * fs * 0.62 + 8 : h * 0.5;
  return [
    box(div(), x, y, mast, h).bg("#d8cdb8"),
    box(div().flex().items_center().justify_center(), x + mast, y, w, z ? fs + 4 : h * 0.36)
      .bg(KIN[k.species])
      .when(z > 0, (el) => el.child(num(n, fs, "#15100f"))),
  ];
}

// The session's own figure at the monster's side; its state's sign stays over its home, here it only acts.
function fighters(m, s, X, Y, kh, sel) {
  const gy = Y(m.y) + s * feet,
    out = [];
  m.foes.slice(0, 3).forEach((f, i) => {
    const e = f.e,
      x = X(m.x) + post(m, s, kh, i),
      y = gy + s * 0.05 * (i % 2),
      work = e.state === "working";
    if (e.id === sel)
      out.push(
        box(div(), x - kh * 0.4, y - kh * 0.1, kh * 0.8, kh * 0.2)
          .rounded_full()
          .border(2)
          .border_color("#ffffff"),
      );
    if (isDrawn(e))
      out.push(
        person(e, x, y, kh, {
          pose: work ? "work" : M.pose(e) === "sleep" ? "sleep" : e.state === "needs" ? "hail" : "idle",
          pace: work && STRIKE,
        }),
      );
    if (work && !i) {
      // steel on hide
      const cx = X(m.x) + post(m, s, kh, 0) - kh * 0.4,
        cy = gy - kh * 0.5;
      const d = Math.round(SET.span * kh * 0.62),
        at = (n) => shot("spark-" + n, d / 2, (2.5 - n) * d, d / SET.span, { ...SET, foot: 0.5 });
      out.push(
        film(
          div().relative().children([0, 1, 2].map(at)),
          4,
          trackOf("spark", m.seed, () => SPARK),
          cx - d / 2,
          cy - d / 2,
          d,
          d,
          2,
        ),
      );
    }
  });
  return out;
}

const compact = (n) => (n >= 10000 ? Math.round(n / 1000) + "k" : String(n));

// The island on the map. Returns {things (under the names), names}.
export function cinders(v, m, s, X, Y, seen, kh) {
  const w = m.wilds,
    z = v.band,
    t = w?.t,
    things = [],
    names = [];
  if (!w || !SET) return { things, names };
  if (!(seen(X(w.x), Y(w.y)) || w.cells.some((c) => hexRim(c) && seen(X(c.x), Y(c.y))))) return { things, names };
  const all = [[w.y + 0.2, () => volcano(w, s, X, Y, z)]];
  for (const k of w.camps) all.push([k.y, () => camp(w, k, s, X, Y, kh, z)]);
  const top = (b) => (v.monster === b.id ? 2 : v.hoverWild === b.id ? 1 : 0),
    mh = z === 0 ? Math.max(10, s * 0.95) : kh;
  names.push(title(v, t, X(w.x), Y(w.y1) + (z === 2 ? 14 : 0), z)); // under the chosen one's plate
  for (const k of w.camps) if (seen(X(k.x), Y(k.y))) names.push(...flag(k, s, X, Y, s < ROOMY ? 0 : z));
  for (const b of w.monsters.slice().sort((p, q) => top(p) - top(q) || p.y - q.y)) {
    // the front ones' labels over those behind, the chosen one's over all
    if (!showing(v, b)) continue;
    const gx = X(b.x) + pair(b, s),
      gy = Y(b.y) + s * feet,
      u = mh * bulk(b),
      sel = v.monster === b.id,
      hov = v.hoverWild === b.id;
    if (!seen(gx, gy)) continue;
    all.push([
      b.y,
      () => {
        const out = [],
          rage = poseOf(b) === "rage";
        if (rage && z)
          out.push(
            box(svg(ART + "glow.svg"), gx - u * 0.75, gy - u * 0.36, u * 1.5, u * 0.62)
              .text_color(HOT)
              .loop("opacity", swing(0.35, 0.75, 2800 + (b.seed % 5) * 200)),
          );
        if (sel || hov)
          out.push(
            box(div(), gx - u * 0.52, gy - u * 0.17, u * 1.04, u * 0.34)
              .rounded_full()
              .border(sel ? 2.5 : 1.5)
              .border_color(sel ? "#ffffff" : "#ffffff99")
              .bg("#ffffff14"),
          );
        out.push(beast(b, gx, gy, u, { still: z === 0 || glideNow(v) }));
        if (z) out.push(...fighters(b, s, X, Y, kh, v.sel));
        return out;
      },
    ]);
    names.push(...labels(v, b, s, X, kh, gx, gy, u, sel, hov));
  }
  if (z && s >= 18)
    for (const [i, e] of w.eggs.entries())
      all.push([
        e.y,
        () => [shot("egg-" + eggAge(m.now, e.created), X(e.x), Y(e.y) + s * 0.1, kh * (0.46 + 0.04 * (i % 3)))],
      ]);
  if (z && s >= 18)
    for (let i = 0; i < w.slain.length; i++)
      all.push([
        w.grave.y + 0.1 * (i % 2),
        () => [
          shot(
            "grave",
            X(w.grave.x) + s * (0.24 * (i - (w.slain.length - 1) / 2)),
            Y(w.grave.y) + s * (0.2 + 0.16 * (i % 2)),
            kh * 0.5,
          ),
        ],
      ]);
  things.push(...all.sort((a, b) => a[0] - b[0]).flatMap(([, make]) => make()));
  return { things, names };
}
const hexRim = (c) => !c.clear;
export const eggAge = (now, created) => Math.max(0, Math.min(2, Math.floor((now - created) / 28800))); // Linear's clock may be ahead of ours
const glideNow = (v) => !!v.flyTo;

const SIGN = { merge: "merge", decision: "decide", fix: "PR stuck" }; // what somebody has to do now
// Over its head: how fast it grows and what it needs from you. At its feet: its size, closer its name and who is on it.
function labels(v, b, s, X, kh, gx, gy, u, sel, hov) {
  const z = v.band,
    out = [],
    tr = trendMark(b),
    big = sel || hov,
    near = big || s >= 76,
    tint = KIN[b.species]; // names once they fit in two lines
  const grows = big || (b.r24 && b.mover && b.mover <= (s < ROOMY ? 3 : 10)),
    sign = z ? SIGN[b.next.kind] : null;
  if (grows || sign) {
    const fs = z === 2 ? 13 : 11,
      pill = (color) =>
        h_flex()
          .items_center()
          .gap(2)
          .px(5)
          .rounded_full()
          .bg(NIGHT + "e0")
          .border(1)
          .border_color(color + "99"),
      tone = nextTone(b.next.kind);
    out.push(
      middle(
        h_flex()
          .gap(4)
          .when(!!grows, (el) =>
            el.child(
              pill(tr.color)
                .child(num(tr.text, fs, tr.color))
                .when(!!tr.arrow, (p) => p.child(text(tr.arrow, fs * 0.62, tr.color))),
            ),
          )
          .when(!!sign, (el) => el.child(pill(tone).child(text(sign, fs - 1, tone)))),
        gx,
        gy - u - fs * 1.7,
        200,
      ),
    );
  }
  if (near) {
    const hex = s * Math.sqrt(3),
      fs = big ? 12 : 11,
      rows = nameLines(b.title, big ? 34 : Math.max(12, Math.floor((hex * 1.02 - 40) / (fs * 0.56))), 2);
    out.push(
      middle(
        plate(tint + "80", sel)
          .child(num(compact(b.reports), big ? 14 : 12.5, tint))
          .child(
            v_flex()
              .children(rows.map((r) => text(r, fs, "#e3ebf0", 600)))
              .when(b.foes.length > 0, (el) =>
                el.child(text(Words.clip(b.foes.map((f) => f.e.nick).join(", "), 26), fs, "#8fe3ec", 650)),
              ),
          ),
        X(b.x),
        gy + kh * 0.12,
        360,
      ),
    );
  } else if (z && b.tier >= (s < ROOMY ? 4 : 1))
    out.push(
      middle(
        div()
          .px(4)
          .rounded(4)
          .bg(NIGHT + "c0")
          .child(num(compact(b.reports), z === 2 ? 13 : 10.5, tint)),
        gx,
        gy + 2,
        80,
      ),
    );
  return out;
}

// The island's name with the two numbers that matter: how many there are, and whether they get fewer.
function title(v, t, x, y, z) {
  const k = t.totals,
    on = v.horde,
    more = k.opened24 - k.closed24;
  return middle(
    h_flex()
      .id("cinders")
      .items_center()
      .gap(8)
      .px(11)
      .py(3)
      .rounded(6)
      .bg(on ? NIGHT + "f2" : NIGHT + "c4")
      .border(1)
      .border_color(on ? "#ff8a5c" : "#ff8a5c80")
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => v.toggleHorde(cx))
      .child(
        svg(ART + "volcano.svg")
          .size(z === 0 ? 13 : 15)
          .flex_none()
          .text_color("#ff8a5c"),
      )
      .child(text("AGENT TICKETS".split("").join("\u200a"), z === 0 ? 12.5 : 14, "#ffe9df", 600).font_family(SERIF))
      .child(num(String(k.open), z === 0 ? 13 : 15, "#ffffff"))
      .child(num(`+${k.opened24}`, 11.5, more > 0 ? HOT : "#c3d0d9"))
      .child(num(`−${k.closed24}`, 11.5, k.closed24 ? "#5fd695" : "#7f929f")),
    x,
    y,
    400,
  );
}

// ------------------------------------------------------------------ the tactical board
const DARK = { slime: "#1f3b1a", rock: "#2c2348", air: "#43203a", wood: "#38342a", ice: "#1f364c", lava: "#43211b" };
// at(path, color): a shape placed on its hex; hexAt(k, stroke): that shape. From tactic.js, so both boards match.
export function cinderTiles(v, m, s, hex, seen, X, Y, hexShape) {
  const w = m.wilds,
    out = [];
  if (!w || !seen(X(w.x), Y(w.y), s * 8)) return out;
  for (const c of w.cells)
    if (seen(X(c.x), Y(c.y)))
      out.push(hexShape(X(c.x), Y(c.y), Math.hypot(c.x - w.x, (c.y - w.y) / TILT) < 1.8 ? "#3a1d17" : "#1b1a1f"));
  for (const k of w.camps) {
    const cx = X(k.x),
      cy = Y(k.y),
      fs = Math.max(9.5, Math.min(15, hex * 0.13));
    if (!seen(cx, cy)) continue;
    out.push(hexShape(cx, cy, "#0d0c10"), hexShape(cx, cy, KIN[k.species] + "55", 1.25));
    out.push(
      box(v_flex().items_center().justify_center(), cx - s, cy - s, s * 2, s * 2)
        .child(num(compact(k.open), hex < 44 ? Math.max(9, hex * 0.34) : fs * 1.5, KIN[k.species]))
        .when(hex >= 44, (el) => el.child(text(k.name, fs, "#cfc4c0"))),
    );
  }
  for (const b of w.monsters) {
    const cx = X(b.x),
      cy = Y(b.y),
      tr = trendMark(b),
      hot = b.mover && b.mover <= 5 && tr.color === HOT,
      sel = v.monster === b.id,
      tint = KIN[b.species];
    if (!seen(cx, cy)) continue;
    out.push(
      hexShape(cx, cy, DARK[b.species]),
      hexShape(
        cx,
        cy,
        sel ? "#ffffff" : v.hoverWild === b.id ? "#ffffff8c" : hot ? HOT : tint + "aa",
        sel ? 3 : hot ? 2 : 1.25,
      ),
    );
    const el = box(v_flex().items_center().justify_center(), cx - s, cy - s, s * 2, s * 2);
    if (hex < 44) el.child(num(compact(b.reports), Math.max(8.5, hex * 0.3), hot ? HOT : tint));
    else {
      const fs = Math.max(9, Math.min(13, hex * 0.085)),
        rows = hex < 104 ? [] : nameLines(b.title, Math.floor((hex * 0.8) / (fs * 0.54)), b.foes.length ? 2 : 3);
      el.child(
        h_flex()
          .items_center()
          .gap(5)
          .child(num(compact(b.reports), Math.min(24, hex * 0.2), "#ffffff"))
          .when(b.r24 > 0 || b.trend === "new", (el) =>
            el.child(num(tr.text + tr.arrow, Math.min(13, hex * 0.13), tr.color)),
          ),
      )
        .children(rows.map((r) => text(r, fs, "#d5dde3", 550)))
        .when(b.foes.length > 0, (el) =>
          el.child(
            div()
              .pt(3)
              .child(text(Words.clip(b.foes[0].e.nick, Math.floor(hex / 8)), fs, "#8fe3ec", 650)),
          ),
        )
        .when(!!SIGN[b.next.kind], (el) => el.child(text(SIGN[b.next.kind], fs, nextTone(b.next.kind), 700)));
    }
    out.push(el);
  }
  out.push(title(v, w.t, X(w.x), Y(w.y1) - s * 0.1, v.band));
  const n = w.t.totals.reports24; // where the volcano is on the land: the pace
  out.push(
    box(v_flex().items_center().justify_center(), X(w.x) - s * 2, Y(w.y) - s * 1.2, s * 4, s * 2.4)
      .child(num("+" + n, Math.max(12, Math.min(34, s * 0.62)), "#ff8a5c"))
      .when(hex >= 40, (el) => el.child(text("reports in 24 h", Math.max(9, Math.min(13, s * 0.22)), "#cfa090", 550))),
  );
  return out;
}
