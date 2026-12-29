//! Light and camera: a leaning orthographic view, drawn a column at a time from the front to the back.
use crate::grid::{Grid, Point, Wall};
use crate::land::{Land, cinder};
use crate::look::{Rgb, lin, mix, scale};
use crate::noise::{fbm, noise, smooth};
use crate::scene::Town;
use crate::{par, sky, stamps};

/// The sun: over the person's left shoulder, afternoon-low, so faces are lit and shadows run back right.
const SUN: [f32; 3] = [-0.700, 0.330, 0.633];
const SUN_LIGHT: Rgb = [2.55, 2.22, 1.72];
const SKY_LIGHT: Rgb = [0.50, 0.62, 0.82];
const TALLEST: f32 = 1.35;

pub struct Image {
    pub w: usize,
    pub h: usize,
    pub rgba: Vec<u8>,
}

/// The land within a rectangle of the drawn map: (x, y) its top left, `size` its width and height.
pub fn chunk(land: &Land, tilt: f32, x: f32, y: f32, size: f32, ppu: f32) -> Option<Image> {
    const SS: usize = 2;
    let rise = (1.0 - tilt * tilt).sqrt();
    let res = ppu * SS as f32;
    let (west, east) = (1.5, 0.3);
    let (gx, gy) = (x - west, y / tilt - 0.3);
    let deep = (size + TALLEST * rise) / tilt + 0.3 + 1.0;
    let mut g = Grid::new(land, gx, gy, size + west + east, deep, res);
    if !g.at.iter().any(|p| p.sea > -1.6) {
        return None;
    }
    stamps::furnish(&mut g, land);
    let sky = g.sky();
    let dark = shadows(&g);
    let px = (size * ppu).round() as usize;
    let (n, first) = (px * SS, (west * res).round() as usize);
    let mut film = vec![[0.0f32; 4]; n * n];
    par::columns(&mut film, n, |cx, out| {
        let ix = (first + cx).min(g.cols - 2);
        column(&g, &sky, &dark, ix, out, View { site: None, glow: false }, |iy, h| {
            ((g.y0 + iy as f32 / res) * tilt - h * rise - y) * res
        });
    });
    let image = develop(&film, px, SS);
    image.rgba.as_chunks::<4>().0.iter().any(|p| p[3] > 0).then_some(image)
}

/// A settlement's sprite and, for the dark, its lit windows. The hex's middle is at (LEFT, UP) of SPAN.
pub const SPAN: f32 = 2.5;
pub const LEFT: f32 = 1.10;
pub const UP: f32 = 1.35;
pub fn town(t: Town, tilt: f32, ppu: f32) -> (Image, Image) {
    const SS: usize = 2;
    const GROUND: f32 = 0.13;
    let rise = (1.0 - tilt * tilt).sqrt();
    let res = ppu * SS as f32;
    let mut g = Grid::site(-LEFT - 0.3, -UP / tilt - 0.3, SPAN + 0.5, SPAN / tilt + 0.8, res, GROUND, lin(0xb3915f));
    stamps::town(&mut g, t);
    for p in &mut g.at {
        if p.h > GROUND {
            p.lake = -9.0
        } // built on: opaque
    }
    let sky = g.sky();
    let dark = shadows(&g);
    let px = (SPAN * ppu).round() as usize;
    let (n, first) = (px * SS, (0.3 * res).round() as usize);
    let shoot = |glow: bool| {
        let mut film = vec![[0.0f32; 4]; n * n];
        par::columns(&mut film, n, |cx, out| {
            let ix = (first + cx).min(g.cols - 2);
            column(&g, &sky, &dark, ix, out, View { site: Some((t.level, GROUND)), glow }, |iy, h| {
                ((g.y0 + iy as f32 / res) * tilt - (h - GROUND) * rise + UP) * res
            });
        });
        film
    };
    let mut lit = shoot(true);
    if t.level == 0 {
        // a camp has a fire, not windows
        let (fx, fy) = ((stamps::FIRE.0 + LEFT) * res, (stamps::FIRE.1 * tilt - 0.03 + UP) * res);
        let r = 0.035 * res;
        for x in (fx - r) as usize..(fx + r) as usize {
            for y in (fy - r) as usize..(fy + r) as usize {
                if (x as f32 - fx).hypot(y as f32 - fy) < r {
                    lit[x * n + y] = [1.0; 4];
                }
            }
        }
    }
    (develop(&shoot(false), px, SS), half_of(&sky::bloom(&lit, n)))
}

