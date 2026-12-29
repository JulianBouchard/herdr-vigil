// From `atlas snapshot --map` (+ Herdr's live agent status) to what the map draws: provinces, hexes,
// crew and the queue. Atlas decides `needs` (reason, queued, lane, rank, ask); this never derives
// it again, it only lays live Herdr status over it between polls.
import { px, pxToHex, key, disc, ring, hdist, corner, groundLoops, DIRS, SLOTS, ISLE, SQ3 } from "./geo.js";
import * as Land from "./land.js";
import * as Team from "./team.js";
import { CINDER_R, wildsOf } from "./wilds.js";

export const LIGHT = { asks: "#ffe08a", ci_failing: "#ff6b5a", review: "#ff8e5a", finished: "#ffb84d", stalled: "#d9a45a", merge: "#5fd695" };
export const WORD = { asks: "asks you", ci_failing: "CI failing", review: "review to answer", finished: "finished its turn", merge: "yours to merge", stalled: "stalled" };
export const PR_ORDER = ["ci_failing", "changes_requested", "unresolved", "comments", "ci_pending", "green", "open", "draft"];
export const PR_COLOR = { ci_failing: "#ff6b5a", changes_requested: "#ff8e5a", unresolved: "#ff8e5a", comments: "#ff8e5a", ci_pending: "#57dbe6", green: "#5fd695", draft: "#9fb0bc", open: "#9fb0bc" };
// A hex's tint by biome. The first six are the map's own, dealt to regions in turn; the next seven are
// the ones a region can choose (`atlas region biome`). All cool and quiet: warm means "needs you".
export const BIOME = {
  slate: "#3a4856", moss: "#2b5645", pine: "#1d4a54", fjord: "#26486e", lichen: "#47594b", tarn: "#303d63", landing: "#232c34", fallows: "#1a2128",
  meadow: "#335a4c", forest: "#1f4540", desert: "#66675f", tundra: "#4c5c69", marsh: "#2a4447", heath: "#423f58", steppe: "#4a574f",
};
export const WATER = "#0b1d38";
const BIOMES = ["slate", "moss", "pine", "fjord", "lichen", "tarn"];
// A region's own colour (`atlas region color`, an index 0-11): the quiet cool tints above (desert is the one
// warm-leaning nature, so it is left out). Warm stays reserved for "needs you".
export const TINTS = [...BIOMES, "meadow", "forest", "tundra", "marsh", "heath", "steppe"].map((b) => BIOME[b]);

// Quick sends. Letters avoid h j k l (movement), p (park), "." (seen). `open` sends nothing.
export const ACTIONS = [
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
  { id: "done", k: "x", label: "we're done here", atlas: true, send: "We're done here. Wrap up: (1) make sure nothing is lost: no uncommitted changes, everything pushed; if anything isn't, stop and tell me instead of closing. (2) clean up: stop your background tasks, monitors and dev servers, remove this session's worktree and local branch if its PRs are merged (keep them otherwise), finish your atlas plan. (3) give me two lines: what was done, anything left open. (4) run `atlas close` as your very last command: it closes this session after your turn ends." },
];
// the ones there are: without atlas not those that lean on it
export const replies = (alone) => (alone ? ACTIONS.filter((a) => !a.atlas) : ACTIONS);
export const ACT = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

