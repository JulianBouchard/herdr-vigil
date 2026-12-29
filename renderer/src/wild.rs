//! Where the living things go: gulls along the coasts, ships and a compass out at sea, clouds over open
//! country. Chosen here once per land; the map only moves them.
use crate::noise::{hash, unit};
use crate::scene::{Cell, Nature, centre};
use serde::Serialize;

#[derive(Serialize, Default)]
pub struct Wild {
    pub gulls: Vec<[f32; 2]>,
    pub ships: Vec<[f32; 2]>,
    pub clouds: Vec<[f32; 2]>,
    pub rose: Option<[f32; 2]>,
}

struct Spot {
    at: [f32; 2],
    land: f32,
    folk: f32,
}

/// Some of the spots that fit, in an order of its own, each at least `apart` from the others.
fn pick(spots: &[Spot], seed: u32, most: usize, apart: f32, fits: impl Fn(&Spot) -> bool) -> Vec<[f32; 2]> {
    let mut list: Vec<(u32, [f32; 2])> =
        spots.iter().enumerate().filter(|(_, s)| fits(s)).map(|(i, s)| (hash(i as i32, 0, seed), s.at)).collect();
    list.sort_by_key(|s| s.0);
    let mut got: Vec<[f32; 2]> = Vec::new();
    for (_, p) in list {
        if got.len() < most && got.iter().all(|o| (o[0] - p[0]).hypot((o[1] - p[1]) * 1.4) > apart) {
            got.push(p);
        }
    }
    got
}

pub fn wild(cells: &[Cell], tilt: f32) -> Wild {
    let at: Vec<([f32; 2], bool)> = cells
        .iter()
        .map(|c| {
            let (x, y) = centre(c.q, c.r);
            ([x, y * tilt], c.clear || c.hearth)
        })
        .collect();
    let edge = |k: usize, sign: f32| at.iter().map(|(p, _)| p[k] * sign).fold(f32::MIN, f32::max) * sign;
    let (x0, x1, y0, y1) = (edge(0, -1.0) - 4.0, edge(0, 1.0) + 4.0, edge(1, -1.0) - 2.6, edge(1, 1.0) + 2.6);
    let near = |x: f32, y: f32, folk: bool| {
        at.iter().filter(|a| a.1 || !folk).map(|(p, _)| (p[0] - x).hypot((p[1] - y) / tilt)).fold(99.0, f32::min)
    };
    let burnt: Vec<[f32; 2]> = cells
        .iter()
        .filter(|c| c.biome == Nature::Cinder)
        .map(|c| {
            let (x, y) = centre(c.q, c.r);
            [x, y * tilt]
        })
        .collect();
    let cold = |s: &Spot, by: f32| burnt.iter().all(|p| (p[0] - s.at[0]).hypot((p[1] - s.at[1]) / tilt) > by);
    let mut spots = Vec::new();
    for j in 0..((y1 - y0) / 1.1) as i32 {
        for i in 0..((x1 - x0) / 1.3) as i32 {
            let x = x0 + (i as f32 + unit(hash(i, j, 61))) * 1.3;
            let y = y0 + (j as f32 + unit(hash(i, j, 62))) * 1.1;
            spots.push(Spot { at: [x, y], land: near(x, y, false), folk: near(x, y, true) });
        }
    }
    let many = |per: usize, most: usize| (cells.len() / per).clamp(5, most); // a bigger world has more of them
    Wild {
        gulls: pick(&spots, 1, many(18, 14), 3.6, |s| s.land > 0.7 && s.land < 2.0 && cold(s, 1.3)),
        ships: pick(&spots, 2, many(28, 9), 4.5, |s| s.land > 1.9 && s.land < 3.4),
        clouds: pick(&spots, 3, many(16, 16), 4.2, |s| s.folk > 1.9 && cold(s, 2.2)),
        rose: spots.iter().filter(|s| s.land > 2.6).max_by(|a, b| a.land.total_cmp(&b.land)).map(|s| s.at),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn island() -> Vec<Cell> {
        (-3..=3)
            .flat_map(|q| {
                (-3..=3).map(move |r| Cell {
                    q,
                    r,
                    biome: Nature::Moss,
                    water: false,
                    hearth: false,
                    clear: q == 0 && r == 0,
                    seed: 7,
                })
            })
            .collect()
    }
    fn nearest(p: &[f32; 2], cells: &[Cell]) -> f32 {
        cells
            .iter()
            .map(|c| {
                let (x, y) = centre(c.q, c.r);
                (x - p[0]).hypot(y - p[1] / 0.8)
            })
            .fold(99.0, f32::min)
    }

    #[test]
    fn ships_keep_to_the_sea_and_clouds_off_the_settlements() {
        let cells = island();
        let w = wild(&cells, 0.8);
        assert!(!w.ships.is_empty() && !w.clouds.is_empty() && !w.gulls.is_empty());
        assert!(w.ships.iter().all(|p| nearest(p, &cells) > 1.8));
        let town: Vec<Cell> = cells.iter().filter(|c| c.clear).cloned().collect();
        assert!(w.clouds.iter().all(|p| nearest(p, &town) > 1.8));
    }

    #[test]
    fn the_same_land_has_the_same_wildlife() {
        let (a, b) = (wild(&island(), 0.8), wild(&island(), 0.8));
        assert_eq!((a.gulls, a.ships, a.clouds, a.rose), (b.gulls, b.ships, b.clouds, b.rose));
    }
}
