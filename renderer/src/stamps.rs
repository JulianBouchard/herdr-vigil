//! What stands on the ground: trees, settlements, farms, stones, the hearth's plaza.
use crate::grid::{Grid, Wall};
use crate::land::{Feature, Land};
use crate::look::{Look, Rgb, Tree, lin, mix, scale};
use crate::noise::{hash, noise, smooth, unit};
use crate::scene::{Cell, DIRS, Nature, Town, centre, hex_at};

pub mod cinder;

/// A seeded stream of numbers for one hex.
struct Dice {
    seed: u32,
    n: i32,
}
impl Dice {
    fn roll(&mut self) -> f32 {
        self.n += 1;
        unit(hash(self.n, 7, self.seed))
    }
    fn span(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.roll()
    }
    fn pick<T: Copy>(&mut self, list: &[T]) -> T {
        list[((self.roll() * list.len() as f32) as usize).min(list.len() - 1)]
    }
}

pub fn furnish(g: &mut Grid, land: &Land) {
    let reach = 1.3;
    let (x1, y1) = (g.x0 + g.cols as f32 / g.res, g.y0 + g.rows as f32 / g.res);
    let mut cells: Vec<&Cell> = land
        .cells
        .values()
        .filter(|c| {
            let (x, y) = centre(c.q, c.r);
            x > g.x0 - reach && x < x1 + reach && y > g.y0 - reach && y < y1 + reach
        })
        .collect();
    cells.sort_by_key(|c| (c.r, c.q));
    for c in &cells {
        roads(g, land, c);
    }
    for c in cells {
        let (x, y) = centre(c.q, c.r);
        let look = &land.looks[&c.biome];
        let mut d = Dice { seed: c.seed, n: 0 };
        if c.biome == Nature::Cinder {
            if !matches!(land.features[&(c.q, c.r)], Feature::Clear | Feature::Hearth | Feature::Water) {
                cinder::furnish(g, x, y, c.seed);
            }
            continue;
        }
        match land.features[&(c.q, c.r)] {
            Feature::Wood => wood(g, land, look, x, y, &mut d, 46),
            Feature::Farm => farm(g, x, y, c),
            Feature::Stones => {
                stones(g, x, y, &mut d);
                wood(g, land, look, x, y, &mut d, look.stray);
            }
            Feature::Clear => clearing(g, land, look, x, y, c, &mut d),
            Feature::Hearth => plaza(g, x, y),
            Feature::Mountain => wood(g, land, look, x, y, &mut d, 16),
            Feature::Open => {
                wood(g, land, look, x, y, &mut d, look.stray + 4);
                rocks(g, look, x, y, &mut d);
            }
            Feature::Water => {}
        }
        if let Some(f) = look.flowers {
            flowers(g, x, y, f, c.seed);
        }
    }
}

// ------------------------------------------------------------------ trees
fn wood(g: &mut Grid, land: &Land, look: &Look, x: f32, y: f32, d: &mut Dice, n: u32) {
    for _ in 0..n {
        let (a, r) = (d.span(0.0, std::f32::consts::TAU), d.roll().sqrt() * 0.93);
        let (kind, leaf) = d.pick(&[
            (look.trees[0], look.leaves[0]),
            (look.trees[1], look.leaves[1]),
            (look.trees[2], look.leaves[2]),
        ]);
        let (size, tone, turn) = (d.span(0.78, 1.22), d.span(0.84, 1.18), d.span(0.0, 6.2));
        let (tx, ty) = (x + a.cos() * r, y + a.sin() * r);
        // a wood spills a little over its hex, never into a settlement
        let other = land.cells.get(&hex_at(tx, ty));
        if other.is_none_or(|c| c.biome == Nature::Cinder || (c.clear || c.hearth) && centre(c.q, c.r) != (x, y)) {
            continue;
        }
        tree(g, kind, tx, ty, size, scale(leaf, tone), turn, look.snow);
    }
}