/// Film to picture: the samples of each pixel averaged in linear light.
fn develop(film: &[[f32; 4]], px: usize, ss: usize) -> Image {
    let n = px * ss;
    let mut rgba = vec![0u8; px * px * 4];
    for py in 0..px {
        for qx in 0..px {
            let mut s = [0.0f32; 4];
            for a in 0..ss {
                for b in 0..ss {
                    let f = film[(qx * ss + a) * n + py * ss + b];
                    for k in 0..3 {
                        s[k] += f[k] * f[3];
                    }
                    s[3] += f[3];
                }
            }
            let o = (py * px + qx) * 4;
            if s[3] > 0.0 {
                for k in 0..3 {
                    rgba[o + k] = encode(s[k] / s[3]);
                }
                rgba[o + 3] = (s[3] / (ss * ss) as f32 * 255.0 + 0.5) as u8;
            }
        }
    }
    Image { w: px, h: px, rgba }
}

/// The same picture at half the size.
pub fn half_of(p: &Image) -> Image {
    let (w, h) = (p.w / 2, p.h / 2);
    let mut out = Image { w, h, rgba: vec![0; w * h * 4] };
    shrink_into(p, &mut out, 0, 0);
    out
}
fn shrink_into(p: &Image, out: &mut Image, ox: usize, oy: usize) {
    for y in 0..p.h / 2 {
        for x in 0..p.w / 2 {
            let mut s = [0u32; 4];
            for (a, b) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                let q = ((y * 2 + b) * p.w + x * 2 + a) * 4;
                let alpha = u32::from(p.rgba[q + 3]);
                for (sum, colour) in s.iter_mut().zip(&p.rgba[q..q + 3]) {
                    *sum += u32::from(*colour) * alpha;
                }
                s[3] += alpha;
            }
            let o = ((oy + y) * out.w + ox + x) * 4;
            if s[3] > 0 {
                let [r, g, b, alpha] = s;
                let pixel = [r / alpha, g / alpha, b / alpha, alpha / 4];
                out.rgba[o..o + 4].copy_from_slice(&pixel.map(|v| v as u8));
            }
        }
    }
}

/// A quarter of the size, for the next zoom level out.
pub fn half(parts: [Option<&Image>; 4], px: usize) -> Image {
    let mut out = Image { w: px, h: px, rgba: vec![0; px * px * 4] };
    for (i, part) in parts.into_iter().enumerate() {
        if let Some(p) = part {
            shrink_into(p, &mut out, (i % 2) * px / 2, (i / 2) * px / 2);
        }
    }
    out
}

/// How high the shadow stands over each sample: swept from the sun's side, column by column.
fn shadows(g: &Grid) -> Vec<f32> {
    let rows = g.rows;
    let mut cast: Vec<f32> = g.at.iter().map(|p| p.h.max(0.0)).collect();
    for (ix, list) in g.floats.iter().enumerate() {
        for f in list {
            let c = &mut cast[ix * rows + f.iy];
            *c = c.max(f.z);
        }
    }
    let lean = SUN[1] / -SUN[0]; // rows toward the sun, per column
    let fall = SUN[2] / -SUN[0] / g.res; // the ray's drop per column
    let mut top = vec![-1.0f32; cast.len()];
    for ix in 1..g.cols {
        let (done, now) = top.split_at_mut(ix * rows);
        let (before, was) = (&done[(ix - 1) * rows..], &cast[(ix - 1) * rows..ix * rows]);
        for (iy, t) in now[..rows].iter_mut().enumerate() {
            let y = iy as f32 + lean;
            let a = (y as usize).min(rows - 1);
            let b = (a + 1).min(rows - 1);
            let k = y.fract();
            let at = |i: usize| before[i].max(was[i]);
            *t = at(a) * (1.0 - k) + at(b) * k - fall;
        }
    }
    top
}

fn light(n: Rgb, shade: f32, sky: f32) -> Rgb {
    let sun = (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]).max(0.0) * (1.0 - shade);
    let up = (0.62 + 0.38 * n[2]) * sky;
    std::array::from_fn(|i| SUN_LIGHT[i] * sun + SKY_LIGHT[i] * up)
}
fn lit(c: Rgb, l: Rgb) -> Rgb {
    std::array::from_fn(|i| c[i] * l[i])
}

#[derive(Clone, Copy)]
struct View {
    /// Drawn on its own: the settlement's size and the height of its ground, which shows only where it is worn.
    site: Option<(u8, f32)>,
    /// Only what gives light.
    glow: bool,
}

