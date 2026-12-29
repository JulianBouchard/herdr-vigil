// The panel inside a session: its PRs in stack order, its plan, what is left for later. Pure.
import { ago, waitWords } from "./words.js";

// Open PRs in stack order: each stack (stackedOn among its own open PRs) from its base up, then the lone
// ones, by number. A stacked PR carries `pos` and `of` ("2 of 5").
export function stackOrder(prs) {
  const by = new Map(prs.map((p) => [p.number, p])),
    kids = new Map();
  for (const p of prs)
    if (p.stackedOn != null && by.has(p.stackedOn) && p.stackedOn !== p.number) {
      if (!kids.has(p.stackedOn)) kids.set(p.stackedOn, []);
      kids.get(p.stackedOn).push(p);
    }
  const roots = prs
    .filter((p) => p.stackedOn == null || !by.has(p.stackedOn) || p.stackedOn === p.number)
    .sort((a, b) => a.number - b.number);
  const out = [],
    seen = new Set();
  for (const r of roots) {
    const chain = [];
    const walk = (p) => {
      if (seen.has(p.number)) return;
      seen.add(p.number);
      chain.push(p);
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
  const s = e.s,
    plan = s.plan || {},
    steps = (plan.steps || []).map((x) => ({ text: x.text, status: x.status }));
  let rows,
    head,
    goal = plan.goal || "";
  if (steps.length) {
    const live = steps.filter((x) => x.status !== "dropped"),
      done = live.filter((x) => x.status === "done").length;
    const act = live.findIndex((x) => x.status === "active");
    head = act >= 0 ? `${act + 1} of ${live.length}` : `${done} of ${live.length}`;
    rows = steps;
  } else {
    const open = stackOrder(e.prs),
      merged = s.mergedPrs || 0;
    if (!open.length || open.length + merged < 2) return null; // one PR alone is no journey: the PR list says it
    head = `PR ${merged + 1} of ${merged + open.length}`;
    rows = open.map((p, i) => ({ status: i ? "todo" : "active", text: `#${p.number} ${p.title || ""}`.trim() }));
    if (!expanded) rows = trimTodo(rows);
    return { goal, head, rows: (merged ? [{ fold: true, n: merged, merged: true }] : []).concat(rows), derived: true };
  }
  if (!expanded && rows.length > 8) {
    // fold the done (and dropped) ones before the last two done; keep the active one and what follows
    const cur = rows.findIndex((x) => x.status === "active" || x.status === "todo");
    let keep = cur < 0 ? rows.length : cur,
      k = 0;
    while (keep > 0 && k < 2) {
      keep--;
      if (rows[keep].status === "done") k++;
    }
    const folded = rows.slice(0, keep),
      nDone = folded.filter((x) => x.status === "done").length;
    rows = (folded.length ? [{ fold: true, n: nDone, dropped: folded.length - nDone }] : []).concat(
      trimTodo(rows.slice(keep)),
    );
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
  const s = e.s,
    plan = s.plan || {},
    out = [];
  for (const t of plan.sides || []) out.push({ kind: "side", text: t });
  for (const t of plan.waits || []) out.push({ kind: "wait", text: t });
  const wo = s.waitingOn;
  if (wo) for (const t of wo.labels?.length ? wo.labels : [waitWords(e)]) out.push({ kind: "wait", text: t });
  for (const n of (plan.notes || []).slice().reverse())
    out.push({ kind: "note", text: n.text, when: n.t ? ago(now - n.t) : "" });
  return out;
}
