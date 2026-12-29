//! vigil-bake <scene.json> <folder>: renders the map's land and writes its chunks and `land.json`.
//!
//! A chunk's name carries a hash of the hexes that shape it, so moving one region renders only what
//! changed. `land.json` lists the chunks of every zoom level and is written last.
//!
//! vigil-bake crew <folder> [<outfit>-<cloth> ...]: renders these people if they are not there yet, and writes `crew.json`.
//! vigil-bake wilds <folder>: the monsters' island likewise, and `wilds.json` (`wilds.rs`).
mod beasts;
mod crew;
mod extras;
mod figure;
mod grid;
mod land;
mod look;
mod noise;
mod outfits;
mod par;
mod png;
mod render;
mod scene;
mod sky;
mod stamps;
mod wild;
mod wilds;

use anyhow::{Context, Result, bail};
use land::Land;
use render::Image;
use scene::{Cell, Scene, Town, centre};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::{env, fs, path::Path, time::Instant};

const LOOK_VERSION: u32 = 8; // raise it when the same scene should look different
const SIZE: f32 = 6.0; // a chunk of the closest level, in units of the drawn map
const LEVELS: u32 = 4;
const FOAM_PX: usize = 720; // of a surf picture, two chunks wide (four for the far zoom)

#[derive(Serialize)]
struct Chunk {
    level: u32,
    x: f32,
    y: f32,
    size: f32,
    file: String,
}
/// Surf over a square of the map: two pictures that take turns. Level 1 is half as fine, for the far zoom.
#[derive(Serialize)]
struct Foam {
    level: u32,
    x: f32,
    y: f32,
    size: f32,
    files: [Option<String>; 2],
}
/// A settlement's sprite, large to small; the hex's middle lies `left`, `up` from its corner, of `span`.
#[derive(Serialize)]
struct Built {
    level: u8,
    accent: u32,
    kind: u8,
    files: Vec<String>,
    glow: Vec<String>,
}
#[derive(Serialize)]
struct Manifest {
    ppu: f32,
    levels: u32,
    tilt: f32,
    chunks: Vec<Chunk>,
    foam: Vec<Foam>,
    towns: Vec<Built>,
    span: f32,
    left: f32,
    up: f32,
    sea: String,
    glints: [String; 2],
    clouds: Vec<[String; 2]>,
    /// Where the farms' mills carry their sails.
    mills: Vec<[f32; 2]>,
    wild: wild::Wild,
}

struct Tile {
    name: String,
    image: Option<Image>,
}

fn main() -> Result<()> {
    let args: Vec<String> = env::args().collect();
    if let [_, word, out, who @ ..] = args.as_slice()
        && word == "crew"
    {
        return people(Path::new(out), who);
    }
    if let [_, word, out] = args.as_slice()
        && word == "sheet"
    {
        return sheet(Path::new(out));
    }
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        [_, "wilds", out, rest @ ..] => {
            par::set_threads(rest.first().map_or(Ok(5), |s| s.parse()).context("threads")?);
            return wilds::wilds(Path::new(out));
        }
        [_, "wilds-sheet", out, rest @ ..] => {
            return wilds::sheet(
                Path::new(out),
                rest.first().unwrap_or(&""),
                rest.get(1).map_or(Ok(240), |s| s.parse()).context("px")?,
            );
        }
        _ => {}
    }
    let [_, scene, out, rest @ ..] = args.as_slice() else {
        bail!(
            "usage: vigil-bake <scene.json> <folder> [ppu] [threads], or vigil-bake crew <folder> [<outfit>-<cloth> ...]"
        )
    };
    let ppu: f32 = rest.first().map_or(Ok(160.0), |s| s.parse()).context("ppu")?;
    par::set_threads(rest.get(1).map_or(Ok(5), |s| s.parse()).context("threads")?);
    let text = fs::read_to_string(scene).with_context(|| format!("reading {scene}"))?;
    let scene: Scene = serde_json::from_str(&text).context("the scene")?;
    if !(0.5..1.0).contains(&scene.tilt) {
        bail!("tilt {} is not between 0.5 and 1", scene.tilt);
    }
    let out = Path::new(out);
    fs::create_dir_all(out).with_context(|| format!("making {}", out.display()))?;
    let began = Instant::now();
    let manifest = bake(scene, out, ppu)?;
    let text = serde_json::to_string(&manifest)?;
    // the pictures of the manifest before this one stay: the map may still be drawing them
    let before = fs::read_to_string(out.join("land.json")).unwrap_or_default();
    let tmp = out.join("land.json.tmp");
    fs::write(&tmp, &text).context("writing land.json")?;
    fs::rename(&tmp, out.join("land.json")).context("placing land.json")?;
    for file in fs::read_dir(out).with_context(|| format!("reading {}", out.display()))? {
        let file = file?;
        let name = file.file_name().to_string_lossy().into_owned();
        if is_our_picture(&name) && !text.contains(&name) && !before.contains(&name) {
            fs::remove_file(file.path()).with_context(|| format!("removing {name}"))?;
        }
    }
    println!("{} chunks in {:.1}s", manifest.chunks.len(), began.elapsed().as_secs_f32());
    Ok(())
}