fn column(
    g: &Grid,
    sky: &[f32],
    dark: &[f32],
    ix: usize,
    out: &mut [[f32; 4]],
    view: View,
    row_of: impl Fn(usize, f32) -> f32,
) {
    let rows = g.rows;
    let at = |ix: usize, iy: usize| &g.at[ix * rows + iy];
    let n = out.len() as isize;
    let mut held: Vec<_> = g.floats[ix].clone();
    held.sort_by_key(|f| f.iy);
    let mut top = n;
    let mut foot = 0.0f32;
    let x = g.x0 + ix as f32 / g.res;
    let left = ix.max(1) - 1;
    let put = |out: &mut [[f32; 4]], r: isize, c: Rgb, a: f32| {
        if r >= 0 && r < n && out[r as usize][3] == 0.0 {
            out[r as usize] = if view.glow { [0.0, 0.0, 0.0, 1e-4] } else { [c[0], c[1], c[2], a.max(1e-4)] };
        }
    };
    for iy in (1..rows - 1).rev() {
        let p = at(ix, iy);
        let i = ix * rows + iy;
        let y = g.y0 + iy as f32 / g.res;
        let h = p.h.max(0.0);
        let shade_at = |z: f32| smooth(0.0, 0.022, dark[i] - z);
        while let Some(f) = held.last().filter(|f| f.iy >= iy).copied() {
            held.pop();
            let l = light([0.0, 0.0, 1.0], shade_at(f.z), 1.0);
            let c = scale(lit(f.c, l), f.lit);
            let (a, b) = (row_of(f.iy, f.z).floor() as isize, row_of(f.iy, f.z - f.thick).floor() as isize);
            for r in a..=b {
                put(out, r, if r == a { c } else { scale(c, 0.62) }, 1.0);
            }
        }
        let r = row_of(iy, h).floor() as isize;
        if r < top {
            let (c, a) = if p.h < 0.0 {
                water(p, x, y, shade_at(0.0))
            } else {
                let k = g.res * 0.5;
                let (dx, dy) = ((at(ix + 1, iy).h - at(left, iy).h) * k, (at(ix, iy + 1).h - at(ix, iy - 1).h) * k);
                let (dx, dy) = (dx.clamp(-2.4, 2.4), dy.clamp(-2.4, 2.4));
                let len = (1.0 + dx * dx + dy * dy).sqrt();
                let l = light([-dx / len, -dy / len, 1.0 / len], shade_at(h), sky[i]);
                match view.site {
                    Some((level, ground)) if h <= ground + 1e-4 => {
                        // bare ground: the worn earth over whatever lies below, then the shadow over both
                        let worn = stamps::worn(level, x, y);
                        let under = (0.62 * shade_at(h) + 0.55 * (1.0 - sky[i]).max(0.0)).min(0.75) * (1.0 - worn);
                        let a = worn + under;
                        let c = lit(scale(p.c, 1.0 + 0.09 * noise(x * 34.0, y * 34.0, 72)), l);
                        (if a > 0.0 { scale(c, worn / a) } else { c }, a)
                    }
                    _ if p.fire > 0.0 => (cinder::glow(lit(p.c, l), p.fire), 1.0),
                    _ => (lit(p.c, l), 1.0),
                }
            };
            put(out, r, c, a);
            let climb = h - foot;
            for rr in r + 1..top.min(n) {
                let t = 1.0 - (rr - r) as f32 / (top - r).max(1) as f32; // 1 at the top of the face, 0 at its foot
                if climb > 0.012 {
                    if view.glow && window(p, x, t, climb) && rr >= 0 && rr < n && out[rr as usize][3] == 0.0 {
                        out[rr as usize] = [1.0; 4];
                    }
                    put(out, rr, face(p, x, foot + climb * t, t, climb, shade_at(foot + climb * t)), 1.0);
                } else {
                    put(out, rr, c, a);
                }
            }
            top = r;
        }
        foot = h;
        if top <= 0 {
            break;
        }
    }
}

fn window(p: &Point, x: f32, t: f32, climb: f32) -> bool {
    match p.wall {
        Wall::Plaster => {
            (0.36..0.74).contains(&t) && (0.34..0.72).contains(&(x * 34.0).rem_euclid(1.0)) && climb > 0.04
        }
        Wall::Stone => climb > 0.16 && (0.62..0.78).contains(&t) && (0.36..0.64).contains(&(x * 24.0).rem_euclid(1.0)),
        _ => false,
    }
}

