// The help (?), three short pages: the keys, what the signs on the map mean (drawn by the map's own drawing
// code), and atlas's commands. Without atlas only what works is listed.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as Words from "../model/words.js";
import * as P from "./people.js";
import * as U from "./units.js";
import { face, hasWilds } from "./cinders.js";
import { crew } from "./crew.js";
import { ART, C, island, kbd, LAY, MONO } from "./ui.js";

const PAGES = [
  ["keys", "Keys"],
  ["signs", "Signs"],
  ["commands", "Commands"],
];
export const helpPages = (alone) => PAGES.filter(([id]) => id !== "commands" || !alone).map(([id]) => id);
export const turnPage = (page, by, alone) => {
  const all = helpPages(alone),
    i = all.indexOf(page) + by;
  return all[Math.max(0, Math.min(all.length - 1, i))];
};

const WIDEST = 1080;
function helpBox(v) {
  const left = v.railW() + 2 * LAY.m + 20,
    right = LAY.miniW + 2 * LAY.m + 20,
    spare = Math.max(0, v.size.width - left - right - WIDEST) / 2;
  return { left: left + spare, right: right + spare, top: 60 };
}

const words = (t) => div().flex_1().min_w(0).text_size(12.5).line_height(1.35).text_color(C.body).child(t);
const head = (t) => div().pb(5).text_size(11).font_weight(650).text_color(C.amber).child(t.toUpperCase());
const group = (title, rows) => v_flex().gap(5).child(head(title)).children(rows.filter(Boolean));
const column = (...groups) => v_flex().flex_1().min_w(270).gap(20).children(groups.filter(Boolean));
const columns = (...cols) => h_flex().w_full().gap(28).items_start().flex_wrap().children(cols);

// ------------------------------------------------------------------ keys
// "⌘B + ⌥⌘B": two keys; "~drag": something the mouse does, so no key cap
const caps = (keys) =>
  h_flex()
    .w(112)
    .flex_none()
    .gap(4)
    .items_center()
    .children(
      keys
        .split(" ")
        .map((k) =>
          k[0] === "~"
            ? div().text_size(12).text_color(C.moon).whitespace_nowrap().child(k.slice(1).replaceAll("_", " "))
            : kbd(k).whitespace_nowrap(),
        ),
    );
const key = (keys, what) => h_flex().gap(10).items_start().child(caps(keys)).child(words(what));

const basic = (k, what) =>
  h_flex()
    .flex_1()
    .min_w(220)
    .gap(9)
    .items_center()
    .child(kbd(k).text_size(13).px(8).py(3))
    .child(words(what).text_size(13).text_color(C.text));
const basics = () =>
  h_flex()
    .w_full()
    .px(14)
    .py(12)
    .gap(14)
    .flex_wrap()
    .rounded(10)
    .bg(C.raise)
    .border(1)
    .border_color(C.trim)
    .child(basic("Space", "next one that needs you"))
    .child(basic("Enter", "open it"))
    .child(basic("Esc", "back to the map"))
    .child(basic("⌘T", "start a new one"));

function keys(v) {
  const A = !v.alone,
    { big, small, isle, lead } = v.mods;
  return [
    basics(),
    columns(
      column(
        group("Go to", [
          key("⇧Space", "the one before that needs you"),
          key("← ↑ ↓ →", "the neighbour on that side (also h j k l)"),
          key("⌃Tab", "the session you were in last"),
          key(big + "1–9", "a region"),
          key(small + "1–9", `a session in it (hold ${small}: numbers)`),
          key(isle + "1–9", "stay on one island; again for all"),
        ]),
        group("Start", [
          key("⌘T", A ? "a session" : "a session with the agent you use most"),
          key("⌥⌘T", "a plain terminal"),
          ...v.mods.kinds.map((k) => key(k.keys, `a ${k.kind} session`)),
          words("Beside the one you picked, or on the free hex under the pointer.").text_size(12).text_color(C.mut),
        ]),
      ),
      column(
        group("The one you picked", [
          key(".", "seen: stops calling you"),
          key("z", "sleep until it has news; again wakes it"),
          key("p", "park it for later; again brings it back"),
          key("⇧← ⇧→", "move it, or drag it"),
          key("g w s", "a quick reply, sent at once"),
          key(";", "all quick replies"),
          A && key("x x", "done: it wraps up and closes"),
          key("~right-click", "all it can do"),
        ]),
        group("Map and regions", [
          key("~scroll,_drag", "move around"),
          key("⌘+ ⌘-", "zoom, or pinch"),
          key("⌘0", "the whole world, and back"),
          key("t", "flat view: who needs what"),
          A && key("v", "tickets, as monsters"),
          key("⇧M", "mute a region, or let it call again"),
          key("~drag_a_name", "move that region"),
          key("~right-click_it", "rename, resize, recolour it"),
          key("~right-click_sea", "a new region there"),
        ]),
      ),
      column(
        group("Inside a session", [
          key("Esc", "back to the map; it keeps running"),
          key("⇧Esc", "Esc for the agent: stops it"),
          key("⌘] ⌘[", "next, previous that needs you"),
          key("⌃Tab", "the session before this one, and back"),
          key(small + "1–9", "one from the list on the left"),
          key(lead + " ~then_a_key", "a quick reply"),
          key("⌘B ⌥⌘B", "fold the left list, the right panel"),
        ]),
        group("Split it", [
          key("⌘D ⇧⌘D", "a new terminal on the right, below"),
          key("⌘H J K L", "move between them"),
          key("⇧⌘Enter", "only this one, and back"),
          key("⌘W", "close this one"),
          key("⌃`", "a shell on top, from anywhere"),
        ]),
      )
        .pl(24)
        .border_l(1)
        .border_color(C.line),
    ),
  ]; // the other keyboard: set apart
}

