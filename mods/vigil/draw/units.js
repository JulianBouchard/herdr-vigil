// A session on the map, nearer than Far: the ring at its feet, its crew member, the call for you over its
// head, and its banner. The banner is the indicator: one icon, one colour, the name, how long.
//   amber plate + the reason's sign   needs you          green plate     yours to merge
//   dark plate + turning cyan gear    working            dark + hollow dot  idle          dim + moon  asleep
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as Words from "../model/words.js";
import { TILT } from "../model/geo.js";
import { turning } from "./moving.js";
import { box, pic } from "./pic.js";

const ART = "mods/vigil/art/",
  MONO = "JetBrains Mono";
const NIGHT = "#0a1420",
  GOLD = "#c8a45a",
  CYAN = "#57dbe6",
  GREEN = "#5fd695",
  MOON = "#9db8d4";

// What a session's state looks like everywhere on the map.
export function lookOf(e) {
  const warm = Words.LIGHT[e.reason] || Words.LIGHT.finished;
  // no agent in it: a `>_` for its sign, a quieter plate than an idle Claude's, no ring
  if (e.shell)
    return {
      kind: "shell",
      ring: "#8494a3",
      plate: NIGHT + "99",
      edge: "#ffffff1c",
      text: "#a9b8c4",
      sub: "#7d8f9c",
      mark: ">_",
      tint: "#9fb0bc",
    };
  if (e.state === "needs" && !e.remote && !e.rests)
    return e.hush
      ? {
          kind: "seen",
          ring: warm,
          plate: NIGHT + "eb",
          edge: warm + "b3",
          text: "#f4e7cf",
          sub: warm,
          sign: "beacon-" + reasonOf(e) + "-seen.svg",
        }
      : {
          kind: "call",
          ring: warm,
          plate: warm,
          edge: "#fff3d6",
          text: "#1c1204",
          sub: "#1c1204b8",
          sign: "beacon-" + reasonOf(e) + ".svg",
        };
  if (e.state === "merge")
    return {
      kind: "merge",
      ring: GREEN,
      plate: "#143325f2",
      edge: GREEN,
      text: "#e8fff2",
      sub: GREEN,
      sign: "beacon-merge.svg",
    };
  if (e.state === "working")
    return {
      kind: "work",
      ring: CYAN,
      plate: NIGHT + "e6",
      edge: CYAN + "80",
      text: "#eefbff",
      sub: "#8fc9d2",
      film: "gear",
      tint: CYAN,
    };
  if (e.state === "dormant" || e.state === "parked")
    return {
      kind: "sleep",
      ring: "#8494a3",
      plate: NIGHT + "a6",
      edge: "#ffffff1c",
      text: "#a9b8c4",
      sub: "#7d8f9c",
      icon: "moon.svg",
      tint: MOON,
    };
  return {
    kind: "rest",
    ring: "#dfe7ec",
    plate: NIGHT + "d1",
    edge: "#ffffff33",
    text: "#dbe5ec",
    sub: "#9fb0bc",
    icon: "rest.svg",
    tint: "#c3d0d9",
  };
}
const reasonOf = (e) => (Words.LIGHT[e.reason] ? e.reason : "finished");

const mark = (L, size) =>
  div()
    .size(size)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .text_size(size * 0.68)
    .font_family(MONO)
    .font_weight(700)
    .text_color(L.tint)
    .whitespace_nowrap()
    .child(L.mark);
export const signOf = (L, size) =>
  L.mark
    ? mark(L, size)
    : L.sign
      ? image(ART + L.sign)
          .size(size)
          .flex_none()
      : L.film
        ? div()
            .relative()
            .size(size)
            .flex_none()
            .child(turning(L.film, 0, 0, size, L.tint))
        : svg(ART + L.icon)
            .size(size)
            .flex_none()
            .text_color(L.tint);

