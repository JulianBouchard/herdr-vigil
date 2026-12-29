// What the map says: ages, names, states, one line each. Pure.

export const LIGHT = {
  asks: "#ffe08a",
  ci_failing: "#ff6b5a",
  review: "#ff8e5a",
  finished: "#ffb84d",
  stalled: "#d9a45a",
  merge: "#5fd695",
};
const WORD = {
  asks: "asks you",
  ci_failing: "CI failing",
  review: "review to answer",
  finished: "finished its turn",
  merge: "yours to merge",
  stalled: "stalled",
};
export const PR_ORDER = [
  "ci_failing",
  "changes_requested",
  "unresolved",
  "comments",
  "ci_pending",
  "green",
  "open",
  "draft",
];
export const PR_COLOR = {
  ci_failing: "#ff6b5a",
  changes_requested: "#ff8e5a",
  unresolved: "#ff8e5a",
  comments: "#ff8e5a",
  ci_pending: "#57dbe6",
  green: "#5fd695",
  draft: "#9fb0bc",
  open: "#9fb0bc",
};
export function ago(sec) {
  if (sec == null || Number.isNaN(sec)) return "";
  if (sec < 60) return "now";
  if (sec < 5400) return Math.round(sec / 60) + "m";
  if (sec < 129600) return Math.round(sec / 3600) + "h";
  return Math.round(sec / 86400) + "d";
}
export const clip = (t, n) => {
  t = String(t || "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
};
export const base = (p) =>
  String(p || "")
    .split("/")
    .filter(Boolean)
    .pop() || "";
const STOP = /^(the|a|an|of|for|in|to|is|why|and|with|on|at|by|from|two|old|new|take|over|lets|let's|our|my)$/i;
export function nickOf(title) {
  let t = String(title || "session").replace(/[^\p{L}\p{N}\s:/-]/gu, " ");
  const parts = t
    .split(":")
    .map((x) => x.trim())
    .filter(Boolean);
  if (parts.length > 1 && parts[1].length > 3) t = parts[1];
  const words = t.split(/[\s/]+/).filter((w) => w && !STOP.test(w));
  let out = "";
  for (const w of words.slice(0, 3)) {
    if ((out + " " + w).trim().length > 14 && out) break;
    out = (out + " " + w).trim();
  }
  out = clip(out || title, 14) || "Session";
  return out[0].toUpperCase() + out.slice(1);
}
const AGENT_KIND = { subagent: true, workflow: true };
const KIND_WORD = {
  subagent: "agent",
  workflow: "workflow",
  monitor: "monitor",
  watcher: "watcher",
  ci_watch: "CI watch",
  deploy: "deploy watch",
  checks: "checks watch",
  cron: "cron",
  wakeup: "wakeup",
  shell: "shell",
  bash: "shell",
  dev_server: "dev server",
  server: "dev server",
  backfill: "backfill",
};
const kindWord = (k) => KIND_WORD[k] || String(k || "task").replace(/_/g, " ");
const counted = (n, w) => `${n} ${w}${n > 1 && !/s$/.test(w) ? "es".slice(/(sh|ch)$/.test(w) ? 0 : 1) : ""}`;
// "1 monitor · 2 agents": the session's live background work by kind, agents last (all: agents too)
export function taskWords(s, all = true) {
  const n = {};
  for (const t of s.liveTasks || []) {
    if (!all && AGENT_KIND[t.kind]) continue;
    const w = kindWord(t.kind);
    n[w] = (n[w] || 0) + 1;
  }
  const last = (w) => (w === "agent" || w === "workflow" ? 1 : 0);
  return Object.keys(n)
    .sort((a, b) => last(a) - last(b))
    .map((w) => counted(n[w], w))
    .join(" · ");
}
// What a session waits on after its turn (atlas's waitingOn): "2 agents", "its CI watch", "its agent and its monitor".
const WATCH = {
  monitor: true,
  ci_watch: true,
  watcher: true,
  deploy: true,
  checks: true,
  backfill: true,
  shell: true,
  bash: true,
  wakeup: true,
};
export function waitWords(e) {
  const wo = e.s.waitingOn || {},
    a = wo.agents || 0,
    w = wo.watches || 0,
    out = [];
  if (a) out.push(a > 1 ? `${a} agents` : "its agent");
  if (w) {
    const kinds = (e.s.liveTasks || []).filter((t) => WATCH[t.kind]).map((t) => kindWord(t.kind));
    const uniq = [...new Set(kinds)];
    out.push(
      w === 1 ? "its " + (uniq[0] || "watch") : uniq.length === w ? "its " + uniq.join(" and ") : `${w} watches`,
    );
  }
  return out.join(" and ") || "background work";
}
// "calls you in 6m": a turn that ended on a watch calls you once atlas's grace runs out
const callsWords = (e) =>
  e.callsIn == null ? "" : e.callsIn > 60 ? "calls you in " + ago(e.callsIn) : "calls you soon";
// The card's family line, in phrases: "spawned by X", "siblings A, B (C done)", "spawned A (B done)",
// "talks with X", "stacks on X", "X stacks on it", "shares #N with X", "also X". Each name: {id, nick, done,
// here (on the map: a click goes to it)}.
export function familyLine(e, m) {
  const f = e.fam;
  if (!f) return [];
  const said = new Set([e.id]),
    out = [];
  const who = (id) => {
    const x = m.byId[id];
    return { id, nick: f.nick[id] || (x ? x.nick : nickOf(f.names[id])), done: f.closed.includes(id), here: !!x?.cell };
  };
  const say = (label, ids, after) => {
    const list = [...new Set(ids)].filter((id) => !said.has(id));
    if (!list.length) return;
    list.forEach((id) => said.add(id));
    out.push({ label, after: after || "", names: list.map(who) });
  };
  const L = f.links,
    sp = L.filter((x) => x.kind === "spawned");
  const parent = sp.find((x) => x.b === e.id)?.a;
  if (parent) say("spawned by", [parent]);
  if (parent)
    say(
      "siblings",
      sp.filter((x) => x.a === parent && x.b !== e.id).map((x) => x.b),
    );
  say(
    "spawned",
    sp.filter((x) => x.a === e.id).map((x) => x.b),
  );
  say(
    "talks with",
    L.filter((x) => x.kind === "messaged" && (x.a === e.id || x.b === e.id)).map((x) => (x.a === e.id ? x.b : x.a)),
  );
  say(
    "stacks on",
    L.filter((x) => x.kind === "stacked" && x.a === e.id).map((x) => x.b),
  );
  for (const x of L.filter((y) => y.kind === "stacked" && y.b === e.id)) say("", [x.a], "stacks on it");
  for (const x of L.filter((y) => y.kind === "sharedPr" && (y.a === e.id || y.b === e.id)))
    say(`shares #${x.pr} with`, [x.a === e.id ? x.b : x.a]);
  say("also", f.ids);
  return out;
}
// The card's line for another player's session: whose, which repo, how it is, its PR.
export const remoteWho = (e) =>
  [
    e.player,
    base(e.repo),
    e.asleep ? "asleep" : e.theirMove ? "waiting for " + e.player : stateWords(e),
    e.pr ? "PR #" + e.pr.number : "",
  ]
    .filter(Boolean)
    .join(" · ");
// A collision, said from one end: "Same files as bram's Speed up search: index.ts, rank.ts +3".
export function roadWords(r, e) {
  const who = e.remote ? "your " + clip(r.from.title, 40) : `${r.theirPlayer || r.to.player}'s ${clip(r.to.title, 40)}`;
  const shown = r.paths.slice(0, 2).map(base).join(", "),
    more = r.paths.length > 2 ? ` +${r.paths.length - 2}` : "";
  return `Same files as ${who}` + (shown ? ": " + shown + more : "");
}
const worst = (prs) => prs.slice().sort((a, b) => PR_ORDER.indexOf(a.status) - PR_ORDER.indexOf(b.status))[0];
export const prOf = (e) => e.prs.find((x) => x.number === e.n?.pr) || worst(e.prs);
// amber only when it needs you, green for a merge, neutral otherwise
export const tone = (e) => (e.state === "merge" ? "green" : e.state === "needs" ? "warm" : "plain");
export const askOf = (e) =>
  e.n?.ask || (e.state === "merge" ? `#${e.n?.pr || ""} is green: yours to merge` : WORD[e.reason] || "");
const doingOf = (e) => {
  const d = e.s.doing;
  return d ? `${d.tool}: ${d.arg || ""}` : "working";
};
const waitLine = (e) => {
  const label = (e.s.waitingOn.labels || [])[0],
    calls = callsWords(e);
  return "Waiting on " + waitWords(e) + (label ? ": " + label : "") + (calls ? " · " + calls : "");
};
const leftWords = (e) =>
  !e.was
    ? "no agent ran here"
    : e.left == null
      ? "Claude left"
      : e.left < 60
        ? "Claude left just now"
        : `Claude left ${ago(e.left)} ago`;
export const wantsLine = (e) =>
  (e.shell
    ? e.runs
      ? ">_ " + e.runs
      : clip(e.was?.summary, 140) || "A plain shell: no agent in it."
    : e.state === "working"
      ? e.waiting
        ? waitLine(e)
        : doingOf(e)
      : (e.state === "idle" && !e.n) || e.state === "parked"
        ? clip(e.s.summary, 140)
        : askOf(e) || clip(e.s.summary, 140)) || "Nothing wanted right now.";
export const stateWords = (e) =>
  e.rests && e.n
    ? "idle " + ago(e.wait)
    : {
        needs: e.wait < 60 ? "just stopped" : (e.reason === "stalled" ? "silent for " : "waiting ") + ago(e.wait),
        merge: "green for " + ago(e.wait),
        working: e.waiting ? "waiting on " + waitWords(e) : "working",
        parked: "parked",
        dormant: "asleep " + ago(e.wait),
        idle: "idle",
      }[e.state];
export const whoLine = (e, home) =>
  [
    e.prov.name,
    ...(e.shell
      ? ["Shell", tilde(e.s.cwd || e.s.project || "", home), e.state === "idle" ? leftWords(e) : stateWords(e)]
      : [e.kind === "claude" ? "" : e.kind, base(e.s.project), stateWords(e)]),
    e.done ? "done" : "",
    taskWords(e.s, false),
    e.muted ? "muted" : "",
    e.outside ? "read-only (in cmux)" : "",
  ]
    .filter(Boolean)
    .join(" · ");
// The bar's count of your own sessions (teammates' left out), as the map draws them: asleep is parked or put
// to sleep, idle is seen with nothing more to it, active the rest (the tip: working, needs you).
export function sessionCounts(m) {
  const own = (m?.ents || []).filter((e) => !e.remote);
  const n = (...states) => own.filter((e) => states.includes(e.state)).length;
  const asleep = n("parked", "dormant"),
    idle = own.filter((e) => e.rests || e.state === "idle").length,
    working = n("working");
  return {
    total: own.length,
    active: own.length - asleep - idle,
    idle,
    asleep,
    working,
    needs: own.length - asleep - idle - working,
  };
}
export const countsTip = (c) =>
  `${c.total} sessions: ${c.working} working, ${c.needs} need you, ${c.idle} idle, ${c.asleep} asleep (parked or put to sleep)`;
// A PR's chip: one short word and its colour.
const CHIP = {
  ci_failing: "failing",
  changes_requested: "review",
  unresolved: "review",
  comments: "review",
  ci_pending: "pending",
  green: "green",
  draft: "draft",
  open: "open",
};
export const chipOf = (p) => ({
  word: CHIP[p.status] || String(p.status || "open").replace(/_/g, " "),
  color: PR_COLOR[p.status] || "#9fb0bc",
});
// A folder, home as ~.
export const tilde = (dir, home) =>
  home && (dir === home || dir.startsWith(home + "/")) ? "~" + dir.slice(home.length) : dir;
