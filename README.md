# Vigil

Your coding agents as people on a map. Each [Herdr](https://herdr.dev) space is a region, each terminal a character living in it. Whoever needs you raises a flag; the rest get on with it.

![Vigil: four regions, two agents asking, four finished, six working](preview.png)

- `Space` flies to the next one that needs you, `Enter` goes into its terminal, `Esc` comes back out.
- Yellow asks you something, amber has finished its turn, a turning gear is working, a dim one is idle or asleep.
- Regions and characters stay where you put them. Drag either; right-click for everything else.
- `t` switches to a flat view: only who needs what.
- `?` shows every key and sign.

## Install

You need the [Herdr desktop app](https://herdr.dev/download/). Then tell the agent you use in Herdr:

> Add the layout herdr.dev/layouts/JulianBouchard/herdr-vigil

Or by hand:

```bash
git clone https://github.com/JulianBouchard/herdr-vigil && cd herdr-vigil
cp -R layouts mods themes ~/.config/herdr-app/
```

Copy the `layout:vigil` section of [`keys.json`](keys.json) into `~/.config/herdr-app/keys.json`, then run `herdr-app do layout.switch --name vigil`. Your own layout stays as it is: `herdr-app do layout.switch --name main` goes back to it (or its name, if you made your own), and the layout key (`ctrl-shift-l`, `⇧⌘L` on a Mac) steps through all of them.

To remove it, switch back and delete `layouts/vigil.*`, `mods/vigil`, `themes/vigil.json`, `data/vigil` and the `layout:vigil` keys.

## Paint the landscape?

At first the map is flat hexes. The mountains, the sea and the characters are painted on your computer by a small program (`renderer/`, Rust, under 2 MB). Vigil asks before it fetches it from this repository's releases and keeps it only if its checksum is the one in `mods/vigil/renderer.json`. Say no and the map works the same, flat.

To build it yourself instead:

```bash
cd renderer && cargo build --release
mkdir -p ~/.config/herdr-app/data/vigil/bin && cp target/release/vigil-bake ~/.config/herdr-app/data/vigil/bin/
```

There are builds for Macs with Apple Silicon and for Linux (x86-64 and arm64). On Windows the map stays flat.

## What it does on your computer

- Reads Herdr's own data: spaces, tabs, terminals, each agent's status. It does not read your conversations.
- Types into a terminal only when you send a quick reply. Starts, focuses and closes terminals when you ask.
- Runs `herdr-app`, `hc`, `open` (links) and the renderer. Looks for a program called `atlas`, an add-on that isn't published yet, and works without it.
- Goes online once: to fetch the renderer, after you say yes. No telemetry.
- Writes to `data/vigil/` in Herdr's folder: your arrangement (`map.json`) and the painted pictures.

## Keys

The keys are written for a Mac. On Linux `⌘` is the Super key, which your desktop may already use; change them in the `layout:vigil` section. `⌃1`–`⌃9` pick a region and `⌘1`–`⌘9` a session in it: if you bound Herdr's `space.select` and `tab.select` differently, use the same modifiers for `vigil.big…` and `vigil.small…`.

A key of your own for one kind of agent: `"cmd-shift-t": "vigil.new_codex"`, with the name Herdr knows it by.

## Working on it

```bash
node --test "tests/*.test.mjs"          # the map, against a stand-in for Herdr (Node 24)
herdr-app check mods/vigil              # loads it in the real one
cd renderer && cargo test --release
```

A new renderer: push a tag `renderer-<version>`, then commit the release's `renderer.json` as `mods/vigil/renderer.json`.

Parts of the code (tickets as monsters, teammates' islands, pull requests) belong to add-ons that are not out yet. They stay hidden without them.

MIT licence. The renderer is built with a few open-source libraries: [their licences](renderer/THIRD-PARTY.md).
