// The right panel inside a session.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, island, kbd, LAY, MONO, paint, stop, strip, stripRule } from "./ui.js";
import * as Journey from "../model/journey.js";
import * as Replies from "../model/replies.js";
import * as Words from "../model/words.js";

// The stats island, top to bottom: what it wants (the one reply, the quick replies), its PRs, the
// journey, what came up for later; branch, live work and context at the foot. Sections with nothing in
// them are not drawn. Warm only for what needs you.
const SEP = "#18232d";
export const label = (t, value, tone) =>
  h_flex()
    .gap(8)
    .items_center()
    .pb(8)
    .child(div().text_size(10.5).font_weight(600).text_color(C.mut).child(t))
    .child(div().flex_1())
    .when(value != null && value !== "", (el) =>
      el.child(
        div()
          .text_size(11)
          .font_family(MONO)
          .text_color(tone || C.dim)
          .child(String(value)),
      ),
    );
const section = (id) => v_flex().id(id).px(14).pt(12).pb(12).border_b(1).border_color(SEP);
// a small circle filled to pct (clockwise from the top), drawn as polylines
function ctxRing(pct, size, color) {
  const r = size / 2 - 2,
    c = size / 2,
    pts = (to) => {
      const n = Math.max(2, Math.ceil(48 * to)),
        out = [];
      for (let i = 0; i <= n; i++) {
        const a = -Math.PI / 2 + (2 * Math.PI * to * i) / n;
        out.push([c + r * Math.cos(a), c + r * Math.sin(a)]);
      }
      return out;
    };
  const line = (ps, w) => {
    let pb = PathBuilder.stroke(w).move_to(ps[0][0], ps[0][1]);
    for (const q of ps.slice(1)) pb = pb.line_to(q[0], q[1]);
    return pb.build();
  };
  const el = div()
    .relative()
    .size(size)
    .flex_none()
    .child(
      paint(line(pts(1), 2), "#1f2e3a")
        .absolute()
        .left(0)
        .top(0)
        .size(size),
    );
  const f = Math.max(0, Math.min(1, pct / 100));
  return f > 0.005
    ? el.child(
        paint(line(pts(f), 2.5), color)
          .absolute()
          .left(0)
          .top(0)
          .size(size),
      )
    : el;
}
const STEP_MARK = { done: "✓", active: "●", todo: "○", dropped: "–" };
const stepColor = (status) => (status === "active" ? C.moon : status === "done" ? "#5f8a72" : C.dim);
const STEP_LINE = "#22323f",
  HOLE = "#0b1622";
