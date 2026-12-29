// A character: three stacked pictures in one viewBox, what it carries, its pets, and its look per zoom band.
import { div, image } from "gpui-kit";
import * as P from "./people.js";
import { ART } from "./ui.js";
import * as M from "../model/model.js";
import * as Words from "../model/words.js";

const EYES = {
  lantern: "up",
  work: "down",
  watch: "watch",
  gaze: "side",
  sleep: "shut",
  sit: "shut",
  flag: "open",
  idle: "open",
  hail: "up",
};
// Pets: a session's running background agents, at its crew member's feet, each on its own beat so they never
// move together (and not with the crew member's own 900 ms work loop either).
const PET_BEAT = [760, 1010, 1270];
function pets(el, n, kw, kh, still, ghost) {
  const ph = kh * 0.4,
    pw = ph * (24 / 22);
  const spots = [
    [kw * 0.5, 0],
    [kw * 0.5 + pw * 0.78, -ph * 0.08],
    [-pw * 0.15, ph * 0.04],
  ]; // right, further right, left
  for (let i = 0; i < n; i++) {
    const [dx, dy] = spots[i],
      top = kh - ph + dy,
      beat = PET_BEAT[i];
    const P = (f) =>
      image(ART + f)
        .absolute()
        .left(0)
        .top(0)
        .w(pw)
        .h(ph);
    let pet = div()
      .absolute()
      .left(dx)
      .top(top)
      .w(pw)
      .h(ph)
      .opacity(ghost)
      .child(P(`pet-${i}.svg`));
    if (still) pet = pet.child(P("pet-tool-a.svg"));
    else
      pet = pet
        .loop("top", { from: top, to: top - ph * 0.07, period: beat * 1.6, easing: "ease-in-out" })
        .child(P("pet-tool-a.svg").loop("opacity", { from: -6, to: 7, period: beat, easing: "linear" }))
        .child(P("pet-tool-b.svg").loop("opacity", { from: 7, to: -6, period: beat, easing: "linear" }));
    el.child(pet);
  }
}
// Props: background work that is not an agent, behind the crew member on its right (a bell, a spyglass), about
// 0.3 of its height. They move only while the session works or waits on them (a loop repaints every frame).
export function gear(e, cx, gy, kh) {
  const ph = kh * 0.32,
    pw = ph * (24 / 22),
    live = e.state === "working",
    ghost = e.outside ? 0.5 : 1,
    out = [];
  e.props.forEach((p, i) => {
    const left = cx + kh * 0.4 + i * pw * 0.95,
      top = gy - kh * 0.2 - ph;
    const P = (f) =>
      image(ART + f)
        .absolute()
        .left(0)
        .top(0)
        .w(pw)
        .h(ph);
    const el = div().absolute().left(left).top(top).w(pw).h(ph).opacity(ghost);
    if (p.prop === "bell") {
      if (live)
        el.child(P("prop-bell-a.svg").loop("opacity", { from: -6, to: 7, period: 1800, easing: "linear" })).child(
          P("prop-bell-b.svg").loop("opacity", { from: 7, to: -6, period: 1800, easing: "linear" }),
        );
      else el.child(P("prop-bell-a.svg"));
    } else {
      el.child(P("prop-spy.svg"));
      if (live)
        el.child(P("prop-spy-glint.svg").loop("opacity", { from: -1.5, to: 1, period: 2600, easing: "ease-in-out" }));
    }
    out.push(el);
  });
  return out;
}
// gx, gy: the ground point in the parent's coordinates; kh: the crew member's height in px
// A rank (model.js treesOf) stands a little taller and wears its tree's colour: a commander the cape, a plume
// and the big clasp; a captain the mantle and the small clasp; everyone in the tree the scarf.
const KIND_SPRITE = { pi: "kind-pi.svg", helix: "kind-helix.svg" };
export function crew(e, gx, gy, kh0, o = {}) {
  const ks = KIND_SPRITE[e.kind]; // not a crew body: its own sprite
  if (ks && !(P.isDrawn(e) && P.isRobot(e))) {
    const s = kh0,
      el2 = div()
        .absolute()
        .left(gx - s / 2)
        .top(gy - (s * 56) / 60)
        .w(s)
        .h(s);
    if (o.opacity != null) el2.opacity(o.opacity);
    return el2.child(
      image(ART + ks)
        .absolute()
        .left(0)
        .top(0)
        .w(s)
        .h(s),
    );
  }
  if (P.isDrawn(e)) return P.person(e, gx, gy, kh0 * (M.TIER_SCALE[e.tier] || 1), o);
  const kh = kh0 * (M.TIER_SCALE[e.tier] || 1),
    kw = kh * 0.8,
    pose = o.pose || M.pose(e),
    ghost = e.outside ? 0.5 : 1;
  const L = (f, op = 1) =>
    image(ART + f)
      .absolute()
      .left(0)
      .top(0)
      .w(kw)
      .h(kh)
      .opacity(op);
  const el = div()
    .absolute()
    .left(gx - kw / 2)
    .top(gy - (kh * 56) / 60)
    .w(kw)
    .h(kh);
  if (o.opacity != null) el.opacity(o.opacity);
  const c = e.tier ? e.famColor : null;
  if (e.tier === "commander") el.child(L(`tier-cape-${c}.svg`, ghost));
  else if (e.tier === "captain") el.child(L(`tier-mantle-${c}.svg`, ghost));
  if (e.ctx >= 90) el.child(L("pack.svg", ghost)); // a full pack: context at 90% or more (under the body)
  el.child(L(`body-${e.hood}-${e.tint}.svg`, ghost));
  if (e.tier) el.child(L(`tier-scarf-${c}.svg`, ghost));
  if (e.tier === "commander") el.child(L("tier-clasp-big.svg", ghost)).child(L(`tier-plume-${e.hood}-${c}.svg`, ghost));
  else if (e.tier === "captain") el.child(L("tier-clasp-small.svg", ghost));
  el.child(L(`eyes-${EYES[pose]}.svg`, ghost));
  if (pose === "lantern")
    el.child(L(`lantern-${Words.LIGHT[e.reason] ? e.reason : "finished"}${e.hush ? "-seen" : ""}.svg`));
  else if (pose === "work") {
    if (o.still) el.child(L("work-a.svg"));
    else
      el.child(L("work-a.svg").loop("opacity", { from: -6, to: 7, period: 900, easing: "linear" })).child(
        L("work-b.svg").loop("opacity", { from: 7, to: -6, period: 900, easing: "linear" }),
      );
  } else if (pose === "sleep" || pose === "sit" || pose === "flag") el.child(L(`${pose}.svg`));
  if (e.pets && pose !== "sleep") pets(el, e.pets, kw, kh, !!o.still, ghost);
  return el;
}
export const beacon = (reason, seen, size) =>
  image(`${ART}beacon-${Words.LIGHT[reason] ? reason : "finished"}${seen ? "-seen" : ""}.svg`)
    .size(size)
    .flex_none();
export const avatar = (e, w) =>
  div()
    .relative()
    .w(w)
    .h(w * 1.2)
    .flex_none()
    .child(crew(e, w / 2, w * 1.12, w * (P.isDrawn(e) ? 0.94 : 1.2), { still: true }));
// A session at a band: at Far a status marker on its hex and no crew member, nearer the crew member in its
// pose. An asleep player's sessions: fog at Far, the sleep pose at Mid and Near.
export function crewLook(e, band) {
  if (band > 0) return { pose: M.pose(e) };
  return {
    marker:
      e.state === "needs"
        ? e.hush
          ? "seen"
          : "lit"
        : e.state === "merge"
          ? "merge"
          : e.state === "working"
            ? "work"
            : e.state === "idle"
              ? "idle"
              : "fog",
  };
}
export const crewH = (hex) => Math.max(16, Math.min(120, P.hasCrew() ? hex * 0.32 + 5 : hex * 0.44));