fn tree(g: &mut Grid, kind: Tree, x: f32, y: f32, size: f32, leaf: Rgb, turn: f32, snow: f32) {
    let Some(p) = g.height_at(x, y).copied() else { return };
    if p.wall != Wall::Same || p.h < 0.05 || p.h > 0.37 || p.sea < 0.17 || p.lake > -0.12 {
        return;
    }
    let base = p.h;
    let white = [0.86, 0.90, 0.96];
    let frost = if snow > 0.3 { 0.75 } else { smooth(0.40, 0.52, base) * 0.7 };
    match kind {
        Tree::Oak | Tree::Birch | Tree::Bush => {
            let (r, lift) = match kind {
                Tree::Oak => (0.088, 0.055),
                Tree::Birch => (0.064, 0.075),
                _ => (0.046, 0.0),
            };
            let r = r * size;
            let lumps: [(f32, f32, f32); 4] = std::array::from_fn(|i| {
                let a = turn + i as f32 * 1.9;
                if i == 0 { (0.0, 0.0, r) } else { (a.cos() * r * 0.55, a.sin() * r * 0.55, r * 0.66) }
            });
            g.stamp(x, y, r * 1.35, |dx, dy| {
                let top = lumps
                    .iter()
                    .filter_map(|&(lx, ly, lr)| {
                        let q = 1.0 - ((dx - lx).powi(2) + (dy - ly).powi(2)) / (lr * lr);
                        (q > 0.0).then(|| lr * 1.05 * q.sqrt() + if lr < r { r * 0.32 } else { r * 0.18 })
                    })
                    .fold(-1.0f32, f32::max);
                if top < 0.0 {
                    return None;
                }
                let n = noise((x + dx) * 70.0, (y + dy) * 70.0, 81);
                let z = base + lift * size + top + 0.007 * n;
                let c = scale(leaf, 0.80 + 0.36 * (top / (r * 1.4)) + 0.16 * n);
                Some((z, mix(c, white, frost * smooth(0.5, 1.0, top / r)), Wall::Leaf))
            });
        }
        Tree::Fir => {
            let (r, tall) = (0.066 * size, 0.27 * size);
            g.stamp(x, y, r * 1.2, |dx, dy| {
                let a = dy.atan2(dx) + turn;
                let t = dx.hypot(dy) / (r * (1.0 + 0.10 * (a * 7.0).sin()));
                if t > 1.0 {
                    return None;
                }
                let tier = (t * 3.4).fract();
                let z = base + 0.025 + tall * (1.0 - t) * (1.0 - 0.10 * tier) - 0.018 * tier;
                let c = scale(
                    leaf,
                    0.72 + 0.42 * (1.0 - tier) * (1.0 - t * 0.35) + 0.10 * noise((x + dx) * 80.0, (y + dy) * 80.0, 82),
                );
                Some((z, mix(c, white, frost * smooth(0.35, 0.8, 1.0 - tier)), Wall::Leaf))
            });
        }
        Tree::Dead => {
            let bark = lin(0x6b5a48);
            g.stamp(x, y, 0.016, |dx, dy| {
                (dx.hypot(dy) < 0.012 * size).then_some((base + 0.17 * size, bark, Wall::Same))
            });
            g.hang(x, y, 0.08 * size, |dx, dy| {
                let (a, r) = (dy.atan2(dx) + turn, dx.hypot(dy));
                ((a * 2.5).sin().abs() < 0.05 / r.max(0.012) * 0.16 && r < 0.075 * size).then_some((
                    base + 0.11 * size + r * 0.7,
                    0.008,
                    bark,
                    0.8,
                ))
            });
        }
        Tree::Palm => {
            let r = 0.115 * size;
            let top = base + 0.19 * size;
            g.stamp(x, y, 0.02, |dx, dy| (dx.hypot(dy) < 0.012).then_some((top, lin(0x9a7a52), Wall::Same)));
            g.hang(x, y, r, |dx, dy| {
                let (a, q) = (dy.atan2(dx) + turn, dx.hypot(dy) / r);
                let blade = (a * 3.5).sin().abs();
                (q < 1.0 && blade > 0.30 + 0.55 * q)
                    .then(|| (top + 0.012 - 0.085 * q * q, 0.007, scale(leaf, 0.75 + 0.5 * blade), 0.75 + 0.35 * blade))
            });
        }
        Tree::Acacia => {
            let r = 0.125 * size;
            let top = base + 0.15 * size;
            g.stamp(x, y, 0.02, |dx, dy| (dx.hypot(dy) < 0.012).then_some((top, lin(0x6d553a), Wall::Same)));
            g.hang(x, y, r, |dx, dy| {
                let n = noise((x + dx) * 38.0, (y + dy) * 38.0, 83);
                let q = dx.hypot(dy) / r + 0.16 * n;
                (q < 0.95).then(|| (top + 0.035 * (1.0 - q * q), 0.022, scale(leaf, 0.86 + 0.25 * n), 0.95 - 0.25 * q))
            });
        }
    }
}

