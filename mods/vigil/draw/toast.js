// Herdr's notifications while Vigil is shown ("toast": "vigil" in layouts/vigil.json). One about a session is the
// small version of the head you land on when you click: its crew member, its name and region as on the map, and
// what it says. Herdr's are 72 px high and gone after 5 s (8 s when it needs you), whatever a mod draws: so that one
// is taken down and put up again as our own. Every other one looks as Herdr's own (its mods/toast).
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as Words from "../model/words.js";
import { avatar } from "./crew.js";
import { C } from "./ui.js";

// The terminal a click would show (Herdr's "needs you" and "finished": agent.focus), else null.
const SHOWS = new Set(["agent.focus", "pane.focus", "terminal.show"]);
export function toastTarget(action, panes) {
  if (!action || !SHOWS.has(action.name)) return null;
  const args = action.args || {};
  if (typeof args.terminal === "string" && args.terminal) return args.terminal;
  const p = typeof args.pane === "string" && (panes || []).find((x) => x && x.pane === args.pane);
  return p?.terminal || null;
}

// Its last words, once the map has read the turn that ended (`born`: when this came up, in s); until then your own
// last message, never the words of the turn before.
const EARLIER = 15;
function toastWords(e, born) {
  if (e.n?.ask && e.n.waitFrom >= born - EARLIER) return e.n.ask;
  return e.s.lastPrompt ? "you: " + Words.clip(e.s.lastPrompt, 160) : "";
}

const NEWS = [
  [/finished$/, "finished", Words.LIGHT.finished, 9000],
  [/needs you/, "needs you", Words.LIGHT.asks, 14000],
];
const newsOf = (p) => NEWS.find(([re]) => re.test(p.title || ""));
const CARD_H = 112;
// What to put up instead of Herdr's own, or null for one that stays as it is.
export function cardFor(p, e, born) {
  const news = e && !p.card && newsOf(p),
    { overlay, ...said } = p;
  return news
    ? {
        mod: "vigil",
        kind: "toast",
        frame: "none",
        height: CARD_H,
        notification: { ...said, card: born, timeout: news[3] },
      }
    : null;
}
export function sessionCard(p, e) {
  const [, word, tone] = newsOf(p),
    words = toastWords(e, p.card);
  return h_flex()
    .size_full()
    .p(16)
    .gap(14)
    .items_center()
    .bg("#0b1622")
    .border(1)
    .border_color(C.trim)
    .rounded(12)
    .cursor_pointer()
    .hover((s) => s.bg(C.raise))
    .child(
      div()
        .flex_none()
        .size(60)
        .rounded(12)
        .bg("#ffffff0d")
        .overflow_hidden()
        .flex()
        .justify_center()
        .child(avatar(e, 42).ml(5).mt(3)),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
            .gap(12)
            .items_center()
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(14)
                .line_height(1.3)
                .font_weight(650)
                .text_color(C.text)
                .child(e.title || e.nick),
            )
            .child(
              h_flex()
                .flex_none()
                .gap(6)
                .items_center()
                .child(div().size(6).rounded_full().bg(tone))
                .child(div().text_size(11.5).line_height(1.3).text_color(tone).child(word)),
            ),
        )
        .child(
          div()
            .mt(2)
            .truncate()
            .text_size(12)
            .line_height(1.3)
            .text_color(C.mut)
            .child(
              [e.prov.name, e.kind === "claude" ? "" : e.kind, Words.base(e.s.project)].filter(Boolean).join(" · "),
            ),
        )
        .when(!!words, (el) =>
          el.child(
            div()
              .mt(8)
              .max_h(34)
              .overflow_hidden()
              .text_size(12.5)
              .line_height(1.35)
              .text_color(C.body)
              .child(Words.clip(words, 74)),
          ),
        ),
    );
}

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };
export function plainToast(p, t, copied, copy) {
  const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body || "");
  const command = login && `hc machine login ${login[1]}`;
  const text = (s) => (p.fitHeight ? div().child(s) : div().truncate().child(s.split("\n", 1)[0]));
  return h_flex()
    .px(18)
    .gap(12)
    .items_center()
    .bg(t.popover)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .when(!!p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
    .when(!p.fitHeight, (el) => el.size_full())
    .child(
      p.icon
        ? image(p.icon).w(18).h(18).flex_none()
        : div()
            .size(8)
            .rounded(4)
            .flex_none()
            .bg(t[DOT[p.level] || "accent"]),
    )
    .child(
      v_flex()
        .flex_1()
        .overflow_hidden()
        .child(
          text(login ? `${login[1]} needs a login: run` : p.title || "")
            .font_semibold()
            .text_size(13)
            .text_color(t.foreground),
        )
        .when(!login && !!p.body, (el) => el.child(text(p.body).text_size(12).text_color(t.muted)))
        .when(!!login, (el) =>
          el.child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color(t.muted).child(command),
              )
              .child(
                div()
                  .id("toast-login-copy")
                  .flex_none()
                  .px(6)
                  .py(3)
                  .rounded(4)
                  .bg(t.raised)
                  .text_size(12)
                  .text_color(t.foreground)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover))
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    copy(command, cx);
                  })
                  .child(copied ? "Copied" : "Copy"),
              ),
          ),
        ),
    );
}
