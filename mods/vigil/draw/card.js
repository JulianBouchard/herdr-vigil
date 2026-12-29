// The card of the selected session: who, what it wants, the one thing to do.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { face, KIN } from "./cinders.js";
import { avatar } from "./crew.js";
import { HORDE_W } from "./horde.js";
import { familyRow, roadRows } from "./roads.js";
import { C, kbd, LAY, MONO, stop } from "./ui.js";
import * as Replies from "../model/replies.js";
import * as Words from "../model/words.js";

function buttons(v, e, inside) {
  const P = Replies.primary(e, inside),
    t = Words.tone(e);
  const row = h_flex().gap(4).items_center().flex_wrap();
  if (P) {
    const bg =
      P.enter && t !== "green" && t !== "warm" ? C.raise : t === "green" ? C.green : t === "warm" ? C.amber : C.raise;
    const dark = bg !== C.raise;
    row.child(
      h_flex()
        .id("pri")
        .gap(8)
        .pl(10)
        .pr(16)
        .py(8)
        .mr(8)
        .rounded(10)
        .bg(bg)
        .border(1)
        .border_color(dark ? bg : "#3a5166")
        .items_center()
        .cursor_pointer()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => (P.enter ? v.enter(e, cx) : v.act(e, P.act, cx)))
        .child(kbd(P.k, dark))
        .child(
          div()
            .text_size(15)
            .font_weight(650)
            .text_color(dark ? "#1a1204" : "#ffffff")
            .child(P.label),
        ),
    );
  }
  const alts = [];
  if (!inside && P && !P.enter) alts.push({ k: "⏎", label: "go in", fn: (cx) => v.enter(e, cx) });
  if (e.sendable && e.state !== "working")
    for (const a of Replies.suggested(e)
      .filter((a) => !P || a.id !== P.act)
      .slice(0, P && !P.enter ? 1 : 2))
      alts.push({ k: a.k, label: a.label, fn: (cx) => v.act(e, a.id, cx) });
  if (!inside && (e.state === "needs" || e.state === "merge"))
    alts.push({ k: ".", label: "later", fn: (cx) => v.markSeen(e, cx) });
  alts.push({
    k: ";",
    label: v.more ? "less" : "⋯",
    fn: (cx) => {
      v.more = !v.more;
      v.redraw(cx);
    },
  });
  alts.forEach((a, i) =>
    row.child(
      h_flex()
        .id("alt-" + i)
        .gap(5)
        .px(6)
        .py(5)
        .rounded(8)
        .items_center()
        .cursor_pointer()
        .hover((st) => st.bg(C.raise))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => a.fn(cx))
        .when(v.keysShown, (el) => el.child(kbd(a.k)))
        .child(div().text_size(13).text_color(C.mut).child(a.label)),
    ),
  );
  const out = v_flex().gap(10).child(row);
  if (v.more) {
    const all = h_flex().gap(5).flex_wrap().pt(10).border_t(1).border_color("#18232d");
    const chip = (id, k, label, fn, off) =>
      all.child(
        h_flex()
          .id(id)
          .gap(5)
          .px(7)
          .py(3)
          .rounded(8)
          .border(1)
          .border_color("#263645")
          .items_center()
          .opacity(off ? 0.4 : 1)
          .cursor_pointer()
          .hover((st) => st.bg(C.raise))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            if (!off) fn(cx);
          })
          .child(kbd(k))
          .child(div().text_size(12.5).text_color("#c9d6df").child(label)),
      );
    if (e.kind === "claude")
      for (const a of Replies.replies(v.alone))
        chip("all-" + a.id, a.k, a.label, (cx) => v.act(e, a.id, cx), a.open ? !e.prs.length : !e.sendable);
    if (!inside) {
      chip("all-seen", ".", "seen, later", (cx) => v.markSeen(e, cx), !(e.state === "needs" || e.state === "merge"));
      chip("all-park", "p", e.parked ? "unpark" : "park", (cx) => v.park(e, cx), false);
    }
    out.child(all);
  }
  return out;
}
// The ticket a session fights, on its card: a click goes to the monster.
const foeRow = (v, b) =>
  h_flex()
    .id("foe")
    .mt(6)
    .gap(7)
    .items_center()
    .min_w(0)
    .cursor_pointer()
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => v.selectMonster(b.id, cx))
    .child(face(b, 24))
    .child(div().flex_none().text_size(12).font_family(MONO).font_weight(700).text_color(KIN[b.species]).child(b.id))
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(C.body).child(b.title))
    .child(div().flex_none().text_size(12).text_color(C.mut).child(b.next.text));
export const cardRight = (v) => (v.horde ? HORDE_W : LAY.miniW) + 2 * LAY.m; // clear of the minimap, or of the tickets' panel
export function card(v, m, e) {
  const L = LAY,
    left = L.rail + 2 * L.m,
    right = cardRight(v);
  if (e.remote) return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(theirCard(v, e));
  const lit = e.lit;
  const body = h_flex()
    .id("card")
    .flex_1()
    .max_w(880)
    .gap(20)
    .px(24)
    .pt(18)
    .pb(16)
    .items_start()
    .bg(C.panel)
    .border(1)
    .border_color(lit ? "#ffb84d59" : C.line)
    .rounded(18)
    .shadow_lg()
    .on_mouse_down("left", stop)
    .on_hover((h, cx) => {
      if (v.keysShown !== h) {
        v.keysShown = h;
        v.redraw(cx);
      }
    })
    .child(avatar(e, 60))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(e.nick))
        .child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(Words.whoLine(e, v.homeDir)))
        .when(!!e.fam, (el) => el.child(familyRow(v, m, e)))
        .when(!!m.wilds?.foeOf[e.id], (el) => el.child(foeRow(v, m.wilds.foeOf[e.id])))
        .child(
          div()
            .mt(10)
            .mb(14)
            .text_size(e.state === "working" ? 15 : e.state === "needs" || e.state === "merge" ? 20 : 16)
            .when(e.state === "working", (el) => el.font_family(MONO))
            .line_height(1.3)
            .text_color(
              e.state === "working" ? C.cyan : e.state === "needs" || e.state === "merge" ? "#ffffff" : "#b4c3cd",
            )
            .child(Words.clip(Words.wantsLine(e), 170)),
        )
        .children(roadRows(v, e))
        .child(buttons(v, e, false)),
    );
  return h_flex().absolute().left(left).right(right).bottom(L.m).justify_center().child(body);
}
// Another player's session: what they share (who, repo, how it is, PR; the goal and steps at plan
// level), read-only. Its only action is "Not a conflict" on a collision with one of yours.
function theirCard(v, e) {
  return h_flex()
    .id("card")
    .flex_1()
    .max_w(880)
    .gap(20)
    .px(24)
    .pt(18)
    .pb(16)
    .items_start()
    .bg(C.panel)
    .border(1)
    .border_color(C.trim)
    .rounded(14)
    .shadow_lg()
    .on_mouse_down("left", stop)
    .child(avatar(e, 60))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(div().truncate().text_size(23).font_weight(650).text_color(C.text).child(e.nick))
        .child(div().truncate().mt(3).text_size(13).text_color(C.mut).child(Words.remoteWho(e)))
        .when(!!e.goal, (el) =>
          el.child(div().mt(10).text_size(16).line_height(1.3).text_color("#b4c3cd").child(Words.clip(e.goal, 170))),
        )
        .children(roadRows(v, e)),
    );
}