/// `<what>_v<number>`: a folder of ours. Whatever else is there belongs to the person.
fn is_version_of(what: &str, name: &str) -> bool {
    let number = name.strip_prefix(what).and_then(|rest| rest.strip_prefix("_v"));
    number.is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// A picture of the land by its name: `l0_3_-2_<hash>.png`, `t1_…_v3_….png`, `cloud0s_v8.png`, `sea_v3.png`.
fn is_our_picture(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".png") else { return false };
    let parts: Vec<&str> = stem.split('_').collect();
    let numbered =
        |kind: &str| parts[0].strip_prefix(kind).is_some_and(|n| n.starts_with(|c: char| c.is_ascii_digit()));
    let hashed = parts.len() == 4 && parts[3].len() == 16 && parts[3].bytes().all(|b| b.is_ascii_hexdigit());
    let versioned = parts.iter().skip(1).any(|p| is_version_of("", &format!("_{p}")));
    hashed && (numbered("l") || numbered("f"))
        || versioned && (parts[0] == "sea" || ["t", "cloud", "glint"].into_iter().any(numbered))
}

const CREW_VERSION: u32 = 6; // raise it when the people should look different
const CREW_PX: [usize; 3] = [320, 160, 80];
/// How the map finds a person's picture: `<dir><outfit>-<cloth>-<pose>-<size>.png`; the feet stand `foot` down it.
#[derive(Serialize)]
struct Crew {
    version: u32,
    dir: String,
    outfits: usize,
    cloths: usize,
    sizes: [usize; 3],
    span: f32,
    foot: f32,
    who: BTreeSet<String>,
}
/// What `crew.json` said before. One without `who` is from when everybody was rendered at once.
#[derive(Deserialize)]
struct Before {
    version: u32,
    who: Option<BTreeSet<String>>,
}

fn person_of(name: &str) -> Result<crew::Settler> {
    let (outfit, cloth) = name.split_once('-').with_context(|| format!("{name}: not <outfit>-<cloth>"))?;
    let (outfit, cloth): (usize, usize) = (
        outfit.parse().with_context(|| format!("{name}: the outfit"))?,
        cloth.parse().with_context(|| format!("{name}: the cloth"))?,
    );
    let look = outfits::OUTFITS
        .get(outfit)
        .filter(|_| cloth < crew::CLOTHS.len())
        .with_context(|| format!("{name}: there is no such person"))?;
    Ok(crew::Settler::new(*look, cloth))
}

/// `vigil-bake sheet <picture>`: every outfit in every pose, to look at while modelling.
fn sheet(out: &Path) -> Result<()> {
    const PX: usize = 240;
    let mut all: Vec<Likeness> = Vec::new();
    for (row, &outfit) in outfits::OUTFITS.iter().enumerate() {
        all.extend(crew::poses().map(|(_, pose)| Likeness::Person(crew::Settler::new(outfit, row % 6), pose)));
    }
    all.extend(extras::every().into_iter().map(|(_, e)| Likeness::Extra(e)));
    let wide = crew::POSES;
    let (w, h) = (PX * wide, PX * all.len().div_ceil(wide));
    let mut film = vec![0u8; w * h * 4];
    for (n, what) in all.iter().enumerate() {
        let i = what.draw(PX);
        for y in 0..PX {
            let at = ((n / wide * PX + y) * w + n % wide * PX) * 4;
            film[at..at + PX * 4].copy_from_slice(&i.rgba[y * PX * 4..(y + 1) * PX * 4]);
        }
    }
    png::save(out, &film, w, h)
}

enum Likeness {
    Person(crew::Settler, crew::Pose),
    Extra(extras::Extra),
}
impl Likeness {
    fn draw(&self, px: usize) -> Image {
        match self {
            Likeness::Person(who, pose) => crew::person(who, *pose, px),
            Likeness::Extra(e) => extras::extra(*e, px),
        }
    }
}

