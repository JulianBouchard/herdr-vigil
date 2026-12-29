// Requests from outside, and where a new session starts. Pure.

// `atlas goto` leaves {id, at, session} in data/vigil/goto/request.json: null when it is
// malformed, already handled, or older than GOTO_WINDOW (a click from before a restart is not replayed;
// the window leaves Herdr time to start when the click launched it).
const GOTO_WINDOW = 60000;
export function gotoRequest(text, seen, now) {
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    return null;
  }
  if (!r || typeof r.id !== "string" || typeof r.session !== "string" || !r.session || r.id === seen) return null;
  if (!(now - r.at <= GOTO_WINDOW && now - r.at >= -GOTO_WINDOW)) return null;
  return { id: r.id, session: r.session };
}
// ⌘T (`atlas new`): where a new session starts. Its region: the selected session's own (a parked one's home),
// else the focused province, else the Landing; never the Fallows (that parks it) or another player's province.
export function newRegion(m, e, prov) {
  const ok = (id) => !!id && id !== "fallows" && !!m.provOf[id] && !m.provOf[id].remote;
  const mine = e && !e.remote ? (e.parked ? e.s.map?.home : e.region) : null;
  return [mine, prov].find(ok) || "landing";
}
// Its folder: the selected session's repo (atlas's `project`: a worktree session's main repo folder, not the
// worktree), else its folder; null: atlas new's default (your home folder).
export function newFolder(e) {
  const s = e && !e.remote && e.s;
  if (!s) return null;
  return [s.project, s.cwd].find((x) => typeof x === "string" && /^~?\//.test(x)) || null;
}
