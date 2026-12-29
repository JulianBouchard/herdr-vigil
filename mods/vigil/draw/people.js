// The people of the map: pictures rendered by renderer/ (`vigil-bake crew`). One of thirty outfits and
// six cloths per session, always the same for the same session. A robot is an agent that is not Claude.
// Each is rendered the first time somebody on the map wears it; until then crew.js draws the flat one.
import { div, image } from "gpui-kit";
import * as M from "../model/model.js";
import { strHash } from "../model/land.js";
import { sweep } from "./moving.js";
import { box, pic } from "./pic.js";

let CREW = null; // {dir, version, outfits, cloths, sizes, span, foot, who: those rendered, null = everybody}; the last outfit is the robot
export const setCrew = (dir, man) => {
  CREW = man ? { ...man, dir: dir + man.dir, who: man.who ? new Set(man.who) : null } : null;
};
export const hasCrew = () => !!CREW;

const ROBOT = { pi: 3, helix: 0 }; // its cloth; another harness gets one from its name
const HUMAN = ["claude", "shell"];
export const isRobot = (e) => !!e.kind && !HUMAN.includes(e.kind); // another player's session has no kind
const personOf = (e) =>
  isRobot(e)
    ? `${CREW.outfits - 1}-${ROBOT[e.kind] ?? strHash(e.kind) % CREW.cloths}`
    : `${e.outfit % (CREW.outfits - 1)}-${e.tint}`;
export const isDrawn = (e) => !!CREW && (!CREW.who || CREW.who.has(personOf(e)));
export const undrawn = (ents) =>
  CREW?.who ? [...new Set(ents.map(personOf))].filter((who) => !CREW.who.has(who)) : [];
// The crew member's pose as pictures: the drawings of one movement, or one that stands still.
const drawn = (name, n) => Array.from({ length: n }, (_, i) => `${name}-${i}`),
  WORK = drawn("work", 5),
  CALL = drawn("call", 4);
const POSE = {
  work: WORK,
  hail: CALL,
  lantern: CALL,
  flag: CALL,
  watch: ["watch"],
  gaze: ["watch"],
  sleep: ["sleep"],
  sit: ["idle"],
  idle: ["idle", "turn-1", "turn-2", "turn-3"],
};
const BEAT = { work: 700, hail: 720, lantern: 720, flag: 860 }; // a tap, a wave of the flag
const IDLE = 5600,
  TURN = { from: 0.36, to: 0.66 }; // looking ahead, then aside: the head turns in the middle of the swing
const RANK = { commander: 1.0, captain: 0.9, crew: 0.8 }; // the height of its family's flag

// One picture of the set, `u` px to a body height, its feet at (gx, gy).
function shot(name, gx, gy, u) {
  const w = CREW.span * u,
    need = w * 2,
    i = Math.max(
      0,
      CREW.sizes.findLastIndex((px) => px >= need * 0.85),
    );
  return pic(`${CREW.dir}${name}-${i}.png`, gx - w / 2, gy - CREW.foot * w, w, w, CREW.sizes[i]);
}

// u: a body's height in px. o: {pose, still, opacity, pace: {period, and the part of it the pose moves in: from, to}}
export function person(e, gx, gy, u, o = {}) {
  const pose = o.pose || M.pose(e),
    who = personOf(e),
    el = box(div(), 0, 0, 1, 1),
    asleep = pose === "sleep";
  if (o.opacity != null) el.opacity(o.opacity);
  else if (e.outside) el.opacity(0.5);
  if (!asleep && RANK[e.tier]) el.child(shot(e.tier + e.famColor, gx + u * 0.24, gy - u * 0.1, u * RANK[e.tier]));
  if (!asleep)
    for (let i = 0; i < e.pets; i++) {
      // its background agents: hooded novices beside it
      const [dx, dy] = [
          [0.46, 0.03],
          [-0.46, 0.05],
          [0.7, -0.09],
        ][i],
        at = (name) => shot(name, gx + u * dx, gy + u * dy, u * 0.84),
        hop = drawn("little" + e.tint, 5);
      el.children(o.still ? [at(hop[0])] : sweep(hop.map(at), [700, 890, 1070][i]));
    }
  if (!asleep && e.ctx >= 90) el.child(shot("pack", gx - u * 0.02, gy + u * 0.36, u * 1.6)); // a full pack: context at 90% or more
  const files = POSE[pose] || POSE.idle,
    idle = files[0] === "idle",
    at = (f) => shot(`${who}-${f}`, gx, gy, u),
    period = o.pace ? o.pace.period : BEAT[pose] || IDLE + (e.outfit % 9) * 310;
  if (o.still) el.child(at(files === WORK ? "idle" : files[0]));
  else
    el.children(
      sweep((idle && u < 30 ? [files[0], files.at(-1)] : files).map(at), period, o.pace || (idle ? TURN : {})),
    ); // so small, nobody sees a head on its way
  if (idle && !o.still && u >= 36)
    el.child(at("blink").loop("opacity", { from: 1.5, to: -44, period, easing: "linear" })); // while it looks ahead
  if (asleep && u >= 34) {
    // z z
    const h = u * 1.25,
      w = h * 0.8;
    el.child(box(image("mods/vigil/art/sleep.svg"), gx - w * 0.36, gy - h * 0.98, w, h));
  }
  return el;
}

// Watches that are not agents, behind it on its right: a bell for CI or a deploy, a spyglass for the rest.
export function watches(e, cx, gy, u) {
  return e.props.flatMap((p, i) => {
    const at = (f) => shot(f, cx + u * (0.6 + 0.4 * i), gy - u * 0.16, u * 0.5);
    return p.prop !== "bell"
      ? [at("spy")]
      : e.state === "working"
        ? sweep(drawn("bell", 5).map(at), 1800)
        : [at("bell-2")];
  });
}
