// The map without atlas: the snapshot atlas would give, made from what Herdr itself knows, and
// the same commands for the person's arrangement, kept in data/vigil/map.json. A Herdr space is a region until
// you remove it; a region you make on the map gets its space with the first terminal started there. What only
// atlas can tell (plans, pull requests, tickets, limits, worktrees) is absent, and the map hides it.
import {
  agents,
  appHome,
  exec,
  hc,
  home,
  knownAgents,
  machines,
  panes,
  readTextFile,
  spaces,
  terminals,
  writeTextFile,
} from "herdr";
import { hdist } from "../model/geo.js";

const FILE = "/data/vigil/map.json";
const LANDING = "landing",
  FALLOWS = "fallows",
  DRAWER = "Shell",
  MAINLAND = "Work"; // DRAWER: the map's own ⌃` space
const NEW_FLAGS = ["--region", "--x", "--y", "--no-focus", "--folder", "--shell"]; // any other names an agent
const RESERVED = [
  { id: LANDING, name: "The Landing", biome: "landing" },
  { id: FALLOWS, name: "The Fallows", biome: "fallows", size: 1 },
];
const BIOMES = ["meadow", "forest", "desert", "tundra", "marsh", "heath", "steppe"],
  TINTS = 12,
  SIZE_MAX = 5;
const HOUR = 3600,
  DAY = 24 * HOUR,
  SEEN_FOR = 3 * HOUR,
  SEEN_SLACK = 60;
const BANDS = ["hot", "today", "dormant"],
  REASONS = ["asks", "finished"];

const remote = (id) => String(id).includes("/"); // a space or a terminal on another machine
export const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "region";
const base = (path) =>
  String(path || "")
    .split("/")
    .filter(Boolean)
    .pop() || "";
const reserved = (id) => RESERVED.some((r) => r.id === id);
const hexes = (R) => 3 * R * (R + 1) + 1,
  comfortable = (R) => Math.floor(hexes(R) * 0.8); // how many a region takes, some of it being water
const roomFor = (n) => (n <= 12 ? undefined : n <= 26 ? 3 : n <= 45 ? 4 : SIZE_MAX); // a radius with room for n and a few more

// ------------------------------------------------------------------ the arrangement (map.json)
export function empty() {
  return { run: null, regions: RESERVED.map((r) => ({ ...r })), chars: {}, dropped: [] };
}

function regionOf(m, id) {
  const r = m.regions.find((x) => x.id === id);
  if (!r) throw new Error(`no region ${id}`);
  return r;
}
const charOf = (m, id) => (m.chars[id] = m.chars[id] || {});
function put(o, key, value) {
  if (value == null) delete o[key];
  else o[key] = value;
}
function whole(text, lo, hi, what) {
  const n = Number(text);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`${what} must be ${lo}-${hi}`);
  return n;
}

// Herdr's spaces as regions: a new space gets one (your own region of that name, if there is one), a closed
// space's goes with it (one you made or named yourself stays). A machine that is away keeps its regions.
export function follow(m, S, count = {}) {
  for (const s of S) {
    if ((s.named && s.name === DRAWER) || m.dropped.includes(s.id) || m.regions.some((r) => r.space === s.id)) continue;
    const own = s.named && m.regions.find((r) => !r.space && r.name === s.name && r.id !== FALLOWS);
    if (own) {
      own.space = s.id;
      continue;
    }
    const r = { id: "space-" + slug(s.id), space: s.id };
    put(r, "size", roomFor(count[s.id] || 0));
    m.regions.splice(m.regions.length - RESERVED.length, 0, r);
  }
  for (const r of m.regions) grow(m, r, count[r.space] || 0);
  if (!S.some((s) => !remote(s.id))) return m;
  const closed = (id) => !remote(id) && !S.some((s) => s.id === id);
  for (const r of m.regions.filter((x) => x.space && closed(x.space)))
    if (r.name) delete r.space;
    else forget(m, r.id);
  m.dropped = m.dropped.filter((id) => !closed(id));
  return m;
}
// More terminals than its region takes: a larger one, where no other region is in the way.
function grow(m, r, n) {
  const R = r.size || 2,
    to = roomFor(n) || 2;
  if (!r.space || to <= R || n <= comfortable(R)) return;
  const inTheWay = (o) =>
    o !== r && o.id !== LANDING && o.at && r.at && hdist(o.at.q - r.at.q, o.at.r - r.at.r) <= (o.size || 2) + to;
  if (!m.regions.some(inTheWay)) r.size = to;
}
function forget(m, id) {
  m.regions = m.regions.filter((r) => r.id !== id);
  for (const c of Object.values(m.chars)) for (const p of [c, c.home || {}]) if (p.region === id) delete p.region;
}

