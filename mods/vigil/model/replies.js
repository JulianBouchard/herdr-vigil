// What can be sent to a session with one key, and which of it fits now. Pure.
import { prOf } from "./words.js";

// Quick sends. Letters avoid h j k l (movement), p (park), "." (seen). `open` sends nothing.
const ACTIONS = [
  { id: "go", k: "g", label: "go", send: "go" },
  { id: "walk", k: "w", label: "walk me through it", send: "walk me through it" },
  { id: "where", k: "s", label: "where are we?", send: "where are we in the grand scheme? what's next" },
  { id: "agents", k: "a", label: "spawn subagents, parallel", send: "spawn subagents for this, in parallel" },
  { id: "deploy", k: "d", label: "I'll deploy, watch it", send: "merged, I'll deploy, watch it" },
  { id: "makepr", k: "m", label: "make the PR", send: "push and make the PR" },
  { id: "comments", k: "c", label: "check PR comments", send: "let's check the PR comments" },
  { id: "openpr", k: "o", label: "open the PR", open: true, atlas: true },
  { id: "fixci", k: "f", label: "fix the failing CI", send: "CI is failing, find out why and fix it" },
  { id: "quality", k: "q", label: "clean, composable, minimal?", send: "is it clean, composable, minimal?" },
  { id: "rebase", k: "b", label: "rebase", send: "rebase" },
  { id: "mergegreen", k: "G", label: "merge once green", send: "merge once green" },
  { id: "cleanup", k: "u", label: "cleanup", send: "cleanup" },
  // the one-button end: it wraps up, checks nothing is lost, then closes itself (`atlas close`)
  {
    id: "done",
    k: "x",
    label: "we're done here",
    atlas: true,
    send: "We're done here. Wrap up: (1) make sure nothing is lost: no uncommitted changes, everything pushed; if anything isn't, stop and tell me instead of closing. (2) clean up: stop your background tasks, monitors and dev servers, remove this session's worktree and local branch if its PRs are merged (keep them otherwise), finish your atlas plan. (3) give me two lines: what was done, anything left open. (4) run `atlas close` as your very last command: it closes this session after your turn ends.",
  },
];
// the ones there are: without atlas not those that lean on it
export const replies = (alone) => (alone ? ACTIONS.filter((a) => !a.atlas) : ACTIONS);
export const ACT = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
export function suggested(e) {
  const out = [];
  if (e.done || e.planDone) out.push("done");
  if (e.reason === "ci_failing") out.push("fixci", "walk", "openpr");
  else if (e.reason === "review") out.push("comments", "openpr", "walk");
  else if (e.state === "merge") out.push("openpr", "deploy", "quality");
  else if (e.reason === "stalled") out.push("go", "where");
  else {
    if (!e.prs.length && !e.s.mergedPrs && e.s.worktree) out.push("makepr");
    out.push("go", "walk", "where");
  }
  return [...new Set(out)]
    .filter((id) => id !== "openpr" || e.prs.length)
    .slice(0, 3)
    .map((id) => ACT[id]);
}
// The one thing to do. A reply only when the reason names it; otherwise: go in.
export function primary(e, inside) {
  const A = (id, label) => ({ act: id, k: ACT[id].k, label });
  if (e.state === "merge" && e.prs.length) return A("openpr", `Open #${prOf(e).number} to merge`);
  if (e.sendable && e.done && e.state !== "working") return A("done", "We're done here");
  if (e.sendable && e.state === "needs") {
    if (e.reason === "ci_failing") return A("fixci", "Fix the failing CI");
    if (e.reason === "review") return A("comments", "Check the PR comments");
    if (e.reason === "stalled") return A("go", "Nudge it: go");
    if (e.planDone) return A("done", "We're done here");
  }
  if (inside) return null; // inside, the terminal is the action
  return {
    enter: true,
    k: "⏎",
    label: e.outside
      ? "Look inside"
      : e.state === "working"
        ? "Go in and watch"
        : e.state === "needs"
          ? "Go in and answer"
          : "Go in",
  };
}
// The quick replies for this state: the suggested ones first, then the usual ones, `n` in all.
export function quick(e, n) {
  const out = suggested(e).map((a) => a.id);
  for (const id of ["go", "walk", "where", "comments", "fixci", "openpr", "makepr"]) {
    if (out.length >= n) break;
    if (
      out.includes(id) ||
      (id === "openpr" && !e.prs.length) ||
      (id === "comments" && !e.prs.length) ||
      (id === "fixci" && !e.prs.some((p) => p.status === "ci_failing")) ||
      (id === "makepr" && (e.prs.length || !e.s.worktree))
    )
      continue;
    out.push(id);
  }
  return out.slice(0, n).map((id) => ACT[id]);
}