/// The people asked for, each once, and what they carry: they do not depend on the map. `crew.json` is written last.
fn people(out: &Path, asked: &[String]) -> Result<()> {
    let dir = format!("crew_v{CREW_VERSION}/");
    let list = out.join("crew.json");
    let before = fs::read_to_string(&list)
        .ok()
        .and_then(|t| serde_json::from_str::<Before>(&t).ok())
        .filter(|b| b.version == CREW_VERSION);
    let had = match &before {
        Some(Before { who: None, .. }) => return Ok(()), // everybody is there
        Some(Before { who: Some(who), .. }) => who.clone(),
        None => BTreeSet::new(),
    };
    let new: BTreeSet<String> = asked.iter().filter(|name| !had.contains(*name)).cloned().collect();
    if before.is_some() && new.is_empty() {
        return Ok(());
    }
    let man = Crew {
        who: had.union(&new).cloned().collect(),
        version: CREW_VERSION,
        dir: dir.clone(),
        outfits: outfits::OUTFITS.len(),
        cloths: crew::CLOTHS.len(),
        sizes: CREW_PX,
        span: crew::SPAN,
        foot: crew::FOOT,
    };
    let text = serde_json::to_string(&man)?;
    let into = out.join(&dir);
    fs::create_dir_all(&into).with_context(|| format!("making {}", into.display()))?;
    let began = Instant::now();
    let mut names: Vec<(String, Likeness)> = Vec::new();
    if before.is_none() {
        names.extend(extras::every().into_iter().map(|(name, e)| (name, Likeness::Extra(e))));
    }
    for name in &new {
        let who = person_of(name)?;
        names.extend(
            crew::poses().map(|(pose_name, pose)| (format!("{name}-{pose_name}"), Likeness::Person(who, pose))),
        );
    }
    par::each(&names, |(name, what)| {
        if into.join(format!("{name}-{}.png", CREW_PX.len() - 1)).exists() {
            return Ok(()); // from a run that was cut short
        }
        let mut i = what.draw(CREW_PX[0]);
        for n in 0..CREW_PX.len() {
            png::save(&into.join(format!("{name}-{n}.png")), &i.rgba, i.w, i.h)?;
            i = render::half_of(&i);
        }
        Ok(())
    })?;
    let tmp = out.join("crew.json.tmp");
    fs::write(&tmp, text).context("writing crew.json")?;
    fs::rename(&tmp, &list).context("placing crew.json")?;
    for old in fs::read_dir(out).with_context(|| format!("reading {}", out.display()))? {
        let old = old?;
        let name = old.file_name().to_string_lossy().into_owned();
        if is_version_of("crew", &name) && !dir.starts_with(&name) {
            fs::remove_dir_all(old.path()).with_context(|| format!("removing {name}"))?;
        }
    }
    println!("{} people in {:.1}s", new.len(), began.elapsed().as_secs_f32());
    Ok(())
}

fn parents<'a>(tiles: impl Iterator<Item = &'a (i32, i32)>) -> BTreeSet<(i32, i32)> {
    tiles.map(|k| (k.0.div_euclid(2), k.1.div_euclid(2))).collect()
}
fn kids(cx: i32, cy: i32) -> [(i32, i32); 4] {
    [(0, 0), (1, 0), (0, 1), (1, 1)].map(|(a, b)| (cx * 2 + a, cy * 2 + b))
}