export function ago(sec) {
  if (sec == null || isNaN(sec)) return "";
  if (sec < 60) return "now";
  if (sec < 5400) return Math.round(sec / 60) + "m";
  if (sec < 129600) return Math.round(sec / 3600) + "h";
  return Math.round(sec / 86400) + "d";
}
export const clip = (t, n) => {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
};
export const base = (p) => String(p || "").split("/").filter(Boolean).pop() || "";
const STOP = /^(the|a|an|of|for|in|to|is|why|and|with|on|at|by|from|two|old|new|take|over|lets|let's|our|my)$/i;
export function nickOf(title) {
  let t = String(title || "session").replace(/[^\p{L}\p{N}\s:/-]/gu, " ");
  const parts = t.split(":").map((x) => x.trim()).filter(Boolean);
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
const hash = Land.strHash;
const AGENT_KIND = { subagent: true, workflow: true };
const KIND_WORD = { subagent: "agent", workflow: "workflow", monitor: "monitor", watcher: "watcher", ci_watch: "CI watch", deploy: "deploy watch", checks: "checks watch", cron: "cron", wakeup: "wakeup", shell: "shell", bash: "shell", dev_server: "dev server", server: "dev server", backfill: "backfill" };
const kindWord = (k) => KIND_WORD[k] || String(k || "task").replace(/_/g, " ");
const counted = (n, w) => `${n} ${w}${n > 1 && !/s$/.test(w) ? "es".slice(/(sh|ch)$/.test(w) ? 0 : 1) : ""}`;
// "1 monitor · 2 agents": the session's live background work by kind, agents last (all: agents too)
export function taskWords(s, all = true) {
  const n = {};
  for (const t of s.liveTasks || []) { if (!all && AGENT_KIND[t.kind]) continue; const w = kindWord(t.kind); n[w] = (n[w] || 0) + 1; }
  const last = (w) => (w === "agent" || w === "workflow" ? 1 : 0);
  return Object.keys(n).sort((a, b) => last(a) - last(b)).map((w) => counted(n[w], w)).join(" · ");
}
// Props: background work that is not an agent, at most two beside the crew member. A bell for what watches a
// pipeline run, a spyglass for what watches anything else (a shell only once it has run 10 min).
const BELL = { ci_watch: true, deploy: true, checks: true }, SPY = { monitor: true, watcher: true, backfill: true };
const SHELL = { shell: true, bash: true }, LONG_SHELL = 600;
export function propsOf(s, now) {
  let bell = 0, spy = 0;
  const waiting = !!(s.waitingOn && s.waitingOn.watches); // a shell the turn waits on is shown at once: the crew member looks at it
  for (const t of s.liveTasks || []) {
    if (BELL[t.kind]) bell++;
    else if (SPY[t.kind] || (SHELL[t.kind] && ((t.startedAt && now - t.startedAt > LONG_SHELL) || waiting))) spy++;
  }
  return [bell ? { prop: "bell", n: bell } : null, spy ? { prop: "spy", n: spy } : null].filter(Boolean);
}
// What a session waits on after its turn (atlas's waitingOn): "2 agents", "its CI watch", "its agent and its monitor".
const WATCH = { monitor: true, ci_watch: true, watcher: true, deploy: true, checks: true, backfill: true, shell: true, bash: true, wakeup: true };
export function waitWords(e) {
  const wo = e.s.waitingOn || {}, a = wo.agents || 0, w = wo.watches || 0, out = [];
  if (a) out.push(a > 1 ? `${a} agents` : "its agent");
  if (w) {
    const kinds = (e.s.liveTasks || []).filter((t) => WATCH[t.kind]).map((t) => kindWord(t.kind));
    const uniq = [...new Set(kinds)];
    out.push(w === 1 ? "its " + (uniq[0] || "watch") : uniq.length === w ? "its " + uniq.join(" and ") : `${w} watches`);
  }
  return out.join(" and ") || "background work";
}
// "calls you in 6m": a turn that ended on a watch calls you once atlas's grace runs out
export const callsWords = (e) => (e.callsIn == null ? "" : e.callsIn > 60 ? "calls you in " + ago(e.callsIn) : "calls you soon");
export const looks = (id) => { const h = hash(id); return { tint: h % 6, hood: (h >>> 5) % 5, outfit: h >>> 9 }; };

// live: Map(address -> herdr status). now: unix seconds. team (optional): {world, signals (parsed
// daemon files), dismissed (collision ids marked "Not a conflict"), board, lobby (parsed board.json
// and lobby.json)}. Without a world nothing changes; without a board there is no harbour.
const RESTS = ["finished", "stalled"]; // reasons that are over once you have looked: no question, no red PR behind them
export function build(snap, live, now, team, isleAt) {
  // Islands: each is its own landmass; the mainland (first) holds the capital. The Landing (where
  // a session without a region stands) and the Fallows (where a parked one does) are atlas regions like the
  // rest, never the capital, the Fallows taking the island's slot the first time. Every region is pinned
  // (`region.at`, one grid for all islands): it is drawn where it is pinned, whatever else moves. A region
  // without a pin is laid out once and pinned (`pins`).
  const names = (snap.islands && snap.islands.length ? snap.islands : ["Work"]).slice();
  const isleOf = (r) => { const n = r.island || names[0]; if (!names.includes(n)) names.push(n); return n; };
  const regions = snap.regions.slice();
  const ci = regions.findIndex((r) => isleOf(r) === names[0] && (/^capital$/i.test(r.id) || /^capital$/i.test(r.name || "")));
  if (ci > 0) regions.unshift(regions.splice(ci, 1)[0]);
  const islands = names.map((name, i) => ({ name, n: i + 1, provs: [] }));
  const isleBy = Object.fromEntries(islands.map((x) => [x.name, x]));
  const spot = (a) => (a && Number.isFinite(+a.q) && Number.isFinite(+a.r) ? [Math.round(+a.q), Math.round(+a.r)] : null);
  regions.forEach((r, i) => {
    const tint = Number.isInteger(r.tint) && TINTS[r.tint] ? r.tint : null;
    isleBy[isleOf(r)].provs.push({ id: r.id, name: r.name || r.id, kind: i || OWN[r.id] ? "region" : "capital", muted: !!r.muted, biome: Land.NATURES.includes(r.biome) || (!!r.biome && OWN[r.id] === r.biome) ? r.biome : BIOMES[i % BIOMES.length],
      at: spot(r.at), pref: r.id === "fallows" ? ISLE : undefined, R: SIZES.includes(r.size) ? r.size : 2, tint, number: Number.isInteger(r.number) && r.number >= 1 && r.number <= 9 ? r.number : null });
  });
  for (const isl of islands) for (const p of isl.provs) p.isle = isl.name;
  layout(islands);
  const { others, world } = teamIsles(islands, team);
  const provs = islands.flatMap((x) => x.provs);
  for (const p of provs) if (!p.remote) p.color = p.tint != null ? TINTS[p.tint] : BIOME[p.biome];
  // numbers (the province key and the label): a region's own number first, the rest take the free ones in order
  const taken = new Set();
  for (const p of provs) if (p.number && !taken.has(p.number)) { taken.add(p.number); p.n = p.number; }
  let next = 1;
  for (const p of provs) {
    if (p.n) continue;
    if (p.remote) { p.n = null; continue; } // another player's: no key of yours
    while (taken.has(next)) next++;
    p.n = next <= 9 ? next : null;
    taken.add(next);
  }
  const cells = new Map();
  provs.forEach((p, i) => {
    p.ents = [];
    p.cells = (p.shape || disc(p.R, i * 1.3)).map(([lq, lr]) => {
      const q = p.c[0] + lq, r = p.c[1] + lr, [x, y] = px(q, r);
      const c = { q, r, lq, lr, prov: p, ent: null, x, y };
      if (!cells.has(key(q, r))) cells.set(key(q, r), c); // an overlap (old data): both are drawn, the first owns the hex
      return c;
    });
    [p.x, p.y] = px(p.c[0], p.c[1]);
  });
  // two provinces sharing a hex: never made here (moves that would are refused), but drawn if the data has it
  const overlaps = [];
  for (let i = 0; i < provs.length; i++) for (let j = i + 1; j < provs.length; j++) {
    const a = provs[i], b = provs[j];
    if (a.remote || b.remote) continue; // another player's map is drawn as they have it
    if (hdist(a.c[0] - b.c[0], a.c[1] - b.c[1]) <= a.R + b.R) overlaps.push([a, b]);
  }
  // what to pin now: every region drawn without a pin, exactly where it is drawn
  const pins = provs.filter((p) => settled(p) && !p.at).map((p) => ({ id: p.id, q: p.c[0], r: p.c[1] }));
  const provOf = Object.fromEntries(provs.map((p) => [p.id, p]));
  Land.seed(provs, cells); // patches and where lakes would lie
  const kids = {}, parent = {};
  for (const [a, b] of snap.edges.spawned || []) { (kids[a] = kids[a] || []).push(b); parent[b] = a; }

  const ents = snap.sessions.map((s) => {
    const n = s.needs, t = s.terminal || {}, m = s.map || {};
    const herdr = t.kind === "herdr";
    // a character is a terminal: a shell has no agent in it, so no status is read and nothing is wanted
    const kind = s.kind || "claude", shell = kind === "shell";
    const raw = herdr && t.address && !shell ? live.get(t.address) || null : null;
    // Herdr says "working" while any background shell runs ("done · 1 shell still running"); when atlas
    // knows the turn ended and it has background work, that is the work, not a turn: atlas decides
    const bgOnly = raw === "working" && s.turn === "your_move" && ((s.liveTasks || []).length > 0 || !!s.waitingOn);
    const liveStatus = bgOnly ? "done" : raw;
    const parked = !!m.parked;
    const e = {
      id: s.id, s, n, kind, shell, title: s.title, nick: nickOf(s.title), parked, herdr, outside: kind === "claude" && !herdr,
      was: (shell && s.was) || null, runs: shell && typeof s.doing === "string" ? s.doing : null, left: shell && s.was && s.was.endedAt ? now - s.was.endedAt : null,
      // `atlas send` types into Claude only
      sendable: kind === "claude" && herdr && !!t.sendable, address: herdr ? t.address || null : null, live: liveStatus,
      ctx: s.context || 0, prs: s.openPrs || [],
      // props: background work that is not an agent (a bell, a spyglass); agents are the pets
      props: propsOf(s, now),
      // pets: its own running background agents (and workflows), drawn at its feet
      pets: Math.min(3, Math.max((s.liveTasks || []).filter((t) => t.kind === "subagent" || t.kind === "workflow").length, (s.waitingOn || {}).agents || 0)),
      children: kids[s.id] || [], parent: parent[s.id] || null, ...looks(s.id),
    };
    const steps = ((s.plan && s.plan.steps) || []).filter((x) => x.status !== "dropped");
    e.planDone = steps.length > 0 && steps.every((x) => x.status === "done");
    // done: its PRs are all merged, nothing open, nothing running, no plan step left (the green pennant)
    e.done = !shell && (s.mergedPrs || 0) > 0 && !e.prs.length && !(s.liveTasks || []).length && steps.every((x) => x.status === "done");
    e.seen = !!(n && n.seen);
    e.wait = Math.max(0, now - (n ? n.waitFrom : s.since || now));
    e.reason = n ? n.reason : null;
    e.rank = n && n.rank != null ? n.rank : 999;
    // a muted region (`atlas region mute`): its needs stay needs, out of the queue and quiet, idle after a day
    // without news
    e.muted = !parked && (!!(n && n.muted) || !!(provOf[m.region] && provOf[m.region].muted));
    // nobody falls asleep alone: unseen, it calls until you look; seen and out of the queue (three hours), it idles
    const quiet = n && (e.muted ? n.band === "dormant" : e.seen && !n.queued);
    e.slept = !!(n && n.slept); // put to sleep (`atlas sleep`, z) until its next news: the one way to sleep, with parking
    // its turn ended waiting on its own background agents: it works on, nothing is the person's move yet
    // a dialog is up: Herdr sees it, or atlas's hook did (Herdr reads none from a Claude it takes for a
    // shell, and may still say "working"): it waits on you, whatever else says it works
    const dialog = !shell && (liveStatus === "blocked" || !!s.pendingPrompt);
    e.waiting = !n && !!s.waitingOn && !dialog;
    e.callsIn = e.waiting && s.waitingOn.until ? s.waitingOn.until - now : null; // a watch's grace: it calls you after
    const working = !dialog && (e.waiting || liveStatus === "working" || (s.turn === "working" && !["idle", "done", "error", "blocked"].includes(liveStatus)));
    e.state = parked ? "parked" : shell ? "idle" : working ? "working" : dialog ? "needs" : !n ? "idle"
      : e.slept ? "dormant" : quiet ? "idle" : n.reason === "merge" ? "merge" : "needs";
    if (e.state === "needs" && !e.reason) { e.reason = "asks"; e.wait = 0; e.rank = 0; }
    e.blocked = dialog; // Shift+Esc cancels it
    e.lit = e.state === "needs" && !e.seen && !e.muted;
    e.hush = e.seen || e.muted; // drawn hollow: seen, or muted
    e.rests = e.state === "idle" || (e.state === "needs" && e.seen && !dialog && RESTS.includes(e.reason)); // seen, and nothing more to it: it idles
    e.region = provOf[m.region] ? m.region : "landing"; // atlas puts a parked one in the Fallows
    e.lx = m.x; e.ly = m.y;
    return e;
  });
  const byId = Object.fromEntries(ents.map((e) => [e.id, e]));
  // ids from outside (a goto, the team's signals) may be a session's: its character is the terminal it is in
  const who = (id) => byId[id] || ents.find((e) => e.s.session === id) || null;
  // hexes: the stored position first, then the village fills outward from the centre; children next to parents
  const put = (e, c) => { e.cell = c; c.ent = e; e.prov = c.prov; e.x = c.x; e.y = c.y; c.prov.ents.push(e); };
  const rest = [];
  for (const e of ents) {
    const p = provOf[e.region];
    const c = p && e.lx != null && e.ly != null && cells.get(key(p.c[0] + Math.round(e.lx), p.c[1] + Math.round(e.ly)));
    if (c && c.prov === p && !c.ent) put(e, c); else rest.push(e);
  }
  // Lakes: water where no session already stands. Nobody is placed on water.
  for (const c of cells.values()) c.water = c.lake && !c.ent;
  const order = (e) => (e.parent && byId[e.parent] ? ents.indexOf(byId[e.parent]) + 0.5 : ents.indexOf(e));
  const unplaced = [];
  for (const e of rest.sort((a, b) => order(a) - order(b))) {
    const p = provOf[e.region];
    if (!p) continue; // no Landing in the snapshot (an older atlas): nowhere to stand
    const free = (x) => !x.ent && !x.water && x.prov.id !== "fallows"; // only the parked stand there
    // a spawned child you never placed: a free hex beside its parent, in its own province
    const by = !e.parked && e.lx == null && e.parent && byId[e.parent] && byId[e.parent].cell;
    const near = by && DIRS.map(([dq, dr]) => cells.get(key(by.q + dq, by.r + dr))).find((x) => x && x.prov === p && !x.ent && !x.water);
    const c = near || p.cells.find((x) => !x.ent && !x.water) || [...cells.values()].find((x) => free(x) && x.prov.isle === p.isle) || [...cells.values()].find(free);
    if (!c) continue;
    put(e, c);
    // written back once (positions only: the region stays whatever atlas resolves), so nothing moves later
    if (c.prov === p && (e.lx == null || e.ly == null)) unplaced.push({ session: e.id, x: c.lq, y: c.lr });
  }
  // the other players' sessions: on their hex in their own region, else on their island's harbour row (as
  // teamIsles laid them out); a hex that turns out to be another province's holds nobody
  for (const x of others) for (const s of x.pl.sessions) {
    const at = x.spots.get(s.id), c = at && cells.get(key(at.hex[0] + x.at[0], at.hex[1] + x.at[1]));
    if (!c || c.ent || c.prov.id !== at.prov) continue;
    const e = remoteEnt(s, x.pl, now);
    e.region = c.prov.id;
    put(e, c);
    byId[e.id] = e;
  }
  // more parked than the Fallows holds: one size larger, where there is room (the view saves it, so it is
  // the same for everyone); until then the rest stand on free hexes nearby
  const fal = provOf.fallows, crowded = fal && ents.some((e) => e.region === fal.id && e.prov !== fal);
  const grow = crowded && fal.R < 5 && clear(provs.filter((p) => !p.remote && p !== fal), fal.c, fal.R + 1, fal.isle) ? fal.R + 1 : null;
  const placed = [...ents.filter((e) => e.cell), ...others.flatMap((x) => x.pl.sessions.map((s) => byId[s.id]).filter((e) => e && e.cell))];
  // collisions (signals.json): a road from your session to theirs, both on the map
  const gone = team && team.dismissed instanceof Set ? team.dismissed : new Set();
  const roads = (others.length ? Team.collisions(team.signals) : []).filter((c) => !gone.has(c.id))
    .map((c) => ({ ...c, from: who(c.mine), to: byId[c.theirSession] }))
    .filter((r) => r.from && r.from.cell && !r.from.remote && r.to && r.to.remote);
  for (const r of roads) for (const e of [r.from, r.to]) (e.roads = e.roads || []).push(r);
  // Families (atlas: spawned, messaged, stacked, a shared PR): one patch of ground under each, a loop per
  // contiguous piece, never a line between pieces.
  const families = (snap.families || []).map((f) => {
    const fam = { id: f.id, root: f.root || null, ids: f.members || [], closed: f.closed || [], names: f.names || {}, links: f.links || [] };
    fam.ents = fam.ids.map((id) => byId[id]).filter((e) => e && e.cell);
    for (const e of fam.ents) e.fam = fam;
    fam.loops = groundLoops(fam.ents.map((e) => e.cell), GROUND_INSET);
    fam.seams = seamsOf(fam.ents.map((e) => e.cell), cells);
    fam.nick = famNicks(fam.ids.map((id) => [id, byId[id] ? byId[id].title : fam.names[id]]));
    return fam;
  });
  const trees = treesOf(snap, ents, byId);
  for (const p of provs) {
    p.ents.sort((a, b) => a.cell.r - b.cell.r || a.cell.q - b.cell.q);
    p.ents.forEach((e, i) => { e.num = i + 1; });
    p.lit = p.ents.filter((e) => e.lit && !e.remote).length; // another player's light is theirs
  }
  for (const isl of islands) {
    const cs = isl.provs.flatMap((p) => p.cells);
    isl.cells = cs;
    isl.lit = isl.provs.reduce((n, p) => n + p.lit, 0);
    if (cs.length) { isl.x = (Math.min(...cs.map((c) => c.x)) + Math.max(...cs.map((c) => c.x))) / 2; isl.y1 = Math.max(...cs.map((c) => c.y)); }
  }
  const shown = islands.filter((x) => x.provs.length);
  const lakes = Land.lakeShapes(cells);
  // what the terrain is built from: a change here builds it again
  const landKey = provs.map((p) => `${p.id}:${p.biome}:${p.color}:${p.c}:${p.R}${p.shape ? "/" + p.shape.length : ""}`).join("|") + "~" + xsWater(cells);
  const sort = (a, b) => a.seen - b.seen || a.rank - b.rank || b.wait - a.wait;
  const main = placed.filter((e) => e.state === "needs" && !e.muted && !e.remote).sort(sort);
  const merge = placed.filter((e) => e.state === "merge" && !e.muted && !e.remote).sort(sort);
  const board = boardOf(Team.roots(team && team.board), world, provs);
  const wilds = snap.tickets ? wildsOf(snap.tickets, harbourAt([...cells.values(), ...(board ? board.cells : [])].map((c) => [c.q, c.r]), CINDER_R, null, isleAt), byId) : null;
  const xs = [...cells.values(), ...(board ? board.cells : []), ...(wilds ? wilds.cells : [])];
  const bounds = {
    x0: Math.min(...xs.map((c) => c.x)) - SQ3H - 0.4, x1: Math.max(...xs.map((c) => c.x)) + SQ3H + 0.4,
    y0: Math.min(...xs.map((c) => c.y)) - 1.6, y1: Math.max(...xs.map((c) => c.y)) + 1.3,
  };
  const famKey = families.map((f) => f.id + ":" + f.ents.map((e) => e.cell.q + "," + e.cell.r).join(";")).join("|")
    + (trees.length ? "#" + trees.map((t) => t.root + ":" + t.color + ":" + t.ents.map((e) => (e.cell ? e.cell.q + "," + e.cell.r : "")).join(";")).join("|") : "");
  return { snap, now, provs, provOf, cells, ents: placed, byId, who, main, merge, ring: main.concat(merge), unplaced, pins, grow, overlaps, bounds, edges: snap.edges || {}, islands: shown, lakes, landKey, families, trees, famKey, roads,
    board, wilds, lobby: Team.lobby(team && team.lobby) };
}
// Ranks. A spawn tree (atlas `spawned`: a session that started another, by `atlas new` from inside it or a
// launch read from its transcript): its top is the commander, a member with a parent and children of its own
// a captain, one with a parent only crew. Each tree wears one of FAMILY's colours (the scarf, the cape, the
// outline around its tiles), dealt by its commander's id, the next free one on a clash. Your sessions only.
export const FAMILY = ["#a98bff", "#e27bd6", "#7ab8ff", "#d3dce4"];
export const TIER_SCALE = { commander: 1.2, captain: 1.1, crew: 1 };
export function treesOf(snap, ents, byId) {
  const parentOf = {}, kids = {};
  for (const [a, b] of (snap.edges && snap.edges.spawned) || []) {
    if (a === b || parentOf[b] || !byId[a] || !byId[b] || byId[a].remote || byId[b].remote) continue;
    let up = a;
    while (up && up !== b) up = parentOf[up];
    if (up === b) continue; // b is above a already: a link that closes a loop
    parentOf[b] = a;
    (kids[a] = kids[a] || []).push(b);
  }
  const rootOf = (id) => { while (parentOf[id]) id = parentOf[id]; return id; }; // no loops: refused above
  const by = {};
  for (const e of ents) {
    if (e.remote) continue;
    const up = !!parentOf[e.id], down = !!(kids[e.id] || []).length;
    e.tier = down ? (up ? "captain" : "commander") : up ? "crew" : null;
    e.parentId = parentOf[e.id] || null;
    if (e.tier) (by[rootOf(e.id)] = by[rootOf(e.id)] || []).push(e);
  }
  const taken = new Set();
  return Object.keys(by).sort().map((root) => {
    let color = hash(root) % FAMILY.length;
    for (let n = 0; n < FAMILY.length && taken.has(color); n++) color = (color + 1) % FAMILY.length;
    taken.add(color);
    const t = { root, color, ents: by[root] };
    for (const e of t.ents) e.famColor = color;
    t.loops = groundLoops(t.ents.filter((e) => e.cell).map((e) => e.cell), TREE_INSET);
    return t;
  });
}
// Names inside a family: a first word every member's title shares ("Search …") says nothing there, so it goes.
function famNicks(pairs) {
  const words = pairs.map(([, t]) => String(t || "session").trim().split(/\s+/));
  const first = words[0][0].toLowerCase(), common = words.every((w) => w.length > 1 && w[0].toLowerCase() === first);
  return Object.fromEntries(pairs.map(([id, t], i) => [id, nickOf(common ? words[i].slice(1).join(" ") : t)]));
}
const GROUND_INSET = 0.022;
const TREE_INSET = 0.07; // a spawn tree's outline sits just inside its tiles' edge
// The grout between two members of one province, filled with their tile: a strip along each shared edge and
// the small triangle where three meet, so the family's ground reads as one tile. {color, over (a patch's
// biome), pts}. Members in two provinces keep the border between them.
function seamsOf(list, cells) {
  const mine = new Set(list), out = [], tri = new Set(), R = 0.96; // a hair into each tile: no seam of anti-aliasing
  const at = (c, i) => { const k = corner(i % 6, R); return [c.x + k[0], c.y + k[1]]; };
  const nb = (c, i) => { const d = DIRS[i % 6], n = cells.get(key(c.q + d[0], c.r + d[1])); return n && mine.has(n) && n.prov === c.prov ? n : null; };
  const tint = (...cs) => ({ color: cs[0].prov.color, over: cs.every((c) => c.biome && c.biome === cs[0].biome && c.biome !== c.prov.biome) ? cs[0].biome : null });
  for (const c of list) {
    for (let i = 0; i < 3; i++) { const n = nb(c, i); if (n) out.push({ ...tint(c, n), pts: [at(c, i), at(c, i + 1), at(n, i + 3), at(n, i + 4)] }); }
    for (let i = 0; i < 6; i++) {
      const a = nb(c, i), b = nb(c, i + 1);
      if (!a || !b) continue;
      const k = [c, a, b].map((x) => key(x.q, x.r)).sort().join("|");
      if (tri.has(k)) continue;
      tri.add(k);
      out.push({ ...tint(c, a, b), pts: [at(c, i + 1), at(a, i + 3), at(b, i + 5)] });
    }
  }
  return out;
} // a family's ground ends at its tiles' own edge: the grout around it stays

// The card's family line, in phrases: "spawned by X", "siblings A, B (C done)", "spawned A (B done)",
// "talks with X", "stacks on X", "X stacks on it", "shares #N with X", "also X". Each name: {id, nick, done,
// here (on the map: a click goes to it)}.
export function familyLine(e, m) {
  const f = e.fam;
  if (!f) return [];
  const said = new Set([e.id]), out = [];
  const who = (id) => {
    const x = m.byId[id];
    return { id, nick: f.nick[id] || (x ? x.nick : nickOf(f.names[id])), done: f.closed.includes(id), here: !!(x && x.cell) };
  };
  const say = (label, ids, after) => {
    const list = [...new Set(ids)].filter((id) => !said.has(id));
    if (!list.length) return;
    list.forEach((id) => said.add(id));
    out.push({ label, after: after || "", names: list.map(who) });
  };
  const L = f.links, sp = L.filter((x) => x.kind === "spawned");
  const parent = (sp.find((x) => x.b === e.id) || {}).a;
  if (parent) say("spawned by", [parent]);
  if (parent) say("siblings", sp.filter((x) => x.a === parent && x.b !== e.id).map((x) => x.b));
  say("spawned", sp.filter((x) => x.a === e.id).map((x) => x.b));
  say("talks with", L.filter((x) => x.kind === "messaged" && (x.a === e.id || x.b === e.id)).map((x) => (x.a === e.id ? x.b : x.a)));
  say("stacks on", L.filter((x) => x.kind === "stacked" && x.a === e.id).map((x) => x.b));
  for (const x of L.filter((y) => y.kind === "stacked" && y.b === e.id)) say("", [x.a], "stacks on it");
  for (const x of L.filter((y) => y.kind === "sharedPr" && (y.a === e.id || y.b === e.id))) say(`shares #${x.pr} with`, [x.a === e.id ? x.b : x.a]);
  say("also", f.ids);
  return out;
}
const xsWater = (cells) => { let s = ""; for (const c of cells.values()) if (c.water) s += c.q + "," + c.r + ";"; return s; };
const SQ3H = Math.sqrt(3) / 2;
const SEA = 4; // hex widths of open water between two islands

const settled = (p) => p.kind === "region" || p.kind === "capital";
const OWN = { landing: "landing", fallows: "fallows" }; // the Landing's and the Fallows' ids, and their own ground
export const SIZES = [1, 2, 3, 4, 5]; // a region's radius (`atlas region size`); 2 is the default

// Is a disc of radius R at c clear of every placed province? Neighbours on one island may share a border,
// never a hex; another island keeps SEA hexes of water between.
export function clear(placed, c, R, isle, skip) {
  return placed.every((p) => p === skip || hdist(c[0] - p.c[0], c[1] - p.c[1]) > R + p.R + (isle && p.isle !== isle ? SEA : 0));
}
// The first free spot for a disc of radius R on an island, near its centre: the lattice slots around its
// first province (a fresh island: none), in the order automatic provinces always took them.
export function freeSpot(placed, anchor, R, isle, pref, skip) {
  for (const s of pref ? [pref, ...SLOTS] : SLOTS) {
    const c = [anchor[0] + s[0], anchor[1] + s[1]];
    if (clear(placed, c, R, isle, skip)) return c;
  }
  return [anchor[0], anchor[1]];
}
// A new island's anchor: right of all land, SEA hex widths of water between (on the same row as the grid's
// origin, so the grid stays one grid). `provs` are the island's own, laid out around (0, 0) already.
export function eastOf(placed, provs) {
  if (!placed.length) return [0, 0];
  const xs = (list) => list.flatMap((p) => disc(p.R).map(([lq, lr]) => px(p.c[0] + lq, p.c[1] + lr)[0]));
  const right = Math.max(...xs(placed)), lo = Math.min(...xs(provs));
  return [Math.ceil((right + (SEA + 1) * SQ3 - lo) / SQ3), 0];
}

// Every province's centre `c`. Pinned ones stand where they are pinned, overlapping or not (a move that
// would overlap is refused; old data is drawn as it is). The rest (a new region, the Landing and the
// Fallows the first time) take the first free slot around their island's first province (the mainland:
// the grid's origin while the capital has no pin); an island with no pinned province yet is laid out
// around (0, 0) and set right of all land. This is the layout the map always made, so pinning what it
// draws moves nothing.
function layout(islands) {
  const placed = [];
  for (const isl of islands) for (const p of isl.provs) if (p.at) { p.c = p.at; placed.push(p); }
  islands.forEach((isl, i) => {
    const rest = isl.provs.filter((p) => !p.at);
    if (!rest.length) return;
    const first = isl.provs[0], mine = placed.filter((p) => p.isle === isl.name);
    if (i === 0 || mine.length) {
      const anchor = first.at ? first.c : i === 0 ? [0, 0] : mine[0].c;
      for (const p of rest) { p.c = freeSpot(placed, anchor, p.R, isl.name, p.pref); placed.push(p); }
      return;
    }
    const own = [];
    for (const p of rest) { p.c = freeSpot(own, [0, 0], p.R, null, p.pref); own.push(p); }
    const [dq] = eastOf(placed, own);
    for (const p of own) { p.c = [p.c[0] + dq, p.c[1]]; placed.push(p); }
  });
}

// ------------------------------------------------------------------ the other players
// Every player is an island in the same sea: their regions where their own map has them (one grid, shifted
// as a whole), with SEA hexes of water to anything else, packed in slot order (then login) from the world
// alone, so every screen has the same world, only shifted so that your own island is where your land is.
// Islands fill rows so the world stays roughly square. Someone joining with a higher slot moves nobody; a
// player whose shared island changes moves the ones after them.
const HARBOUR = "landing"; // the harbour row's ground: the Landing's own
export const SLEEP_DIM = 0.65; // an asleep player's land, that far toward the night (about as dark as the Fallows)

// "#3a4856" that much (0-1) toward the island's night ink: flat, the same hue, quieter.
export function dim(hex, k = SLEEP_DIM) {
  const to = [0x0b, 0x12, 0x18], n = parseInt(String(hex).slice(1), 16);
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  return "#" + [16, 8, 0].map((sh, i) => Math.round(((n >> sh) & 255) * (1 - k) + to[i] * k).toString(16).padStart(2, "0")).join("");
}

// A pinned region's radius: its shared `size` (1-5) when it has one, as it is. Otherwise guessed as large
// as its sessions need (2 to 5), then shrunk until it shares no hex with another of the player's regions,
// the guessed one with the most room beyond its sessions first (never below 0: one hex). {id: R}
export function guessSizes(regions, reach) {
  const R = new Map(regions.map((r) => [r.id, r.size || Math.min(5, Math.max(2, reach.get(r.id) || 0))]));
  const need = (r) => Math.min(5, reach.get(r.id) || 0);
  for (let guard = 0; guard < 1000; guard++) {
    let hit = null;
    for (let i = 0; i < regions.length && !hit; i++) for (let j = i + 1; j < regions.length && !hit; j++) {
      const a = regions[i], b = regions[j];
      if ((!a.size || !b.size) && hdist(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= R.get(a.id) + R.get(b.id) && R.get(a.id) * !a.size + R.get(b.id) * !b.size > 0) hit = [a, b];
    }
    if (!hit) break;
    const [a, b] = hit, slack = (x) => R.get(x.id) - need(x);
    const x = b.size || !R.get(b.id) ? a : a.size || !R.get(a.id) ? b : slack(a) !== slack(b) ? (slack(a) > slack(b) ? a : b) : R.get(a.id) >= R.get(b.id) ? a : b; // a shared size is never shrunk
    R.set(x.id, R.get(x.id) - 1);
  }
  return R;
}

// One player's island in their own grid. Pinned regions are discs (guessSizes); one without a hex takes
// the first free slot. A session on a hex inside its own region stands there; the rest (no hex, no region,
// a hex outside it or already taken) go to a harbour row under the lowest region. A player with nothing
// placed gets a one-hex harbour, so every player is an island.
// {provs: [{id, kind, c, R, shape?, color}], spots: Map(session id -> {hex: [q, r], prov: id})}
export function playerIsle(pl) {
  const pinned = pl.regions.filter((r) => r.at), reach = new Map();
  for (const s of pl.sessions) {
    const r = pinned.find((x) => x.id === s.region);
    if (r && s.hex) reach.set(r.id, Math.max(reach.get(r.id) || 0, hdist(s.hex[0] - r.at[0], s.hex[1] - r.at[1])));
  }
  const sizes = guessSizes(pinned, reach), provs = [];
  const region = (r, c, R) => ({ id: r.id, kind: "remote", c, R, color: r.color || BIOME.slate, pinned: !!r.at });
  for (const r of pinned) provs.push(region(r, r.at.slice(), sizes.get(r.id)));
  for (const r of pl.regions) if (!r.at) provs.push(region(r, freeSpot(provs, provs.length ? provs[0].c : [0, 0], r.size || 2, null), r.size || 2));
  const by = new Map(provs.map((p) => [p.id, p])), spots = new Map(), taken = new Set(), harbour = [];
  for (const s of pl.sessions) {
    const p = by.get(s.region), k = s.hex && key(s.hex[0], s.hex[1]);
    if (p && p.pinned && s.hex && hdist(s.hex[0] - p.c[0], s.hex[1] - p.c[1]) <= p.R && !taken.has(k)) { spots.set(s.id, { hex: s.hex.slice(), prov: p.id }); taken.add(k); }
    else harbour.push(s.id);
  }
  if (harbour.length || !provs.length) {
    const n = Math.max(1, harbour.length), id = "harbour/" + pl.player;
    let row = 0, mid = 0;
    if (provs.length) {
      const low = provs.reduce((a, p) => (p.c[1] + p.R > a.c[1] + a.R ? p : a));
      row = low.c[1] + low.R + 1;
      mid = Math.round(px(low.c[0], low.c[1])[0] / SQ3 - row / 2); // under the lowest region's middle
    }
    const q0 = mid - Math.floor((n - 1) / 2);
    provs.push({ id, kind: "harbour", c: [mid, row], R: Math.ceil(n / 2), color: BIOME[HARBOUR], shape: Array.from({ length: n }, (_, i) => [q0 + i - mid, 0]) });
    harbour.forEach((sid, i) => spots.set(sid, { hex: [q0 + i, row], prov: id }));
  }
  return { provs, spots };
}
export const isleHexes = (provs) => provs.flatMap((p) => (p.shape || disc(p.R)).map(([a, b]) => [p.c[0] + a, p.c[1] + b]));

// Where each island goes: [[dq, dr], ...], in order. isles: each island's hexes (its own grid). The first
// stays where it is; each next takes the free spot that keeps the world squarest: on a row of islands
// already there, or a new row below, as far left as is clear. Pure: the same islands, the same places, and
// one more at the end moves none of the others.
const PLACED = new Map(); // the last few answers: the islands are asked for at every rebuild and hardly ever change
export function placeIsles(isles) {
  const asked = isles.map((hexes) => hexes.join(";")).join("|");
  if (!PLACED.has(asked)) {
    if (PLACED.size > 3) PLACED.clear();
    PLACED.set(asked, packIsles(isles));
  }
  return PLACED.get(asked);
}
function packIsles(isles) {
  const near = new Set(), box = { x0: Infinity, x1: -Infinity, r0: Infinity, r1: -Infinity }, tops = new Set();
  const take = (q, r) => {
    for (let i = 0; i < sea.length; i++) near.add(spot(q + sea[i][0], r + sea[i][1]));
    const x = px(q, r)[0];
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.r0 = Math.min(box.r0, r); box.r1 = Math.max(box.r1, r);
  };
  // `near`: every hex with an island within SEA of it, so a spot is tried with one look per hex
  const sea = disc(SEA), spot = (q, r) => q * 65536 + r, clearAt = (hexes, dq, dr) => hexes.every(([q, r]) => !near.has(spot(q + dq, r + dr)));
  return isles.map((hexes) => {
    const [dq, dr] = freeIsle(hexes);
    for (const [q, r] of hexes) take(q + dq, r + dr);
    if (hexes.length) tops.add(Math.min(...hexes.map((h) => h[1])) + dr);
    return [dq, dr];
  });
  function freeIsle(hexes) {
    if (!near.size || !hexes.length) return [0, 0];
    const r0 = Math.min(...hexes.map((h) => h[1])), rows = Math.max(...hexes.map((h) => h[1])) - r0;
    let best = null;
    for (const top of [...tops, box.r1 + SEA + 1]) {
      const dr = top - r0, x0 = Math.min(...hexes.map(([q, r]) => px(q, r + dr)[0]));
      let dq = Math.floor((box.x0 - x0) / SQ3);
      for (let n = 0; n < 2000 && !clearAt(hexes, dq, dr); n++) dq++;
      const x1 = Math.max(...hexes.map(([q, r]) => px(q + dq, r + dr)[0]));
      const w = Math.max(box.x1, x1) - Math.min(box.x0, x0 + dq * SQ3), h = (Math.max(box.r1, top + rows) - Math.min(box.r0, top)) * 1.5;
      const score = Math.max(w, h);
      if (!best || score < best[0] - 1e-9) best = [score, dq, dr];
    }
    return [best[1], best[2]];
  }
}

// The other players' islands, appended to `islands` (your are laid out already). Every player's island is
// packed from the world (placeIsles) as everyone sees it, your own included once the world lists a device of
// yours, so the others' arrangement is the same on every screen. Then it shifts so that your island is where
// your land is (it has a placed region: its hexes are your regions' pins, the grid your land is on); your own
// is not drawn (your land is). When that cannot be (you are not in it, or places nothing) or it would bring
// another island within a hex of your land (a region you do not share: private, or nobody shared in it),
// the others move as one, unchanged among themselves, to the squarest spot SEA clear of your land.
// Returns {others: [{pl, spots, at}], world: {hexes: every player's as packed, before the shift (the same on
// every screen: the board's harbour is placed from them), shift: to your frame}}.
function teamIsles(islands, team) {
  const pls = team && team.world ? Team.players(team.world) : [];
  if (!pls.some((pl) => !pl.self)) return { others: [], world: null };
  const shapes = pls.map((pl) => ({ pl, ...playerIsle(pl) })), at = placeIsles(shapes.map((x) => isleHexes(x.provs)));
  const me = shapes.findIndex((x) => x.pl.self), rest = shapes.map((x, i) => i).filter((i) => i !== me);
  const local = islands.flatMap((x) => x.provs).flatMap((p) => (p.shape || disc(p.R)).map(([a, b]) => [p.c[0] + a, p.c[1] + b]));
  const near = new Set(local.flatMap(([q, r]) => disc(1).map(([a, b]) => key(q + a, r + b))));
  const group = rest.flatMap((i) => isleHexes(shapes[i].provs).map(([q, r]) => [q + at[i][0], r + at[i][1]]));
  let shift = me >= 0 && shapes[me].pl.regions.some((r) => r.at) ? [-at[me][0], -at[me][1]] : null;
  if (!shift || group.some(([q, r]) => near.has(key(q + shift[0], r + shift[1])))) shift = placeIsles([local, group])[1];
  const names = new Set(islands.map((x) => x.name)), others = [];
  for (const i of rest) {
    const x = shapes[i], pl = x.pl, player = pl.player, dq = at[i][0] + shift[0], dr = at[i][1] + shift[1], name = names.has(player) ? "@" + player : player;
    const isl = { name, n: null, provs: [], remote: true, player, asleep: pl.asleep, at: [dq, dr] }; // no ⌥N: your keys are your islands'
    for (const p of x.provs) {
      isl.provs.push({ id: p.id, name: player, kind: p.kind, biome: p.kind === "harbour" ? HARBOUR : "remote", c: [p.c[0] + dq, p.c[1] + dr], R: p.R,
        shape: p.shape, color: pl.asleep ? dim(p.color) : p.color, remote: true, player, asleep: pl.asleep, isle: name });
    }
    islands.push(isl);
    others.push({ pl, spots: x.spots, at: [dq, dr] });
  }
  const hexes = shapes.flatMap((x, i) => isleHexes(x.provs).map(([q, r]) => [q + at[i][0], r + at[i][1]]));
  return { others, world: { hexes, shift } };
}

// ------------------------------------------------------------------ the board's harbour
// The board is a harbour in the open sea: one flag per open or claimed root, a hex each (the disc's order:
// the middle first, then ring by ring), coloured by kind. It stands as near the middle of the world's bounds
// as it can with SEA hexes of water to every island, worked out from the world as every screen packs it
// (`world`, before its shift: a midpoint rounds to a hex the same way only in one frame; without other
// players, from your land), so it is the same on every screen. Where your own land
// reaches past what you share, it steps off that land too, the nearest clear spot to where it would be.
// Not land: no province, no cell, nothing stands or is placed there. Roots that leave board.json are gone.
export const FLAG = { need: "#b59fd6", question: "#80aad6", find: "#72bfc7" }; // cool: warm is "needs you"
const REPLY_WORD = { answer: "answer", claim: "claim", release: "release", done: "done" };
// The smallest radius whose disc has a hex for every root (one at least).
export const boardR = (n) => { let R = 1; while (3 * R * (R + 1) + 1 < n) R++; return R; };
const NEAR = 64; // how many rings out a harbour may go
// The disc of radius R nearest to `from` (default: the middle of the hexes' bounds) with SEA hexes of water
// to every one of them; `keep`, where it stood before, as long as that is clear. Nearest first, ring by ring;
// the hex that was in the way last is asked first, so most spots cost one look.
export function harbourAt(hexes, R, from, keep) {
  let last = hexes[0];
  const inWay = (h, q, r) => hdist(h[0] - q, h[1] - r) <= SEA + R;
  const clearAt = (q, r) => { if (!last) return true; if (inWay(last, q, r)) return false; const h = hexes.find((x) => inWay(x, q, r)); if (h) last = h; return !h; };
  if (keep && clearAt(keep[0], keep[1])) return keep;
  let c = from;
  if (!c) {
    const ps = hexes.map(([q, r]) => px(q, r)), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    c = ps.length ? pxToHex((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2) : [0, 0];
  }
  for (let n = 0; n <= NEAR; n++) for (const [a, b] of ring(n)) if (clearAt(c[0] + a, c[1] + b)) return [c[0] + a, c[1] + b];
  return c;
}
function boardOf(roots, world, provs) {
  if (!roots) return null;
  const R = boardR(roots.length), land = provs.flatMap((p) => p.cells.map((c) => [c.q, c.r]));
  let c = harbourAt(land, R);
  if (world) { const w = harbourAt(world.hexes, R); c = harbourAt(land, R, [w[0] + world.shift[0], w[1] + world.shift[1]]); } // your land past what you share: the nearest clear spot (else as it is)
  const cells = disc(R).map(([a, b]) => { const q = c[0] + a, r = c[1] + b, [x, y] = px(q, r); return { q, r, x, y }; });
  const flags = roots.map((root, i) => ({ root, x: cells[i].x, y: cells[i].y, color: FLAG[root.kind] }));
  return { c, R, cells, flags, byId: Object.fromEntries(flags.map((f) => [f.root.id, f])) };
}
// A root's card (read-only, as another player's): its title; author, state and claimer, how many replies;
// the body and the replies. Not fetched yet: its title and "not fetched".
export const rootWho = (r) => ["by " + r.author, r.state === "claimed" ? (r.claimer ? "claimed by " + r.claimer : "claimed") : "open",
  r.replyCount ? r.replyCount + (r.replyCount > 1 ? " replies" : " reply") : ""].filter(Boolean).join(" · ");
export const rootCard = (r) => ({ title: r.title || "(untitled)", who: r.full ? rootWho(r) : "", fetched: r.full, body: r.full ? r.body : "not fetched",
  replies: r.full ? r.replies.map((x) => ({ who: `${REPLY_WORD[x.kind]} · ${x.author}`, text: x.body })) : [] });

// Another player's session as a crew member: what it shares, read-only, and never lit (warm is "needs you").
// Its pose alone says how it is: works while running, gazes while waiting on its own work, sits while it
// waits for its player, sleeps when the player is asleep.
function remoteEnt(s, pl, now) {
  const since = s.since > 0 ? s.since / 1000 : now, waiting = !pl.asleep && !s.needs && s.turn === "waiting";
  const state = pl.asleep ? "dormant" : !s.needs && (s.turn === "running" || waiting) ? "working" : "idle";
  const prs = s.pr ? [{ number: s.pr.number, url: s.pr.url, status: "open" }] : [];
  const title = s.title || base(s.repo) || "session";
  return {
    id: s.id, remote: true, player: pl.player, asleep: pl.asleep, theirMove: !pl.asleep && s.needs, repo: s.repo, pr: s.pr, goal: s.goal,
    s: { id: s.id, title, project: s.repo, branch: s.branch, plan: { goal: s.goal, steps: s.steps.map((x) => ({ text: x.title, status: x.done ? "done" : "todo" })) },
      openPrs: prs, mergedPrs: 0, liveTasks: [], waitingOn: waiting ? {} : null, summary: "" },
    n: null, title, nick: nickOf(title), parked: false, herdr: false, outside: false, sendable: false, address: null, live: null, ctx: 0, prs, props: [], pets: 0,
    children: [], parent: null, ...looks(s.id), planDone: false, done: false, seen: false, wait: Math.max(0, now - since),
    reason: null, rank: 999, muted: false, waiting, callsIn: null, state, blocked: false, lit: false, hush: false, region: null, lx: null, ly: null,
  };
}
// The card's line for another player's session: whose, which repo, how it is, its PR.
export const remoteWho = (e) => [e.player, base(e.repo), e.asleep ? "asleep" : e.theirMove ? "waiting for " + e.player : stateWords(e), e.pr ? "PR #" + e.pr.number : ""].filter(Boolean).join(" · ");
// A collision, said from one end: "Same files as bram's Speed up search: index.ts, rank.ts +3".
export function roadWords(r, e) {
  const who = e.remote ? "your " + clip(r.from.title, 40) : `${r.theirPlayer || r.to.player}'s ${clip(r.to.title, 40)}`;
  const shown = r.paths.slice(0, 2).map(base).join(", "), more = r.paths.length > 2 ? ` +${r.paths.length - 2}` : "";
  return `Same files as ${who}` + (shown ? ": " + shown + more : "");
}
// A collision road in unit space: straight, from your crew member's hex to theirs.
export const roadPath = (r) => [[r.from.x, r.from.y], [r.to.x, r.to.y]];
// A road is loud (full strength, its "Not a conflict" chip offered) while one of its ends is selected or
// pointed at (hover: the hex under the pointer); quiet otherwise.
export const roadLoud = (r, sel, hover) => [r.from, r.to].some((e) => sel === e.id || (!!hover && hover.ent === e));

// Where a region would go on an island (the "Move to island" menu): its first free spot there; a new or
// empty island: right of all land.
export function spotOn(m, isle, R, skip) {
  const placed = m.provs.filter((p) => p !== skip && !p.remote), mine = placed.filter((p) => p.isle === isle);
  if (!mine.length) { const me = { c: [0, 0], R }; return eastOf(placed, [me]); }
  return freeSpot(placed, mine[0].c, R, isle, null);
}

// Where the map opens: the province with the most unseen needs (a hot one counts triple), else the capital.
export function hottest(m) {
  let best = m.provs[0], score = 0;
  for (const p of m.provs) {
    const s = p.ents.reduce((n, e) => n + (e.lit && !e.remote ? (e.wait < 3600 ? 3 : 1) : 0), 0);
    if (s > score) { score = s; best = p; }
  }
  return best;
}

export const worst = (prs) => prs.slice().sort((a, b) => PR_ORDER.indexOf(a.status) - PR_ORDER.indexOf(b.status))[0];
export const prOf = (e) => e.prs.find((x) => x.number === (e.n || {}).pr) || worst(e.prs);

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
  return [...new Set(out)].filter((id) => id !== "openpr" || e.prs.length).slice(0, 3).map((id) => ACT[id]);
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
  return { enter: true, k: "⏎", label: e.outside ? "Look inside" : e.state === "working" ? "Go in and watch" : e.state === "needs" ? "Go in and answer" : "Go in" };
}
// amber only when it needs you, green for a merge, neutral otherwise
export const tone = (e) => (e.state === "merge" ? "green" : e.state === "needs" ? "warm" : "plain");

export const askOf = (e) => (e.n && e.n.ask) || (e.state === "merge" ? `#${(e.n || {}).pr || ""} is green: yours to merge` : WORD[e.reason] || "");
export const doingOf = (e) => { const d = e.s.doing; return d ? `${d.tool}: ${d.arg || ""}` : "working"; };
export const waitLine = (e) => {
  const label = (e.s.waitingOn.labels || [])[0], calls = callsWords(e);
  return "Waiting on " + waitWords(e) + (label ? ": " + label : "") + (calls ? " · " + calls : "");
};
export const leftWords = (e) => (!e.was ? "no agent ran here" : e.left == null ? "Claude left" : e.left < 60 ? "Claude left just now" : `Claude left ${ago(e.left)} ago`);
export const wantsLine = (e) => (e.shell ? (e.runs ? ">_ " + e.runs : clip(e.was && e.was.summary, 140) || "A plain shell: no agent in it.") : e.state === "working" ? (e.waiting ? waitLine(e) : doingOf(e)) : (e.state === "idle" && !e.n) || e.state === "parked" ? clip(e.s.summary, 140) : askOf(e) || clip(e.s.summary, 140)) || "Nothing wanted right now.";
export const stateWords = (e) => (e.rests && e.n ? "idle " + ago(e.wait) : {
  needs: e.wait < 60 ? "just stopped" : (e.reason === "stalled" ? "silent for " : "waiting ") + ago(e.wait),
  merge: "green for " + ago(e.wait), working: e.waiting ? "waiting on " + waitWords(e) : "working", parked: "parked", dormant: "asleep " + ago(e.wait), idle: "idle",
}[e.state]);
export const whoLine = (e, home) => [e.prov.name,
  ...(e.shell ? ["Shell", tilde(e.s.cwd || e.s.project || "", home), e.state === "idle" ? leftWords(e) : stateWords(e)] : [e.kind === "claude" ? "" : e.kind, base(e.s.project), stateWords(e)]), e.done ? "done" : "", taskWords(e.s, false), e.muted ? "muted" : "", e.outside ? "read-only (in cmux)" : ""].filter(Boolean).join(" · ");
// the word on a name plate whose light is up (merge: the green lane, unseen)
export const pose = (e) => (e.remote && e.theirMove ? "sit" : e.state === "needs" ? (e.hush ? "idle" : e.reason === "stalled" ? "sit" : "lantern") : e.state === "merge" ? (e.hush ? "idle" : "flag") : e.state === "working" ? (e.waiting ? ((e.s.waitingOn || {}).agents ? "watch" : "gaze") : "work") : e.state === "parked" || e.state === "dormant" ? "sleep" : "idle");
// Can it be put to sleep? Not while it works, nor without anything to sleep through.
export const canSleep = (e) => e.state === "needs" || e.state === "merge" || (e.state === "idle" && !!e.n);
// The bar's count of your own sessions (teammates' left out), as the map draws them: asleep is parked or put
// to sleep, idle is seen with nothing more to it, active the rest (the tip: working, needs you).
export function sessionCounts(m) {
  const own = ((m && m.ents) || []).filter((e) => !e.remote);
  const n = (...states) => own.filter((e) => states.includes(e.state)).length;
  const asleep = n("parked", "dormant"), idle = own.filter((e) => e.rests || e.state === "idle").length, working = n("working");
  return { total: own.length, active: own.length - asleep - idle, idle, asleep, working, needs: own.length - asleep - idle - working };
}
export const countsTip = (c) => `${c.total} sessions: ${c.working} working, ${c.needs} need you, ${c.idle} idle, ${c.asleep} asleep (parked or put to sleep)`;

// ------------------------------------------------------------------ the stats island (inside)
// A PR's chip: one short word and its colour.
const CHIP = { ci_failing: "failing", changes_requested: "review", unresolved: "review", comments: "review", ci_pending: "pending", green: "green", draft: "draft", open: "open" };
export const chipOf = (p) => ({ word: CHIP[p.status] || String(p.status || "open").replace(/_/g, " "), color: PR_COLOR[p.status] || "#9fb0bc" });

// Open PRs in stack order: each stack (stackedOn among its own open PRs) from its base up, then the lone
// ones, by number. A stacked PR carries `pos` and `of` ("2 of 5").
export function stackOrder(prs) {
  const by = new Map(prs.map((p) => [p.number, p])), kids = new Map();
  for (const p of prs) if (p.stackedOn != null && by.has(p.stackedOn) && p.stackedOn !== p.number) {
    if (!kids.has(p.stackedOn)) kids.set(p.stackedOn, []);
    kids.get(p.stackedOn).push(p);
  }
  const roots = prs.filter((p) => p.stackedOn == null || !by.has(p.stackedOn) || p.stackedOn === p.number).sort((a, b) => a.number - b.number);
  const out = [], seen = new Set();
  for (const r of roots) {
    const chain = [];
    const walk = (p) => {
      if (seen.has(p.number)) return;
      seen.add(p.number); chain.push(p);
      for (const k of (kids.get(p.number) || []).sort((a, b) => a.number - b.number)) walk(k);
    };
    walk(r);
    chain.forEach((p, i) => out.push(chain.length > 1 ? { ...p, pos: i + 1, of: chain.length } : { ...p }));
  }
  for (const p of prs) if (!seen.has(p.number)) out.push({ ...p }); // a loop: shown, unordered
  return out;
}

// The journey: atlas's plan when it has steps, else the PR stack (merged = done, the first open = active).
// rows: {status: done|active|todo|dropped, text} plus at most one {fold, n} for the done ones folded away.
export function journey(e, expanded) {
  const s = e.s, plan = s.plan || {}, steps = (plan.steps || []).map((x) => ({ text: x.text, status: x.status }));
  let rows, head, goal = plan.goal || "";
  if (steps.length) {
    const live = steps.filter((x) => x.status !== "dropped"), done = live.filter((x) => x.status === "done").length;
    const act = live.findIndex((x) => x.status === "active");
    head = act >= 0 ? `${act + 1} of ${live.length}` : `${done} of ${live.length}`;
    rows = steps;
  } else {
    const open = stackOrder(e.prs), merged = s.mergedPrs || 0;
    if (!open.length || open.length + merged < 2) return null; // one PR alone is no journey: the PR list says it
    head = `PR ${merged + 1} of ${merged + open.length}`;
    rows = open.map((p, i) => ({ status: i ? "todo" : "active", text: `#${p.number} ${p.title || ""}`.trim() }));
    if (!expanded) rows = trimTodo(rows);
    return { goal, head, rows: (merged ? [{ fold: true, n: merged, merged: true }] : []).concat(rows), derived: true };
  }
  if (!expanded && rows.length > 8) {
    // fold the done (and dropped) ones before the last two done; keep the active one and what follows
    const cur = rows.findIndex((x) => x.status === "active" || x.status === "todo");
    let keep = cur < 0 ? rows.length : cur, k = 0;
    while (keep > 0 && k < 2) { keep--; if (rows[keep].status === "done") k++; }
    const folded = rows.slice(0, keep), nDone = folded.filter((x) => x.status === "done").length;
    rows = (folded.length ? [{ fold: true, n: nDone, dropped: folded.length - nDone }] : []).concat(trimTodo(rows.slice(keep)));
  }
  return { goal, head, rows, derived: !steps.length };
}

// past the active step, four to come and "+N more"
function trimTodo(rows) {
  const at = rows.findIndex((x) => x.status === "todo");
  if (at < 0 || rows.length - at <= 5) return rows;
  return rows.slice(0, at + 4).concat([{ more: true, n: rows.length - at - 4 }]);
}

// Later: open side quests, what it waits on (its own words, then its background agents), the latest notes.
export function laterOf(e, now) {
  const s = e.s, plan = s.plan || {}, out = [];
  for (const t of plan.sides || []) out.push({ kind: "side", text: t });
  for (const t of plan.waits || []) out.push({ kind: "wait", text: t });
  const wo = s.waitingOn;
  if (wo) for (const t of wo.labels && wo.labels.length ? wo.labels : [waitWords(e)]) out.push({ kind: "wait", text: t });
  for (const n of (plan.notes || []).slice().reverse()) out.push({ kind: "note", text: n.text, when: n.t ? ago(now - n.t) : "" });
  return out;
}

// The quick replies for this state: the suggested ones first, then the usual ones, `n` in all.
export function quick(e, n) {
  const out = suggested(e).map((a) => a.id);
  for (const id of ["go", "walk", "where", "comments", "fixci", "openpr", "makepr"]) {
    if (out.length >= n) break;
    if (out.includes(id) || (id === "openpr" && !e.prs.length) || (id === "comments" && !e.prs.length) || (id === "fixci" && !e.prs.some((p) => p.status === "ci_failing")) || (id === "makepr" && (e.prs.length || !e.s.worktree))) continue;
    out.push(id);
  }
  return out.slice(0, n).map((id) => ACT[id]);
}

// ------------------------------------------------------------------ the look view (atlas look): pure helpers
// The request atlas wrote (request.json in Vigil's data folder), or null when it is not one to show now:
// malformed, already shown, or older than LOOK_WINDOW (atlas then has gone to Quick Look).
export const LOOK_WINDOW = 3000;
export function lookRequest(text, seen, now) {
  let r;
  try { r = JSON.parse(text); } catch { return null; }
  if (!r || typeof r.id !== "string" || typeof r.file !== "string" || r.id === seen) return null;
  if (!(now - r.at <= LOOK_WINDOW && now - r.at >= -LOOK_WINDOW)) return null;
  return { id: r.id, file: r.file, name: r.name || r.file.split("/").pop(), kind: r.kind || "text", size: r.size || 0,
    line: r.line > 0 ? r.line : null, image: r.image || null, width: r.width || null, height: r.height || null };
}
// `atlas goto` (atlas/goto.py) leaves {id, at, session} in data/vigil/goto/request.json: null when it is
// malformed, already handled, or older than GOTO_WINDOW (a click from before a restart is not replayed;
// the window leaves Herdr time to start when the click launched it).
export const GOTO_WINDOW = 60000;
export function gotoRequest(text, seen, now) {
  let r;
  try { r = JSON.parse(text); } catch { return null; }
  if (!r || typeof r.id !== "string" || typeof r.session !== "string" || !r.session || r.id === seen) return null;
  if (!(now - r.at <= GOTO_WINDOW && now - r.at >= -GOTO_WINDOW)) return null;
  return { id: r.id, session: r.session };
}
// A folder, home as ~.
export const tilde = (dir, home) => (home && (dir === home || dir.startsWith(home + "/")) ? "~" + dir.slice(home.length) : dir);
// The file's folder, home as ~ (the name is drawn beside it).
export function lookFolder(file, home) {
  return tilde(String(file).replace(/\/[^/]*$/, "") || "/", home);
}
// The editor has no scroll-to-line: a file opened at a line starts a few lines above it (LOOK_ABOVE), and
// "whole file" shows it from the top. 1 = from the top.
export const LOOK_ABOVE = 6;
export const lookFrom = (L) => (L && L.line && !L.whole && L.kind !== "image" ? Math.max(1, L.line - LOOK_ABOVE) : 1);
export function lookValue(text, from) {
  if (from <= 1) return text;
  return text.split("\n").slice(from - 1).join("\n");
}
// The editor's language names are the Files mod's: the extension, with these exceptions.
const LOOK_LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json", jsonl: "json",
  svelte: "html", vue: "html", markdown: "md", mdx: "md", zsh: "sh", bash: "sh" };
export function lookLang(name) {
  const m = /\.([^./]+)$/.exec(String(name || ""));
  const ext = m ? m[1].toLowerCase() : "txt";
  return LOOK_LANG[ext] || ext;
}
// An image fitted in a box (bw × bh): never upscaled unless vector; [0, 0] until the box is known.
export function fit(w, h, bw, bh, vector) {
  if (!(bw > 0 && bh > 0)) return [0, 0];
  if (!(w > 0 && h > 0)) { const s = Math.min(bw, bh); return [s, s]; }
  const k = Math.min(bw / w, bh / h, vector ? Infinity : 1);
  return [Math.floor(w * k), Math.floor(h * k)];
}
export function bytes(n) {
  return n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MiB` : n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} B`;
}

// ------------------------------------------------------------------ the shell (⌃`): pure helpers
// Ghostty's starting folder: the config's last `working-directory = <path>` (`~` is home; `home` and
// `inherit` mean home here). Null when it sets none.
export function ghosttyDir(text, home) {
  let dir = null;
  for (const line of String(text || "").split("\n")) {
    const m = /^\s*working-directory\s*=\s*(.*?)\s*$/.exec(line);
    if (m) dir = m[1].replace(/^"(.*)"$/, "$1");
  }
  if (!dir) return null;
  if (dir === "home" || dir === "inherit") return home;
  return dir === "~" || dir.startsWith("~/") ? home + dir.slice(1) : dir;
}
// ⌘T (`atlas new`): where a new session starts. Its region: the selected session's own (a parked one's home),
// else the focused province, else the Landing; never the Fallows (that parks it) or another player's province.
export function newRegion(m, e, prov) {
  const ok = (id) => !!id && id !== "fallows" && !!m.provOf[id] && !m.provOf[id].remote;
  const mine = e && !e.remote ? (e.parked ? (e.s.map || {}).home : e.region) : null;
  return [mine, prov].find(ok) || "landing";
}
// Its folder: the selected session's repo (atlas's `project`: a worktree session's main repo folder, not the
// worktree), else its folder; null: atlas new's default (Ghostty's working directory, else home).
export function newFolder(e) {
  const s = e && !e.remote && e.s;
  if (!s) return null;
  return [s.project, s.cwd].find((x) => typeof x === "string" && /^~?\//.test(x)) || null;
}
