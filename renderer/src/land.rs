//! The ground itself: coast, hills, mountains and lakes as a height and a colour per point.
use crate::look::{Look, Rgb, lin, look, mix, scale};
use crate::noise::{fbm, noise, ridged, smooth, unit};
use crate::scene::{Cell, DIRS, Hexes, Nature, SQ3, centre, corner, hex_at};
use std::collections::HashMap;

pub mod cinder;

pub const SEA_REACH: f32 = 1.7;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Feature {
    Open,
    Wood,
    Mountain,
    Farm,
    Stones,
    Water,
    Clear,
    Hearth,
}

pub struct Land {
    pub cells: Hexes,
    pub looks: HashMap<Nature, Look>,
    pub features: HashMap<(i32, i32), Feature>,
    coast: Vec<[f32; 4]>,
    shore: Vec<[f32; 4]>,
}

/// One point's slow-changing fields, sampled coarsely and blended between.
#[derive(Clone, Copy, Default)]
pub struct Macro {
    pub sea: f32,
    pub lake: f32,
    pub hill: f32,
    pub flat: f32,
    pub snow: f32,
    pub peak: f32,
    /// How much of the ground here is the cinder island's, 0 to 1.
    pub ash: f32,
    pub grass: Rgb,
    pub grass2: Rgb,
    pub soil: Rgb,
    pub rock: Rgb,
}

impl Macro {
    /// Three neighbours weighed together. With `spline` weights the result bends smoothly: a straight
    /// blend would leave a facet at every coarse sample, and the light shows those.
    pub fn blend(p: [&Macro; 3], w: [f32; 3]) -> Macro {
        let f = |g: fn(&Macro) -> f32| g(p[0]) * w[0] + g(p[1]) * w[1] + g(p[2]) * w[2];
        let c =
            |g: fn(&Macro) -> &Rgb| std::array::from_fn(|i| g(p[0])[i] * w[0] + g(p[1])[i] * w[1] + g(p[2])[i] * w[2]);
        Macro {
            sea: f(|m| m.sea),
            lake: f(|m| m.lake),
            hill: f(|m| m.hill),
            flat: f(|m| m.flat),
            snow: f(|m| m.snow),
            peak: f(|m| m.peak),
            ash: f(|m| m.ash),
            grass: c(|m| &m.grass),
            grass2: c(|m| &m.grass2),
            soil: c(|m| &m.soil),
            rock: c(|m| &m.rock),
        }
    }
}

/// The nearest coarse sample to `g` and the quadratic B-spline weights of it and its two neighbours.
pub fn spline(g: f32) -> (usize, [f32; 3]) {
    let near = g.round();
    let t = g - near;
    (near as usize, [0.5 * (0.5 - t).powi(2), 0.75 - t * t, 0.5 * (0.5 + t).powi(2)])
}

