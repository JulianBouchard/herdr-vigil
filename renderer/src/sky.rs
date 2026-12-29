//! What is not land: the open sea's tiles, the surf along the coast, clouds.
use crate::grid::Grid;
use crate::land::Land;
use crate::look::{lin, mix, scale};
use crate::noise::{fbm, noise, smooth, tiled};
use crate::par;
use crate::render::{Image, byte};
use crate::scene::Nature;

fn paint(w: usize, h: usize, f: impl Fn(usize, usize) -> [u8; 4] + Sync) -> Image {
    let mut rgba = vec![0u8; w * h * 4];
    par::columns(&mut rgba, w * 4, |y, row| {
        for (x, p) in row.as_chunks_mut::<4>().0.iter_mut().enumerate() {
            p.copy_from_slice(&f(x, y));
        }
    });
    Image { w, h, rgba }
}

/// The open sea, seamless: deep water with slow swells in it.
pub fn sea(px: usize) -> Image {
    let k = 1.0 / px as f32;
    paint(px, px, |x, y| {
        let (u, v) = (x as f32 * k, y as f32 * k);
        let deep = tiled(u, v, 4.0, 5.0, 203);
        let chop = tiled(u, v, 17.0, 29.0, 204);
        let t = 0.5 + 0.42 * deep + 0.10 * chop;
        let c = mix(lin(0x0f3c60), lin(0x1a5f85), t.clamp(0.0, 1.0));
        [byte(c[0]), byte(c[1]), byte(c[2]), 255]
    })
}

/// Light on the wave tops, seamless and see-through. Two of these drift against each other.
pub fn glint(px: usize, seed: u32) -> Image {
    let k = 1.0 / px as f32;
    paint(px, px, |x, y| {
        let (u, v) = (x as f32 * k, y as f32 * k);
        let bend = 0.35 * tiled(u, v, 6.0, 6.0, seed + 1);
        let lane = tiled(u + bend * 0.035, v + bend * 0.03, 27.0, 88.0, seed + 2);
        let patch = smooth(-0.15, 0.55, tiled(u, v, 5.0, 6.0, seed + 3));
        let a = smooth(0.34, 0.70, lane) * (0.25 + 0.75 * patch);
        [206, 236, 246, (a * 84.0) as u8]
    })
}

/// Surf in a chunk's square: thin broken lines at two distances from the beach. `phase` 0 or 1.
pub fn foam(land: &Land, tilt: f32, x: f32, y: f32, size: f32, px: usize, phase: usize) -> Option<Image> {
    let k = size / px as f32;
    let lines: [(f32, f32, f32); 2] = if phase == 0 {
        [(-0.055, 0.030, 0.85), (-0.40, 0.030, 0.34)]
    } else {
        [(-0.21, 0.032, 0.58), (-0.60, 0.028, 0.20)]
    };
    let burning = land.looks.contains_key(&Nature::Cinder);
    let img = paint(px, px, |ix, iy| {
        let (wx, wy) = (x + (ix as f32 + 0.5) * k, (y + (iy as f32 + 0.5) * k) / tilt);
        let s = land.sea(wx, wy);
        if !(-0.75..0.05).contains(&s) {
            return [255, 255, 255, 0];
        }
        let wave = s + 0.045 * noise(wx * 3.1, wy * 3.1, 211 + phase as u32) + 0.018 * noise(wx * 11.0, wy * 11.0, 212);
        let a: f32 = lines
            .iter()
            .map(|&(at, w, amp)| {
                let off = (wave - at) / w;
                let crest = if off > 0.0 { (-off * off * 1.6).exp() } else { (-off * off * 0.35).exp() * 0.75 }; // sharp ahead, trailing behind
                let gaps = smooth(-0.42, 0.10, noise(wx * 1.7 + at * 9.0, wy * 1.7, 213 + phase as u32));
                crest * amp * gaps
            })
            .sum();
        let lace = 0.72 + 0.28 * noise(wx * 30.0, wy * 30.0, 214);
        let burnt = if burning && a > 0.0 { smooth(0.20, 0.65, land.sample(wx, wy).ash) } else { 0.0 };
        let tone = |c: u8, to: u8| (f32::from(c) + (f32::from(to) - f32::from(c)) * burnt) as u8;
        [
            tone(244, 150),
            tone(252, 146),
            tone(250, 154),
            ((a * lace).clamp(0.0, 1.0) * 235.0 * (1.0 - 0.45 * burnt)) as u8,
        ]
    });
    img.rgba.as_chunks::<4>().0.iter().any(|p| p[3] > 6).then_some(img)
}

/// A cloud seen from above and a little from the front, lit from the upper left. And its shadow's shape.
pub fn cloud(w: usize, h: usize, seed: u32) -> Image {
    let density = |x: f32, y: f32| {
        // x in -1..1, y in -1..1
        let (px, py) = (x * 2.6 + seed as f32 * 7.0, y * 1.5);
        let edge = 1.0 - (x * x * 1.15 + y * y * 1.35).sqrt();
        edge * 0.95 + 0.85 * fbm(px, py, 220 + seed, 5) - 0.22
    };
    paint(w, h, |ix, iy| {
        let (x, y) = ((ix as f32 / w as f32) * 2.0 - 1.0, (iy as f32 / h as f32) * 2.0 - 1.0);
        let d = density(x, y);
        let rim = (1.0 - x.abs()).min(1.0 - y.abs());
        let a = smooth(0.0, 0.42, d) * smooth(0.0, 0.14, rim);
        if a <= 0.004 {
            return [255, 255, 255, 0];
        }
        let shade = ((d - density(x - 0.055, y - 0.10)) * 2.6 + 0.62 - 0.25 * smooth(0.2, 0.9, d)).clamp(0.0, 1.0);
        let c = mix([0.50, 0.58, 0.72], [1.0, 0.985, 0.95], shade);
        let c = scale(c, 1.0);
        [byte(c[0]), byte(c[1]), byte(c[2]), (a * 232.0) as u8]
    })
}
pub fn shadow_of(cloud: &Image, k: usize) -> Image {
    let (w, h) = (cloud.w / k, cloud.h / k);
    paint(w, h, |x, y| {
        let mut sum = 0u32;
        for dy in 0..k {
            for dx in 0..k {
                sum += u32::from(cloud.rgba[((y * k + dy) * cloud.w + x * k + dx) * 4 + 3]);
            }
        }
        [4, 14, 26, (sum / (k * k) as u32) as u8]
    })
}

/// The lit windows of a drawn settlement, with their light spilling around them.
pub fn bloom(film: &[[f32; 4]], n: usize) -> Image {
    let bright: Vec<f32> = film.iter().map(|p| if p[3] > 0.5 { 1.0 } else { 0.0 }).collect();
    let near = Grid::soften(&bright, n, n, n / 90);
    let wide = Grid::soften(&bright, n, n, n / 26);
    paint(n, n, |x, y| {
        let i = x * n + y;
        let a = (bright[i] * 0.95 + near[i] * 1.5 + wide[i] * 2.4).min(1.0);
        let hot = (bright[i] + near[i]).min(1.0);
        let c = mix([1.0, 0.36, 0.06], [1.0, 0.80, 0.42], hot);
        [byte(c[0]), byte(c[1]), byte(c[2]), (a * 255.0) as u8]
    })
}