// ------------------------------------------------------------------ small things
fn rocks(g: &mut Grid, look: &Look, x: f32, y: f32, d: &mut Dice) {
    for _ in 0..(d.roll() * 4.0) as u32 {
        let (rx, ry, r) = (x + d.span(-0.6, 0.6), y + d.span(-0.6, 0.6), d.span(0.018, 0.045));
        let Some(p) = g.height_at(rx, ry).copied().filter(|p| p.h > 0.05) else { continue };
        let c = scale(look.rock, d.span(0.85, 1.15));
        g.stamp(rx, ry, r, |dx, dy| {
            let q = 1.0 - (dx * dx + dy * dy) / (r * r) * (1.0 + 0.4 * noise((rx + dx) * 60.0, (ry + dy) * 60.0, 84));
            (q > 0.0).then(|| (p.h + r * 0.9 * q.sqrt(), c, Wall::Same))
        });
    }
}
fn flowers(g: &mut Grid, x: f32, y: f32, c: Rgb, seed: u32) {
    g.each(x, y, 0.9, |dx, dy, p| {
        if p.wall == Wall::Same && p.h > 0.06 && p.h < 0.4 && p.ash < 0.3 {
            let (wx, wy) = (x + dx, y + dy);
            let spot = noise(wx * 62.0, wy * 62.0, 85);
            let patch = noise(wx * 2.4, wy * 2.4, 86 + seed % 3);
            p.c = mix(p.c, c, 0.85 * smooth(0.48, 0.62, spot) * smooth(0.12, 0.35, patch));
        }
    });
}
fn stones(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    let base = g.height_at(x, y).map_or(0.1, |p| p.h);
    g.tint(x, y, 0.55, lin(0x9c9270), |dx, dy| 0.6 * (1.0 - smooth(0.32, 0.5, dx.hypot(dy))));
    for i in 0..11 {
        let a = i as f32 / 11.0 * std::f32::consts::TAU;
        let (c, s) = (a.cos(), a.sin());
        let tall = d.span(0.10, 0.20);
        slab(
            g,
            x + c * 0.36,
            y + s * 0.36,
            a,
            0.022,
            0.042,
            base + tall,
            scale(lin(0xa7a29a), d.span(0.85, 1.12)),
            Wall::Stone,
        );
    }
    slab(g, x, y, 0.4, 0.055, 0.09, base + 0.045, lin(0xb7b0a4), Wall::Stone);
}
/// A flat-topped block, turned by `a`: half sizes `u` and `v`, its top at height `z`.
fn slab(g: &mut Grid, x: f32, y: f32, a: f32, u: f32, v: f32, z: f32, c: Rgb, wall: Wall) {
    let (ca, sa) = (a.cos(), a.sin());
    g.stamp(x, y, u.hypot(v), |dx, dy| {
        ((dx * ca + dy * sa).abs() < u && (dy * ca - dx * sa).abs() < v).then_some((z, c, wall))
    });
}
fn drum(g: &mut Grid, x: f32, y: f32, r: f32, z: f32, c: Rgb, wall: Wall) {
    g.stamp(x, y, r, |dx, dy| (dx.hypot(dy) < r).then_some((z, c, wall)));
}
fn cone(g: &mut Grid, x: f32, y: f32, r: f32, z: f32, tall: f32, c: Rgb) {
    g.stamp(x, y, r, |dx, dy| {
        let q = 1.0 - dx.hypot(dy) / r;
        (q > 0.0).then(|| (z + tall * q, scale(c, 0.9 + 0.2 * (q * 9.0).fract()), Wall::Same))
    });
}

