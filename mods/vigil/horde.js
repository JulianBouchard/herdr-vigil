// The Cinders' two panels: the overview at the right and the selected ticket's card at
// the foot. Every number, rank, trend and what is next is atlas's (`tickets`); this only places and draws them.
import { div, PathBuilder, View } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, LAY, MONO, SERIF } from "./draw.js";
import * as M from "./model.js";
import { Signal } from "./signal.js";

export const HORDE_W = 372;
const INNER = HORDE_W - 30;
const UP = "#ff5d73", DOWN = "#7fb2c9", NEW = "#c9a2ff", SEL = "#1b2a37", SEL_LINE = "#3a5166", SEP = "#18232d", TRACK = "#1c2935";
// C is read only inside functions: the map may import this file through draw.js, before draw.js has run.
const moodOf = (T) => {
  const net = T.opened24 - T.closed24;
  if (T.mood === "calm") return { color: C.green, text: `Keeping up: ${num(T.closed24)} closed, ${num(T.opened24)} opened in 24 h` };
  return { color: T.mood === "fire" ? UP : DOWN, text: net > 0 ? `Backlog grows: ${num(net)} more open than 24 h ago` : `More reports than usual: ${num(T.reports24)} in 24 h` };
};
const TABS = [["biggest", "Biggest"], ["movers", "Growing"], ["todo", "To do"], ["new", "New & closed"]];
// What is next for a ticket (`next.kind`): its colour, and how many of them there are in words.
export const nextTone = (kind) => ({ merge: C.green, decision: C.amber, fix: UP, working: C.cyan, held: "#8a7fb0", assigned: C.moon, unowned: C.body })[kind] || C.mut;
const WAIT = [["merge", "to merge"], ["decision", "to decide"], ["fix", "PR stuck"], ["working", "in progress"], ["held", "on hold in Linear"], ["assigned", "owned, not started"], ["unowned", "no owner"]];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const stop = (_e, cx) => cx.stop_propagation();
const paint = (path, color) => globalThis.window.paint_path(path, color);
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const dayWords = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const clockWords = (sec) => { const d = new Date(sec * 1000), z = (n) => String(n).padStart(2, "0"); return `${z(d.getHours())}:${z(d.getMinutes())}`; };
const nowOf = (v) => v.model?.now ?? Date.now() / 1000;