// ------------------------------------------------------------------ signs
const someone = (o) => ({
  id: "help",
  kind: "claude",
  state: "idle",
  reason: "finished",
  outfit: 3,
  tint: 1,
  hood: 1,
  pets: 0,
  ctx: 0,
  props: [],
  wait: 0,
  ...o,
});
const sign = (w, pic, what) =>
  h_flex()
    .gap(12)
    .items_center()
    .child(div().w(w).flex_none().flex().items_center().justify_center().child(pic))
    .child(words(what));

function tag(name, o) {
  const L = U.lookOf(someone(o));
  return h_flex()
    .gap(6)
    .pl(6)
    .pr(8)
    .py(3)
    .items_center()
    .rounded(8)
    .bg(L.plate)
    .border(1)
    .border_color(L.edge)
    .child(U.signOf(L, 15))
    .child(div().text_size(12).font_weight(650).text_color(L.text).whitespace_nowrap().child(name));
}
// Those drawn on this page: they are rendered the first time the help is opened.
const PEOPLE = {
  session: {},
  robot: { kind: "codex" },
  sleeper: { outfit: 6, tint: 2 },
  leader: { outfit: 12, tint: 3, pets: 2 },
  ringer: { outfit: 9, tint: 4, props: [{ prop: "bell", n: 1 }] },
  spy: { outfit: 15, tint: 0, props: [{ prop: "spy", n: 1 }] },
  porter: { outfit: 20, tint: 5, ctx: 95 },
};
export const whoIsWho = (alone) =>
  Object.values(PEOPLE)
    .slice(0, alone ? 3 : undefined)
    .map(someone);
const BODY = 46;
function figure(o, pose = "idle") {
  const e = someone(o),
    x = 46,
    y = BODY * 1.08,
    el = div()
      .relative()
      .w(92)
      .h(BODY * 1.2);
  if (e.props.length && P.hasCrew()) el.children(P.watches(e, x, y, BODY));
  return el.child(crew(e, x, y, BODY, { still: true, pose }));
}
const mast = (...colors) =>
  div()
    .relative()
    .w(92)
    .h(14 * colors.length + 14)
    .child(
      div()
        .absolute()
        .left(34)
        .top(0)
        .w(2)
        .h(14 * colors.length + 14)
        .bg("#f1e6cc"),
    )
    .children(
      colors.map((c, i) =>
        div()
          .absolute()
          .left(36)
          .top(i * 14)
          .w(18)
          .h(11)
          .bg(c)
          .border(1)
          .border_color("#0a1420a0"),
      ),
    );
const patch = () => div().w(64).h(24).rounded(6).bg("#2f6a45");
const picture = (file, w, h = w) =>
  image(ART + file)
    .w(w)
    .h(h);

