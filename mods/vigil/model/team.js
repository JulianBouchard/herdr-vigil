// The shared world: what the team add-on writes for the map in data/vigil/shared/, read as plain
// shapes. world.json is the team's world as the server sent it (full wire keys, sorted by key, the
// player's own entities included); signals.json holds the open collisions; board.json the board's roots and
// lobby.json the team's chat. Pure: map/data.js reads the files, model.js lays every player out as an
// island and the board out as the harbour. Nothing here draws or writes.

// The proto's Turn, by name or by number (proto3 JSON allows both).
const TURN = {
  TURN_RUNNING: "running",
  TURN_YOUR_MOVE: "your_move",
  TURN_WAITING: "waiting",
  TURN_ENDED: "ended",
  1: "running",
  2: "your_move",
  3: "waiting",
  4: "ended",
};
const COLOR = /^#[0-9a-fA-F]{6}$/;
const str = (x) => (typeof x === "string" ? x : "");
const int = (x) => (Number.isFinite(+x) ? Math.round(+x) : 0);
// proto3 JSON leaves zeros out: a present `hex: {}` is (0, 0); an absent one is "unplaced", and so is one
// farther out than any map goes (|q| or |r| over HEX_MAX): it would stretch the world.
const HEX_MAX = 256;
const hexOf = (h) => {
  if (!h || typeof h !== "object") return null;
  const q = int(h.q),
    r = int(h.r);
  return Math.abs(q) > HEX_MAX || Math.abs(r) > HEX_MAX ? null : [q, r];
};