// ------------------------------------------------------------------ farms
/// The farm's own turn, and where its house and its mill stand.
fn farmyard(c: &Cell) -> (f32, [f32; 2], [f32; 2]) {
    let (x, y) = centre(c.q, c.r);
    let mut d = Dice { seed: c.seed, n: 0 };
    let turn = d.span(-0.5, 0.5);
    let house = [x + d.span(-0.35, 0.35), y - 0.38];
    (turn, house, [house[0] + 0.24, house[1] + 0.06])
}
/// The hub of every mill's sails, as drawn: the map turns them itself.
pub fn mills(land: &Land, tilt: f32) -> Vec<[f32; 2]> {
    let rise = (1.0 - tilt * tilt).sqrt();
    let mut farms: Vec<&Cell> = land.cells.values().filter(|c| land.features[&(c.q, c.r)] == Feature::Farm).collect();
    farms.sort_by_key(|c| (c.r, c.q));
    farms
        .into_iter()
        .filter_map(|c| {
            let (_, _, [x, y]) = farmyard(c);
            let z = Land::height(&land.sample(x, y), x, y);
            (z > 0.05).then_some([x, y * tilt - (z + 0.19) * rise + 0.045 * tilt])
        })
        .collect()
}
fn farm(g: &mut Grid, x: f32, y: f32, c: &Cell) {
    let (turn, [hx, hy], [mx, my]) = farmyard(c);
    let (ca, sa) = (turn.cos(), turn.sin());
    let crops = [lin(0xd9b64a), lin(0x7fae3a), lin(0xb48a4e), lin(0xe3c766), lin(0x5f9636), lin(0xc79a45)];
    let first = c.seed;
    g.each(x, y, 0.86, |dx, dy, p| {
        let (u, v) = (dx * ca + dy * sa, dy * ca - dx * sa);
        if p.wall != Wall::Same
            || p.h < 0.06
            || p.ash > 0.3
            || dx.hypot(dy) > 0.74 + 0.07 * noise((x + dx) * 5.0, (y + dy) * 5.0, 87)
        {
            return;
        }
        let (pu, pv) = ((u / 0.34 + 10.5).floor(), (v / 0.27 + 10.5).floor());
        let (fu, fv) = ((u / 0.34 + 10.5).fract(), (v / 0.27 + 10.5).fract());
        if fu < 0.06 || fv < 0.075 {
            p.c = mix(p.c, lin(0x6f8a3c), 0.6); // hedges between the plots
            p.h += 0.012;
            return;
        }
        let plot = hash(pu as i32, pv as i32, first);
        let along = if plot & 1 == 0 { u } else { v };
        let row = (along * 95.0).sin();
        p.c = scale(
            crops[(plot >> 3) as usize % crops.len()],
            0.92 + 0.16 * row + 0.08 * noise((x + dx) * 60.0, (y + dy) * 60.0, 88),
        );
        p.h += 0.007 + 0.005 * row;
    });
    house(g, hx, hy, turn, 0.085, 0.055, 0.075, 0.06, lin(0xa8482e), Wall::Plaster);
    // the mill's tower; its sails turn in the map itself
    if let Some(z) = g.height_at(mx, my).map(|p| p.h).filter(|h| *h > 0.05) {
        drum(g, mx, my, 0.045, z + 0.17, lin(0xe6dcc4), Wall::Stone);
        cone(g, mx, my, 0.056, z + 0.17, 0.07, lin(0x7a4a30));
    }
}

