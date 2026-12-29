// A character: one session (or shell) of the snapshot, with Herdr's live status laid over it. Pure.
import { strHash } from "./land.js";
import { base, nickOf } from "./words.js";

// Props: background work that is not an agent, at most two beside the crew member. A bell for what watches a
// pipeline run, a spyglass for what watches anything else (a shell only once it has run 10 min).
const BELL = { ci_watch: true, deploy: true, checks: true },
  SPY = { monitor: true, watcher: true, backfill: true };
const SHELL = { shell: true, bash: true },
  LONG_SHELL = 600;
function propsOf(s, now) {
  let bell = 0,
    spy = 0;
  const waiting = !!s.waitingOn?.watches; // a shell the turn waits on is shown at once: the crew member looks at it
  for (const t of s.liveTasks || []) {
    if (BELL[t.kind]) bell++;
    else if (SPY[t.kind] || (SHELL[t.kind] && ((t.startedAt && now - t.startedAt > LONG_SHELL) || waiting))) spy++;
  }
  return [bell ? { prop: "bell", n: bell } : null, spy ? { prop: "spy", n: spy } : null].filter(Boolean);
}

const looks = (id) => {
  const h = strHash(id);
  return { tint: h % 6, hood: (h >>> 5) % 5, outfit: h >>> 9 };
};

// Reasons that are over once you have looked: no question, no red PR behind them.
const RESTS = ["finished", "stalled"];

function stateOf(e, { n, working, dialog, quiet }) {
  if (e.parked) return "parked";
  if (e.shell) return "idle";
  if (working) return "working";
  if (dialog) return "needs";
  if (!n) return "idle";
  if (e.slept) return "dormant";
  if (quiet) return "idle";
  return n.reason === "merge" ? "merge" : "needs";
}

// `live`: Map(terminal address -> Herdr's status); `kin`: who started whom; `provOf`: the regions by id.
export function characterOf(s, { live, now, kin, provOf }) {
  const n = s.needs,
    t = s.terminal || {},
    m = s.map || {};
  const herdr = t.kind === "herdr";
  // a character is a terminal: a shell has no agent in it, so no status is read and nothing is wanted
  const kind = s.kind || "claude",
    shell = kind === "shell";
  const raw = herdr && t.address && !shell ? live.get(t.address) || null : null;
  // Herdr says "working" while any background shell runs ("done · 1 shell still running"); when atlas
  // knows the turn ended and it has background work, that is the work, not a turn: atlas decides
  const bgOnly = raw === "working" && s.turn === "your_move" && ((s.liveTasks || []).length > 0 || !!s.waitingOn);
  const liveStatus = bgOnly ? "done" : raw;
  const parked = !!m.parked;
  const e = {
    id: s.id,
    s,
    n,
    kind,
    shell,
    title: s.title,
    nick: nickOf(s.title),
    parked,
    herdr,
    outside: kind === "claude" && !herdr,
    was: (shell && s.was) || null,
    runs: shell && typeof s.doing === "string" ? s.doing : null,
    left: shell && s.was?.endedAt ? now - s.was.endedAt : null,
    // `atlas send` types into Claude only
    sendable: kind === "claude" && herdr && !!t.sendable,
    address: herdr ? t.address || null : null,
    live: liveStatus,
    ctx: s.context || 0,
    prs: s.openPrs || [],
    // props: background work that is not an agent (a bell, a spyglass); agents are the pets
    props: propsOf(s, now),
    // pets: its own running background agents (and workflows), drawn at its feet
    pets: Math.min(
      3,
      Math.max(
        (s.liveTasks || []).filter((t) => t.kind === "subagent" || t.kind === "workflow").length,
        s.waitingOn?.agents || 0,
      ),
    ),
    children: kin.children[s.id] || [],
    parent: kin.parent[s.id] || null,
    ...looks(s.id),
  };
  const steps = (s.plan?.steps || []).filter((x) => x.status !== "dropped");
  e.planDone = steps.length > 0 && steps.every((x) => x.status === "done");
  // done: its PRs are all merged, nothing open, nothing running, no plan step left (the green pennant)
  e.done =
    !shell &&
    (s.mergedPrs || 0) > 0 &&
    !e.prs.length &&
    !(s.liveTasks || []).length &&
    steps.every((x) => x.status === "done");
  e.seen = !!n?.seen;
  e.wait = Math.max(0, now - (n ? n.waitFrom : s.since || now));
  e.reason = n ? n.reason : null;
  e.rank = n && n.rank != null ? n.rank : 999;
  // a muted region (`atlas region mute`): its needs stay needs, out of the queue and quiet, idle after a day
  // without news
  e.muted = !parked && (!!n?.muted || !!(provOf[m.region] && provOf[m.region].muted));
  // nobody falls asleep alone: unseen, it calls until you look; seen and out of the queue (three hours), it idles
  const quiet = n && (e.muted ? n.band === "dormant" : e.seen && !n.queued);
  e.slept = !!n?.slept; // put to sleep (`atlas sleep`, z) until its next news: the one way to sleep, with parking
  // its turn ended waiting on its own background agents: it works on, nothing is the person's move yet
  // a dialog is up: Herdr sees it, or atlas's hook did (Herdr reads none from a Claude it takes for a
  // shell, and may still say "working"): it waits on you, whatever else says it works
  const dialog = !shell && (liveStatus === "blocked" || !!s.pendingPrompt);
  e.waiting = !n && !!s.waitingOn && !dialog;
  e.callsIn = e.waiting && s.waitingOn.until ? s.waitingOn.until - now : null; // a watch's grace: it calls you after
  const working =
    !dialog &&
    (e.waiting ||
      liveStatus === "working" ||
      (s.turn === "working" && !["idle", "done", "error", "blocked"].includes(liveStatus)));
  e.state = stateOf(e, { n, working, dialog, quiet });
  if (e.state === "needs" && !e.reason) {
    e.reason = "asks";
    e.wait = 0;
    e.rank = 0;
  }
  e.blocked = dialog; // Shift+Esc cancels it
  e.lit = e.state === "needs" && !e.seen && !e.muted;
  e.hush = e.seen || e.muted; // drawn hollow: seen, or muted
  e.rests = e.state === "idle" || (e.state === "needs" && e.seen && !dialog && RESTS.includes(e.reason)); // seen, and nothing more to it: it idles
  e.region = provOf[m.region] ? m.region : "landing"; // atlas puts a parked one in the Fallows
  e.lx = m.x;
  e.ly = m.y;
  return e;
}