function place(m, id, region, x, y, now) {
  const c = charOf(m, id);
  if (region != null) regionOf(m, region);
  else if (c.parked) region = FALLOWS;
  if (region === FALLOWS && c.region !== FALLOWS) {
    // parked: its own place kept to go back to
    c.home = Object.fromEntries(["region", "x", "y"].filter((k) => k in c).map((k) => [k, c[k]]));
    delete c.region;
    delete c.x;
    delete c.y;
    c.parked = c.parked || now;
  } else if (region != null && region !== FALLOWS) {
    delete c.home;
    delete c.parked;
  }
  if (region != null) c.region = region;
  if (x != null) {
    c.x = x;
    c.y = y;
  }
}
function unpark(m, id) {
  const c = charOf(m, id);
  if (c.region === FALLOWS) {
    delete c.region;
    delete c.x;
    delete c.y;
  }
  Object.assign(c, c.home);
  delete c.home;
  delete c.parked;
}

function nameFor(words) {
  const name = (words || "").trim();
  if (!name) throw new Error("a region needs a name");
  if (name === DRAWER) throw new Error(`${DRAWER} is the name of the map's own terminal window: pick another`);
  return name;
}
// A new region's id: its name in plain letters, numbered where another has that already ("日本" and "🚀" have none).
export function newId(regions, name) {
  const id = slug(name),
    taken = new Set(regions.map((r) => r.id));
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

const REGION = {
  add(m, [words]) {
    const name = nameFor(words),
      id = newId(m.regions, name);
    if (m.regions.some((r) => r.name === name)) throw new Error(`region ${name} exists`);
    m.regions.splice(m.regions.length - RESERVED.length, 0, { id, name });
    return id;
  },
  rm(m, [id]) {
    if (reserved(id)) throw new Error(`${regionOf(m, id).name} can't be removed`);
    const r = regionOf(m, id);
    if (r.space) m.dropped.push(r.space);
    forget(m, id);
  },
  rename(m, [id, ...words]) {
    regionOf(m, id).name = nameFor(words.join(" "));
  },
  move(m, [id, q, r], stdin) {
    const items = id === "--batch" ? JSON.parse(stdin) : [{ id, q, r }];
    for (const it of items) regionOf(m, it.id); // all of them, before any moves
    for (const it of items)
      put(regionOf(m, it.id), "at", it.q == null ? null : { q: Math.round(+it.q), r: Math.round(+it.r) });
  },
  island(m, [id, name]) {
    put(regionOf(m, id), "island", name || null);
  },
  size(m, [id, n]) {
    put(regionOf(m, id), "size", n == null ? null : whole(n, 1, SIZE_MAX, "size"));
  },
  number(m, [id, n]) {
    // the region holding it takes this one's old number
    const r = regionOf(m, id),
      to = n == null ? null : whole(n, 1, 9, "number"),
      other = to && m.regions.find((x) => x !== r && x.number === to);
    if (other) put(other, "number", r.number);
    put(r, "number", to);
  },
  color(m, [id]) {
    const r = regionOf(m, id),
      now = r.tint == null ? -1 : r.tint;
    r.tint = (now + 1 + Math.floor(Math.random() * (TINTS - (now < 0 ? 0 : 1)))) % TINTS; // never the one it has
  },
  biome(m, [id, biome]) {
    if (biome && !BIOMES.includes(biome)) throw new Error(`biome must be one of ${BIOMES.join(", ")}`);
    const own = RESERVED.find((r) => r.id === id);
    put(regionOf(m, id), "biome", biome || own?.biome || null);
  },
  mute(m, [id]) {
    regionOf(m, id).muted = true;
  },
  unmute(m, [id]) {
    delete regionOf(m, id).muted;
  },
};
const COMMANDS = {
  region(m, [verb, ...rest], stdin) {
    if (!REGION[verb]) throw new Error(`region ${verb}: not without atlas`);
    return REGION[verb](m, rest, stdin);
  },
  place(m, _args, stdin, now) {
    const items = JSON.parse(stdin);
    for (const it of items) if (it.region != null) regionOf(m, it.region);
    for (const it of items) place(m, it.session, it.region, it.x, it.y, now);
  },
  seen(m, [id], _in, now) {
    charOf(m, id).seen = now;
  },
  sleep(m, [id], _in, now) {
    charOf(m, id).slept = now;
  },
  wake(m, [id]) {
    delete charOf(m, id).slept;
  },
  park(m, [id], _in, now) {
    charOf(m, id).parked = now;
  },
  unpark(m, [id]) {
    unpark(m, id);
  },
};
// One command on the arrangement: what it prints. Throws, changing nothing the caller keeps, when it can't.
export function apply(m, args, stdin, now) {
  const f = COMMANDS[args[0]];
  if (!f) throw new Error(`${args[0]} needs atlas`);
  return f(m, args.slice(1), stdin, now) || "";
}

// ------------------------------------------------------------------ what Herdr knows, as a snapshot
// The agent in a pane, by name, or null (a shell, or any other program).
function agentIn(p, a) {
  const app = a?.app || p.app,
    prog = p.program || {};
  if (app === "claude-code" || prog.key === "claude") return "claude";
  if (prog.agent && prog.key !== "agent") return prog.key;
  return a || prog.agent ? app || base(prog.name) || "agent" : null;
}
// The name on its plate: the one someone gave its pane or tab, else what the agent calls its work, else its folder.
function titleOf(p, tab, kind) {
  const said = String(p.title || "")
      .replace(/^[^\p{L}\p{N}~/.]+/u, "")
      .trim(),
    prog = p.program?.name;
  return (
    p.name || (tab.named && tab.name) || (kind && said && said !== prog && said) || base(p.cwd) || prog || p.terminal
  );
}
// What it wants of you, from its status alone: that is all there is to go by.
function needsOf(a, c, muted, now) {
  if (!a || a.status === "working" || c.parked || (a.status !== "blocked" && a.since == null)) return null;
  const waitFrom = a.since == null ? now : a.since / 1000,
    wait = now - waitFrom;
  const seenAt = Math.max(c.seen || 0, a.status === "idle" ? waitFrom : 0) || null; // Herdr turns done into idle once looked at
  const slept = !!c.slept && c.slept >= waitFrom,
    seen = slept || (!!seenAt && seenAt + SEEN_SLACK >= waitFrom);
  const band = slept || wait >= DAY ? "dormant" : wait < HOUR ? "hot" : "today";
  return {
    reason: a.status === "blocked" ? "asks" : "finished",
    pr: null,
    waitFrom,
    band,
    seen,
    slept,
    seenAt,
    lane: "main",
    rank: null,
    ask: null,
    queued: !muted && band !== "dormant" && !(seen && now - seenAt > SEEN_FOR),
    ...(muted ? { muted: true } : {}),
  };
}
const byUrgency = (a, b) =>
  BANDS.indexOf(a.band) - BANDS.indexOf(b.band) ||
  a.seen - b.seen ||
  REASONS.indexOf(a.reason) - REASONS.indexOf(b.reason) ||
  a.waitFrom - b.waitFrom;

// d: {spaces, panes, agents, terminals}, as Herdr's functions of those names return them. now: unix seconds.
export function snapshot(m, d, now) {
  const tabs = new Map(d.spaces.flatMap((s) => s.tabs.map((t) => [t.id, { ...t, space: s }])));
  const agent = new Map(d.agents.map((a) => [a.address, a])),
    parent = new Map(d.terminals.filter((t) => t.parent).map((t) => [t.address, t.parent]));
  const helper = (id) => parent.has(id),
    lead = new Map(); // a tab of plain panes is one character, its first pane
  for (const p of d.panes) {
    const by = agentIn(p, agent.get(p.terminal)) ? 2 : m.chars[p.terminal] ? 1 : 0,
      now = lead.get(p.tab);
    if (p.terminal && !(helper(p.terminal) && by < 2) && (!now || by > now.by)) lead.set(p.tab, { id: p.terminal, by });
  }
  const spaceName = (r) => d.spaces.find((s) => s.id === r.space)?.name;
  const regions = m.regions.filter((r) => r.name || spaceName(r)).map((r) => ({ ...r, name: r.name || spaceName(r) }));
  const sessions = [],
    same = (a, b) => a.toLowerCase() === b.toLowerCase();
  for (const p of d.panes) {
    const tab = tabs.get(p.tab),
      id = p.terminal;
    if (!id || !tab || (tab.space.named && tab.space.name === DRAWER)) continue;
    const a = agent.get(id),
      kind = agentIn(p, a),
      known = m.chars[id],
      c = known || {};
    if (!kind && (helper(id) || (!known && lead.get(p.tab).id !== id))) continue; // an agent's helper; a plain pane beside another
    const own = regions.find((r) => r.space === tab.space.id),
      home = (c.region === FALLOWS ? c.home?.region : c.region) || own?.id || null;
    const region = c.parked ? FALLOWS : home || LANDING,
      here = c.region === FALLOWS || region !== FALLOWS;
    sessions.push({
      id,
      session: id,
      title: titleOf(p, tab, kind),
      kind: kind || "shell",
      project: same(base(p.cwd), tab.space.name) ? null : p.cwd,
      cwd: p.cwd,
      worktree: null,
      branch: p.branch,
      model: null,
      turn: a && a.status === "working" ? "working" : "your_move",
      since: a?.since ? a.since / 1000 : null,
      needs: needsOf(a, c, !!regions.find((r) => r.id === region)?.muted, now),
      waitingOn: null,
      context: null,
      summary: null,
      openPrs: [],
      mergedPrs: 0,
      liveTasks: [],
      taskCounts: {},
      plan: { goal: null, steps: [], sides: [], waits: [], waitsOn: [], notes: [] },
      map: {
        region,
        home,
        x: here && c.x != null ? c.x : null,
        y: here && c.y != null ? c.y : null,
        parked: !!c.parked,
        seenAt: c.seen || null,
        sleptAt: c.slept || null,
      },
      terminal: { kind: "herdr", address: id, sendable: !!a, status: a ? a.status : null, group: tab.space.name },
      doing: !kind && p.program && !p.program.shell ? p.program.name : null,
      was: null,
      pendingPrompt: null,
    });
  }
  sessions
    .map((s) => s.needs)
    .filter((n) => n?.queued)
    .sort(byUrgency)
    .forEach((n, i) => {
      n.rank = i + 1;
    });
  const on = new Set(sessions.map((s) => s.id));
  // more of them than the land takes: the Landing has room for the rest
  const count = (here) => sessions.filter((s) => here(s.map.region)).length,
    land = regions.filter((r) => !reserved(r.id)).reduce((n, r) => n + comfortable(r.size || 2), 0);
  const over = Math.max(0, count((id) => !reserved(id)) - land),
    ashore = regions.find((r) => r.id === LANDING);
  if (over && ashore) ashore.size = Math.max(ashore.size || 2, roomFor(over + count((id) => id === LANDING)) || 2);
  // every space has land of its own: the Landing is there for whoever has none, or when there is nothing else
  const landing = (r) =>
    r.id !== LANDING ||
    r.space ||
    over ||
    regions.length === RESERVED.length ||
    sessions.some((s) => s.map.region === LANDING);
  // while it was away its ground may have gone to another region: then it takes a free spot again
  const lost = (r) =>
    r.id === LANDING &&
    r.at &&
    regions.some((o) => o !== r && o.at && hdist(o.at.q - r.at.q, o.at.r - r.at.r) <= (o.size || 2) + (r.size || 2));
  return {
    source: "herdr",
    generatedAt: now,
    regions: regions.filter(landing).map((r) => (lost(r) ? { ...r, at: undefined } : r)),
    sessions,
    islands: [...new Set([MAINLAND, ...regions.map((r) => r.island || MAINLAND)])],
    edges: {
      spawned: [...parent].filter(([id, up]) => on.has(id) && on.has(up)).map(([id, up]) => [up, id]),
      messaged: [],
      stackedOn: [],
    },
    families: [],
  };
}

// ------------------------------------------------------------------ the commands, called as atlas would be
const fail = (e) => ({ code: 1, stdout: "", stderr: String(e?.message || e) });
const words = (r) => (r.stderr || r.stdout || "").trim().split("\n").pop();
// `herdr-app do`: what it made ({space, tab, terminal}), or Herdr's own words for why not
async function herdrDo(command, args) {
  const r = await exec("herdr-app", ["do", command, JSON.stringify(args)], { timeout: 15000 });
  let out = null;
  try {
    out = JSON.parse(r.stdout);
  } catch {}
  if (r.code !== 0 || out?.error) throw new Error(out?.error || words(r) || `${command} failed`);
  return out || {};
}

export class Alone {
  // Which run of herdr-core this is, or null while it can't say (asked again next time).
  async coreRun() {
    if (!this.running)
      this.running = await hc(["server", "status", "--json"])
        .then((r) => JSON.parse(r.stdout).holder?.instance || null)
        .catch(() => null);
    return this.running;
  }
  async load() {
    const here = machines().find((x) => x.name === null);
    if (here && here.layout !== "ready")
      throw new Error(here.layout === "loading" ? "Herdr is still opening its spaces" : "herdr-core is not answering");
    const text = await readTextFile(appHome() + FILE),
      run = await this.coreRun();
    let m = empty();
    if (text != null)
      try {
        m = { ...m, ...JSON.parse(text) };
        m.regions.push(...RESERVED.filter((r) => !m.regions.some((x) => x.id === r.id)).map((r) => ({ ...r })));
      } catch (e) {
        throw new Error(`${appHome() + FILE} can't be read (${e.message}): mend it, or delete it to start over`);
      }
    // After a crash or a reboot Herdr brings its terminals back under the same names. One that is gone by then may
    // give its name to a new terminal, so its place goes.
    if (run && m.run !== run) {
      const here = new Set(panes().map((p) => p.terminal));
      if (m.run) m.chars = Object.fromEntries(Object.entries(m.chars).filter(([id]) => remote(id) || here.has(id)));
      m.run = run;
    }
    const S = spaces();
    return { text, m: follow(m, S, Object.fromEntries(S.map((s) => [s.id, s.tabs.reduce((n, t) => n + t.panes, 0)]))) };
  }
  // Read, changed and saved whole; read again when another window saved in between.
  async change(f) {
    for (let left = 3; ; left--) {
      const { text, m } = await this.load(),
        out = f(m);
      try {
        await writeTextFile(appHome() + FILE, JSON.stringify(m, null, 1), text);
        return out;
      } catch (e) {
        if (left <= 1) throw e;
      }
    }
  }
  async call(args, stdin) {
    const now = Date.now() / 1000;
    try {
      const out =
        args[0] === "snapshot"
          ? JSON.stringify(
              snapshot(
                (await this.load()).m,
                { spaces: spaces(), panes: panes(), agents: agents(), terminals: terminals() },
                now,
              ),
            )
          : args[0] === "new"
            ? JSON.stringify(await this.start(args.slice(1), now))
            : args[0] === "send"
              ? await this.send(args[args.length - 2], args[args.length - 1])
              : await this.change((m) => apply(m, args, stdin, now));
      return { code: 0, stdout: out, stderr: "" };
    } catch (e) {
      return fail(e);
    }
  }
  // Typed into its terminal and entered; Herdr holds it while the person has a draft there.
  async send(address, text) {
    const a = agents().find((x) => x.address === address);
    if (!a) throw new Error("no agent is running there");
    if (a.status === "blocked") throw new Error("it waits on a question: answer it in its terminal");
    const r = await hc(["send", "--", address, text]);
    if (r.code !== 0) throw new Error(words(r) || "hc send failed");
    return "";
  }
  // A new terminal in a region's space (made when it has none): the agent you start most, or a plain shell.
  async start(args, now) {
    const flag = (name) => {
      const i = args.indexOf(name);
      return i < 0 ? null : args[i + 1];
    };
    const region = flag("--region"),
      { m } = await this.load(),
      r = regionOf(m, region);
    if (region === FALLOWS) throw new Error("not in the Fallows: what stands there is parked");
    let argv = null;
    if (!args.includes("--shell")) {
      const kind = args.find((a) => a.startsWith("--") && !NEW_FLAGS.includes(a)),
        agent = (await knownAgents()).find((x) => x.installed && (!kind || x.key === kind.slice(2)));
      if (!agent && kind) throw new Error(`${kind.slice(2)} is not installed`);
      if (!agent)
        throw new Error(
          "no coding agent is installed: install one (claude, codex, …), or start a plain terminal with ⌥⌘T",
        );
      argv = agent.run;
    }
    const S = spaces();
    let sp = S.find((s) => s.id === r.space),
      first = null;
    const folder = flag("--folder") || sp?.folder || home();
    if (!sp) {
      first = await herdrDo("space.new", { name: r.name, folder, focus: false });
      sp = { id: first.space };
    }
    const made = await herdrDo("tab.new", { space: sp.id, folder, ...(argv ? { argv } : {}), focus: false });
    if (!made.terminal) throw new Error("Herdr made no terminal");
    if (first?.tab) await herdrDo("tab.close", { id: first.tab, confirmed: true }); // the shell a new space opens with
    const x = flag("--x"),
      y = flag("--y");
    if (x != null) await this.change((m) => place(m, made.terminal, null, +x, +y, now)); // its region is its space's
    return { id: made.terminal, session: made.terminal, terminal: made.terminal, space: sp.id, tab: made.tab };
  }
}
