# Vigil

A strategy-game map that fills the whole window. Every Herdr space is a region of land in a dark sea; every terminal is a small character standing on a hex of it. An agent that needs the person raises a flag and its hex lights up warm. A list on the left says who is waiting, in order. Going into a character opens its real terminal in the same window; `Esc` comes back to the map.

![Vigil](preview.png)

## What you see

- **Bar**, 30 px, `#070c12`, drags the window: counts on the left (`12 total | 12 active | 0 idle | 0 asleep`), JetBrains Mono, the wordmark VIGIL in the middle.
- **The map**, everything below. Pointy-top hexes, leaning back a little. A region is a disc of hexes, radius 1 to 5 (2 to start), with its own ground (meadow, forest, desert, tundra, marsh, heath, steppe) and border colour; its name stands on a dark plaque above it with its number. The Fallows, a small grey region, holds what is parked. The Landing holds whoever has no region, and shows only then.
- **Rail**, left, 300 px, 12 px from the edges, panel `#0b1622f2` with a thin gold line `#c8a45a59`, radius 12: "Needs you" with the count in amber and a `Space` key cap, one row per waiting session (sign, name, why, how long), then "Working" with their names. Folds to 52 px.
- **Card**, bottom centre, only for the selected character: its portrait, name, region, what it wants, an amber button "Go in and answer" and quick replies.
- **Minimap**, bottom right, 248 × 172 px: the zoom level's name, buttons for the flat view, help, zoom; the whole world with the visible part framed.
- **Inside a session**: the rail stays; the terminal takes the middle on `#2e3440` (theme `vigil`, JetBrains Mono 13) with a 66 px head (portrait, title, where) and a 40 px foot (`esc` back to the map, next that needs you).

Text is `#e6edf2`, quieter `#8fa1ad`. Warm colours are kept for what needs the person.

## How it behaves

| Herdr says | On the map |
|---|---|
| blocked | "asks you": yellow `#ffe08a` hex and tag with a `?`, the character waves a flag, first in the list |
| done | "finished its turn": amber `#ffb84d` hex and tag with a `!`, the character waves a flag |
| working | dark tag with a turning cyan `#57dbe6` gear, the character works; listed under Working |
| idle | a finished turn the person has looked at: a dark tag with a warm edge, out of the list after three hours. Never started: a quiet dark tag. The character stands and looks about |
| no agent | a plain terminal: `>_` as its sign, never calls |

- Going in marks a session as seen: its tag goes dark with a warm edge until it has news. `z` puts it to sleep until then, `p` parks it in the Fallows, `.` marks it seen from outside.
- `Space` / `⇧Space`: next / previous that needs you. `Enter` or a double-click goes in, `Esc` comes back; the terminal keeps running.
- Arrows or `h j k l` go to the neighbour. `⌃1`–`⌃9` a region, `⌘1`–`⌘9` a session in it, `⌃Tab` the last session.
- `⌘T` starts the agent used most, `⌥⌘T` a plain terminal: on the free hex under the pointer, else beside the selected one, in that region's space.
- Drag a character to another hex or region, drag a region by its name. Right-click a character, a region's name or the sea for the rest (rename, size, colour, ground, mute, a new region).
- Quick replies: one letter types a whole line into the agent (`g` go, `w` walk me through it, `s` where are we; `;` lists all). An agent waiting on a question gets none: it has to be answered in its terminal.
- Scroll or drag pans, `⌘`+scroll or a pinch zooms at the pointer, `⌘0` shows the whole world and back. Under 28 px a hex shows only a marker, to 70 px the character, above that names everywhere.
- `t`: the flat view, plain tiles with the sign, the name and the wait.
- `?`: two pages, Keys and Signs. `←` `→` turn them.
- What moves: the sea's light, clouds, ships, gulls, mills, the working gears, a character breathing. In the flat view only the gears move, and the edge of a tile that calls.

## Built from

