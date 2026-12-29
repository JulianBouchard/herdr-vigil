//! `vigil-bake wilds <folder>`: the monsters' island, rendered once for every map like the crew. `wilds.json` is
//! written last. `vigil-bake wilds-sheet <picture> [part of a name] [px]` lays them side by side, to look at.
use crate::beasts::{self, Thing};
use crate::render::{Image, half_of};
use crate::{par, png};
use anyhow::{Context, Result};
use serde::Serialize;
use std::{fs, path::Path, time::Instant};

const VERSION: u32 = 6; // raise it when the monsters should look different
const PX: [usize; 4] = [400, 200, 100, 50];
const PEAK_PX: [usize; 4] = [1400, 700, 350, 175];
const FILM_PX: [usize; 3] = [400, 200, 100];
/// The part of its square every drawing in a film is, in pixels of the smallest size: left, top, wide, high. It holds all
/// of them with their shadows and two clear pixels around, so on the right it runs past the square.
const CROP: [usize; 4] = [6, 7, 96, 88];
/// How the map finds a picture: `<dir><name>-<size index>.png`; feet stand `foot` down it, the crater's rim is `rim` down.
#[derive(Serialize)]
struct Wilds {
    version: u32,
    dir: String,
    sizes: [usize; 4],
    span: f32,
    foot: f32,
    film: Film,
    volcano: Peak,
}
/// A film is `n` drawings on top of each other, the first at the bottom. Each is this share of its square, which is
/// `sizes` wide before the crop.
#[derive(Serialize)]
struct Film {
    n: usize,
    left: f32,
    top: f32,
    w: f32,
    h: f32,
    sizes: [usize; 3],
}
#[derive(Serialize)]
struct Peak {
    span: f32,
    foot: f32,
    rim: f32,
    sizes: [usize; 4],
}

fn save_all(into: &Path, name: &str, sizes: &[usize], draw: impl FnOnce(usize) -> Image) -> Result<()> {
    if into.join(format!("{name}-{}.png", sizes.len() - 1)).exists() {
        return Ok(()); // from a run that was cut short
    }
    let mut i = draw(sizes[0]);
    for n in 0..sizes.len() {
        png::save(&into.join(format!("{name}-{n}.png")), &i.rgba, i.w, i.h)?;
        i = half_of(&i);
    }
    Ok(())
}

/// The drawings cropped and stacked, the last on top: the map slides the strip down to go forward.
fn film(drawings: &[Thing], px: usize) -> Image {
    let [left, top, w, h] = CROP.map(|v| v * px / FILM_PX[2]);
    let (mut rgba, inside) = (vec![0; w * h * 4 * drawings.len()], w.min(px - left) * 4);
    for (what, out) in drawings.iter().rev().zip(rgba.chunks_exact_mut(w * h * 4)) {
        let i = beasts::draw(*what, px);
        for (row, to) in i.rgba.chunks_exact(px * 4).skip(top).zip(out.chunks_exact_mut(w * 4)) {
            to[..inside].copy_from_slice(&row[left * 4..left * 4 + inside]);
        }
    }
    Image { w, h: h * drawings.len(), rgba }
}

pub fn wilds(out: &Path) -> Result<()> {
    let dir = format!("wilds_v{VERSION}/");
    let volcano =
        Peak { span: beasts::VOLCANO_SPAN, foot: beasts::VOLCANO_FOOT, rim: beasts::VOLCANO_RIM, sizes: PEAK_PX };
    let [left, top, w, h] = CROP.map(|v| v as f32 / FILM_PX[2] as f32);
    let strip = Film { n: beasts::BEATS, left, top, w, h, sizes: FILM_PX };
    let text = serde_json::to_string(&Wilds {
        version: VERSION,
        dir: dir.clone(),
        sizes: PX,
        span: beasts::SPAN,
        foot: beasts::FOOT,
        film: strip,
        volcano,
    })?;
    let list = out.join("wilds.json");
    if fs::read_to_string(&list).is_ok_and(|before| before == text) {
        return Ok(());
    }
    let into = out.join(&dir);
    fs::create_dir_all(&into).with_context(|| format!("making {}", into.display()))?;
    let began = Instant::now();
    for (i, name) in beasts::PEAKS.into_iter().enumerate() {
        save_all(&into, name, &PEAK_PX, |px| beasts::peak(i, px))?;
    }
    par::each(&beasts::films(), |(name, drawings)| save_all(&into, name, &FILM_PX, |px| film(drawings, px)))?;
    par::each(&beasts::every(), |(name, what)| save_all(&into, name, &PX, |px| beasts::draw(*what, px)))?;
    fs::write(&list, text).context("writing wilds.json")?;
    for old in fs::read_dir(out).with_context(|| format!("reading {}", out.display()))? {
        let old = old?;
        let name = old.file_name().to_string_lossy().into_owned();
        if crate::is_version_of("wilds", &name) && !dir.starts_with(&name) {
            fs::remove_dir_all(old.path()).with_context(|| format!("removing {name}"))?;
        }
    }
    println!("the wilds in {:.1}s", began.elapsed().as_secs_f32());
    Ok(())
}

/// Whether something solid (a shadow is not) lies on the picture's edge.
fn touches(i: &Image) -> bool {
    let solid = |x: usize, y: usize| i.rgba[(y * i.w + x) * 4 + 3] > 150;
    (0..i.w).any(|k| solid(k, 0) || solid(k, i.h - 1) || solid(0, k) || solid(i.w - 1, k))
}

/// Every film, one row each; then the stills and the sleepers, the camp and the volcano.
pub fn sheet(out: &Path, part: &str, px: usize) -> Result<()> {
    let wide = beasts::BEATS;
    let all: Vec<(String, Option<Thing>)> = beasts::films()
        .into_iter()
        .flat_map(|(name, drawings)| drawings.map(|what| (name.clone(), Some(what))))
        .chain(beasts::every().into_iter().map(|(name, what)| (name, Some(what))))
        .chain(beasts::PEAKS.map(|name| (name.to_string(), None)))
        .filter(|(name, _)| name.contains(part))
        .collect();
    anyhow::ensure!(!all.is_empty(), "nothing is called {part}");
    let film = std::sync::Mutex::new(vec![0u8; px * wide * px * all.len().div_ceil(wide) * 4]);
    let numbered: Vec<_> = all.into_iter().enumerate().collect();
    par::each(&numbered, |(n, (name, what))| {
        let i = match what {
            Some(what) => beasts::draw(*what, px),
            None => beasts::peak(beasts::PEAKS.iter().position(|p| p == name).context("a volcano")?, px),
        };
        if touches(&i) {
            println!("{name} runs out of its picture");
        }
        let Ok(mut film) = film.lock() else { anyhow::bail!("a thread stopped") };
        for y in 0..px {
            let at = ((n / wide * px + y) * px * wide + n % wide * px) * 4;
            film[at..at + px * 4].copy_from_slice(&i.rgba[y * px * 4..(y + 1) * px * 4]);
        }
        Ok(())
    })?;
    let film = film.into_inner().map_err(|_| anyhow::anyhow!("a thread stopped"))?;
    let high = film.len() / 4 / (px * wide);
    png::save(out, &film, px * wide, high)
}