const prExtra = (p) =>
  [
    p.of ? `${p.pos} of ${p.of}` : "",
    p.unresolvedThreads ? `${p.unresolvedThreads} thread${p.unresolvedThreads > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
// a small window with its right side filled: folds and unfolds the stats island (⌥⌘B)
const sideIcon = (v, id, tip, color) =>
  div()
    .id(id)
    .w(22)
    .h(16)
    .flex()
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(5)
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .tooltip(tip)
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.toggleSide(cx))
    .child(
      div()
        .relative()
        .w(16)
        .h(13)
        .border(1)
        .border_color(color)
        .rounded(3)
        .child(div().absolute().right(2).top(2).bottom(2).w(3).rounded(1).bg(color)),
    );
// The folded stats island: the open PRs, then one mark per step. The steps share the height that is left (flex),
// so no plan scrolls; many PRs in a low window lose their status word and pass its colour to the number.
function prStrip(v, prs) {
  const room = v.size.height * 0.45,
    small = prs.length * 36 > room,
    rowH = small ? 17 : 32,
    gap = small ? 2 : 4;
  const rows = Math.min(prs.length, Math.max(1, Math.floor((room + gap) / (rowH + gap)))); // whole rows, the rest scrolls
  const row = (p) => {
    const c = Words.chipOf(p);
    return v_flex()
      .id("spr-" + p.number)
      .flex_none()
      .w(46)
      .h(rowH)
      .items_center()
      .justify_center()
      .rounded(7)
      .cursor_pointer()
      .hover((st) => st.bg(C.raise))
      .tooltip([`#${p.number} ${p.title || ""}`.trim(), [c.word, ...prExtra(p)].join(" · ")].join("\n"))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => v.openUrl(p.url, cx))
      .child(
        div()
          .text_size(11)
          .font_family(MONO)
          .font_weight(600)
          .text_color(small ? c.color : C.text)
          .child("#" + p.number),
      )
      .when(!small, (el) =>
        el.child(
          div().max_w(46).min_w(0).truncate().text_size(9.5).font_family(MONO).text_color(c.color).child(c.word),
        ),
      );
  };
  const height = rows * (rowH + gap) - gap;
  return {
    height,
    el: v_flex()
      .id("side-prs")
      .flex_none()
      .max_h(height)
      .overflow_y_scroll()
      .items_center()
      .gap(gap)
      .line_height(1.35)
      .children(prs.map(row)),
  };
}
function stepDot(status, size) {
  const at = (w, h) => div().relative().flex_none().w(w).h(h),
    color = stepColor(status);
  if (status === "active")
    return at(14, 14)
      .rounded_full()
      .border(2)
      .border_color(color)
      .bg(HOLE)
      .flex()
      .items_center()
      .justify_center()
      .child(div().size(4).rounded_full().bg("#f3f6f8"));
  if (status === "dropped") return at(8, 2).bg(color);
  const dot = at(size, size).rounded_full();
  return status === "done" || size <= 4 ? dot.bg(color) : dot.border(1).border_color(color).bg(HOLE);
}
function sideStrip(v, e) {
  const prs = Journey.stackOrder(e.prs),
    merged = e.s.mergedPrs,
    J = Journey.journey(e, true),
    steps = J ? J.rows : [];
  const list = prs.length ? prStrip(v, prs) : null;
  const pitch = (v.size.height - 120 - (list ? list.height : 0)) / Math.max(1, steps.length),
    size = pitch >= 12 ? 8 : pitch >= 8 ? 6 : 4;
  const line = () => div().absolute().left(24).w(2).h("50%").bg(STEP_LINE);
  const step = (x, i) => {
    const status = x.fold ? "done" : x.status;
    return div()
      .id("sj-" + i)
      .relative()
      .w_full()
      .flex_1()
      .min_h(0)
      .max_h(26)
      .flex()
      .items_center()
      .justify_center()
      .tooltip(x.fold ? `${x.n} merged` : `${Words.clip(x.text, 120)}\n${status === "todo" ? "open" : status}`)
      .when(i > 0, (el) => el.child(line().top(0)))
      .when(i < steps.length - 1, (el) => el.child(line().bottom(0)))
      .child(stepDot(status, size));
  };
  return strip(
    "stats",
    sideIcon(v, "side-unfold", "Unfold (⌥⌘B)", C.mut),
    "⌥⌘B",
    [
      list?.el,
      merged
        ? div()
            .id("side-merged")
            .flex_none()
            .text_size(10)
            .font_family(MONO)
            .text_color(C.dim)
            .tooltip(`${merged} merged`)
            .child("✓ " + merged)
        : null,
      steps.length && (list || merged) ? stripRule() : null,
      v_flex().id("side-journey").flex_1().min_h(0).w_full().items_center().children(steps.map(step)),
    ].filter(Boolean),
  );
}
// One line of what it wants, the one reply, the quick replies (⌘L then the key; the rest behind ⋯).
function wantsSection(v, e) {
  const wants = e.state === "needs" || e.state === "merge",
    lead = !!v.lead,
    keyHint = v.mods.lead || "⌘L",
    claude = e.kind === "claude"; // quick replies: Claude only
  const top = section("sx-wants")
    .gap(8)
    .child(
      label(e.shell ? "SHELL" : e.state === "working" ? "DOING" : wants ? "WANTS" : "RESTING").child(
        sideIcon(v, "side-fold", "Fold (⌥⌘B)", C.dim),
      ),
    )
    .child(
      div()
        .mt(-4)
        .text_size(e.state === "working" ? 13 : 15)
        .when(e.state === "working", (el) => el.font_family(MONO))
        .line_height(1.35)
        .text_color(e.state === "working" ? C.cyan : wants ? "#f3f6f8" : "#b4c3cd")
        .child(Words.clip(Words.wantsLine(e), 160)),
    );
  const P = Replies.primary(e, true),
    t = Words.tone(e);
  if (P) {
    const bg = t === "green" ? C.green : t === "warm" ? C.amber : C.raise,
      dark = bg !== C.raise;
    top.child(
      h_flex()
        .id("pri")
        .gap(8)
        .pl(8)
        .pr(14)
        .py(7)
        .rounded(9)
        .bg(bg)
        .border(1)
        .border_color(dark ? bg : "#3a5166")
        .items_center()
        .cursor_pointer()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => v.act(e, P.act, cx))
        .child(kbd(P.k, dark))
        .child(
          div()
            .text_size(13.5)
            .font_weight(650)
            .text_color(dark ? "#1a1204" : "#ffffff")
            .child(P.label),
        ),
    );
  }
  const canSend = e.sendable && e.state !== "working";
  const offOf = (a) => (a.open ? !e.prs.length : !canSend);
  const shown =
    e.sendable || e.prs.length
      ? Replies.quick(e, 4)
          .filter((a) => !P || a.id !== P.act)
          .filter((a) => !offOf(a))
      : [];
  if (shown.length || (v.more && claude)) {
    const list = v_flex()
      .gap(1)
      .children(shown.map((a) => replyChip(v, e, "q-" + a.id, a, false)));
    if (v.more && claude)
      for (const a of Replies.replies(v.alone))
        if (!shown.includes(a)) list.child(replyChip(v, e, "qa-" + a.id, a, offOf(a)));
    top.child(list);
  }
  if (claude)
    top.child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(11)
        .text_color(lead ? C.moon : C.dim)
        .child(div().child(lead ? "press a key · esc cancels" : `${keyHint} then a key`))
        .child(div().flex_1())
        .child(
          div()
            .id("q-more")
            .px(6)
            .rounded(5)
            .cursor_pointer()
            .hover((st) => st.bg(C.raise))
            .text_color(C.mut)
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              v.more = !v.more;
              v.redraw(cx);
            })
            .child(v.more ? "less" : "⋯ all"),
        ),
    );
  return top;
}

