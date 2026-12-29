// The Cinders' two panels: the overview at the right and the selected ticket's card at
// the foot. Every number, rank, trend and what is next is atlas's (`tickets`); this only places and draws them.
import { div, PathBuilder, View } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, LAY, MONO, SERIF } from "./ui.js";
import * as Words from "../model/words.js";
import { Signal } from "../map/signal.js";

export const HORDE_W = 372;
export const SEL_LINE = "#3a5166";
const INNER = HORDE_W - 30;
const UP = "#ff5d73",
  DOWN = "#7fb2c9",
  NEW = "#c9a2ff",
  SEL = "#1b2a37",
  SEP = "#18232d",
  TRACK = "#1c2935";
const moodOf = (T) => {
  const net = T.opened24 - T.closed24;
  if (T.mood === "calm")
    return { color: C.green, text: `Keeping up: ${num(T.closed24)} closed, ${num(T.opened24)} opened in 24 h` };
  return {
    color: T.mood === "fire" ? UP : DOWN,
    text:
      net > 0
        ? `Backlog grows: ${num(net)} more open than 24 h ago`
        : `More reports than usual: ${num(T.reports24)} in 24 h`,
  };
};
const TABS = [
  ["biggest", "Biggest"],
  ["movers", "Growing"],
  ["todo", "To do"],
  ["new", "New & closed"],
];
// What is next for a ticket (`next.kind`): its colour, and how many of them there are in words.
export const nextTone = (kind) =>
  ({ merge: C.green, decision: C.amber, fix: UP, working: C.cyan, held: "#8a7fb0", assigned: C.moon, unowned: C.body })[
    kind
  ] || C.mut;