/// A steep face looking at the person: leaves darken to their foot, walls get stones or windows.
fn face(p: &Point, x: f32, z: f32, t: f32, climb: f32, shade: f32) -> Rgb {
    let l = light([0.0, 1.0, 0.0], shade * 0.8, 0.55 + 0.45 * t);
    match p.wall {
        Wall::Same => lit(scale(p.c, 0.80 + 0.2 * t), l),
        Wall::Leaf => lit(scale(p.c, 0.42 + 0.58 * t), light([0.0, 0.6, 0.5], shade * 0.8, 0.35 + 0.6 * t)),
        Wall::Cloth => lit(scale(p.c, 0.85), l),
        Wall::Plaster => {
            let beam = (x * 34.0).rem_euclid(1.0) < 0.10 || t > 0.90;
            let c = if window(p, x, t, climb) {
                lin(0x4a3b2c)
            } else if beam {
                lin(0x7b5a3c)
            } else {
                lin(0xefe4cb)
            };
            lit(c, scale(l, 1.25))
        }
        Wall::Stone => {
            let course = (z * 46.0).floor();
            if window(p, x, t, climb) {
                return lit(lin(0x3d3226), l);
            }
            let joint = (z * 46.0).fract() < 0.16 || (x * 30.0 + course * 0.5).rem_euclid(1.0) < 0.10;
            lit(
                scale(lin(0xd2c8b2), if joint { 0.70 } else { 0.92 + 0.10 * noise(x * 40.0, z * 60.0, 91) }),
                scale(l, 1.2),
            )
        }
        Wall::Marble => lit(lin(0xe9e1cf), scale(l, 1.25)),
        Wall::Basalt => {
            // the columns' upright facets, and a crack across now and then
            let facet = (x * 27.0 + 0.35 * noise(x * 9.0, 0.0, 317)).rem_euclid(1.0);
            let joint = facet < 0.14 || noise(x * 30.0, z * 38.0, 318) > 0.55;
            let c = lit(
                scale(p.c, if joint { 0.34 } else { (0.50 + 0.55 * t) * (1.15 - 0.50 * facet) }),
                [l[0] * 1.35, l[1] * 1.12, l[2]],
            );
            cinder::glow(c, p.fire * (1.0 - smooth(0.05, 0.55, t)))
        }
    }
}

/// Shallow water over sand, clear at the beach and gone into the open sea further out.
fn water(p: &Point, x: f32, y: f32, shade: f32) -> (Rgb, f32) {
    let depth = -p.h;
    let lake = p.lake > -0.12 && p.sea > 0.05;
    let n = noise(x * 5.0, y * 11.0, 92) + 0.5 * noise(x * 13.0, y * 27.0, 93);
    let ripple = 1.0 + 0.10 * n;
    let (near, mid, far) = if lake {
        (lin(0x6cc6bd), lin(0x2f8fa3), lin(0x1f6c8c))
    } else {
        (lin(0x86dccb), lin(0x39a9b4), lin(0x1d6a90))
    };
    let burnt = smooth(0.20, 0.65, p.ash);
    let (near, mid, far) = if burnt > 0.0 {
        (mix(near, lin(0x1c3440), burnt), mix(mid, lin(0x22607a), burnt), far)
    } else {
        (near, mid, far)
    };
    let d = depth + 0.012 * fbm(x * 6.0, y * 6.0, 94, 2);
    let mut c = mix(mix(near, mid, smooth(0.01, 0.13, d)), far, smooth(0.10, 0.42, d));
    c = mix(mix(p.c, near, 0.45), c, smooth(0.0, 0.035, d));
    let glint = smooth(0.62, 0.86, noise(x * 21.0, y * 52.0, 95)) * 0.5;
    c = scale(c, ripple * (1.0 - 0.42 * shade) * 1.5);
    c = std::array::from_fn(|i| c[i] + glint * (1.0 - shade) * 0.35);
    (c, if lake { 1.0 } else { 1.0 - smooth(0.12, 0.50, d) })
}

/// Linear light to a screen byte: a soft shoulder, a little contrast.
fn encode(v: f32) -> u8 {
    let v = (v * 0.86).max(0.0);
    byte(v * (1.0 + v / 6.0) / (1.0 + v * 0.62))
}
/// Linear light to its sRGB byte.
pub fn byte(v: f32) -> u8 {
    let s = if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 };
    (s.clamp(0.0, 1.0) * 255.0 + 0.5) as u8
}