function replyChip(v, e, id, a, off) {
  const lead = !!v.lead;
  return h_flex()
    .id(id)
    .gap(6)
    .px(6)
    .py(4)
    .rounded(7)
    .items_center()
    .opacity(off ? 0.4 : 1)
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => {
      if (!off) v.act(e, a.id, cx);
    })
    .child(
      div()
        .px(4)
        .rounded(4)
        .border(1)
        .border_color(lead ? C.moon : "#2c3e4d")
        .bg(lead ? "#9db8d42e" : "#1c2935")
        .text_size(10.5)
        .font_family(MONO)
        .font_weight(600)
        .text_color(lead ? "#ffffff" : C.text)
        .child(a.k),
    )
    .child(div().text_size(12.5).text_color(C.body).child(a.label));
}

// Every open PR, in stack order; the merged ones as a quiet count.
function prsSection(v, e) {
  const prs = Journey.stackOrder(e.prs),
    s = e.s;
  if (!prs.length && !s.mergedPrs) return null;
  return section("sx-prs")
    .child(label("PULL REQUESTS", prs.length ? prs.length + " open" : ""))
    .children(prs.map((p) => prRow(v, p)))
    .when(!!s.mergedPrs, (el) =>
      el.child(
        div()
          .pt(prs.length ? 6 : 0)
          .text_size(11.5)
          .text_color(C.dim)
          .child(`${s.mergedPrs} merged`),
      ),
    );
}

function prRow(v, p) {
  const c = Words.chipOf(p),
    extra = prExtra(p);
  return v_flex()
    .id("pr-" + p.number)
    .px(6)
    .py(5)
    .mx(-6)
    .rounded(7)
    .gap(1)
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.openUrl(p.url, cx))
    .child(
      h_flex()
        .gap(7)
        .items_center()
        .child(
          div()
            .text_size(12)
            .font_family(MONO)
            .font_weight(600)
            .text_color(C.text)
            .child("#" + p.number),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12.5)
            .text_color(C.body)
            .child(p.title || ""),
        )
        .child(
          div()
            .flex_none()
            .px(5)
            .rounded(4)
            .bg(c.color + "1f")
            .text_size(10.5)
            .text_color(c.color)
            .child(c.word),
        ),
    )
    .when(extra.length > 0, (el) =>
      el.child(
        div()
          .text_size(11)
          .text_color(p.unresolvedThreads ? "#ff8e5a" : C.dim)
          .child(extra.join(" · ")),
      ),
    );
}

// The plan's steps (else the PR stack), a vertical line through them.
function journeySection(v, e) {
  const J = Journey.journey(e, !!v.open.journey);
  if (!J) return null;
  const toggle = (el) =>
    el
      .cursor_pointer()
      .hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        v.open.journey = !v.open.journey;
        v.redraw(cx);
      });
  return section("sx-journey")
    .child(label("JOURNEY", J.head, C.moon))
    .when(!!J.goal, (el) =>
      el.child(div().pb(8).text_size(12.5).line_height(1.35).text_color(C.body).child(Words.clip(J.goal, 140))),
    )
    .children(
      J.rows.map((x, i) => {
        const row = stepRow(x, i, i === J.rows.length - 1);
        return x.fold || x.more ? toggle(row) : row;
      }),
    )
    .when(!!v.open.journey, (el) =>
      el.child(toggle(div().id("j-less").px(4).mt(2).text_size(11).text_color(C.dim).child("fold"))),
    );
}