const WAIT = [
  ["merge", "to merge"],
  ["decision", "to decide"],
  ["fix", "PR stuck"],
  ["working", "in progress"],
  ["held", "on hold in Linear"],
  ["assigned", "owned, not started"],
  ["unowned", "no owner"],
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const stop = (_e, cx) => cx.stop_propagation();
const paint = (path, color) => globalThis.window.paint_path(path, color);
export const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const dayWords = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const clockWords = (sec) => {
  const d = new Date(sec * 1000),
    z = (n) => String(n).padStart(2, "0");
  return `${z(d.getHours())}:${z(d.getMinutes())}`;
};
export const nowOf = (v) => v.model?.now ?? Date.now() / 1000;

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

export const small = (text, color = C.mut, size = 11) => div().text_size(size).text_color(color).child(text);
export const mono = (text, color = C.mut, size = 11) => small(text, color, size).font_family(MONO);
export const kbd = (k) =>
  div()
    .px(5)
    .rounded(5)
    .border(1)
    .border_color("#2c3e4d")
    .bg(TRACK)
    .text_size(11)
    .font_family(MONO)
    .font_weight(600)
    .text_color(C.text)
    .child(k);
export const trendWords = (m, size) => {
  const t = trendMark(m);
  return h_flex()
    .gap(3)
    .items_center()
    .justify_end()
    .child(div().text_size(size).font_family(MONO).font_weight(700).text_color(t.color).child(t.text))
    .when(!!t.arrow, (el) =>
      el.child(
        div()
          .text_size(size - 3)
          .text_color(t.color)
          .child(t.arrow),
      ),
    );
};
export const nextWords = (next, size) =>
  div().min_w(0).truncate().text_size(size).text_color(nextTone(next.kind)).child(next.text);

export function spark(days, w, h, color) {
  const max = Math.max(1, ...days),
    slot = w / days.length,
    bw = Math.max(1, slot - 1);
  const bars = (from, to) => {
    let p = PathBuilder.fill();
    for (let i = from; i < to; i++) {
      const x = i * slot,
        y = h - Math.max(1, (days[i] / max) * h);
      p = p.add_polygon(
        [
          [x, y],
          [x + bw, y],
          [x + bw, h],
          [x, h],
        ],
        true,
      );
    }
    return p.build();
  };
  const layer = (from, to, tone) => paint(bars(from, to), tone).absolute().left(0).top(0).w(w).h(h);
  return div()
    .relative()
    .flex_none()
    .w(w)
    .h(h)
    .child(layer(0, days.length - 1, color))
    .child(layer(days.length - 1, days.length, color + "66"));
}

// ------------------------------------------------------------------ the overview
function asOfWords(v, t) {
  const old = nowOf(v) - t.at;
  return `as of ${clockWords(t.at)}` + (old >= 60 ? `, ${Words.ago(old)} ago` : "");
}
function staleLine(v, t) {
  if (!t.why && !t.stale) return null;
  return div()
    .id("horde-stale")
    .pt(3)
    .text_size(11.5)
    .line_height(1.35)
    .text_color(DOWN)
    .child(Words.clip([asOfWords(v, t), t.why].filter(Boolean).join(" · "), 110));
}
function header(v, t) {
  const mood = t && moodOf(t.totals);
  return v_flex()
    .flex_none()
    .px(14)
    .pt(10)
    .pb(8)
    .border_b(1)
    .border_color(SEP)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(div().text_size(17).font_family(SERIF).font_weight(600).text_color(C.text).child("Agent tickets"))
        .child(small(t ? t.team : ""))
        .child(div().flex_1())
        .child(
          h_flex()
            .id("horde-close")
            .gap(6)
            .px(4)
            .rounded(6)
            .items_center()
            .cursor_pointer()
            .hover((st) => st.bg(C.raise))
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => v.closeHorde(cx))
            .child(kbd("esc"))
            .child(small("×", C.mut, 14)),
        ),
    )
    .when(!!mood, (el) =>
      el.child(
        h_flex()
          .pt(4)
          .gap(7)
          .items_center()
          .child(div().flex_none().size(8).rounded_full().bg(mood.color))
          .child(
            div().flex_1().min_w(0).truncate().text_size(13).font_weight(650).text_color(mood.color).child(mood.text),
          ),
      ),
    )
    .when(!!t && (!!t.why || !!t.stale), (el) => el.child(staleLine(v, t)));
}
function figures(t) {
  const T = t.totals;
  const change = T.reportsPrev24 ? Math.round(((T.reports24 - T.reportsPrev24) / T.reportsPrev24) * 100) : null;
  const col = (w, value, label, context) =>
    v_flex()
      .w(w)
      .min_w(0)
      .child(value.h(27))
      .child(small(label, C.body).truncate())
      .child(small(context, C.dim, 10.5).truncate());
  const big = (text, color = C.text) => div().text_size(21).font_weight(700).text_color(color).child(text);
  return h_flex()
    .id("horde-figures")
    .px(14)
    .pt(8)
    .pb(8)
    .items_start()
    .justify_between()
    .child(
      col(
        84,
        h_flex()
          .items_end()
          .child(big(num(T.open))),
        "open tickets",
        `${num(T.reports)} reports`,
      ),
    )
    .child(
      col(
        134,
        h_flex()
          .gap(4)
          .items_end()
          .child(big("+" + num(T.opened24), T.opened24 ? UP : C.mut))
          .child(big("/", C.dim))
          .child(big("−" + num(T.closed24), T.closed24 ? C.green : C.mut)),
        "opened / closed, 24 h",
        `7-day: +${T.openedAvg} / −${T.closedAvg}`,
      ),
    )
    .child(
      col(
        108,
        h_flex()
          .gap(5)
          .items_end()
          .child(big(num(T.reports24)))
          .when(!!change, (el) =>
            el.child(
              div()
                .pb(4)
                .text_size(11)
                .font_family(MONO)
                .font_weight(700)
                .text_color(change > 0 ? UP : DOWN)
                .child(`${change > 0 ? "▲" : "▼"}${Math.abs(change)}%`),
            ),
          ),
        "reports, 24 h",
        `7-day: ${num(Math.round(T.reportsAvg))} a day`,
      ),
    );
}
// What all the open ones wait for: one bar, and the same in numbers.
function waits(t) {
  const n = t.totals.next,
    list = WAIT.filter(([kind]) => n[kind] > 0),
    all = Math.max(
      1,
      list.reduce((sum, [kind]) => sum + n[kind], 0),
    );
  return v_flex()
    .id("horde-waits")
    .px(14)
    .pt(8)
    .pb(8)
    .gap(6)
    .border_t(1)
    .border_color(SEP)
    .child(
      h_flex()
        .gap(2)
        .h(8)
        .children(
          list.map(([kind]) =>
            div()
              .h(8)
              .rounded(2)
              .w(Math.max(3, (n[kind] / all) * (INNER - 2 * list.length)))
              .bg(nextTone(kind)),
          ),
        ),
    )
    .child(
      h_flex()
        .flex_wrap()
        .gap(6)
        .children(
          list.map(([kind, words]) =>
            h_flex()
              .id("wait-" + kind)
              .gap(5)
              .pr(5)
              .items_center()
              .child(div().size(7).rounded(2).bg(nextTone(kind)))
              .child(mono(num(n[kind]), C.text, 11.5).font_weight(700))
              .child(small(words, C.mut, 11)),
          ),
        ),
    );
}
function chart(days, low) {
  const lineH = low ? 16 : 22,
    barsH = low ? 38 : 50,
    top = 13,
    gap = 14,
    under = 26;
  const slot = INNER / days.length,
    bw = Math.min(14, slot - 4),
    n = days.length;
  const max = (key) => days.reduce((best, d, i) => (d[key] > days[best][key] ? i : best), 0);
  const iR = max("reports"),
    iO = max("opened"),
    iC = max("closed");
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
  const tag = (i, y, text) =>
    div()
      .absolute()
      .left(Math.max(0, Math.min(INNER - 40, cx(i) - 20)))
      .top(y)
      .w(40)
      .h(12)
      .flex()
      .justify_center()
      .text_size(10)
      .font_family(MONO)
      .text_color(C.mut)
      .child(text);
  const box = div().relative().w(INNER).h(height);
  box.child(div().absolute().left(0).top(base).w(INNER).h(1).bg("#2a3a48"));
  days.forEach((d, i) => {
    const bar = (h, y, color) =>
      div()
        .absolute()
        .left(cx(i) - bw / 2)
        .top(y)
        .w(bw)
        .h(h)
        .bg(color)
        .opacity(i === n - 1 ? 0.45 : 1);
    if (d.opened) {
      const h = Math.max(2, d.opened * k);
      box.child(bar(h, base - h, UP).rounded(2));
    }
    if (d.closed) box.child(bar(Math.max(2, d.closed * k), base + 1, C.green).rounded(2));
  });
  if (n > 2) box.child(full(line(0, n - 2), C.moon));
  if (n > 1) box.child(full(line(n - 2, n - 1), C.moon + "66"));
  box.child(tag(iR, ly(iR) - 13, num(days[iR].reports)));
  if (days[iO].opened) box.child(tag(iO, base - days[iO].opened * k - 13, "+" + num(days[iO].opened)));
  if (days[iC].closed) box.child(tag(iC, base + days[iC].closed * k + 1, "−" + num(days[iC].closed)));
  box.child(div().absolute().left(0).bottom(0).text_size(10).text_color(C.dim).child(dayWords(days[0].day)));
  box.child(div().absolute().right(0).bottom(0).text_size(10).text_color(C.dim).child(`today, so far`));
  const key = (mark, text) =>
    h_flex()
      .gap(5)
      .items_center()
      .child(mark)
      .child(small(text, C.mut, 10.5));
  return v_flex()
    .id("horde-chart")
    .px(14)
    .pt(8)
    .pb(8)
    .gap(2)
    .border_t(1)
    .border_color(SEP)
    .child(
      h_flex()
        .gap(12)
        .items_center()
        .child(small(`${n} DAYS`, C.mut, 10.5).font_weight(600))
        .child(div().flex_1())
        .child(key(div().w(10).h(2).bg(C.moon), "reports"))
        .child(key(div().size(8).rounded(2).bg(UP), "opened"))
        .child(key(div().size(8).rounded(2).bg(C.green), "closed")),
    )
    .child(box);
}
function camps(v, t) {
  const most = Math.max(1, ...t.camps.map((c) => c.open));
  const cell = (w, text, color) =>
    div().w(w).flex_none().flex().justify_end().text_size(11).font_family(MONO).text_color(color).child(text);
  const head = (w, text) => div().w(w).flex_none().flex().justify_end().text_size(10).text_color(C.dim).child(text);
  return v_flex()
    .id("horde-camps")
    .px(8)
    .pt(8)
    .pb(8)
    .border_t(1)
    .border_color(SEP)
    .child(
      h_flex()
        .px(6)
        .pb(2)
        .gap(8)
        .items_center()
        .child(div().flex_1().text_size(10.5).font_weight(600).text_color(C.mut).child("BY AREA"))
        .child(head(34, "open"))
        .child(head(32, "new"))
        .child(head(62, "reports 24h")),
    )
    .children(
      t.camps.map((c) => {
        const first = t.monsters.filter((m) => m.camp === c.id).sort((a, b) => a.rank - b.rank)[0];
        return h_flex()
          .id("camp-" + c.id)
          .h(19)
          .px(6)
          .gap(8)
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .hover((st) => st.bg(C.raise))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            if (first) v.selectMonster(first.id, cx);
          })
          .child(div().w(86).flex_none().truncate().text_size(12.5).text_color(C.body).child(c.name))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(
                div()
                  .h(6)
                  .w(Math.max(2, Math.round((c.open / most) * 92)))
                  .rounded(3)
                  .bg(C.moon + "8c"),
              ),
          )
          .child(cell(34, num(c.open), C.text))
          .child(cell(32, c.opened24 ? "+" + num(c.opened24) : "·", c.opened24 ? UP : C.dim))
          .child(cell(62, num(c.reports24), C.mut));
      }),
    );
}

