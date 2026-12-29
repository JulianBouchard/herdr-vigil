// gpui-kit / gpui-base for main.test.mjs: every element method chains, nothing renders.
const TAKES_OBJECTS = new Set([
  "child",
  "children",
  "loop",
  "transition",
  "frames",
  "add_polygon",
  "anchor",
  "track_scroll",
  "track_focus",
  "content",
  "trigger",
]);
// `el.tree` is what was chained on it ({kids, calls: method -> args}), for tests that look at what was drawn.
function el() {
  const tree = { kids: [], calls: {} };
  const p = new Proxy(() => {}, {
    get(_t, k) {
      if (k === "then") return undefined;
      if (k === "tree") return tree;
      return (...args) => {
        if (k === "spin")
          throw new Error("Herdr paints a spinning svg over everything, the panels too: use turning() (moving.js)");
        // as the app does: only these take an object (colours, sizes and names are plain values)
        for (const a of args)
          if (a !== null && typeof a === "object" && !TAKES_OBJECTS.has(k))
            throw new TypeError(
              `.${String(k)}(): unsupported argument type; expected null, boolean, number, string or function`,
            );
        if (k === "child") tree.kids.push(args[0]);
        else if (k === "children") tree.kids.push(...(args[0] || []));
        else if (k !== "when") tree.calls[k] = args;
        return k === "when" ? (args[0] ? args[1](p) : p) : k === "build" ? {} : p;
      };
    },
  });
  return p;
}
export const div = el,
  image = el,
  svg = el,
  h_flex = el,
  v_flex = el,
  Input = el;
export const PathBuilder = { fill: el, stroke: el };
export class View {}
export const ScrollHandle = { new: () => ({}) },
  InputState = { new: () => ({ on() {}, value: () => "" }) };
globalThis.window = { paint_path: el };
