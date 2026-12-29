//! Seeded gradient noise: the same input gives the same land on every machine.

pub fn hash(x: i32, y: i32, seed: u32) -> u32 {
    let mut h =
        (x as u32).wrapping_mul(0x9e37_79b1) ^ (y as u32).wrapping_mul(0x85eb_ca6b) ^ seed.wrapping_mul(0xc2b2_ae35);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2c1b_3c6d);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297a_2d39);
    h ^ (h >> 15)
}

pub fn unit(h: u32) -> f32 {
    (h >> 8) as f32 / 16_777_216.0
}

const GRAD: [(f32, f32); 8] = [
    (1.0, 0.0),
    (0.7071, 0.7071),
    (0.0, 1.0),
    (-0.7071, 0.7071),
    (-1.0, 0.0),
    (-0.7071, -0.7071),
    (0.0, -1.0),
    (0.7071, -0.7071),
];

/// Gradient noise, about -1..1.
pub fn noise(x: f32, y: f32, seed: u32) -> f32 {
    let (fx, fy) = (x.floor(), y.floor());
    let (ix, iy) = (fx as i32, fy as i32);
    let (dx, dy) = (x - fx, y - fy);
    let corner = |ox: i32, oy: i32| {
        let g = GRAD[(hash(ix + ox, iy + oy, seed) & 7) as usize];
        g.0 * (dx - ox as f32) + g.1 * (dy - oy as f32)
    };
    let fade = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v) = (fade(dx), fade(dy));
    let a = corner(0, 0) + u * (corner(1, 0) - corner(0, 0));
    let b = corner(0, 1) + u * (corner(1, 1) - corner(0, 1));
    (a + v * (b - a)) * 1.5
}

/// Noise over a tile that meets itself at its edges: `u` and `v` run 0..1 across it, `nx` and `ny` are
/// how many bumps fit each way.
pub fn tiled(u: f32, v: f32, nx: f32, ny: f32, seed: u32) -> f32 {
    let (x, y) = (u.rem_euclid(1.0) * nx, v.rem_euclid(1.0) * ny);
    let blend = |t: f32| t * t * (3.0 - 2.0 * t);
    let (u, v) = (blend(x / nx), blend(y / ny));
    let at = |ox: f32, oy: f32| noise(x - ox, y - oy, seed);
    let (a, b) = (at(0.0, 0.0) * (1.0 - u) + at(nx, 0.0) * u, at(0.0, ny) * (1.0 - u) + at(nx, ny) * u);
    let keep = ((1.0 - u).powi(2) + u * u).sqrt() * ((1.0 - v).powi(2) + v * v).sqrt(); // a blend of two is quieter than one
    (a * (1.0 - v) + b * v) / keep
}

pub fn fbm(x: f32, y: f32, seed: u32, octaves: u32) -> f32 {
    let (mut sum, mut amp, mut freq) = (0.0, 0.5, 1.0);
    for o in 0..octaves {
        sum += amp * noise(x * freq, y * freq, seed.wrapping_add(o * 101));
        amp *= 0.5;
        freq *= 2.03;
    }
    sum
}

/// Sharp ridges, 0..1: mountains.
pub fn ridged(x: f32, y: f32, seed: u32, octaves: u32) -> f32 {
    let (mut sum, mut amp, mut freq, mut weight) = (0.0, 0.5, 1.0, 1.0);
    for o in 0..octaves {
        let n = 1.0 - noise(x * freq, y * freq, seed.wrapping_add(o * 131)).abs();
        let n = n * n * weight;
        weight = (n * 1.6).clamp(0.0, 1.0);
        sum += n * amp;
        amp *= 0.5;
        freq *= 2.1;
    }
    sum
}

pub fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