function listOf(t, tab) {
  if (tab === "new") return [...t.fresh, ...t.slain];
  if (tab === "todo") return t.todo;
  const byId = new Map(t.monsters.map((m) => [m.id, m]));
  return (tab === "movers" ? t.movers : t.biggest).map((id) => byId.get(id)).filter(Boolean);
}
function tabs(v, t, open) {
  return h_flex()
    .id("horde-tabs")
    .px(8)
    .pt(8)
    .pb(6)
    .justify_between()
    .border_t(1)
    .border_color(SEP)
    .children(
      TABS.map(([id, label]) =>
        h_flex()
          .id("tab-" + id)
          .px(6)
          .py(4)
          .gap(4)
          .items_center()
          .rounded(7)
          .cursor_pointer()
          .bg(id === open ? C.raise : "#00000000")
          .border(1)
          .border_color(id === open ? SEL_LINE : "#00000000")
          .hover((st) => st.bg(C.raise))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => v.setHordeTab(id, cx))
          .child(
            div()
              .text_size(11.5)
              .font_weight(id === open ? 650 : 500)
              .text_color(id === open ? C.text : C.mut)
              .child(label),
          )
          .child(mono(String(listOf(t, id).length), id === open ? C.text : C.dim, 10.5)),
      ),
    );
}
const linkOut = (v, id, url) =>
  div()
    .id("out-" + id)
    .flex_none()
    .w(18)
    .h(20)
    .flex()
    .items_center()
    .justify_center()
    .rounded(5)
    .cursor_pointer()
    .text_size(12)
    .text_color(C.mut)
    .hover((st) => st.bg(SEL_LINE).text_color(C.text))
    .tooltip("Open in Linear")
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      v.openUrl(url, cx);
    })
    .child("↗");