- `layouts/vigil.json`: a column of `vigil-bar` (30 px) and the row `vigil-body`. In the row `vigil-map` is the map; `vigil-mid` (hidden on the map) holds the head, a stack (`vigil-panes` the active tab's panes, `vigil-term` one terminal, `vigil-read`) and the foot; `vigil-side` (296 px, hidden) is the right panel. Going in narrows `vigil-map` to the rail and shows `vigil-mid`.
- One mod, `mods/vigil`, in the roles `bar`, `map`, `head`, `read`, `foot`, `stats`, and two for overlays (`shellbar`, `limits`). The map role keeps the state; the others draw it.
- `themes/vigil.json`, the terminals' colours; `keys.json`, the `layout:vigil` section.
- Files worth knowing: `main.js` (state, start, what is drawn from back to front), `map/alone.js` (Herdr's data into a snapshot, and the arrangement in `data/vigil/map.json`), `model/model.js` (the snapshot into regions, characters and the queue; pure), `draw/world.js` (the map), `draw/vista.js` (the painted land), `draw/people.js` and `draw/units.js` (a character's look per state), `draw/tactic.js` (the flat view), `draw/help.js`, `map/renderer.js` (the download).
- From Herdr: `spaces`, `panes`, `agents`, `terminals`, `machines`, `knownAgents`, `layout`, `focused`, `keys`, `nextCommand`, `shared`/`setShared`, `openOverlay`; `space.new`, `space.select`, `tab.new`, `tab.select`, `tab.close`, `pane.focus`, `pane.split`, `pane.go`, `pane.close`, `layout.set`, `layout.select`, `layout.resize`, `agent.focus`.
- Programs: `herdr-app do`, `hc send`, `hc keys`, `hc server status`, `open` for links, `/bin/sh` and `curl` for the renderer, and `atlas`, an add-on used only if `~/.local/state/atlas` exists.
- **Art:** the flat sprites are SVGs in `mods/vigil/art`. The painted land and people are PNGs made on the person's computer by `renderer/` (Rust): the map writes `scene.json`, the renderer writes the land in tiles for each zoom level, and each character the first time it appears. It is downloaded only after the person says yes to "Paint the landscape?", and only the file whose SHA-256 is in `renderer.json` is kept.

## Watch out

- A draw has to stay under about 50 ms. The land is a few images, sprites are single images, only what is on screen gets elements, and the first detailed frame is spread over several.
- There is no scale transform: a zoom lays everything out again, so sizes come from one number, a hex's width in px.
- An element's children must be elements or strings: `false` prints "false".
- `vigil-term` points at a terminal by its address (`layout.set`), because `agent.focus` only knows terminals that report a status. The keyboard needs asking for more than once after the layout changes.
- After a crash or a reboot Herdr brings terminals back under the same names, so everyone stands where they stood. `map.json` remembers which run of `herdr-core` it was saved in: in another run, places whose terminal is gone are dropped, because a new terminal may get that name.
- A region holds 19 hexes at first and grows with its terminals, up to 91, unless another region is in the way. Whoever finds no room stands in the Landing.
- The Landing comes and goes; when it comes back its old ground may belong to another region.
- The font for the wordmark is Iowan Old Style; without it Herdr falls back to its own.
- Keys are for a Mac. On Linux `cmd` is Super. On Windows there is no renderer, the map stays flat.
- The right panel, "tickets", islands of other people and pull requests need add-ons that are not published. The code is there and stays hidden.

## Done when

- With no spaces at all there is one region, the Landing, and no error in `herdr-app status`.
- A new space appears as a region within ten seconds, its terminals as characters, and no two regions overlap.
- An agent that turns `blocked` lights its hex, leads the list and is where `Space` flies.
- `Enter` shows its live terminal with the keyboard in it; `Esc` returns to the map with the terminal still running.
- A character dragged to another hex, and a region dragged by its name, are still there after the window restarts.
- "Stay flat" is not asked again; "Paint it" replaces the hexes with painted land without a restart.
- `herdr-app do layout.switch --name main` shows the person's own layout, unchanged.