// ------------------------------------------------------------------ settlements
fn house(g: &mut Grid, x: f32, y: f32, a: f32, u: f32, v: f32, tall: f32, roof: f32, c: Rgb, wall: Wall) {
    let Some(z) = g.height_at(x, y).filter(|p| p.h > 0.045 && p.wall == Wall::Same).map(|p| p.h) else { return };
    let (ca, sa) = (a.cos(), a.sin());
    let (eu, ev) = (u + 0.008, v + 0.010);
    g.stamp(x, y, eu.hypot(ev), |dx, dy| {
        let (p, q) = (dx * ca + dy * sa, dy * ca - dx * sa);
        if p.abs() > eu || q.abs() > ev {
            return None;
        }
        let up = 1.0 - q.abs() / ev;
        let tile = 0.88 + 0.16 * ((q.abs() * 130.0).fract() - 0.5) + 0.07 * (p * 210.0).sin();
        let ridge = if up > 0.90 { 1.25 } else { 1.0 };
        Some((z + tall + roof * up, scale(c, tile * ridge), wall))
    });
}
fn tent(g: &mut Grid, x: f32, y: f32, a: f32, c: Rgb) {
    house(g, x, y, a, 0.125, 0.105, 0.012, 0.200, c, Wall::Cloth);
}
fn tower(g: &mut Grid, x: f32, y: f32, r: f32, tall: f32, c: Rgb) {
    let Some(z) = g.height_at(x, y).map(|p| p.h).filter(|h| *h > 0.045) else { return };
    drum(g, x, y, r, z + tall, lin(0xcfc6b2), Wall::Stone);
    cone(g, x, y, r * 1.22, z + tall, r * 2.4, c);
}
/// How worn the ground is at a settlement of this size, 0..1, by the distance from its middle.
pub fn worn(level: u8, dx: f32, dy: f32) -> f32 {
    let r = 0.36 + 0.065 * f32::from(level);
    0.80 * (1.0 - smooth(r - 0.16, r + 0.18, dx.hypot(dy - 0.05) + 0.16 * noise(dx * 4.5 + 3.0, dy * 4.5, 89)))
}

/// A hex kept open for a settlement: grass, a trodden middle, trees only at its edge.
fn clearing(g: &mut Grid, land: &Land, look: &Look, x: f32, y: f32, c: &Cell, d: &mut Dice) {
    let earth = mix(look.soil, look.grass2, 0.45);
    g.tint(x, y, 0.8, earth, |dx, dy| {
        0.40 * (1.0 - smooth(0.15, 0.62, dx.hypot(dy) + 0.2 * noise((x + dx) * 4.0, (y + dy) * 4.0, 88)))
    });
    for _ in 0..6 + look.stray {
        let (a, r) = (d.span(2.75, 6.65), d.span(0.86, 0.97)); // never in front of the person's view of it
        let (tx, ty) = (x + a.cos() * r, y + a.sin() * r);
        let (kind, leaf) = d.pick(&[
            (look.trees[0], look.leaves[0]),
            (look.trees[1], look.leaves[1]),
            (look.trees[2], look.leaves[2]),
        ]);
        let (size, turn) = (d.span(0.7, 1.0), d.span(0.0, 6.0));
        if land
            .cells
            .get(&hex_at(tx, ty))
            .is_some_and(|n| n.biome != Nature::Cinder && (!n.clear || (n.q, n.r) == (c.q, c.r)))
        {
            tree(g, kind, tx, ty, size, leaf, turn, look.snow);
        }
    }
}