// Text for a small space: a path or a link is its last part, and nothing is one endless word.
export const plain = (t) =>
  String(t || "")
    .replace(/[\s,;:.–-]*\s\S*…$/, "…")
    .replace(/\S*\/([^\s/]+)\/?/g, "$1")
    .replace(/\S{19,}/g, (w) => w.slice(0, 17) + "…");

// The first words that fit in n characters.
export function words(t, n) {
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1),
    at = cut.lastIndexOf(" ");
  return (at > n * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.–-]+$/, "") + "…";
}

// A name over at most `rows` lines of `per` characters, broken between words and after a hyphen.
export function nameLines(nick, per, rows = 2) {
  const parts = String(nick || "")
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((w) => w.split(/(?<=[^-]-)(?=[^-])/).map((part, i) => [part, i ? "" : " "])),
    lines = [""];
  for (const [w, gap] of parts) {
    const at = lines.length - 1,
      next = lines[at] ? lines[at] + gap + w : w;
    if (next.length <= per || !lines[at]) lines[at] = next;
    else if (lines.length < rows) lines.push(w);
    else {
      lines[at] = next;
      break;
    }
  }
  return lines.map((l) => Words.clip(l, per));
}

// Does someone stand on one of the two hexes right below?
export const someoneBelow = (e, ents) =>
  ents.some((o) => o.y > e.y && o.y - e.y < 1.6 * TILT && Math.abs(o.x - e.x) < 1.2);

// o.tight: someone stands right below, so the name takes one row and leaves that head free.
export function banner(e, L, hex, o) {
  const wide = o.sel || o.hov,
    small = hex < 110,
    waits =
      L.kind === "call" ||
      L.kind === "seen" ||
      L.kind === "merge" ||
      ((L.kind === "sleep" || (L.kind === "rest" && e.n)) && (wide || hex >= 125));
  const wait = e.runs ? Words.clip(e.runs, 10) : waits && !e.remote ? Words.ago(e.wait) : null; // a shell: the program in it
  // as wide as its hex, so two neighbours never cover each other's names
  const room = hex * 1.02 - (small ? 32 : 41) - (wait ? wait.length * 7 + 7 : 0),
    per = wide ? 22 : Math.max(L.kind === "call" ? 15 : 5, Math.min(20, Math.floor(room / (small ? 6.1 : 6.9)))); // who calls you gives their whole name
  const names = nameLines(e.nick, per, o.tight ? 1 : 2),
    two = names.length > 1;
  const fs = small ? 11 : two ? 12 : 13,
    ic = small ? 13 : two ? 19 : 16;
  const ask =
    L.kind === "call" && !small && e.n?.ask ? words(plain(e.n.ask), Math.floor((hex - 18) / 5.9) * 2 - 4) : null; // who calls you says why
  const plate = (el) =>
    el
      .items_center()
      .gap(small ? 5 : 7)
      .pl(small ? 5 : 6)
      .pr(small ? 7 : 9)
      .py(two ? 3 : small ? 2 : 3)
      .rounded(small ? 6 : 8)
      .bg(L.plate)
      .border(o.sel ? 2 : 1)
      .border_color(o.sel ? "#ffffff" : L.edge)
      .shadow_md();
  const rows = names.map((n) =>
    div()
      .text_size(fs)
      .line_height(1.18)
      .font_weight((L.kind === "sleep" || L.kind === "shell") && !o.sel ? 500 : 650)
      .text_color(o.sel && L.kind !== "call" ? "#ffffff" : L.text)
      .whitespace_nowrap()
      .child(n),
  );
  const line = (el) =>
    el
      .child(signOf(L, ic))
      .child(two ? v_flex().children(rows) : rows[0])
      .when(!!wait, (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(small ? 10 : 11)
            .font_family(MONO)
            .font_weight(700)
            .text_color(L.sub)
            .child(wait),
        ),
      );
  return !ask
    ? line(plate(h_flex()))
    : plate(v_flex())
        .items_start()
        .w(hex)
        .child(
          line(
            h_flex()
              .items_center()
              .gap(small ? 5 : 7),
          ),
        )
        .child(div().w_full().text_size(11.5).line_height(1.22).font_weight(500).text_color(L.sub).child(ask));
}

