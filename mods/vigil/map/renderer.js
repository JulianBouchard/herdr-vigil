// The program that paints the land and the people (renderer/). Where it is not built from source, Vigil offers to
// fetch it: only with the person's yes, over https, and kept only if it is the very file this version was released
// with. renderer.json, next to this file in a release, names it: {version, from, files: {"Darwin arm64": {name, sha256, bytes}}}.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, readTextFile, setShared, shared } from "herdr";
import { C, island, LAY } from "../draw/ui.js";

const DECLINED = "vigil.staysFlat"; // the file the person said no to; a later release asks again
const LOOK = `uname -sm
if [ -x "$1" ]; then (shasum -a 256 "$1" 2>/dev/null || sha256sum "$1") | cut -d" " -f1; cat "$1.sha256" 2>/dev/null; fi`;
const FETCH = `set -e
mkdir -p "$(dirname "$1")"
trap 'rm -f "$1.new"' EXIT
curl -fsSL --proto "=https" --proto-redir "=https" --max-time 180 -o "$1.new" "$2"
got=$( (shasum -a 256 "$1.new" 2>/dev/null || sha256sum "$1.new") | cut -d" " -f1)
if [ "$got" != "$3" ]; then echo "that is not the file this version of Vigil was released with" >&2; exit 1; fi
chmod +x "$1.new"
mv "$1.new" "$1"
printf "%s\\n" "$3" > "$1.sha256"`;
const sh = (script, ...args) => exec("/bin/sh", ["-c", script, "sh", ...args], { timeout: 200000 });

// What could be fetched for this computer, or null: there already, built by the person (it is not the file we once
// fetched), declined, or no file for it.
export async function rendererOffer(path) {
  const text = await readTextFile(`${appHome()}/mods/vigil/renderer.json`);
  if (!text) return null;
  const pins = JSON.parse(text),
    [machine, has, fetched] = (await sh(LOOK, path)).stdout.trim().split("\n"),
    file = pins.files[machine];
  return !file || file.sha256 === has || (has && has !== fetched) || shared(DECLINED) === file.sha256
    ? null
    : { ...file, url: pins.from + file.name };
}
export const declineRenderer = (file) => setShared(DECLINED, file.sha256);
export async function fetchRenderer(path, file) {
  const r = await sh(FETCH, path, file.url, file.sha256);
  if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `the download ended with ${r.code}`);
}

const button = (id, label, main, click) =>
  div()
    .id(id)
    .px(main ? 14 : 8)
    .py(8)
    .rounded(8)
    .cursor_pointer()
    .bg(main ? C.amber : "#00000000")
    .hover((st) => (main ? st.bg("#ffc875") : st.text_color(C.text)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => click(cx))
    .text_size(13)
    .font_weight(main ? 650 : 500)
    .text_color(main ? "#1a1204" : C.mut)
    .child(label);
const WIDE = 440;
export function rendererCard(v, { file, busy, why }) {
  const said = why
    ? `That did not work: ${why}.`
    : busy
      ? "Fetching it, then painting your map. You can go on working."
      : `The map is flat for now. A small program paints its land, sea and people: one download of ${(file.bytes / 1e6).toFixed(1)} MB, checked before it runs, and offline from then on.`;
  return island("renderer")
    .left(Math.max(v.railW() + 2 * LAY.m, (v.size.width - WIDE) / 2))
    .bottom(LAY.m)
    .w(WIDE)
    .p(18)
    .child(
      v_flex()
        .gap(8)
        .child(
          div()
            .text_size(16)
            .font_weight(650)
            .text_color(C.text)
            .child(busy ? "Painting the landscape" : "Paint the landscape?"),
        )
        .child(div().text_size(13).line_height(1.45).text_color(C.body).child(said))
        .when(!busy, (el) =>
          el.child(
            h_flex()
              .pt(6)
              .gap(8)
              .items_center()
              .child(button("renderer-yes", why ? "Try again" : "Paint it", true, (cx) => v.paintIt(cx)))
              .child(button("renderer-no", "Stay flat", false, (cx) => v.stayFlat(cx))),
          ),
        ),
    );
}
