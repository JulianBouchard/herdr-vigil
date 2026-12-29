// What moves on the map (moving.js): drawings that take turns, and the films that go round.
//   node --test "tests/*.test.mjs"
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// elements that remember what was asked of them
const KIT = `data:text/javascript,${encodeURIComponent(`
class El { constructor() { this.loops = []; this.kids = []; }
  loop(_p, o) { this.loops.push(o); return this; } child(c) { this.kids.push(c); return this; } frames(list) { this.list = list; return this; } }
for (const k of ["left", "top", "w", "h", "text_size", "line_height"]) El.prototype[k] = function (n) { this[k] = n; return this; };
for (const k of ["absolute", "flex", "flex_col", "flex_none", "overflow_hidden", "text_color"]) El.prototype[k] = function () { return this; };
export const div = () => new El(), svg = (file) => Object.assign(new El(), { file }), image = svg;`)}`;
registerHooks({ resolve: (s, c, n) => (s === "gpui-kit" ? { url: KIT, shortCircuit: true } : n(s, c)) });
const { div } = await import(KIT),
  { sweep, turning } = await import("../mods/vigil/draw/moving.js");

const clamp = (n) => Math.max(0, Math.min(1, n));
// how much of each drawing shows at `x` of the swing, bottom to top
const shown = (parts, x) =>
  parts.map(function show(el) {
    return (
      el.loops.reduce((o, l) => o * clamp(l.from + (l.to - l.from) * x), 1) * (el.kids.length ? show(el.kids[0]) : 1)
    );
  });

test("the drawings of a movement take turns in order, and never is there a gap to see through", () => {
  for (const n of [2, 4, 5])
    for (const span of [{}, { from: 0.36, to: 0.66 }]) {
      const parts = sweep(Array.from({ length: n }, div), 700, span),
        tops = [];
      for (let x = 0; x <= 1.0001; x += 0.002) {
        const o = shown(parts, x),
          top = o.findLastIndex((k) => k > 0.5);
        assert.ok(
          o.some((k) => k > 0.999),
          `see-through at ${x.toFixed(3)} of ${n}`,
        );
        if (tops.at(-1) !== top) tops.push(top);
      }
      assert.deepEqual(
        tops,
        Array.from({ length: n }, (_, i) => i),
      );
      assert.deepEqual(
        shown(parts, 0).map(Math.round),
        parts.map((_, i) => +(i === 0)),
      );
      assert.deepEqual(
        shown(parts, 1).map(Math.round),
        parts.map((_, i) => +(i === n - 1)),
      );
    }
});

test("what turns shows every step of its film, in order, whatever its size", () => {
  for (const [name, size] of [
    ["gear", 16],
    ["sails", 33.4],
    ["gear", 9.5],
  ]) {
    const film = turning(name, 10, 20, size, "#fff").kids[0],
      [text, strip] = film.kids;
    const high = +/viewBox="0 0 (\d+) (\d+)"/
      .exec(readFileSync(new URL(`../${strip.file}`, import.meta.url), "utf8"))
      .slice(1)
      .reduce((w, h) => h / w);
    const step = strip.h / high,
      first = film.top + strip.h - step; // where the bottom drawing lies before the text pushes it
    assert.equal(step, strip.w);
    const at = text.list.map((t) => (first + t.split("\n").length * text.text_size * text.line_height) / step);
    assert.deepEqual(
      at.map((slot, i) => slot - i),
      at.map(() => 0),
    ); // drawing i, counted from the bottom, is in the opening at step i
    assert.equal(at.length, high);
  }
});