function signs(v) {
  const A = !v.alone,
    needs = (reason, o) => ({ state: "needs", reason, ...o });
  return [
    columns(
      column(
        group("Name tags: what each one wants", [
          sign(118, tag("Asks", needs("asks")), "it has a question for you"),
          sign(118, tag("Finished", needs("finished")), "it is done with its turn, your move"),
          sign(118, tag("Seen", needs("finished", { hush: true })), "still your move, but you have seen it"),
          A && sign(118, tag("Failing", needs("ci_failing")), "its PR's checks fail"),
          A && sign(118, tag("Review", needs("review")), "its PR has comments to answer"),
          A && sign(118, tag("Merge", { state: "merge" }), "its PR is ready, yours to merge"),
          sign(118, tag("Working", { state: "working" }), "busy, leave it be"),
          sign(118, tag("Idle", {}), "nothing left to do"),
          sign(118, tag("Asleep", { state: "parked" }), "asleep or parked"),
          sign(118, tag("Terminal", { shell: true, kind: "shell" }), "a terminal with no agent in it"),
        ]),
      ),
      column(
        group("Who is who", [
          sign(92, figure(PEOPLE.session), "a session, there until you close it"),
          sign(92, figure(PEOPLE.robot), "an agent other than Claude"),
          sign(92, figure(PEOPLE.sleeper, "sleep"), "asleep"),
          A && sign(92, figure(PEOPLE.leader), "small ones: its agents in the background"),
          A && P.hasCrew() && sign(92, figure(PEOPLE.ringer), "a bell: it watches checks or a deploy"),
          A && P.hasCrew() && sign(92, figure(PEOPLE.spy), "a spyglass: it watches something else"),
          A && sign(92, figure(PEOPLE.porter), "a big pack: its memory is almost full"),
        ]),
      ),
      column(
        group("On the land", [
          sign(
            92,
            patch().border(2).border_color(C.green),
            v.alone ? "a region: one Herdr space" : "a region; it stays where you put it",
          ),
          sign(
            92,
            patch().flex().items_center().justify_center().child(div().w(34).h(14).rounded(4).bg("#0a1c12")),
            "darker ground: sessions that belong together",
          ),
          A &&
            sign(
              92,
              mast(Words.PR_COLOR.green, Words.PR_COLOR.ci_failing, Words.PR_COLOR.unresolved),
              "open PRs: ready, failing, in review",
            ),
          A && sign(92, picture("pennant.svg", 22, 34), "all its PRs are merged: x x closes it"),
          A &&
            hasWilds() &&
            sign(
              92,
              face({ species: "lava", tier: 3, seed: 1, pose: "idle" }, 46),
              "an open ticket; bigger means more reports",
            ),
        ]),
        A &&
          group("In the top bar", [
            sign(
              92,
              div().text_size(12).font_family(MONO).text_color(C.moon).child("account"),
              "click for every account's limits",
            ),
            sign(
              92,
              div().text_size(12).font_family(MONO).text_color(C.moon).child("N to sweep"),
              "worktrees that are safe to remove",
            ),
          ]),
      ),
    ),
  ];
}

// ------------------------------------------------------------------ commands
const command = (line, what) =>
  h_flex()
    .gap(14)
    .items_start()
    .child(
      div()
        .w(330)
        .flex_none()
        .text_size(12)
        .line_height(1.4)
        .font_family(MONO)
        .text_color(C.text)
        .child("atlas " + line),
    )
    .child(words(what));
const commands = () => [
  words("Type these in any terminal. The map follows within 10 seconds.").text_color(C.mut),
  group("Regions", [
    command("regions", "list them with their ids"),
    command("region add <name>", "a new one; --rule project=*repo* fills it by itself"),
    command("region rename <id> <name>", "change its name"),
    command("region island <id> [name]", "move it to an island; without a name, back to the mainland"),
    command("region biome|size|number|color <id> [value]", "its look, its size (1–5), its number key, its colour"),
    command("region mute|unmute <id>", "its sessions stop calling you, or start again"),
    command("region rm <id>", "remove it; its sessions move out"),
  ]),
  group("Sessions", [
    command("place <session> <region>", "move one to a region"),
    command("park|unpark <session>", "put one aside, or bring it back"),
    command("tickets take|drop <id>", "from inside a session: work on that ticket, or leave it"),
  ]),
];

// ------------------------------------------------------------------ the sheet
export function help(v) {
  const pages = helpPages(v.alone),
    at = pages.includes(v.helpPage) ? v.helpPage : "keys",
    b = helpBox(v);
  const stop = (_e, cx) => cx.stop_propagation();
  const tab = ([id, label]) =>
    div()
      .id("help-" + id)
      .px(12)
      .py(6)
      .rounded(8)
      .cursor_pointer()
      .bg(id === at ? C.raise : "#00000000")
      .hover((st) => st.bg(C.raise))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => v.showPage(id, cx))
      .text_size(13.5)
      .font_weight(id === at ? 650 : 500)
      .text_color(id === at ? C.text : C.mut)
      .child(label);
  return island("help")
    .bg("#0e151c")
    .left(b.left)
    .right(b.right)
    .top(b.top)
    .max_h(Math.max(160, v.size.height - b.top - LAY.m))
    .overflow_y_scroll()
    .p(20)
    .child(
      v_flex()
        .w_full()
        .gap(18)
        .child(
          h_flex()
            .w_full()
            .justify_between()
            .items_center()
            .child(
              h_flex()
                .gap(4)
                .children(PAGES.filter(([id]) => pages.includes(id)).map(tab)),
            )
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .text_size(12)
                .text_color(C.mut)
                .child(kbd("←"))
                .child(kbd("→"))
                .child("pages")
                .child(div().w(6))
                .child(kbd("Esc"))
                .child("close"),
            ),
        )
        .children(at === "signs" ? signs(v) : at === "commands" ? commands() : keys(v)),
    );
}