const rowBox = (id, on) =>
  h_flex()
    .id(id)
    .px(6)
    .py(6)
    .gap(8)
    .items_center()
    .rounded(10)
    .cursor_pointer()
    .bg(on ? SEL : "#00000000")
    .border(1)
    .border_color(on ? SEL_LINE : "#00000000")
    .hover((st) => st.bg(on ? SEL : C.raise));
const titleLines = (text, size) =>
  div()
    .min_w(0)
    .max_h(size * 2.6)
    .overflow_hidden()
    .text_size(size)
    .line_height(1.3)
    .text_color(C.text)
    .child(Words.clip(text, 62));

function monsterRow(v, m, face) {
  return rowBox("hm-" + m.id, v.monster === m.id)
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.selectMonster(m.id, cx))
    .child(div().flex_none().size(32).child(face(m, 32)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(titleLines(m.title, 12.5))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .overflow_hidden()
            .whitespace_nowrap()
            .child(mono(m.id, C.dim, 10.5).flex_none())
            .child(nextWords(m.next, 11).flex_1()),
        ),
    )
    .child(
      v_flex()
        .flex_none()
        .w(66)
        .gap(3)
        .items_end()
        .child(
          h_flex()
            .gap(5)
            .items_end()
            .child(mono(num(m.reports), C.text, 12.5).font_weight(700))
            .child(trendWords(m, 10.5)),
        )
        .child(spark(m.days, 62, 14, "#8fa1ad")),
    )
    .child(linkOut(v, m.id, m.url));
}
function ticketRow(v, t, x) {
  const gone = x.closed != null,
    at = gone ? x.closed : x.created;
  const beast = t.monsters.find((m) => m.id === (x.partOf || x.id)); // a "(continued)" ticket is the monster it continues
  const camp = t.camps.find((c) => c.id === x.camp)?.name || x.camp;
  const word = gone ? (x.how === "canceled" ? "canceled" : "done") : "opened";
  const tone = gone ? (x.how === "canceled" ? C.mut : C.green) : NEW;
  const ago = Words.ago(nowOf(v) - at);
  return rowBox((gone ? "slain-" : "fresh-") + x.id, !!beast && v.monster === beast.id)
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => (beast ? v.selectMonster(beast.id, cx) : v.openUrl(x.url, cx)))
    .child(
      div()
        .flex_none()
        .w(32)
        .flex()
        .justify_center()
        .text_size(14)
        .text_color(tone)
        .child(gone ? (x.how === "canceled" ? "–" : "✓") : "+"),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(titleLines(x.title, 12.5))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .overflow_hidden()
            .whitespace_nowrap()
            .child(mono(x.id, C.dim, 10.5).flex_none())
            .child(small(camp, C.mut).flex_none())
            .child(small(`${word} ${ago === "now" ? "just now" : ago + " ago"}`, tone).flex_none()),
        ),
    )
    .child(linkOut(v, x.id, x.url));
}
// A ticket somebody has to do something about, on the map or not.
function todoRow(v, t, x) {
  const beast = t.monsters.find((m) => m.id === x.id),
    camp = t.camps.find((c) => c.id === x.camp)?.name || x.camp;
  return rowBox("todo-" + x.id, !!beast && v.monster === beast.id)
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => (beast ? v.selectMonster(beast.id, cx) : v.openUrl(x.url, cx)))
    .child(div().flex_none().w(4).h(50).rounded(2).bg(nextTone(x.next.kind)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(nextWords(x.next, 12).font_weight(650))
        .child(titleLines(x.title, 12.5))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .overflow_hidden()
            .whitespace_nowrap()
            .child(mono(x.id, C.dim, 10.5).flex_none())
            .child(small(camp, C.mut).flex_none())
            .child(small(reportsText(x.reports), C.mut).flex_none()),
        ),
    )
    .child(linkOut(v, x.id, x.url));
}
const quiet = (id, text) =>
  div().id(id).px(14).py(8).min_w(0).text_size(12.5).line_height(1.45).text_color(C.mut).child(text);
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
  if (tab === "todo")
    return out
      .child(quiet("horde-none", "Nothing to merge or decide, and nobody is on a ticket."))
      .child(div().px(14).min_w(0).text_size(11.5).text_color(C.mut).child("From a session:"))
      .child(
        div()
          .px(14)
          .pt(2)
          .min_w(0)
          .text_size(12)
          .font_family(MONO)
          .text_color(C.text)
          .child("atlas tickets take BUG-12"),
      );
  return out.child(quiet("horde-none", tab === "movers" ? "No new reports in 24 h." : "No open tickets."));
}
export function hordePanel(v, t, face) {
  const low = v.size.height < 800;
  const panel = v_flex()
    .id("horde")
    .absolute()
    .right(LAY.m)
    .top(LAY.m)
    .bottom(LAY.miniH + 2 * LAY.m)
    .w(HORDE_W)
    .overflow_hidden()
    .line_height(1.35)
    .bg(C.panel)
    .border(1)
    .border_color(C.trim)
    .rounded(12)
    .shadow_lg()
    .on_mouse_down("left", stop)
    .on_scroll_wheel(stop)
    .child(header(v, t));
  if (!t) return panel.child(quiet("horde-empty", "No ticket numbers yet."));
  const tab = TABS.some(([id]) => id === v.hordeTab) ? v.hordeTab : "biggest";
  return panel.child(
    v_flex()
      .id("horde-list")
      .flex_1()
      .min_h(0)
      .overflow_y_scroll()
      .child(figures(t))
      .child(waits(t))
      .child(chart(t.days, low))
      .child(camps(v, t))
      .child(tabs(v, t, tab))
      .child(rows(v, t, tab, face)),
  );
}