// Far: one round token per session, big and bright where you are needed.
export function token(e, cx, cy, s, o) {
  const L = lookOf(e),
    call = L.kind === "call",
    d = Math.max(call ? 21 : 13, Math.min(call ? 30 : 22, s * (call ? 1.9 : 1.25))),
    out = [];
  if (call) {
    const g = d * 2.6;
    out.push(
      pic(
        ART + (e.reason === "ci_failing" || e.reason === "review" ? "glow-red.svg" : "glow-warm.svg"),
        cx - g / 2,
        cy - g / 2,
        g,
        g,
      ).loop("opacity", { from: 0.35, to: 1, period: 2000 }),
    );
    out.push(box(signOf(L, d), cx - d / 2, cy - d / 2, d, d).opacity(o.opacity));
    return out;
  }
  const quiet = L.kind === "sleep" || L.kind === "shell";
  out.push(
    box(div(), cx - d / 2, cy - d / 2, d, d)
      .rounded_full()
      .bg(quiet ? NIGHT + "99" : NIGHT + "e6")
      .border(quiet ? 1 : 1.5)
      .border_color(quiet ? "#ffffff33" : L.ring)
      .opacity(o.opacity)
      .flex()
      .items_center()
      .justify_center()
      .child(signOf(L, d * (L.sign || L.mark ? 0.86 : 0.68))),
  );
  if (e.done)
    out.push(
      box(div(), cx + d * 0.22, cy - d * 0.62, 7, 7)
        .rounded_full()
        .bg(GREEN)
        .border(1)
        .border_color(NIGHT),
    );
  return out;
}

// A colour laid over the disc's shade, 30% of each: one picture in place of two.
const SHADE = [6, 16, 26],
  shaded = (c) =>
    "#" +
    SHADE.map((d, i) =>
      Math.round((0.3 * parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16) + 0.21 * d) / 0.51)
        .toString(16)
        .padStart(2, "0"),
    ).join("");
// The ring at a session's feet: its state's colour, breathing while it works or waits for you.
export function ring(L, cx, gy, kh, o) {
  if ((L.kind === "sleep" || L.kind === "shell") && !o.sel) return [];
  const w = kh * (o.sel ? 1.0 : 0.84),
    h = w * 0.48,
    out = [];
  out.push(
    box(svg(ART + "disc.svg"), cx - w / 2, gy - h * 0.5, w, h)
      .text_color(shaded(L.ring))
      .opacity(0.51),
  );
  const r = box(svg(ART + "ring.svg"), cx - w / 2, gy - h * 0.5, w, h).text_color(o.sel ? "#ffffff" : L.ring);
  out.push(
    L.kind === "work" || L.kind === "call"
      ? r.loop("opacity", { from: 0.55, to: 1, period: L.kind === "call" ? 1300 : 2600 })
      : r.opacity(L.kind === "sleep" ? 0.45 : 0.9),
  );
  return out;
}

// The call over the head: the reason's sign on a light, bobbing.
export function call(e, L, cx, top, size, fresh) {
  const g = size * 2.7;
  return [
    pic(
      ART + (e.reason === "ci_failing" || e.reason === "review" ? "glow-red.svg" : "glow-warm.svg"),
      cx - g / 2,
      top + size / 2 - g / 2,
      g,
      g,
    ).loop("opacity", { from: fresh ? 0.5 : 0.35, to: fresh ? 1 : 0.7, period: 1900 }),
    box(image(ART + L.sign), cx - size / 2, top, size, size).loop("top", {
      from: top - size * 0.16,
      to: top + size * 0.1,
      period: 1500,
    }),
  ];
}
export { GOLD, NIGHT };
