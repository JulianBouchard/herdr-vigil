// The herdr module for main.test.mjs. `ctl` steers it: the app home (a temp folder), paths whose read
// fails, the snapshot `atlas snapshot --map` prints, and every exec made. /bin/sh really runs (the
// action file is written for real, inside the temp home); atlas is never called. The shell (⌃`): the
// user's home, every hc call and its reply (`hcReply`), the overlays opened and closed, the commands run,
// spaces() and panes(), and what focused() says. The land's baker (`bake`: args -> its result). A few commands act on them as Herdr would: space.new
// adds a space with one tab and one pane, pane.focus moves focused() there (unless `focusFails`),
// pane.close drops the pane, layout.set replaces what layout() returns (`ctl.layout`). Without
// atlas (`noAtlas`: why it can't start) alone.js runs: its map.json is really written, in the temp home; `herdrDo`
// answers `herdr-app do`, `known` are the agents installed.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { execFile } from "node:child_process";
export const ctl = {
  home: "",
  unreadable: new Set(),
  snapshot: "{}",
  execs: [],
  shared: {},
  userHome: "/nonexistent",
  hcs: [],
  hcReply: () => ({ code: 0, stdout: "", stderr: "" }),
  overlays: [],
  runs: [],
  focused: null,
  spaces: [],
  panes: [],
  focusFails: false,
  layout: null,
  native: false,
};
export const agents = () => ctl.agents || [],
  terminals = () => ctl.terminals || [],
  home = () => ctl.userHome,
  appHome = () => ctl.home;
export const hc = async (args) => {
  ctl.hcs.push(args);
  return ctl.hcReply(args);
};
export const openOverlay = (spec) => {
  ctl.overlays.push(["open", spec]);
  return "ov" + ctl.overlays.length;
};
export const closeOverlay = (id) => {
  ctl.overlays.push(["close", id]);
  return null;
};
export const focused = () => ctl.focused,
  spaces = () => ctl.spaces,
  panes = () => ctl.panes,
  layout = () => ctl.layout;
export function run(name, args) {
  ctl.runs.push([name, args]);
  if (name === "space.new") {
    ctl.spaces.push({
      id: "spS",
      name: args.name,
      named: true,
      folder: args.folder,
      tabs: [{ id: "tbS", active: true }],
    });
    ctl.panes.push({ pane: "pS1", terminal: "t60", tab: "tbS" });
  }
  if (name === "pane.focus" && !ctl.focusFails) {
    const p = ctl.panes.find((x) => x.pane === args.pane);
    if (p) ctl.focused = { space: "?", tab: p.tab, pane: p.pane, terminal: p.terminal };
  }
  // as Herdr does, for a test that asks for it (`ctl.native`): the shown tab, a split's new pane, moving between panes
  if (ctl.native && name === "tab.select") {
    const p = ctl.panes.find((x) => x.tab === args.id);
    ctl.focused = { space: "?", tab: args.id, pane: p.pane, terminal: p.terminal };
  }
  if (ctl.native && name === "pane.split") {
    const from = ctl.panes.find((x) => x.pane === args.pane),
      p = { pane: "n" + ctl.panes.length, terminal: "tn" + ctl.panes.length, tab: from.tab };
    ctl.panes.push(p);
    ctl.focused = { space: "?", ...p };
  }
  if (name === "layout.set") ctl.layout = JSON.parse(JSON.stringify(args.layout));
  if (name === "pane.close") ctl.panes = ctl.panes.filter((x) => x.pane !== args.pane);
}
export const setAgentOrder = () => {},
  props = () => ctl.props || {},
  keys = () => [],
  theme = () => ({});
export const nextCommand = () => new Promise(() => {});
export const shared = (k) => ctl.shared[k],
  setShared = (k, v) => {
    ctl.shared[k] = v;
  };
export const knownAgents = async () => ctl.known,
  machines = () => ctl.machines || [{ name: null, layout: "ready" }];
// what really takes time here (files, shell commands) is counted, so a test knows when all is done
const underWay = (work) => {
  ctl.io = (ctl.io || 0) + 1;
  return work.finally(() => {
    ctl.io--;
  });
};
// written for real for the map without atlas only; refused, as Herdr does, when the file is not as expected
export const writeTextFile = async (path, text, expected) =>
  !path.endsWith("/data/vigil/map.json")
    ? null
    : underWay(
        (async () => {
          if ((await readFile(path, "utf8").catch(() => null)) !== expected) throw new Error("stale");
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, text);
          return null;
        })(),
      );
export async function readTextFile(p) {
  if (ctl.unreadable.has(p)) throw new Error("too large");
  try {
    return await underWay(readFile(p, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
export function exec(cmd, args) {
  ctl.execs.push([cmd, ...args]);
  if (args[1] === '[ -d "$1" ]') return Promise.resolve({ code: ctl.noAtlasFolder ? 1 : 0, stdout: "", stderr: "" });
  if (ctl.noAtlas && cmd.endsWith("atlas")) return Promise.reject(new Error(`cannot start ${cmd}: ${ctl.noAtlas}`));
  if (cmd === "herdr-app")
    return Promise.resolve({ code: 0, stderr: "", ...ctl.herdrDo(args[1], JSON.parse(args[2])) });
  if (args.includes("snapshot")) return Promise.resolve({ code: 0, stdout: ctl.snapshot, stderr: "" });
  if (/exec nice .* "\$(1|3|baker)"/.test(args[1])) return ctl.bake ? ctl.bake(args) : new Promise(() => {}); // the land's baker: still at it, unless a test answers
  if (cmd !== "/bin/sh") return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  return underWay(
    new Promise((ok) => execFile(cmd, args, (err, stdout, stderr) => ok({ code: err ? 1 : 0, stdout, stderr }))),
  );
}