export function parse(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  try {
    const j = JSON.parse(text);
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch {
    return null;
  }
}
// A file read again: `text` is its text, null when it is absent, undefined when reading it failed (too
// large, unreadable). Absent: nothing (the map as it is without the daemon). Unreadable or not JSON: the
// last good one stays, and `bad` says why.
export function accept(last, text) {
  if (text === null) return { value: null, bad: null };
  if (text === undefined) return { value: last, bad: "unreadable" };
  const v = parse(text);
  return v ? { value: v, bad: null } : { value: last, bad: "not JSON" };
}

// world.json -> every player with a device listed, yourself (`self.player`) included as `self:
// true` (as everyone else sees you: before the world lists a device of yours, you are nobody), in slot order (a `player/<login>` entity's `slot`, an integer from 1; those without one after),
// then by login: [{player, self, slot, asleep, devices: [{id, name, online}], regions: [{id, color, at}],
// sessions: [...]}]. Any other device without a player, and regions and sessions of a device the world does
// not list, are skipped: nobody to draw them for.
export function players(world) {
  const self = world?.self && str(world.self.player);
  if (!self || !Array.isArray(world.entities)) return [];
  const owner = new Map(),
    slots = new Map();
  const by = new Map();
  for (const x of world.entities) {
    const p = x?.f?.player,
      m = p && /^player\/([^/]+)$/.exec(str(x.e));
    const n = m && (typeof p.slot === "number" || typeof p.slot === "string") ? +p.slot : 0;
    if (Number.isInteger(n) && n >= 1) slots.set(m[1], n);
  }
  for (const x of world.entities) {
    const d = x?.f?.device,
      m = d && /^device\/([^/]+)$/.exec(str(x.e));
    if (!m || !str(d.player)) continue;
    owner.set(m[1], d.player);
    if (!by.has(d.player))
      by.set(d.player, {
        player: d.player,
        self: d.player === self,
        slot: null,
        asleep: true,
        devices: [],
        regions: [],
        sessions: [],
      });
    const p = by.get(d.player);
    p.devices.push({ id: m[1], name: str(d.name), online: d.online === true });
    if (d.online === true) p.asleep = false;
  }
  for (const x of world.entities) {
    const f = x?.f || {},
      e = str(x?.e);
    if (f.region) {
      const m = /^region\/([^/]+)\/([^/]+)$/.exec(e),
        p = m && by.get(owner.get(m[1]));
      const size = int(f.region.size); // radius 1-5; 0 or absent: unknown (the map guesses)
      if (p)
        p.regions.push({
          id: e,
          color: COLOR.test(str(f.region.color)) ? f.region.color.toLowerCase() : null,
          at: hexOf(f.region.hex),
          size: size >= 1 && size <= 5 ? size : null,
        });
    } else if (f.session) {
      const m = /^session\/([^/]+)\/([^/]+)$/.exec(e),
        p = m && by.get(owner.get(m[1]));
      if (p) p.sessions.push(session(e, m[2], f.session));
    }
  }
  for (const p of by.values()) p.slot = slots.get(p.player) || null;
  return [...by.values()].sort(
    (a, b) =>
      (a.slot == null) - (b.slot == null) ||
      (a.slot || 0) - (b.slot || 0) ||
      (a.player < b.player ? -1 : a.player > b.player ? 1 : 0),
  );
}

function session(id, sid, s) {
  const pr = s.pr && int(s.pr.number) > 0 ? { number: int(s.pr.number), url: str(s.pr.url) } : null;
  return {
    id,
    sid,
    turn: TURN[s.turn] || null,
    needs: s.needs === true,
    repo: str(s.repo),
    pr,
    region: str(s.region),
    hex: hexOf(s.hex),
    since: int(s.since),
    title: str(s.title),
    branch: str(s.branch),
    goal: str(s.goal),
    steps: Array.isArray(s.steps)
      ? s.steps.filter((x) => x && str(x.title)).map((x) => ({ title: x.title, done: x.done === true }))
      : [],
  };
}

// signals.json -> its open collisions, each well formed: {id, repo, paths, mine, theirPlayer, theirSession}.
export function collisions(signals) {
  const list = signals && Array.isArray(signals.collisions) ? signals.collisions : [];
  return list
    .filter((c) => c && str(c.id) && str(c.mine) && /^session\/[^/]+\/[^/]+$/.test(str(c.theirSession)))
    .map((c) => ({
      id: c.id,
      repo: str(c.repo),
      paths: Array.isArray(c.paths) ? c.paths.filter((x) => typeof x === "string") : [],
      mine: c.mine,
      theirPlayer: str(c.theirPlayer),
      theirSession: c.theirSession,
    }));
}

// The action file the daemon reads for "Not a conflict" (actions/<name>.json).
export const falseAlarm = (id) => JSON.stringify({ falseAlarm: id });

// ------------------------------------------------------------------ the board and the lobby
// board.json -> its open and claimed roots, each well formed, in the daemon's order (createdMs, then id), or
// null: no file, or the server has no board (`board: false`). A root not fetched yet (`full: false`) has
// its header only. {id, kind, title, state, claimer, author, repo, replyCount, full, body, replies}
const KINDS = new Set(["need", "question", "find"]),
  STATES = new Set(["open", "claimed"]),
  REPLIES = new Set(["answer", "claim", "release", "done"]);
export function roots(board) {
  if (board?.board !== true) return null;
  const list = Array.isArray(board.roots) ? board.roots : [];
  return list
    .filter((r) => r && str(r.id) && KINDS.has(r.kind) && STATES.has(r.state))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      title: str(r.title),
      state: r.state,
      claimer: str(r.claimer),
      author: str(r.author),
      repo: str(r.repo),
      replyCount: Math.max(0, int(r.replyCount)),
      createdMs: int(r.createdMs),
      full: r.full === true,
      body: str(r.body),
      replies: Array.isArray(r.replies)
        ? r.replies
            .filter((x) => x && REPLIES.has(x.kind))
            .map((x) => ({ id: str(x.id), kind: x.kind, author: str(x.author), body: str(x.body) }))
        : [],
    }));
}
// lobby.json -> its lines [{author, text}] (blank ones left out), or null without the file.
export function lobby(l) {
  if (!l || !Array.isArray(l.lines)) return null;
  return l.lines.filter((x) => x && str(x.text).trim()).map((x) => ({ author: str(x.author), text: str(x.text) }));
}