// Another player's session as a crew member: what it shares, read-only, and never lit (warm is "needs you").
// Its pose alone says how it is: works while running, gazes while waiting on its own work, sits while it
// waits for its player, sleeps when the player is asleep.
export function remoteEnt(s, pl, now) {
  const since = s.since > 0 ? s.since / 1000 : now,
    waiting = !pl.asleep && !s.needs && s.turn === "waiting";
  const state = pl.asleep ? "dormant" : !s.needs && (s.turn === "running" || waiting) ? "working" : "idle";
  const prs = s.pr ? [{ number: s.pr.number, url: s.pr.url, status: "open" }] : [];
  const title = s.title || base(s.repo) || "session";
  return {
    id: s.id,
    remote: true,
    player: pl.player,
    asleep: pl.asleep,
    theirMove: !pl.asleep && s.needs,
    repo: s.repo,
    pr: s.pr,
    goal: s.goal,
    s: {
      id: s.id,
      title,
      project: s.repo,
      branch: s.branch,
      plan: { goal: s.goal, steps: s.steps.map((x) => ({ text: x.title, status: x.done ? "done" : "todo" })) },
      openPrs: prs,
      mergedPrs: 0,
      liveTasks: [],
      waitingOn: waiting ? {} : null,
      summary: "",
    },
    n: null,
    title,
    nick: nickOf(title),
    parked: false,
    herdr: false,
    outside: false,
    sendable: false,
    address: null,
    live: null,
    ctx: 0,
    prs,
    props: [],
    pets: 0,
    children: [],
    parent: null,
    ...looks(s.id),
    planDone: false,
    done: false,
    seen: false,
    wait: Math.max(0, now - since),
    reason: null,
    rank: 999,
    muted: false,
    waiting,
    callsIn: null,
    state,
    blocked: false,
    lit: false,
    hush: false,
    region: null,
    lx: null,
    ly: null,
  };
}