/// The surf along the shores: a picture spans four chunks, and one for the far zoom four of those, so a map
/// full of coast is few pictures.
fn surf(land: &Land, tilt: f32, chunks: &BTreeMap<(i32, i32), Tile>, out: &Path) -> Result<Vec<Foam>> {
    let mut near: BTreeMap<(i32, i32), [Option<String>; 2]> = BTreeMap::new();
    let mut all = Vec::new();
    for (cx, cy) in parents(chunks.keys()) {
        let mut h = DefaultHasher::new();
        kids(cx, cy).map(|k| chunks.get(&k).map(|t| &t.name)).hash(&mut h);
        let (size, sig) = (SIZE * 2.0, h.finish());
        let (x, y) = (cx as f32 * size, cy as f32 * size);
        let mut files = [None, None];
        for (phase, file) in files.iter_mut().enumerate() {
            let name = format!("f0{phase}_{cx}_{cy}_{sig:016x}.png");
            if !out.join(&name).exists() {
                let Some(i) = sky::foam(land, tilt, x, y, size, FOAM_PX, phase) else { continue };
                png::save(&out.join(&name), &i.rgba, i.w, i.h)?;
            }
            *file = Some(name);
        }
        if files.iter().any(Option::is_some) {
            near.insert((cx, cy), files.clone());
            all.push(Foam { level: 0, x, y, size, files });
        }
    }
    for (cx, cy) in parents(near.keys()) {
        let size = SIZE * 4.0;
        let mut files = [None, None];
        for (phase, file) in files.iter_mut().enumerate() {
            let parts = kids(cx, cy).map(|k| near.get(&k).and_then(|f| f[phase].as_ref()));
            if parts.iter().all(Option::is_none) {
                continue;
            }
            let mut h = DefaultHasher::new();
            parts.hash(&mut h);
            let name = format!("f1{phase}_{cx}_{cy}_{:016x}.png", h.finish());
            if !out.join(&name).exists() {
                let mut images = [None, None, None, None];
                for (image, part) in images.iter_mut().zip(parts) {
                    *image = part.map(|p| png::load(&out.join(p), FOAM_PX)).transpose()?;
                }
                let i = render::half(images.each_ref().map(Option::as_ref), FOAM_PX);
                png::save(&out.join(&name), &i.rgba, i.w, i.h)?;
            }
            *file = Some(name);
        }
        all.push(Foam { level: 1, x: cx as f32 * size, y: cy as f32 * size, size, files });
    }
    Ok(all)
}

/// What shapes a chunk: every hex near enough to reach into it.
fn signature(cells: &[Cell], tilt: f32, ppu: f32, x: f32, y: f32) -> Option<u64> {
    let mut near: Vec<&Cell> = cells
        .iter()
        .filter(|c| {
            let (cx, cy) = centre(c.q, c.r);
            let cy = cy * tilt;
            cx > x - 4.0 && cx < x + SIZE + 3.0 && cy > y - 3.0 && cy < y + SIZE + 4.0
        })
        .collect();
    if near.is_empty() {
        return None;
    }
    near.sort_by_key(|c| (c.r, c.q));
    let mut h = DefaultHasher::new();
    (LOOK_VERSION, tilt.to_bits(), ppu.to_bits(), near).hash(&mut h);
    Some(h.finish())
}

/// Writes a picture unless a file of that name is already there, and gives back the name.
fn keep(out: &Path, name: String, make: impl FnOnce() -> Image) -> Result<String> {
    let path = out.join(&name);
    if !path.exists() {
        let i = make();
        png::save(&path, &i.rgba, i.w, i.h)?;
    }
    Ok(name)
}

fn towns(list: &[Town], out: &Path, tilt: f32, ppu: f32) -> Result<Vec<Built>> {
    const SIZES: usize = 3;
    list.iter()
        .map(|&t| {
            let tag = format!(
                "t{}_{:06x}_{}_v{LOOK_VERSION}_{:x}",
                t.level,
                t.accent,
                t.kind,
                (tilt.to_bits() ^ ppu.to_bits()) as u16
            );
            let name = |glow: &str, i: usize| format!("{tag}{glow}_{i}.png");
            let (files, glow): (Vec<_>, Vec<_>) = (0..SIZES).map(|i| (name("", i), name("g", i))).unzip();
            if !files.iter().chain(&glow).all(|f| out.join(f).exists()) {
                let (mut day, mut lit) = render::town(t, tilt, ppu);
                for (f, g) in files.iter().zip(&glow) {
                    png::save(&out.join(f), &day.rgba, day.w, day.h)?;
                    png::save(&out.join(g), &lit.rgba, lit.w, lit.h)?;
                    (day, lit) = (render::half_of(&day), render::half_of(&lit));
                }
            }
            Ok(Built { level: t.level, accent: t.accent, kind: t.kind, files, glow })
        })
        .collect()
}

