// The top bar: the counts, the plan limits, the sweep chip; and the shell window's title.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, MONO, stop } from "./ui.js";
import * as Words from "../model/words.js";

// Each limit window: "week 49%", a tiny bar and a tick for how much of the window has gone by. Neutral;
// a cool caution colour (never amber: that is "needs you") when ahead of pace by more than 10 points or at
// 85%; the time to its reset from 70%. Old (over 15 min) or failed: dim. Hover: every window and its reset.
// The login is shared, one account (organization) at a time: the bar shows the one logged in; with others
// it is a button, and its dropdown lists each one's last reading, with an × that removes it. A window
// whose reset has passed since its reading reads 0%.
const CAUTION = "#a597ff",
  USAGE_STALE = 900,
  BAR_W = 34,
  NAME_W = 170;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (t) => {
  const d = new Date(t * 1000),
    z = (n) => String(n).padStart(2, "0");
  return `${DAYS[d.getDay()]} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const asOf = (t, now) => (now - t < 60 ? "as of just now" : `as of ${Words.ago(now - t)} ago`);
const orgName = (n) => (n ? n.replace(/['’]s Organization$/, "") : "unnamed account");
function usageWindows(windows, now) {
  return windows.map((w0) => {
    const gone = !!(w0.resetsAt && w0.resetsAt <= now); // reset since this reading: nothing used since
    const w = gone ? { ...w0, percent: 0, resetsAt: null } : w0;
    const pct = Math.max(0, Math.min(100, Math.round(w.percent || 0)));
    const pace = w.resetsAt && w.durationSec ? Math.max(0, Math.min(1, 1 - (w.resetsAt - now) / w.durationSec)) : null;
    const hot = pct >= 85 || (pace != null && pct > pace * 100 + 10);
    const ago = w.resetsAt ? Words.ago(Math.max(0, w.resetsAt - now)) : "";
    return {
      id: w.id,
      label: w.label,
      text: `${w.label} ${pct}%${pct >= 70 && ago ? " · " + ago : ""}`,
      pct,
      hot,
      pace,
      reset: gone ? "reset since" : ago ? "resets in " + ago : "",
      tip:
        `${w.label} ${pct}%` +
        (gone ? " · reset since" : "") +
        (w.resetsAt ? ` · resets ${clock(w.resetsAt)} (in ${ago})` : "") +
        (pace != null ? ` · ${Math.round(pace * 100)}% of the window gone` : ""),
    };
  });
}
// What the bar and its dropdown show, no drawing. `name` only when there are other accounts.
export function usageRows(u, now) {
  const all = (u?.others || []).filter((o) => (o.windows || []).length);
  if (!u || (!(u.windows || []).length && !all.length)) return null;
  const others = all
    .filter((o) => !o.hidden)
    .map((o) => ({
      org: o.org,
      name: orgName(o.name),
      windows: usageWindows(o.windows, now),
      asOf: o.fetchedAt ? asOf(o.fetchedAt, now) : "",
    }));
  const current = {
    name: all.length ? orgName(u.name) : null,
    dim: !!u.error || !u.fetchedAt || now - u.fetchedAt > USAGE_STALE,
    windows: usageWindows(u.windows || [], now),
    asOf: u.fetchedAt ? asOf(u.fetchedAt, now) : "no reading yet",
  };
  const tip = current.windows.map((w) => w.tip);
  if (u.error) tip.push("last try failed: " + u.error);
  if (u.fetchedAt) tip.push((current.name ? current.name + " " : "") + asOf(u.fetchedAt, now));
  return { current, others, removed: all.length - others.length, tip };
}
// What fits the bar: every window, else only the 5h and the week, else without the name; and the title in
// the middle only clear of both sides. Widths are estimated from the text (JetBrains Mono 11: 6.6 px a letter).
const CH = 6.6;
export function barPlan(width, left, sweep, r) {
  if (!r) return { windows: [], name: null, title: width / 2 - 34 > left };
  const menu = r.others.length + r.removed > 0;
  const need = (name, ws) =>
    14 +
    sweep +
    (menu ? 34 : 0) +
    (name ? Math.min(NAME_W, name.length * CH) + 14 : 0) +
    (ws.length ? ws.reduce((n, w) => n + w.text.length * CH + 6 + BAR_W + 14, 0) : r.current.asOf.length * CH);
  const main = r.current.windows.filter((w) => w.id === "session" || w.id === "weekly_all");
  const tries = [
    [r.current.name, r.current.windows],
    [r.current.name, main],
    [null, main],
  ];
  const [name, windows] = tries.find((t) => left + need(...t) + 24 <= width) || tries[2];
  return { windows, name, menu, title: width / 2 - 34 > left && width / 2 + 34 < width - need(name, windows) };
}
const usageBar = (w, full) => {
  const b = div()
    .relative()
    .w(full)
    .h(4)
    .rounded(2)
    .bg("#1c2935")
    .child(
      div()
        .absolute()
        .left(0)
        .top(0)
        .h(4)
        .w((full * w.pct) / 100)
        .rounded(2)
        .bg(w.hot ? CAUTION : "#5c6d79"),
    );
  return w.pace == null
    ? b
    : b.child(
        div()
          .absolute()
          .left(Math.round(full * w.pace) - 0.5)
          .top(-2)
          .w(1)
          .h(8)
          .bg("#9fb0bc"),
      );
};
function usageView(r, plan, open, toggle) {
  const row = h_flex()
    .gap(14)
    .items_center()
    .opacity(r.current.dim ? 0.45 : 1);
  if (plan.name)
    row.child(div().max_w(NAME_W).truncate().text_size(11).font_weight(600).text_color(C.body).child(plan.name));
  for (const w of plan.windows) {
    row.child(
      h_flex()
        .gap(6)
        .items_center()
        .child(
          div()
            .text_size(11)
            .font_family(MONO)
            .text_color(w.hot ? CAUTION : C.mut)
            .child(w.text),
        )
        .child(usageBar(w, BAR_W)),
    );
  }
  if (!plan.windows.length) row.child(div().text_size(11).font_family(MONO).text_color(C.dim).child(r.current.asOf));
  const out = h_flex().id("usage").gap(10).items_center().child(row).tooltip(r.tip.join("\n"));
  if (!plan.menu) return out;
  return out
    .px(8)
    .py(2)
    .rounded(6)
    .bg(open ? C.raise : "#00000000")
    .cursor_pointer()
    .hover((st) => st.bg(C.raise))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => toggle(cx))
    .child(div().text_size(11).text_color(C.mut).child("▾"));
}
// The dropdown (a Herdr popup at the bar's right end): the account logged in, then each other one, ×.
export const USAGE_W = 360;
const usageBlockH = (o) => 46 + Math.max(1, o.windows.length) * 20;
export const usageMenuH = (r) =>
  10 + usageBlockH(r.current) + r.others.reduce((n, o) => n + usageBlockH(o), 0) + (r.removed ? 34 : 0);
export function usageMenu(r, remove, restore) {
  const out = v_flex().id("usage-menu").size_full().overflow_y_scroll();
  if (!r) return out;
  const block = (o, i) =>
    v_flex()
      .id(`usage-b${i}`)
      .px(10)
      .pt(8)
      .pb(10)
      .gap(2)
      .when(i > 0, (el) => el.border_t(1).border_color("#18232d"))
      .child(
        h_flex()
          .h(24)
          .gap(8)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(12.5)
              .font_weight(600)
              .text_color(i ? C.body : C.text)
              .child(o.name || "This account"),
          )
          .child(
            div()
              .flex_none()
              .text_size(11)
              .text_color(C.dim)
              .child(i ? o.asOf : "logged in"),
          )
          .when(i > 0, (el) =>
            el.child(
              div()
                .id(`usage-x${i}`)
                .flex_none()
                .px(6)
                .rounded(5)
                .text_size(14)
                .text_color(C.mut)
                .cursor_pointer()
                .hover((st) => st.bg(C.raise).text_color(C.text))
                .tooltip("Remove from this list")
                .on_mouse_down("left", stop)
                .on_click((_e, cx) => remove(o.org, cx))
                .child("×"),
            ),
          ),
      )
      .children(
        o.windows.map((w) =>
          h_flex()
            .h(20)
            .gap(10)
            .items_center()
            .opacity(i || o.dim ? 0.75 : 1)
            .child(div().w(84).truncate().text_size(11).font_family(MONO).text_color(C.mut).child(w.label))
            .child(usageBar(w, 90))
            .child(
              div()
                .w(38)
                .text_size(11)
                .font_family(MONO)
                .text_color(w.hot ? CAUTION : C.body)
                .child(w.pct + "%"),
            )
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(C.dim).child(w.reset)),
        ),
      )
      .when(!o.windows.length, (el) => el.child(div().h(20).text_size(11).text_color(C.dim).child(o.asOf)));
  const panel = v_flex()
    .w_full()
    .bg("#0e151c")
    .border(1)
    .border_color(C.line)
    .rounded(10)
    .shadow_lg()
    .children([r.current, ...r.others].map(block));
  if (r.removed) {
    panel.child(
      div()
        .id("usage-restore")
        .h(32)
        .px(10)
        .flex()
        .items_center()
        .border_t(1)
        .border_color("#18232d")
        .text_size(11.5)
        .text_color(C.dim)
        .cursor_pointer()
        .hover((st) => st.text_color(C.text))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => restore(cx))
        .child(`${r.removed} removed · show again`),
    );
  }
  return out.child(panel);
}
// The bar above the map: the window's own drag area, the session counts left (past the window's
// buttons), the name in the middle, the chip and the limits right.
const BAR_LEFT = 84; // clear of the traffic lights (layouts/vigil.json: at x 14, about 52 px wide)
const countsW = (c) =>
  [
    [c.total, "total"],
    [c.active, "active"],
    [c.idle, "idle"],
    [c.asleep, "asleep"],
  ].reduce((n, [k, word]) => n + (String(k).length + word.length) * CH + 4, 3 * (CH + 16));
function sessionCountsChip(m) {
  const c = Words.sessionCounts(m),
    sep = () => div().text_color("#2c3a45").child("|");
  const part = (n, word) =>
    h_flex()
      .gap(4)
      .child(div().text_color(C.body).child(String(n)))
      .child(div().child(word));
  return h_flex()
    .id("session-counts")
    .absolute()
    .left(BAR_LEFT)
    .top(0)
    .bottom(0)
    .gap(8)
    .items_center()
    .text_size(11)
    .font_family(MONO)
    .text_color(C.mut)
    .child(part(c.total, "total"))
    .child(sep())
    .child(part(c.active, "active"))
    .child(sep())
    .child(part(c.idle, "idle"))
    .child(sep())
    .child(part(c.asleep, "asleep"))
    .tooltip(Words.countsTip(c));
}
export function bar(v, width, sweep) {
  const now = Date.now() / 1000,
    snap = v?.snap,
    wt = snap?.worktrees,
    m = v?.model;
  const right = h_flex().absolute().right(14).top(0).bottom(0).gap(16).items_center();
  const chip = wt && wt.safe > 0 ? `${wt.safe} to sweep` : null;
  if (chip) {
    right.child(
      div()
        .id("sweep-chip")
        .px(7)
        .py(1)
        .rounded(6)
        .border(1)
        .border_color(v.sweep ? "#3a5166" : C.line)
        .bg(v.sweep ? C.raise : "#00000000")
        .text_size(11)
        .text_color(C.mut)
        .cursor_pointer()
        .hover((st) => st.bg(C.raise))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => sweep(cx))
        .child(chip),
    );
  }
  const r = usageRows(v?.usage ? v.usage() : snap?.usage, now);
  const plan = barPlan(
    width,
    BAR_LEFT + (m ? countsW(Words.sessionCounts(m)) : 0),
    chip ? chip.length * CH + 32 : 0,
    r,
  );
  if (r) right.child(usageView(r, plan, !!v.limits, (cx) => v.toggleLimits(cx)));
  return div()
    .id("bar")
    .size_full()
    .relative()
    .bg(C.ink)
    .when(plan.title, (el) =>
      el.child(
        h_flex()
          .absolute()
          .inset_0()
          .items_center()
          .justify_center()
          .child(div().text_size(11).font_weight(600).text_color("#3d4c58").child("V I G I L")),
      ),
    )
    .when(!!m, (el) => el.child(sessionCountsChip(m)))
    .child(right);
}
// The shell window's title bar (⌃`): "Shell · ~/code"; a press on it drags the window; × hides it (the
// shells keep running).
export function shellBar(title, hide) {
  return h_flex()
    .id("shellbar")
    .size_full()
    .pl(12)
    .pr(6)
    .gap(8)
    .items_center()
    .bg("#2e3440")
    .border_b(1)
    .border_color("#434c5e")
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.mut).child(title))
    .child(
      div()
        .id("shell-hide")
        .px(6)
        .rounded(5)
        .text_size(14)
        .text_color(C.mut)
        .cursor_pointer()
        .hover((st) => st.bg(C.raise).text_color(C.text))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => hide(cx))
        .child("×"),
    );
}