function stepRow(x, i, last) {
  const col = stepColor(x.status);
  const mark = x.fold ? "✓" : x.more ? "⋯" : STEP_MARK[x.status] || "○";
  const text = x.fold
    ? x.merged
      ? `${x.n} merged`
      : `${x.n} done` + (x.dropped ? ` · ${x.dropped} dropped` : "")
    : x.more
      ? `${x.n} more`
      : x.text;
  const row = h_flex()
    .id("j-" + i)
    .relative()
    .gap(9)
    .items_start()
    .rounded(6)
    .when(!last, (el) => el.child(div().absolute().left(6).top(16).bottom(-2).w(1).bg(STEP_LINE)))
    .child(
      div()
        .w(13)
        .h(17)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .text_size(x.status === "active" ? 11 : 10)
        .text_color(col)
        .child(mark),
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .pb(5)
        .text_size(12.5)
        .line_height(1.35)
        .text_color(
          x.status === "active"
            ? "#f3f6f8"
            : x.status === "done" || x.fold
              ? C.mut
              : x.status === "dropped"
                ? C.dim
                : "#9fb0bc",
        )
        .when(x.status === "active", (el) => el.font_weight(600))
        .when(x.status === "dropped", (el) => el.line_through())
        .child(x.fold || x.more ? text : Words.clip(text, 120)),
    );
  return row;
}

const LATER_MARK = { side: ["◇", "#9fb0bc"], wait: ["⧗", C.cyan], note: ["·", C.dim] };
// Side quests, what it waits on, recent notes.
function laterSection(e, now) {
  const later = Journey.laterOf(e, now);
  if (!later.length) return null;
  return section("sx-later")
    .child(label("LATER"))
    .children(
      later.slice(0, 8).map((x, i) =>
        h_flex()
          .id("l-" + i)
          .gap(8)
          .items_start()
          .py(2)
          .child(div().w(12).flex_none().text_size(11).text_color(LATER_MARK[x.kind][1]).child(LATER_MARK[x.kind][0]))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(12)
              .line_height(1.35)
              .text_color(x.kind === "note" ? C.mut : C.body)
              .child(Words.clip(x.text, 110)),
          )
          .when(!!x.when, (el) =>
            el.child(div().flex_none().text_size(10.5).font_family(MONO).text_color(C.dim).child(x.when)),
          ),
      ),
    );
}

// Branch (middle truncated), live work, context ring.
function footLine(v, e) {
  const s = e.s;
  const ctxCol = e.ctx >= 90 ? C.red : e.ctx >= 70 ? C.amber : C.moon;
  const live = (s.liveTasks || []).length;
  return h_flex()
    .id("sx-foot")
    .flex_none()
    .px(14)
    .py(9)
    .gap(8)
    .items_center()
    .border_t(1)
    .border_color(C.line)
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_ellipsis_middle()
        .text_size(11)
        .font_family(MONO)
        .text_color(C.dim)
        .child(s.branch || ""),
    )
    .when(live > 0, (el) =>
      el.child(
        div()
          .flex_none()
          .px(5)
          .rounded(4)
          .bg("#57dbe61a")
          .text_size(10.5)
          .text_color(C.cyan)
          .child(Words.clip(Words.taskWords(s), 22)),
      ),
    )
    .child(
      h_flex()
        .flex_none()
        .gap(5)
        .items_center()
        .children(
          v.alone
            ? []
            : [
                ctxRing(e.ctx, 18, ctxCol),
                div()
                  .text_size(11)
                  .font_family(MONO)
                  .text_color(e.ctx >= 70 ? ctxCol : C.mut)
                  .child(Math.round(e.ctx) + "%"),
              ],
        ),
    );
}

export function stats(v, m, e) {
  if (v.sideOpen === false) return sideStrip(v, e);
  return island("stats")
    .left(LAY.m)
    .right(LAY.m)
    .top(LAY.m)
    .bottom(LAY.m)
    .flex()
    .flex_col()
    .overflow_hidden()
    .child(
      v_flex()
        .id("stats-list")
        .flex_1()
        .min_h(0)
        .overflow_y_scroll()
        .children([wantsSection(v, e), prsSection(v, e), journeySection(v, e), laterSection(e, m.now)].filter(Boolean)),
    )
    .when(e.kind === "claude", (el) => el.child(footLine(v, e)));
}
