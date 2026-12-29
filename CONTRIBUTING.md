# Working on Vigil

## Run it

Install it as the [readme](README.md#install) says. After a change, copy the map in again; Herdr reloads it by itself:

```bash
cp -R mods/vigil ~/.config/herdr-app/mods/
```

A link to your clone instead of a copy loads too, but Herdr does not notice your saves then.

## Check it

```bash
node --test "tests/*.test.mjs"      # the map, against a stand-in for Herdr (Node 24)
npx @biomejs/biome@2.6.10 ci .      # its style and the obvious mistakes
herdr-app check mods/vigil          # loads it in the real one

cd renderer
cargo test --release
cargo fmt --check && cargo clippy --release -- -D warnings
```

All but `herdr-app check` run on every pull request.

## Where things are

| Folder | What it holds |
|---|---|
| `mods/vigil/main.js` | The map itself: its state, its start, and what it draws from back to front |
| `mods/vigil/model/` | What is on the map: the snapshot into regions, characters and the queue. Pure, no drawing |
| `mods/vigil/draw/` | One file per thing you see. Takes the model, returns elements |
| `mods/vigil/map/` | What the map does: camera, keys, mouse, going in and out, moving regions, Herdr's data (`alone.js`) |
| `renderer/` | The program that paints the land and the characters (Rust) |
| `tests/` | One file per part; `stubs/` stands in for Herdr, `fixtures/` is made-up data |

Some of it (tickets as monsters, other people's islands, pull requests, the right panel) belongs to add-ons that are not out yet. It stays hidden without them; leave it working.

## Release a new renderer

1. Push a tag `renderer-<number>`. GitHub builds it for each computer and attaches the files to a release.
2. Commit the release's `renderer.json` as `mods/vigil/renderer.json`. From then on the map offers that version and accepts only files with those checksums.
