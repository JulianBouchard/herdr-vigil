//! What the map asks for: its hexes, their nature and the settlements on them.
use serde::Deserialize;
use std::collections::HashMap;

pub const SQ3: f32 = 1.732_050_8;
/// Neighbours in the map's own order (geo.js DIRS): edge i joins corners i and i + 1.
pub const DIRS: [(i32, i32); 6] = [(1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)];

#[derive(Deserialize)]
pub struct Scene {
    /// How far the ground leans back: a hex's drawn height over its true height (geo.js TILT).
    pub tilt: f32,
    pub cells: Vec<Cell>,
    /// The settlements in use: each is a sprite of its own, so a session coming or going leaves the land alone.
    #[serde(default)]
    pub towns: Vec<Town>,
}

#[derive(Deserialize, Clone, Copy, Hash, PartialEq, Eq, Debug)]
pub struct Town {
    /// 0 (a camp) to 5 (a walled city).
    pub level: u8,
    /// The roofs' colour, 0xRRGGBB.
    pub accent: u32,
    /// Which layout of its size.
    pub kind: u8,
}

#[derive(Deserialize, Clone, Hash, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Nature {
    Slate,
    Moss,
    Pine,
    Fjord,
    Lichen,
    Tarn,
    Landing,
    Fallows,
    Meadow,
    Forest,
    Desert,
    Tundra,
    Marsh,
    Heath,
    Steppe,
    Cinder,
}

#[derive(Deserialize, Clone, Hash)]
pub struct Cell {
    pub q: i32,
    pub r: i32,
    pub biome: Nature,
    #[serde(default)]
    pub water: bool,
    /// A paved plaza: the roads lead to it.
    #[serde(default)]
    pub hearth: bool,
    /// Cleared for a settlement: level, treeless in the middle, on the road.
    #[serde(default)]
    pub clear: bool,
    pub seed: u32,
}

/// Ground position of a hex's centre (true, not tilted).
pub fn centre(q: i32, r: i32) -> (f32, f32) {
    (SQ3 * (q as f32 + r as f32 / 2.0), 1.5 * r as f32)
}

pub fn hex_at(x: f32, y: f32) -> (i32, i32) {
    let (q, r) = (SQ3 / 3.0 * x - y / 3.0, 2.0 / 3.0 * y);
    let s = -q - r;
    let (mut rq, mut rr, rs) = (q.round(), r.round(), s.round());
    let (dq, dr, ds) = ((rq - q).abs(), (rr - r).abs(), (rs - s).abs());
    if dq > dr && dq > ds {
        rq = -rr - rs;
    } else if dr > ds {
        rr = -rq - rs;
    }
    (rq as i32, rr as i32)
}

pub fn corner(i: usize) -> (f32, f32) {
    let a = std::f32::consts::PI / 180.0 * (60.0 * (i % 6) as f32 - 30.0);
    (a.cos(), a.sin())
}

pub type Hexes = HashMap<(i32, i32), Cell>;