fn bake(scene: Scene, out: &Path, ppu: f32) -> Result<Manifest> {
    let tilt = scene.tilt;
    let v = LOOK_VERSION;
    let clouds = (0..4u32)
        .map(|i| {
            let (name, dark) = (format!("cloud{i}_v{v}.png"), format!("cloud{i}s_v{v}.png"));
            if !out.join(&dark).exists() || !out.join(&name).exists() {
                let c = sky::cloud(960, 560, i + 1);
                png::save(&out.join(&name), &c.rgba, c.w, c.h)?;
                let s = sky::shadow_of(&c, 4);
                png::save(&out.join(&dark), &s.rgba, s.w, s.h)?;
            }
            Ok([name, dark])
        })
        .collect::<Result<Vec<_>>>()?;
    let mut m = Manifest {
        ppu,
        levels: LEVELS,
        tilt,
        chunks: Vec::new(),
        foam: Vec::new(),
        towns: towns(&scene.towns, out, tilt, ppu)?,
        span: render::SPAN,
        left: render::LEFT,
        up: render::UP,
        sea: keep(out, format!("sea_v{v}.png"), || sky::sea(1024))?,
        glints: [
            keep(out, format!("glint0_v{v}.png"), || sky::glint(1024, 240))?,
            keep(out, format!("glint1_v{v}.png"), || sky::glint(1024, 260))?,
        ],
        clouds,
        mills: Vec::new(),
        wild: wild::Wild::default(),
    };
    let cells = scene.cells;
    if cells.is_empty() {
        return Ok(m);
    }
    let land = Land::new(cells.clone());
    m.mills = stamps::mills(&land, tilt);
    m.wild = wild::wild(&cells, tilt);
    let spots: Vec<(f32, f32)> = cells.iter().map(|c| centre(c.q, c.r)).map(|(x, y)| (x, y * tilt)).collect();
    let span = |f: fn(&(f32, f32)) -> f32| {
        let lo = spots.iter().map(f).fold(f32::MAX, f32::min);
        let hi = spots.iter().map(f).fold(f32::MIN, f32::max);
        (((lo - 3.0) / SIZE).floor() as i32, ((hi + 3.0) / SIZE).floor() as i32)
    };
    let ((ax, bx), (ay, by)) = (span(|p| p.0), span(|p| p.1));
    let px = (SIZE * ppu).round() as usize;
    let mut level: BTreeMap<(i32, i32), Tile> = BTreeMap::new();
    for cy in ay..=by {
        for cx in ax..=bx {
            let (x, y) = (cx as f32 * SIZE, cy as f32 * SIZE);
            let Some(sig) = signature(&cells, tilt, ppu, x, y) else { continue };
            let name = format!("l0_{cx}_{cy}_{sig:016x}.png");
            // rendered before: its picture is only read again if a level above needs it
            if out.join(&name).exists() {
                level.insert((cx, cy), Tile { name, image: None });
            } else if let Some(image) = render::chunk(&land, tilt, x, y, SIZE, ppu) {
                png::save(&out.join(&name), &image.rgba, image.w, image.h)?;
                level.insert((cx, cy), Tile { name, image: Some(image) });
            }
        }
    }
    m.foam = surf(&land, tilt, &level, out)?;
    for l in 0..LEVELS {
        let size = SIZE * (1 << l) as f32;
        m.chunks.extend(level.iter().map(|(&(cx, cy), t)| Chunk {
            level: l,
            x: cx as f32 * size,
            y: cy as f32 * size,
            size,
            file: t.name.clone(),
        }));
        if l + 1 == LEVELS {
            break;
        }
        let mut next: BTreeMap<(i32, i32), Tile> = BTreeMap::new();
        for (cx, cy) in parents(level.keys()) {
            let kids = kids(cx, cy);
            let mut h = DefaultHasher::new();
            kids.map(|k| level.get(&k).map(|t| &t.name)).hash(&mut h);
            let name = format!("l{}_{cx}_{cy}_{:016x}.png", l + 1, h.finish());
            if out.join(&name).exists() {
                next.insert((cx, cy), Tile { name, image: None });
                continue;
            }
            for k in kids {
                if let Some(t) = level.get_mut(&k).filter(|t| t.image.is_none()) {
                    t.image = Some(png::load(&out.join(&t.name), px)?);
                }
            }
            let image = render::half(kids.map(|k| level.get(&k).and_then(|t| t.image.as_ref())), px);
            png::save(&out.join(&name), &image.rgba, px, px)?;
            next.insert((cx, cy), Tile { name, image: Some(image) });
        }
        level = next;
    }
    Ok(m)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_own_pictures_and_folders_are_cleared_away() {
        for ours in [
            "l0_3_-2_00ff00ff00ff00ff.png",
            "f01_0_1_0123456789abcdef.png",
            "t4_a1be2_0_v3_cccd_0.png",
            "cloud0s_v8.png",
            "glint1_v3.png",
            "sea_v3.png",
        ] {
            assert!(is_our_picture(ours), "{ours}");
        }
        for theirs in
            ["holiday.png", "trip_v2.png", "logo_v3.png", "l0.png", "sea.png", "cloud_v2.png", "t1.png", "land.json"]
        {
            assert!(!is_our_picture(theirs), "{theirs}");
        }
        assert!(is_version_of("crew", "crew_v5"));
        assert!(!is_version_of("crew", "crew_vacation") && !is_version_of("crew", "crew_v"));
    }
}