fn segment(x: f32, y: f32, s: &[f32; 4]) -> f32 {
    let (dx, dy) = (s[2] - s[0], s[3] - s[1]);
    let t = (((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    (x - s[0] - dx * t).hypot(y - s[1] - dy * t)
}

fn nearest(edges: &[[f32; 4]], x: f32, y: f32) -> f32 {
    edges.iter().map(|e| segment(x, y, e)).fold(9.0f32, f32::min)
}
fn coast_wobble(x: f32, y: f32) -> f32 {
    0.24 * fbm(x * 1.25, y * 1.25, 11, 4) + 0.025 * noise(x * 7.0, y * 7.0, 12)
}

impl Land {
    pub fn new(list: Vec<Cell>) -> Land {
        let cells: Hexes = list.into_iter().map(|c| ((c.q, c.r), c)).collect();
        let mut looks = HashMap::new();
        for c in cells.values() {
            looks.entry(c.biome).or_insert_with(|| look(c.biome));
        }
        let mut order: Vec<&Cell> = cells.values().collect();
        order.sort_by_key(|c| (c.r, c.q));
        let mut features = HashMap::new();
        for c in &order {
            features.insert((c.q, c.r), feature(c, &cells, &looks[&c.biome]));
        }
        let (mut coast, mut shore) = (Vec::new(), Vec::new());
        for c in &order {
            let (x, y) = centre(c.q, c.r);
            for (i, d) in DIRS.iter().enumerate() {
                let near = cells.get(&(c.q + d.0, c.r + d.1));
                let (a, b) = (corner(i), corner(i + 1));
                let edge = [x + a.0, y + a.1, x + b.0, y + b.1];
                if near.is_none() {
                    coast.push(edge);
                } else if c.water && near.is_some_and(|n| !n.water) {
                    shore.push(edge);
                }
            }
        }
        Land { cells, looks, features, coast, shore }
    }

    /// How far a point is inside the coast (negative: out at sea).
    pub fn sea(&self, x: f32, y: f32) -> f32 {
        let d = nearest(&self.coast, x, y).min(SEA_REACH + 0.4);
        let inside = if self.cells.contains_key(&hex_at(x, y)) { d } else { -d };
        inside + coast_wobble(x, y) + 0.01
    }

    pub fn sample(&self, x: f32, y: f32) -> Macro {
        let wobble = coast_wobble(x, y);
        let here = self.cells.get(&hex_at(x, y));
        let sea = self.sea(x, y);
        let lake = if self.shore.is_empty() {
            -9.0
        } else {
            let d = nearest(&self.shore, x, y);
            if here.is_some_and(|c| c.water) { d } else { -d }
        } + wobble * 0.8
            - 0.10;

        // the ground's nature: the hexes around, by distance, their borders pushed about by noise
        let (wx, wy) = (x + 0.30 * fbm(x * 1.3, y * 1.3, 21, 3), y + 0.30 * fbm(x * 1.3, y * 1.3, 22, 3));
        let (q, r) = hex_at(wx, wy);
        let mut m = Macro { sea, lake, ..Macro::default() };
        let mut total = 0.0;
        for dq in -2i32..=2 {
            for dr in -2i32..=2 {
                if (dq + dr).abs() > 2 {
                    continue;
                }
                let Some(c) = self.cells.get(&(q + dq, r + dr)) else { continue };
                let (cx, cy) = centre(c.q, c.r);
                let true_d = (x - cx).hypot(y - cy);
                let f = self.features[&(c.q, c.r)];
                if matches!(f, Feature::Clear | Feature::Hearth) {
                    m.flat = m.flat.max(1.0 - smooth(0.62, 1.05, true_d));
                }
                if f == Feature::Mountain {
                    let size = 0.82 + 0.30 * unit(c.seed);
                    m.peak = m.peak.max((1.0 - (wx - cx).hypot(wy - cy) / 1.02).max(0.0) * size);
                }
                let w = (1.45 - (wx - cx).hypot(wy - cy)).max(0.0).powi(4) + 1e-5 / (1.0 + true_d.powi(4));
                let k = &self.looks[&c.biome];
                total += w;
                m.hill += w * k.hill;
                m.snow += w * k.snow;
                if c.biome == Nature::Cinder {
                    m.ash += w;
                }
                for i in 0..3 {
                    m.grass[i] += w * k.grass[i];
                    m.grass2[i] += w * k.grass2[i];
                    m.soil[i] += w * k.soil[i];
                    m.rock[i] += w * k.rock[i];
                }
            }
        }
        if total > 0.0 {
            let k = 1.0 / total;
            m.hill *= k;
            m.snow *= k;
            m.ash *= k;
            (m.grass, m.grass2, m.soil, m.rock) =
                (scale(m.grass, k), scale(m.grass2, k), scale(m.soil, k), scale(m.rock, k));
        }
        // rolling ground, quiet under a settlement and at the water
        let roll = (fbm(x * 1.15, y * 1.15, 31, 4) + 0.35).max(0.0);
        let dry = smooth(0.05, 0.55, sea) * smooth(0.0, 0.35, -lake);
        m.hill *= roll * 0.30 * dry * (1.0 - 0.92 * m.flat);
        m.peak *= smooth(0.02, 0.45, sea) * smooth(-0.02, 0.25, -lake);
        m
    }

    /// Height of the ground: 0 is the water's surface.
    pub fn height(m: &Macro, x: f32, y: f32) -> f32 {
        if m.sea < 0.0 {
            return m.sea * 0.34;
        }
        let bluff = smooth(0.10, 0.45, fbm(x * 0.7, y * 0.7, 41, 2)) * 0.09 * smooth(0.02, 0.09, m.sea);
        let mut h = 0.055 * smooth(0.0, 0.16, m.sea) + 0.045 * smooth(0.1, 0.7, m.sea) + bluff + m.hill;
        if m.peak > 0.0 {
            let k = m.peak;
            h += k.powf(1.25) * (0.26 + 1.02 * ridged(x * 1.55 + 3.1, y * 1.55, 51, 5)) * 0.98;
        }
        if m.lake > -0.12 {
            let bed = -m.lake * 0.34;
            h += (bed - h) * smooth(-0.12, 0.02, m.lake);
        }
        if m.ash > 0.0 && m.lake < -0.12 {
            h += m.ash * smooth(0.04, 0.16, m.sea) * cinder::relief(x, y, m.flat);
        }
        h + 0.0055 * noise(x * 15.0, y * 15.0, 61)
    }

    /// How much of the line between two of the map's hexes shows here, 0 to 1.
    pub fn seam(&self, x: f32, y: f32) -> f32 {
        let (q, r) = hex_at(x, y);
        let (cx, cy) = centre(q, r);
        let (d, i) = (0..6)
            .map(|i| {
                let a = std::f32::consts::FRAC_PI_3 * i as f32;
                (SQ3 / 2.0 - (x - cx) * a.cos() - (y - cy) * a.sin(), i)
            })
            .fold((9.0, 0), |a, b| if b.0 < a.0 { b } else { a });
        let (dq, dr) = DIRS[i];
        if self.cells.contains_key(&(q, r)) && self.cells.contains_key(&(q + dq, r + dr)) {
            1.0 - smooth(0.004, 0.013, d)
        } else {
            0.0
        }
    }

    /// The bare ground's colour, before anything stands on it, and how hot it glows.
    pub fn colour(m: &Macro, x: f32, y: f32, h: f32, slope: f32) -> (Rgb, f32) {
        let (n1, n2) = (fbm(x * 2.6, y * 2.6, 71, 3), noise(x * 34.0, y * 34.0, 72));
        let n3 = noise(x * 90.0, y * 90.0, 73);
        let mut c = mix(m.grass, m.grass2, smooth(-0.22, 0.30, n1 + 0.10 * n2));
        c = mix(c, m.soil, 0.75 * smooth(0.22, 0.42, fbm(x * 3.7, y * 3.7, 74, 3) + 0.07 * n2));
        c = scale(c, 1.0 + 0.10 * n2 + 0.11 * n3);
        let stone = scale(m.rock, 0.86 + 0.24 * fbm(x * 9.0, y * 22.0, 75, 3) + 0.10 * n3);
        c = mix(
            c,
            stone,
            smooth(0.75, 1.25, slope + 0.25 * n1 + 0.10 * n2).max(smooth(0.10, 0.30, m.peak + 0.10 * n2)),
        );
        // snow: on high ground everywhere, on the flat where the land is cold
        let cap = smooth(0.50, 0.66, h + 0.09 * n1 + 0.03 * n2) * (1.0 - smooth(1.5, 2.6, slope));
        let cold = m.snow * smooth(-0.35, 0.05, n1 + 0.2 * n2) * (1.0 - smooth(0.9, 1.6, slope));
        c = mix(c, [0.86, 0.90, 0.96], cap.max(cold));
        let sand = scale([0.76, 0.62, 0.38], 1.0 + 0.07 * n3 + 0.05 * n2);
        let edge = m.sea.min(-m.lake * 1.6) + 0.035 * n1;
        let (mut sand, mut fire, mut shore) = (sand, 0.0, edge);
        if m.ash > 0.0 {
            let (burnt, heat) = cinder::ground(x, y, slope, m.flat);
            c = mix(c, burnt, smooth(0.15, 0.80, m.ash));
            fire = heat * smooth(0.45, 0.90, m.ash) * smooth(0.14, 0.34, edge);
            let grain = smooth(0.45, 0.75, noise(x * 70.0, y * 70.0, 76));
            sand = mix(
                sand,
                mix(scale(lin(0x14161f), 1.0 + 0.35 * n3 + 0.15 * n2), lin(0x555a6c), 0.6 * grain),
                smooth(0.20, 0.65, m.ash),
            );
            shore -= m.ash * (0.10 + 0.09 * fbm(x * 2.3, y * 2.3, 77, 3));
        }
        c = mix(sand, c, smooth(0.13, 0.21, shore));
        (mix(scale(sand, 0.62), c, smooth(0.0, 0.06, edge)), fire)
    }
}

fn feature(c: &Cell, cells: &Hexes, k: &Look) -> Feature {
    if c.hearth {
        return Feature::Hearth;
    }
    if c.clear {
        return Feature::Clear;
    }
    if c.water {
        return Feature::Water;
    }
    // a peak never rises right in front of someone standing behind it
    let hides =
        [(0, -1), (1, -1)].iter().any(|d| cells.get(&(c.q + d.0, c.r + d.1)).is_some_and(|n| n.clear || n.hearth));
    let roll = (c.seed >> 5) % 100;
    if roll < k.mounts && !hides {
        return Feature::Mountain;
    }
    if roll < k.mounts + k.woods {
        return Feature::Wood;
    }
    match (c.seed >> 13) % 10 {
        0..=4 if k.farms => Feature::Farm,
        9 => Feature::Stones,
        _ => Feature::Open,
    }
}