export const reportsText = (n) => (!n ? "no reports" : n === 1 ? "1 report" : `${num(n)} reports`);
export function ageWords(sec) {
  if (sec < 3600) return "under an hour old";
  const [n, unit] = sec < 86400 ? [Math.floor(sec / 3600), "hour"] : [Math.floor(sec / 86400), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} old`;
}
export function trendMark(m) {
  if (m.trend === "new") return { text: "new", color: NEW, arrow: "" };
  if (!m.r24) return { text: "quiet", color: C.dim, arrow: "" };
  const text = "+" + num(m.r24);
  if (m.r24 > m.prev24) return { text, color: UP, arrow: "▲" };
  if (m.r24 < m.prev24) return { text, color: DOWN, arrow: "▼" };
  return { text, color: C.mut, arrow: "" };
}

const small = (text, color = C.mut, size = 11) => div().text_size(size).text_color(color).child(text);
const mono = (text, color = C.mut, size = 11) => small(text, color, size).font_family(MONO);
const kbd = (k) => div().px(5).rounded(5).border(1).border_color("#2c3e4d").bg(TRACK).text_size(11).font_family(MONO).font_weight(600).text_color(C.text).child(k);
const trendWords = (m, size) => {
  const t = trendMark(m);
  return h_flex().gap(3).items_center().justify_end()
    .child(div().text_size(size).font_family(MONO).font_weight(700).text_color(t.color).child(t.text))
    .when(!!t.arrow, (el) => el.child(div().text_size(size - 3).text_color(t.color).child(t.arrow)));
};
const nextWords = (next, size) => div().min_w(0).truncate().text_size(size).text_color(nextTone(next.kind)).child(next.text);

function spark(days, w, h, color) {
  const max = Math.max(1, ...days), slot = w / days.length, bw = Math.max(1, slot - 1);
  const bars = (from, to) => {
    let p = PathBuilder.fill();
    for (let i = from; i < to; i++) {
      const x = i * slot, y = h - Math.max(1, (days[i] / max) * h);
      p = p.add_polygon([[x, y], [x + bw, y], [x + bw, h], [x, h]], true);
    }
    return p.build();
  };
  const layer = (from, to, tone) => paint(bars(from, to), tone).absolute().left(0).top(0).w(w).h(h);
  return div().relative().flex_none().w(w).h(h).child(layer(0, days.length - 1, color)).child(layer(days.length - 1, days.length, color + "66"));
}

// ------------------------------------------------------------------ the overview
export function asOfWords(v, t) {
  const old = nowOf(v) - t.at;
  return `as of ${clockWords(t.at)}` + (old >= 60 ? `, ${M.ago(old)} ago` : "");
}
function staleLine(v, t) {
  if (!t.why && !t.stale) return null;
  return div().id("horde-stale").pt(3).text_size(11.5).line_height(1.35).text_color(DOWN).child(M.clip([asOfWords(v, t), t.why].filter(Boolean).join(" · "), 110));
}
function header(v, t) {
  const mood = t && moodOf(t.totals);
  return v_flex().flex_none().px(14).pt(10).pb(8).border_b(1).border_color(SEP)
    .child(h_flex().gap(8).items_center()
      .child(div().text_size(17).font_family(SERIF).font_weight(600).text_color(C.text).child("Agent tickets"))
      .child(small(t ? t.team : ""))
      .child(div().flex_1())
      .child(h_flex().id("horde-close").gap(6).px(4).rounded(6).items_center().cursor_pointer().hover((st) => st.bg(C.raise))
        .on_mouse_down("left", stop).on_click((_e, cx) => v.closeHorde(cx)).child(kbd("esc")).child(small("×", C.mut, 14))))
    .when(!!mood, (el) => el.child(h_flex().pt(4).gap(7).items_center()
      .child(div().flex_none().size(8).rounded_full().bg(mood.color))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_weight(650).text_color(mood.color).child(mood.text))))
    .when(!!t && (!!t.why || !!t.stale), (el) => el.child(staleLine(v, t)));
}
function figures(t) {
  const T = t.totals;
  const change = T.reportsPrev24 ? Math.round(((T.reports24 - T.reportsPrev24) / T.reportsPrev24) * 100) : null;
  const col = (w, value, label, context) => v_flex().w(w).min_w(0)
    .child(value.h(27))
    .child(small(label, C.body).truncate())
    .child(small(context, C.dim, 10.5).truncate());
  const big = (text, color = C.text) => div().text_size(21).font_weight(700).text_color(color).child(text);
  return h_flex().id("horde-figures").px(14).pt(8).pb(8).items_start().justify_between()
    .child(col(84, h_flex().items_end().child(big(num(T.open))), "open tickets", `${num(T.reports)} reports`))
    .child(col(134, h_flex().gap(4).items_end()
      .child(big("+" + num(T.opened24), T.opened24 ? UP : C.mut)).child(big("/", C.dim)).child(big("−" + num(T.closed24), T.closed24 ? C.green : C.mut)),
    "opened / closed, 24 h", `7-day: +${T.openedAvg} / −${T.closedAvg}`))
    .child(col(108, h_flex().gap(5).items_end().child(big(num(T.reports24)))
      .when(!!change, (el) => el.child(div().pb(4).text_size(11).font_family(MONO).font_weight(700).text_color(change > 0 ? UP : DOWN).child(`${change > 0 ? "▲" : "▼"}${Math.abs(change)}%`))),
    "reports, 24 h", `7-day: ${num(Math.round(T.reportsAvg))} a day`));
}
// What all the open ones wait for: one bar, and the same in numbers.
function waits(v, t) {
  const n = t.totals.next, list = WAIT.filter(([kind]) => n[kind] > 0), all = Math.max(1, list.reduce((sum, [kind]) => sum + n[kind], 0));
  return v_flex().id("horde-waits").px(14).pt(8).pb(8).gap(6).border_t(1).border_color(SEP)
    .child(h_flex().gap(2).h(8).children(list.map(([kind]) => div().h(8).rounded(2).w(Math.max(3, (n[kind] / all) * (INNER - 2 * list.length))).bg(nextTone(kind)))))
    .child(h_flex().flex_wrap().gap(6).children(list.map(([kind, words]) => h_flex().id("wait-" + kind).gap(5).pr(5).items_center()
      .child(div().size(7).rounded(2).bg(nextTone(kind))).child(mono(num(n[kind]), C.text, 11.5).font_weight(700)).child(small(words, C.mut, 11)))));
}
function chart(days, low) {
  const lineH = low ? 16 : 22, barsH = low ? 38 : 50, top = 13, gap = 14, under = 26;
  const slot = INNER / days.length, bw = Math.min(14, slot - 4), n = days.length;
  const max = (key) => days.reduce((best, d, i) => (d[key] > days[best][key] ? i : best), 0);
  const iR = max("reports"), iO = max("opened"), iC = max("closed");
  const k = barsH / Math.max(1, days[iO].opened + days[iC].closed);
  const base = top + lineH + gap + days[iO].opened * k;
  const height = top + lineH + gap + barsH + under;
  const cx = (i) => i * slot + slot / 2;
  const ly = (i) => top + lineH - (days[i].reports / Math.max(1, days[iR].reports)) * lineH;
  const line = (from, to) => {
    let p = PathBuilder.stroke(1.5).move_to(cx(from), ly(from));
    for (let i = from + 1; i <= to; i++) p = p.line_to(cx(i), ly(i));
    return p.build();
  };
  const full = (path, color) => paint(path, color).absolute().left(0).top(0).w(INNER).h(height);
  const tag = (i, y, text) => div().absolute().left(Math.max(0, Math.min(INNER - 40, cx(i) - 20))).top(y).w(40).h(12).flex().justify_center()
    .text_size(10).font_family(MONO).text_color(C.mut).child(text);
  const box = div().relative().w(INNER).h(height);
  box.child(div().absolute().left(0).top(base).w(INNER).h(1).bg("#2a3a48"));
  days.forEach((d, i) => {
    const bar = (h, y, color) => div().absolute().left(cx(i) - bw / 2).top(y).w(bw).h(h).bg(color).opacity(i === n - 1 ? 0.45 : 1);
    if (d.opened) { const h = Math.max(2, d.opened * k); box.child(bar(h, base - h, UP).rounded(2)); }
    if (d.closed) box.child(bar(Math.max(2, d.closed * k), base + 1, C.green).rounded(2));
  });
  if (n > 2) box.child(full(line(0, n - 2), C.moon));
  if (n > 1) box.child(full(line(n - 2, n - 1), C.moon + "66"));
  box.child(tag(iR, ly(iR) - 13, num(days[iR].reports)));
  if (days[iO].opened) box.child(tag(iO, base - days[iO].opened * k - 13, "+" + num(days[iO].opened)));
  if (days[iC].closed) box.child(tag(iC, base + days[iC].closed * k + 1, "−" + num(days[iC].closed)));
  box.child(div().absolute().left(0).bottom(0).text_size(10).text_color(C.dim).child(dayWords(days[0].day)));
  box.child(div().absolute().right(0).bottom(0).text_size(10).text_color(C.dim).child(`today, so far`));
  const key = (mark, text) => h_flex().gap(5).items_center().child(mark).child(small(text, C.mut, 10.5));
  return v_flex().id("horde-chart").px(14).pt(8).pb(8).gap(2).border_t(1).border_color(SEP)
    .child(h_flex().gap(12).items_center()
      .child(small(`${n} DAYS`, C.mut, 10.5).font_weight(600)).child(div().flex_1())
      .child(key(div().w(10).h(2).bg(C.moon), "reports"))
      .child(key(div().size(8).rounded(2).bg(UP), "opened"))
      .child(key(div().size(8).rounded(2).bg(C.green), "closed")))
    .child(box);
}
function camps(v, t) {
  const most = Math.max(1, ...t.camps.map((c) => c.open));
  const cell = (w, text, color) => div().w(w).flex_none().flex().justify_end().text_size(11).font_family(MONO).text_color(color).child(text);
  const head = (w, text) => div().w(w).flex_none().flex().justify_end().text_size(10).text_color(C.dim).child(text);
  return v_flex().id("horde-camps").px(8).pt(8).pb(8).border_t(1).border_color(SEP)
    .child(h_flex().px(6).pb(2).gap(8).items_center()
      .child(div().flex_1().text_size(10.5).font_weight(600).text_color(C.mut).child("BY AREA"))
      .child(head(34, "open")).child(head(32, "new")).child(head(62, "reports 24h")))
    .children(t.camps.map((c) => {
      const first = t.monsters.filter((m) => m.camp === c.id).sort((a, b) => a.rank - b.rank)[0];
      return h_flex().id("camp-" + c.id).h(19).px(6).gap(8).items_center().rounded(6).cursor_pointer().hover((st) => st.bg(C.raise))
        .on_mouse_down("left", stop).on_click((_e, cx) => { if (first) v.selectMonster(first.id, cx); })
        .child(div().w(86).flex_none().truncate().text_size(12.5).text_color(C.body).child(c.name))
        .child(div().flex_1().min_w(0).child(div().h(6).w(Math.max(2, Math.round((c.open / most) * 92))).rounded(3).bg(C.moon + "8c")))
        .child(cell(34, num(c.open), C.text))
        .child(cell(32, c.opened24 ? "+" + num(c.opened24) : "·", c.opened24 ? UP : C.dim))
        .child(cell(62, num(c.reports24), C.mut));
    }));
}

function listOf(t, tab) {
  if (tab === "new") return [...t.fresh, ...t.slain];
  if (tab === "todo") return t.todo;
  const byId = new Map(t.monsters.map((m) => [m.id, m]));
  return (tab === "movers" ? t.movers : t.biggest).map((id) => byId.get(id)).filter(Boolean);
}
function tabs(v, t, open) {
  return h_flex().id("horde-tabs").px(8).pt(8).pb(6).justify_between().border_t(1).border_color(SEP)
    .children(TABS.map(([id, label]) => h_flex().id("tab-" + id).px(6).py(4).gap(4).items_center().rounded(7).cursor_pointer()
      .bg(id === open ? C.raise : "#00000000").border(1).border_color(id === open ? SEL_LINE : "#00000000").hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop).on_click((_e, cx) => v.setHordeTab(id, cx))
      .child(div().text_size(11.5).font_weight(id === open ? 650 : 500).text_color(id === open ? C.text : C.mut).child(label))
      .child(mono(String(listOf(t, id).length), id === open ? C.text : C.dim, 10.5))));
}
const linkOut = (v, id, url) => div().id("out-" + id).flex_none().w(18).h(20).flex().items_center().justify_center().rounded(5).cursor_pointer()
  .text_size(12).text_color(C.mut).hover((st) => st.bg(SEL_LINE).text_color(C.text)).tooltip("Open in Linear")
  .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); v.openUrl(url, cx); }).child("↗");
export const rowBox = (id, on) => h_flex().id(id).px(6).py(6).gap(8).items_center().rounded(10).cursor_pointer()
  .bg(on ? SEL : "#00000000").border(1).border_color(on ? SEL_LINE : "#00000000").hover((st) => st.bg(on ? SEL : C.raise));
const titleLines = (text, size) => div().min_w(0).max_h(size * 2.6).overflow_hidden().text_size(size).line_height(1.3).text_color(C.text).child(M.clip(text, 62));

function monsterRow(v, m, face) {
  return rowBox("hm-" + m.id, v.monster === m.id)
    .on_mouse_down("left", stop).on_click((_e, cx) => v.selectMonster(m.id, cx))
    .child(div().flex_none().size(32).child(face(m, 32)))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(titleLines(m.title, 12.5))
      .child(h_flex().gap(6).items_center().overflow_hidden().whitespace_nowrap()
        .child(mono(m.id, C.dim, 10.5).flex_none())
        .child(nextWords(m.next, 11).flex_1())))
    .child(v_flex().flex_none().w(66).gap(3).items_end()
      .child(h_flex().gap(5).items_end().child(mono(num(m.reports), C.text, 12.5).font_weight(700)).child(trendWords(m, 10.5)))
      .child(spark(m.days, 62, 14, "#8fa1ad")))
    .child(linkOut(v, m.id, m.url));
}
function ticketRow(v, t, x) {
  const gone = x.closed != null, at = gone ? x.closed : x.created;
  const beast = t.monsters.find((m) => m.id === (x.partOf || x.id)); // a "(continued)" ticket is the monster it continues
  const camp = (t.camps.find((c) => c.id === x.camp) || {}).name || x.camp;
  const word = gone ? (x.how === "canceled" ? "canceled" : "done") : "opened";
  const tone = gone ? (x.how === "canceled" ? C.mut : C.green) : NEW;
  const ago = M.ago(nowOf(v) - at);
  return rowBox((gone ? "slain-" : "fresh-") + x.id, !!beast && v.monster === beast.id)
    .on_mouse_down("left", stop).on_click((_e, cx) => (beast ? v.selectMonster(beast.id, cx) : v.openUrl(x.url, cx)))
    .child(div().flex_none().w(32).flex().justify_center().text_size(14).text_color(tone).child(gone ? (x.how === "canceled" ? "–" : "✓") : "+"))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(titleLines(x.title, 12.5))
      .child(h_flex().gap(6).items_center().overflow_hidden().whitespace_nowrap()
        .child(mono(x.id, C.dim, 10.5).flex_none())
        .child(small(camp, C.mut).flex_none())
        .child(small(`${word} ${ago === "now" ? "just now" : ago + " ago"}`, tone).flex_none())))
    .child(linkOut(v, x.id, x.url));
}
// A ticket somebody has to do something about, on the map or not.
function todoRow(v, t, x) {
  const beast = t.monsters.find((m) => m.id === x.id), camp = (t.camps.find((c) => c.id === x.camp) || {}).name || x.camp;
  return rowBox("todo-" + x.id, !!beast && v.monster === beast.id)
    .on_mouse_down("left", stop).on_click((_e, cx) => (beast ? v.selectMonster(beast.id, cx) : v.openUrl(x.url, cx)))
    .child(div().flex_none().w(4).h(50).rounded(2).bg(nextTone(x.next.kind)))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(nextWords(x.next, 12).font_weight(650))
      .child(titleLines(x.title, 12.5))
      .child(h_flex().gap(6).items_center().overflow_hidden().whitespace_nowrap()
        .child(mono(x.id, C.dim, 10.5).flex_none()).child(small(camp, C.mut).flex_none()).child(small(reportsText(x.reports), C.mut).flex_none())))
    .child(linkOut(v, x.id, x.url));
}
const quiet = (id, text) => div().id(id).px(14).py(8).min_w(0).text_size(12.5).line_height(1.45).text_color(C.mut).child(text);
function rows(v, t, tab, face) {
  const out = v_flex().id("horde-rows").px(8).pb(10).gap(2);
  if (tab === "new") {
    const group = (id, label, list, none) => {
      out.child(div().px(6).pt(6).pb(2).text_size(10.5).font_weight(600).text_color(C.mut).child(label));
      if (list.length) out.children(list.map((x) => ticketRow(v, t, x)));
      else out.child(quiet(id, none));
    };
    group("horde-no-fresh", "OPENED IN 24 H", t.fresh, "Nothing new.");
    group("horde-no-slain", "CLOSED IN 24 H", t.slain, "Nothing closed.");
    return out;
  }
  const list = listOf(t, tab);
  if (list.length) return out.children(list.map((m) => (tab === "todo" ? todoRow(v, t, m) : monsterRow(v, m, face))));
  if (tab === "todo") return out.child(quiet("horde-none", "Nothing to merge or decide, and nobody is on a ticket."))
    .child(div().px(14).min_w(0).text_size(11.5).text_color(C.mut).child("From a session:"))
    .child(div().px(14).pt(2).min_w(0).text_size(12).font_family(MONO).text_color(C.text).child("atlas tickets take BUG-12"));
  return out.child(quiet("horde-none", tab === "movers" ? "No new reports in 24 h." : "No open tickets."));
}
export function hordePanel(v, t, face) {
  const low = v.size.height < 800;
  const panel = v_flex().id("horde").absolute().right(LAY.m).top(LAY.m).bottom(LAY.miniH + 2 * LAY.m).w(HORDE_W).overflow_hidden()
    .line_height(1.35).bg(C.panel).border(1).border_color(C.trim).rounded(12).shadow_lg().on_mouse_down("left", stop).on_scroll_wheel(stop)
    .child(header(v, t));
  if (!t) return panel.child(quiet("horde-empty", "No ticket numbers yet."));
  const tab = TABS.some(([id]) => id === v.hordeTab) ? v.hordeTab : "biggest";
  return panel.child(v_flex().id("horde-list").flex_1().min_h(0).overflow_y_scroll()
    .child(figures(t))
    .child(waits(v, t))
    .child(chart(t.days, low))
    .child(camps(v, t))
    .child(tabs(v, t, tab))
    .child(rows(v, t, tab, face)));
}

// The overview is a view of its own, like the borders (under.js): the map moves and lights up beside it many
// times a second and it stays as it is. The map says at each of its draws what it should show.
const WANT = { v: null, face: null, key: null, m: null }, ASKED = new Signal();
let drawn = false;
export const overviewBehind = () => !!WANT.v && !drawn;
export function askHorde(v, face) {
  const key = [v.hordeTab, v.monster, v.size.width, v.size.height].join("|"), same = WANT.key === key && WANT.m === v.model;
  Object.assign(WANT, { v, face, key, m: v.model });
  if (!same) { drawn = false; ASKED.fire(); }
  return div().absolute().right(0).top(0).bottom(0).w(HORDE_W + 2 * LAY.m).child(v.overview);
}
// A click in it acts with the map's own cx (`later`): with this view's, the map would not hear that it changed.
const ACTS = ["closeHorde", "setHordeTab", "selectMonster", "openUrl"];
export class Overview extends View {
  init(_p, cx) {
    const draw = (cx) => { if (overviewBehind()) cx.notify(); };
    cx.spawn(async (cx) => { for (;;) { await ASKED.next(); await cx.sleep(0); draw(cx); } });
    cx.timer.every(1000, draw); // in case a call is lost
  }
  render() {
    const { v, face, m } = WANT, el = div().size_full().relative();
    drawn = true;
    if (!m || !m.wilds) return el;
    const acts = Object.fromEntries(ACTS.map((k) => [k, (...a) => v.later((cx) => v[k](...a.slice(0, -1), cx))]));
    return el.child(hordePanel(Object.assign(Object.create(v), acts), m.wilds.t, face));
  }
}

// ------------------------------------------------------------------ the selected monster's card
// `state` is model.js's stateWords (or a bare state): "waiting 5m" is a call, "waiting on its agent" is work.
function stateTone(state) {
  if (/^(working|waiting on )/.test(state)) return C.cyan;
  if (/^(needs|waiting |just stopped|silent )/.test(state)) return C.amber;
  return /^(merge|green)/.test(state) ? C.green : C.mut;
}
function fighterChip(v, f) {
  return h_flex().id("mc-f-" + f.id).flex_none().max_w(280).gap(6).pl(4).pr(8).py(2).items_center().rounded(8).border(1).border_color("#263645")
    .cursor_pointer().hover((st) => st.bg(C.raise)).on_mouse_down("left", stop).on_click((_e, cx) => v.goFighter(f.id, cx))
    .tooltip(f.why || f.nick)
    .child(div().relative().flex_none().w(30).h(30).child(f.element))
    .child(div().min_w(0).truncate().text_size(12.5).font_weight(600).text_color(C.text).child(f.nick))
    .child(div().min_w(0).truncate().text_size(11).text_color(stateTone(f.state)).child(f.state));
}
export function monsterCard(v, t, m, face, fighters) {
  const L = LAY, left = L.rail + 2 * L.m, right = v.horde ? HORDE_W + 2 * L.m : L.miniW + 2 * L.m;
  const room = v.size.width - left - right, narrow = room < 640, tight = room < 500;
  const camp = (t.camps.find((c) => c.id === m.camp) || {}).name || m.camp;
  const meta = [m.id, camp, m.status, ageWords(nowOf(v) - m.created)].filter(Boolean).join(" · ");
  const figure = (value, label) => v_flex().flex_none().child(value.h(26)).child(small(label, C.mut, 10.5));
  const big = (text) => div().text_size(20).font_weight(700).text_color(C.text).child(text);
  const figs = h_flex().id("mc-figures").mt(8).gap(tight ? 12 : narrow ? 16 : 24).items_end()
    .child(figure(h_flex().gap(5).items_end().child(big(num(m.reports))).child(mono("#" + m.rank, C.moon).pb(3)), "reports"))
    .child(figure(h_flex().gap(5).items_end().child(trendWords(m, 20)), (tight ? `was +${num(m.prev24)}` : `24 h, was +${num(m.prev24)}`)))
    .child(figure(h_flex().items_end().child(big(String(m.avg))), tight ? "a day" : "a day, 7-day"))
    .when(!!m.share, (el) => el.child(figure(h_flex().items_end().child(big(m.share + "%")), tight ? "of all" : "of all new reports")))
    .when(!!m.blocked, (el) => el.child(figure(h_flex().items_end().child(big(num(m.blocked))), "blocked")))
    .when(!narrow, (el) => el.child(div().flex_1()).child(v_flex().flex_none().gap(2).items_end()
      .child(spark(m.days, 140, 30, "#8fa1ad")).child(small("reports a day, 14 days", C.dim, 10))));
  const next = h_flex().id("mc-next").mt(10).gap(8).items_center().flex_wrap()
    .child(div().flex_none().size(8).rounded_full().bg(nextTone(m.next.kind)))
    .child(nextWords(m.next, 14).font_weight(650))
    .children((fighters || []).map((f) => fighterChip(v, f)));
  const open = h_flex().id("mc-open").gap(8).pl(10).pr(16).py(7).rounded(10).bg(C.raise).border(1).border_color(SEL_LINE).items_center().cursor_pointer()
    .on_mouse_down("left", stop).on_click((_e, cx) => v.openUrl(m.url, cx))
    .child(kbd("⏎")).child(div().text_size(14).font_weight(650).text_color("#ffffff").child("Open in Linear"));
  const actions = h_flex().mt(10).gap(8).items_center().child(open)
    .when(!!m.pr, (el) => el.child(h_flex().id("mc-pr").gap(7).px(8).py(6).rounded(8).items_center().cursor_pointer().hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop).on_click((_e, cx) => v.openUrl(m.pr.url, cx))
      .child(mono("PR #" + m.pr.number + " ↗", C.text, 12).font_weight(600))))
    .child(div().flex_1())
    .when(!!m.hold && m.next.kind !== "held", (el) => el.child(small("on hold: " + m.hold, nextTone("held"))));
  const faceW = tight ? 48 : narrow ? 64 : 84;
  const body = h_flex().id("monster-card").flex_1().min_w(0).max_w(880).line_height(1.35).gap(tight ? 10 : narrow ? 14 : 20).px(tight ? 12 : narrow ? 16 : 24).pt(14).pb(14).items_start()
    .bg("#0b1622").border(1).border_color(C.line).rounded(18).shadow_lg().on_mouse_down("left", stop)
    .child(div().flex_none().size(faceW).child(face(m, faceW)))
    .child(v_flex().flex_1().min_w(0)
      .child(div().min_w(0).max_h(tight ? 44 : 50).overflow_hidden().text_size(tight ? 16 : 19).line_height(1.3).font_weight(650).text_color(C.text).child(M.clip(m.title, tight ? 72 : narrow ? 80 : 108)))
      .child(div().min_w(0).mt(3).text_size(tight ? 12 : 13).text_color(C.mut).when(!tight, (el) => el.truncate()).child(meta))
      .child(figs).child(next).child(actions));
  return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(body);
}