// The overview is a view of its own, like the borders (under.js): the map moves and lights up beside it many
// times a second and it stays as it is. The map says at each of its draws what it should show.
const WANT = { v: null, face: null, key: null, m: null },
  ASKED = new Signal();
let drawn = false;
export const overviewBehind = () => !!WANT.v && !drawn;
export function askHorde(v, face) {
  const key = [v.hordeTab, v.monster, v.size.width, v.size.height].join("|"),
    same = WANT.key === key && WANT.m === v.model;
  Object.assign(WANT, { v, face, key, m: v.model });
  if (!same) {
    drawn = false;
    ASKED.fire();
  }
  return div()
    .absolute()
    .right(0)
    .top(0)
    .bottom(0)
    .w(HORDE_W + 2 * LAY.m)
    .child(v.overview);
}
// A click in it acts with the map's own cx (`later`): with this view's, the map would not hear that it changed.
const ACTS = ["closeHorde", "setHordeTab", "selectMonster", "openUrl"];
export class Overview extends View {
  init(_p, cx) {
    const draw = (cx) => {
      if (overviewBehind()) cx.notify();
    };
    cx.spawn(async (cx) => {
      for (;;) {
        await ASKED.next();
        await cx.sleep(0);
        draw(cx);
      }
    });
    cx.timer.every(1000, draw); // in case a call is lost
  }
  render() {
    const { v, face, m } = WANT,
      el = div().size_full().relative();
    drawn = true;
    if (!m?.wilds) return el;
    const acts = Object.fromEntries(ACTS.map((k) => [k, (...a) => v.later((cx) => v[k](...a.slice(0, -1), cx))]));
    return el.child(hordePanel(Object.assign(Object.create(v), acts), m.wilds.t, face));
  }
}