/// A settlement around (0, 0), on ground already laid flat. The front middle stays free: the unit stands there.
pub fn town(g: &mut Grid, t: Town) {
    let (x, y) = (0.0, 0.0);
    let level = t.level.min(5);
    let d = &mut Dice { seed: 77 + 31 * u32::from(t.kind) + 7 * u32::from(level), n: 0 };
    let accent = mix(lin(t.accent), lin(0xb0523a), 0.14);
    let z0 = g.height_at(x, y).map_or(0.1, |p| p.h);
    if level == 0 {
        let side = if t.kind == 0 { 1.0 } else { -1.0 }; // the tents trade places, the fire stays by the unit's right hand
        tent(g, -0.36 * side, -0.24, 1.57 + 0.42 * side, accent);
        tent(g, 0.32 * side, -0.36, 1.57 - 0.38 * side, lin(0xe8dcbb));
        if t.kind == 1 {
            tent(g, -0.58, 0.02, 1.9, accent);
        }
        for i in 0..8 {
            let a = i as f32 / 8.0 * std::f32::consts::TAU;
            drum(g, FIRE.0 + a.cos() * 0.055, FIRE.1 + a.sin() * 0.055, 0.016, z0 + 0.022, lin(0x8f8a82), Wall::Same);
        }
        slab(g, FIRE.0, FIRE.1, 0.6, 0.036, 0.010, z0 + 0.030, lin(0x5a3d26), Wall::Same);
        slab(g, FIRE.0, FIRE.1, -0.7, 0.036, 0.010, z0 + 0.036, lin(0x6b4a2e), Wall::Same);
        for (i, r) in [(0.10, 0.030), (0.16, 0.026), (0.13, 0.024)].iter().enumerate() {
            drum(g, 0.60 * side - r.0 * side, -0.24 + i as f32 * 0.055, r.1, z0 + 0.06, lin(0x8a5f38), Wall::Same); // barrels
        }
        return;
    }
    if level >= 4 {
        walls(g, x, y, accent);
    }
    let want = [0, 4, 7, 11, 14, 17][level as usize];
    let mut spots: Vec<(f32, f32, f32)> = Vec::new();
    for i in -4i32..=4 {
        for j in -4i32..=4 {
            let (hx, hy) = (
                i as f32 * 0.232 + d.span(-0.035, 0.035) + if j & 1 == 0 { 0.0 } else { 0.115 },
                j as f32 * 0.205 + d.span(-0.025, 0.025),
            );
            let clear = (hx / 0.44).powi(2) + ((hy - 0.44) / 0.46).powi(2) > 1.0;
            if clear && hx.hypot(hy) < 0.70 {
                spots.push((hx, hy, hx.hypot(hy + 0.30) + d.span(0.0, 0.10)));
            }
        }
    }
    spots.sort_by(|a, b| a.2.total_cmp(&b.2));
    let grand = level >= 3;
    for (i, &(hx, hy, _)) in spots.iter().skip(usize::from(grand)).take(want).enumerate() {
        let a = d.pick(&[0.0, 0.22, -0.28, 1.45, 1.75]) + d.span(-0.08, 0.08);
        let (s, tone) = (d.span(0.88, 1.18) * if level < 3 { 1.14 } else { 1.0 }, d.span(0.82, 1.16));
        let roof = if i % 4 == 3 { lin(0x9a6f48) } else { accent };
        house(g, hx, hy, a, 0.098 * s, 0.068 * s, 0.088 * s, 0.076 * s, scale(roof, tone), Wall::Plaster);
    }
    if !grand {
        return;
    }
    let (kx, ky) = (spots[0].0, spots[0].1);
    if level >= 5 {
        slab(g, kx, ky, 0.0, 0.135, 0.105, z0 + 0.25, lin(0xd6cdb8), Wall::Stone);
        for (sx, sy) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
            let (tx, ty) = (kx + sx * 0.135, ky + sy * 0.105);
            drum(g, tx, ty, 0.046, z0 + 0.33, lin(0xcfc6b2), Wall::Stone);
            cone(g, tx, ty, 0.058, z0 + 0.33, 0.13, accent);
        }
        drum(g, kx, ky, 0.062, z0 + 0.42, lin(0xd9d0bc), Wall::Stone);
        cone(g, kx, ky, 0.076, z0 + 0.42, 0.17, accent);
    } else {
        // a hall with its bell tower
        g.stamp(kx, ky, 0.16, |dx, dy| {
            (dx.abs() < 0.075 && dy.abs() < 0.125)
                .then(|| (z0 + 0.13 + 0.085 * (1.0 - dx.abs() / 0.075), accent, Wall::Plaster))
        });
        drum(g, kx, ky - 0.11, 0.050, z0 + 0.34, lin(0xd9d0bc), Wall::Stone);
        cone(g, kx, ky - 0.11, 0.062, z0 + 0.34, 0.15, accent);
    }
}
/// Where a camp's fire burns, from the hex's middle.
pub const FIRE: (f32, f32) = (0.40, 0.16);
fn walls(g: &mut Grid, x: f32, y: f32, accent: Rgb) {
    let stone = lin(0xc4baa4);
    let r = 0.79;
    let base = g.height_at(x, y).map_or(0.1, |p| p.h);
    g.stamp(x, y, r + 0.04, |dx, dy| {
        let (d, a) = (dx.hypot(dy), dy.atan2(dx));
        if (d - r).abs() > 0.022 || (a - 1.57).abs() < 0.20 {
            return None; // the gate looks south, to the person
        }
        let tooth = if (a * 38.0).sin() > 0.0 { 0.016 } else { 0.0 };
        Some((base + 0.082 + tooth, stone, Wall::Stone))
    });
    for a in [1.30f32, 1.84, 3.4, 4.71, 6.02] {
        tower(g, x + a.cos() * r, y + a.sin() * r, 0.045, 0.14, accent);
    }
}

