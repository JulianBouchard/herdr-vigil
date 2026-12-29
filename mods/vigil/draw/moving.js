// Movement on the map. Herdr swings a property between two values natively, on one clock for everything, so a
// movement is drawings between its two ends that take turns as the swing passes them. Only text it cycles one way,
// so that is what drives what goes round. Never `.spin()`: Herdr paints a spinning svg over everything, the panels
// too. And never a font of the mod's own: one Herdr can't read takes the whole app down, at every start.
import { div, svg } from "gpui-kit";
import { box } from "./pic.js";

// The map's pulse: drawn before anything else that moves. Herdr wakes a view for its swings a 30th of a second after
// the last draw and for a film at its next step, each on a timer of its own: 40 draws a second, unevenly. But whoever
// asks first for a time that comes sooner is the only one it sets a timer for. So every step of a film is a whole
// number of these, and films cost no draw of their own.
export const PULSE = 1000 / 30;
export const pulse = () => box(div(), 0, 0, 0, 0).frames([" "], PULSE);

const ART = "mods/vigil/art/";
const STEPS = { gear: 8, sails: 24 }; // drawings in the film: the gear passes a tooth, the sails a quarter
const line = (i) => " " + "\n ".repeat(i),
  round = (n) => Array.from({ length: n }, (_, i) => line(i));
const ROUNDS = Object.fromEntries(Object.entries(STEPS).map(([name, n]) => [name, round(n)]));

// `els` one after another and back, once every `period`: the first at one end of the swing, the last at the
// other. `from`..`to`: the part of the swing they move in; outside it the first or the last stands still.
// One comes in over the one before, which goes only then, so nothing shines through between two.
export function sweep(els, period, { from = 0, to = 1 } = {}) {
  const each = (to - from) / els.length,
    fade = each * 0.7,
    gone = each * 0.3;
  const ramp = (el, at, over) => el.loop("opacity", { from: -at / over, to: (1 - at) / over, period });
  const fall = (el, at, over) => el.loop("opacity", { from: 1 + at / over, to: 1 - (1 - at) / over, period });
  return els.map((el, i) => {
    const shown = i ? ramp(el, from + i * each - fade / 2, fade) : el;
    return i === els.length - 1
      ? shown
      : fall(box(div(), 0, 0, 1, 1).child(shown), from + (i + 1) * each + fade / 2, gone);
  });
}

// A film: the drawings of one movement in a strip, the first at the bottom, that slides down past an opening one
// drawing high. What pushes it is text above it, a line more for every drawing; `track` is that text, beat by beat,
// a beat being so many `pulses`.
// `h` is a whole number, or each drawing would land on a pixel of its own and the film would tremble.
export function film(strip, n, track, x, y, w, h, pulses = 3) {
  return box(div(), x, y, w, h)
    .overflow_hidden()
    .child(
      box(div(), 0, -n * h, w, 2 * n * h)
        .flex()
        .flex_col()
        .child(
          div()
            .flex_none()
            .text_size(h)
            .line_height(1)
            .frames(track, pulses * PULSE),
        )
        .child(
          strip
            .flex_none()
            .w(w)
            .h(n * h),
        ),
    );
}
export function turning(name, x, y, size, color) {
  const step = Math.max(1, Math.round(size)),
    off = (size - step) / 2;
  return film(svg(`${ART}${name}-film.svg`).text_color(color), STEPS[name], ROUNDS[name], x + off, y + off, step, step);
}

// Which of `n` drawings each beat of a movement shows. `stops`: [beat, how far along it is then, 0 to 1], eased from
// one to the next; the last is where it starts again.
export const steps = (n, stops) =>
  stops.slice(1).flatMap(([end, to], k) => {
    const [start, from] = stops[k],
      way = end - start;
    return Array.from({ length: way }, (_, i) =>
      Math.round((n - 1) * (from + (to - from) * (0.5 - Math.cos((Math.PI * i) / way) / 2))),
    );
  });
// Drawings beat by beat as a film's track, `ahead` beats further on, so that not all move as one.
export const track = (drawings, ahead = 0) => drawings.map((_, i) => line(drawings[(i + ahead) % drawings.length]));
