// The sweep: worktrees safe to remove.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, island, kbd, LAY, MONO, SERIF, stop } from "./ui.js";
import * as Words from "../model/words.js";

// The safe ones, each with Clean; Clean all safe at the top. Both destructive: the first press arms
// ("press again"), the second within 4 s runs `atlas worktree clean`, which re-checks each one live and
// never forces. Below, the stale ones, read only, with why they stay.
export const ARM_MS = 4000;
export function sweepPanel(v) {
  const wt = v.snap?.worktrees || { items: [], safe: 0, stale: 0 },
    S = v.sweep,
    now = Date.now() / 1000;
  const safe = wt.items.filter((i) => i.verdict === "safe"),
    stale = wt.items.filter((i) => i.verdict === "stale");
  const armed = (k) => !!S.arm && S.arm.key === k && Date.now() - S.arm.at < ARM_MS;
  const btn = (id, label, k, fn) => {
    const on = armed(k),
      off = !!S.busy;
    return div()
      .id(id)
      .flex_none()
      .px(9)
      .py(3)
      .rounded(7)
      .border(1)
      .border_color(on ? C.moon : "#2c3e4d")
      .bg(on ? "#9db8d42e" : C.raise)
      .text_size(12)
      .font_weight(on ? 600 : 500)
      .text_color(on ? "#ffffff" : C.text)
      .opacity(off ? 0.4 : 1)
      .cursor_pointer()
      .hover((st) => st.bg("#24384a"))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        if (!off) fn(cx);
      })
      .child(on ? "press again" : label);
  };
  const age = (i) => (i.lastCommitAt ? Words.ago(now - i.lastCommitAt) + " old" : "");
  const line = (i, j, act) =>
    h_flex()
      .id(`sw-${act ? "s" : "t"}-${j}`)
      .gap(12)
      .px(8)
      .py(6)
      .rounded(8)
      .items_center()
      .hover((st) => st.bg("#121c25"))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(
            div()
              .truncate()
              .text_ellipsis_middle()
              .text_size(12.5)
              .font_family(MONO)
              .text_color(act ? C.text : C.body)
              .child(i.branch || "(detached)"),
          )
          .child(
            div()
              .truncate()
              .text_size(12)
              .text_color(C.mut)
              .child([i.repo, i.why, age(i)].filter(Boolean).join(" · ")),
          ),
      )
      .when(act, (el) => el.child(btn(`sw-clean-${j}`, "Clean", i.path, (cx) => v.sweepClean([i.path], i.path, cx))));
  const head = (t, n) =>
    h_flex()
      .gap(8)
      .items_center()
      .pt(14)
      .pb(4)
      .px(8)
      .child(div().text_size(11.5).font_weight(600).text_color(C.mut).child(t))
      .child(div().text_size(11.5).font_family(MONO).text_color(C.dim).child(String(n)));
  const result = S.busy ? { text: S.busy, tone: "ok" } : S.result;
  return island("sweep")
    .bg("#0e151c")
    .left(v.railW() + 2 * LAY.m + 20)
    .right(LAY.miniW + 2 * LAY.m + 20)
    .top(60)
    .max_h(Math.max(160, v.size.height - 60 - LAY.m))
    .flex()
    .flex_col()
    .overflow_hidden()
    .child(
      h_flex()
        .px(20)
        .pt(16)
        .pb(10)
        .gap(12)
        .items_center()
        .border_b(1)
        .border_color("#18232d")
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .child(
              div().text_size(16).font_family(SERIF).font_weight(600).text_color(C.text).child("Worktrees to sweep"),
            )
            .child(
              div()
                .text_size(12)
                .text_color(C.mut)
                .child(
                  `${wt.safe} safe to remove, ${wt.stale} stale (kept) · each is re-checked before it goes, nothing is forced` +
                    (wt.fetchedAt && now - wt.fetchedAt >= 60 ? ` · swept ${Words.ago(now - wt.fetchedAt)} ago` : ""),
                ),
            ),
        )
        .when(safe.length > 0, (el) =>
          el.child(btn("sw-all", `Clean all safe (${safe.length})`, "*", (cx) => v.sweepClean(null, "*", cx))),
        )
        .child(
          h_flex()
            .id("sw-close")
            .gap(6)
            .items_center()
            .cursor_pointer()
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => v.closeSweep(cx))
            .child(kbd("esc"))
            .child(div().text_size(12).text_color(C.mut).child("close")),
        ),
    )
    .when(!!result, (el) =>
      el.child(
        div()
          .px(20)
          .py(8)
          .border_b(1)
          .border_color("#18232d")
          .text_size(12.5)
          .font_family(MONO)
          .text_color(result.tone === "bad" ? "#ffb4a8" : C.body)
          .child(result.text),
      ),
    )
    .child(
      v_flex()
        .id("sweep-list")
        .flex_1()
        .min_h(0)
        .overflow_y_scroll()
        .px(12)
        .pb(14)
        .child(head("SAFE TO REMOVE", safe.length))
        .children(safe.map((i, j) => line(i, j, true)))
        .when(!safe.length, (el) =>
          el.child(div().px(8).py(4).text_size(12.5).text_color(C.mut).child("Nothing to sweep.")),
        )
        .when(stale.length > 0, (el) =>
          el.child(head("STALE, KEPT", stale.length)).children(stale.map((i, j) => line(i, j, false))),
        ),
    );
}