// ------------------------------------------------------------------ roads and the hearth
fn roads(g: &mut Grid, land: &Land, c: &Cell) {
    let settled = |c: &Cell| (c.clear || c.hearth) && c.biome != Nature::Cinder;
    if !settled(c) {
        return;
    }
    let (x, y) = centre(c.q, c.r);
    // one way out of every settlement, to the neighbour with the lowest seed: tracks, never a web
    let near: Vec<&Cell> =
        DIRS.iter().filter_map(|d| land.cells.get(&(c.q + d.0, c.r + d.1))).filter(|n| settled(n)).collect();
    let goal =
        near.iter().find(|n| n.hearth).or_else(|| near.iter().filter(|n| n.seed < c.seed).min_by_key(|n| n.seed));
    if let Some(n) = goal {
        let (nx, ny) = centre(n.q, n.r);
        let (mx, my, len) = ((x + nx) / 2.0, (y + ny) / 2.0, (nx - x).hypot(ny - y));
        let (ux, uy) = ((nx - x) / len, (ny - y) / len);
        g.tint(mx, my, len / 2.0 + 0.05, lin(0xc2a273), |dx, dy| {
            let along = dx * ux + dy * uy;
            let bend = 0.055 * ((along * 4.2 + x).sin()) + 0.02 * noise((mx + dx) * 9.0, (my + dy) * 9.0, 90);
            let off = (dy * ux - dx * uy - bend).abs();
            0.92 * (1.0 - smooth(0.034, 0.055, off)) * (1.0 - smooth(len / 2.0 - 0.05, len / 2.0, along.abs()))
        });
    }
}
fn plaza(g: &mut Grid, x: f32, y: f32) {
    let z = g.height_at(x, y).map_or(0.1, |p| p.h);
    let (pale, warm) = (lin(0xd9cfb8), lin(0xc2ae88));
    g.stamp(x, y, 0.76, |dx, dy| {
        let (r, a) = (dx.hypot(dy), dy.atan2(dx));
        if r > 0.74 {
            return None;
        }
        let ring = (r / 0.105).floor();
        let slab = (a / std::f32::consts::TAU + 0.5 + ring * 0.13).rem_euclid(1.0) * (3.0 + ring * 4.0);
        let joint = (r / 0.105).fract() < 0.09 || slab.fract() < 0.035 + 0.01 / r.max(0.05);
        let tone = 0.90 + 0.18 * unit(hash(slab as i32, ring as i32, 5));
        let step = if r < 0.20 {
            0.085
        } else if r < 0.29 {
            0.055
        } else if r < 0.38 {
            0.028
        } else {
            0.010
        };
        Some((z + step, scale(if joint { warm } else { pale }, if joint { 0.62 } else { tone }), Wall::Marble))
    });
    for i in 0..12 {
        let a = (i as f32 + 0.5) / 12.0 * std::f32::consts::TAU;
        if (a - 1.57).abs() < 0.5 {
            continue; // open toward the person
        }
        let (px, py) = (x + a.cos() * 0.62, y + a.sin() * 0.62);
        drum(g, px, py, 0.040, z + 0.035, pale, Wall::Marble);
        drum(g, px, py, 0.026, z + 0.27, pale, Wall::Marble);
        drum(g, px, py, 0.036, z + 0.29, lin(0xe9e0ca), Wall::Marble);
    }
}
