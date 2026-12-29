//! The volcano in the middle of the island: a squat cone of basalt with a torn rim, seen from as high as the land,
//! so that it covers its seven hexes. It is a height over the ground, worked out once and looked up from then on.
use super::add;
use crate::crew::{around, bend};
use crate::figure::{Edge, Model, Shot, Stuff, V, render_to};
use crate::look::{Rgb, lin, mix};
use crate::noise::{fbm, noise, ridged, smooth};
use crate::render::Image;
use std::sync::LazyLock;

/// Its picture's square, how far down it the middle of its ground lies, and how far down the middle of its rim.
/// The cone is 2.6 wide, which is three hexes: one unit here is two of the map's.
pub const SPAN: f32 = 2.75;
const MID: f32 = 0.05;
pub const FOOT: f32 = 0.5 + MID / SPAN;
pub const RIM_AT: f32 = FOOT - HIGH * 0.6 / SPAN;
const RISE: f32 = 53.13; // the map's tilt of 0.8, so a height is seen at 0.6 of its length
const RIM: f32 = 0.340;
const WIDE: f32 = 1.300;
const HIGH: f32 = 0.860;

const CELLS: usize = 900;
const HALF: f32 = 1.45;
const DRY: f32 = 4.0;
/// Height, how far from the middle of the nearest stream (1 is its bank), how far down it (0 at the rim, 1 at its
/// end), how far from the crater's middle (1 is the rim).
static RELIEF: LazyLock<Vec<[f32; 4]>> = LazyLock::new(|| {
    (0..CELLS * CELLS)
        .map(|i| {
            let at = |k: usize| (k as f32 / (CELLS - 1) as f32 * 2.0 - 1.0) * HALF;
            relief(at(i % CELLS), at(i / CELLS))
        })
        .collect()
});

/// The streams: the angle each leaves the rim at (0 is toward the viewer), how wide, how far it runs, its bends.
const STREAMS: [(f32, f32, f32, f32); 5] = [
    (-4.0, 0.074, 1.00, 1.0),
    (33.0, 0.052, 0.80, 5.0),
    (-42.0, 0.058, 0.88, 9.0),
    (76.0, 0.042, 0.62, 13.0),
    (-86.0, 0.040, 0.56, 17.0),
];

fn relief(x: f32, z: f32) -> [f32; 4] {
    let (r, a) = (x.hypot(z), x.atan2(z));
    let torn = RIM + 0.030 * noise(a * 1.3 + 40.0, 0.0, 3) + 0.012 * noise(a * 4.0, 7.0, 4);
    let out = ((r - torn) / (WIDE - torn)).clamp(0.0, 1.0);
    // ribs run down from the rim and widen on their way
    let warp = 0.35 * fbm(x * 2.2 + 5.0, z * 2.2, 21, 3);
    let (dx, dz) = (x / r.max(0.05), z / r.max(0.05));
    let ribs = ridged(dx * 2.6 + warp + 3.0, dz * 2.6 + warp, 8, 2);
    let crags = ridged(x * 3.4 + warp, z * 3.4 + 9.0, 12, 4);
    let slope = (1.0 - out).powf(1.55);
    let rough = smooth(0.0, 0.10, out) * smooth(1.0, 0.45, out);
    let rim = 0.060 * noise(a * 1.9 + 20.0, 3.0, 30) + 0.035 * noise(a * 5.0, 9.0, 31);
    let mut h = HIGH * slope + rough * (0.230 * (ribs - 0.45) + 0.150 * (crags - 0.40)) + rim * smooth(0.45, 0.0, out);
    h += 0.030 * smooth(0.6, 1.0, out) * (crags - 0.3);
    let k = r / torn;
    if k < 1.0 {
        h = h - 0.420 * (1.0 - k.powi(4)) + 0.030 * noise(x * 14.0, z * 14.0, 6) * k;
    }
    let (mut bank, mut down) = (DRY, 0.0);
    for (at, wide, far, seed) in STREAMS {
        let bend = 0.110 * noise(r * 3.2 + seed, seed, 50) * smooth(0.0, 0.3, out) + 0.030 * noise(r * 9.0, seed, 51);
        let off = (a - at.to_radians() + std::f32::consts::PI).rem_euclid(std::f32::consts::TAU) - std::f32::consts::PI;
        let w = wide * (0.70 + 0.8 * out) * (1.0 + 0.35 * noise(r * 7.0, seed, 52));
        if off.abs() > 1.2 || k < 0.95 {
            continue;
        }
        let near = (off * r + bend).abs() / w;
        h -= 0.045 * smooth(2.0, 0.7, near) * smooth(far, far * 0.8, out);
        if near < bank {
            (bank, down) = (near, out / far);
        }
    }
    [h.max(-0.02), bank, down, k]
}
fn look_up(p: V) -> [f32; 4] {
    let at = |v: f32| ((v / HALF * 0.5 + 0.5) * (CELLS - 1) as f32).clamp(0.0, (CELLS - 2) as f32 + 0.999);
    let (x, z) = (at(p[0]), at(p[2]));
    let (i, j) = (x as usize, z as usize);
    let (u, v) = (x - i as f32, z - j as f32);
    let cell = |a: usize, b: usize| RELIEF[(j + b) * CELLS + i + a];
    let (a, b, c, d) = (cell(0, 0), cell(1, 0), cell(0, 1), cell(1, 1));
    std::array::from_fn(|k| (a[k] * (1.0 - u) + b[k] * u) * (1.0 - v) + (c[k] * (1.0 - u) + d[k] * u) * v)
}

/// How it burns: calm, smoking, and fire in the two states it pulses between. `level` is how far under the rim its
/// pool stands, `wide` and `far` how much of its streams runs, `crust` how much of the lava has gone dark.
struct Burn {
    level: f32,
    wide: f32,
    far: f32,
    crust: f32,
    heat: f32,
    glow: f32,
    lights: f32,
    shift: f32,
}
const FIRE: Burn =
    Burn { level: 0.150, wide: 1.00, far: 1.05, crust: 0.34, heat: 1.0, glow: 1.20, lights: 1.0, shift: 0.0 };
const BURNS: [Burn; 4] = [
    Burn { level: 0.330, wide: 0.42, far: 0.52, crust: 0.88, heat: 0.40, glow: 0.12, lights: 0.0, shift: 0.0 },
    Burn { level: 0.210, wide: 0.80, far: 0.86, crust: 0.42, heat: 0.74, glow: 0.70, lights: 0.45, shift: 0.0 },
    FIRE,
    Burn { wide: 1.10, glow: 1.55, crust: 0.26, shift: 0.7, ..FIRE },
];

fn height<const MOOD: usize>(at: [f32; 4]) -> f32 {
    if at[3] < 1.0 { at[0].max(HIGH - BURNS[MOOD].level) } else { at[0] }
}
fn away<const MOOD: usize>(p: V) -> f32 {
    if p[1] > 1.02 { p[1] - 0.98 } else { (p[1] - height::<MOOD>(look_up(p))) * 0.46 }
}

fn rock(p: V, h: f32) -> Rgb {
    let grain = fbm(p[0] * 9.0, p[2] * 9.0 + p[1] * 6.0, 70, 3);
    let c = mix(lin(0x3a363e), lin(0x6b6268), smooth(-0.35, 0.45, grain));
    let ash = mix(c, lin(0x8b7d7c), 0.55 * smooth(HIGH * 0.62, HIGH, h));
    mix(lin(0x38353d), ash, smooth(-0.05, 0.30, h))
}
fn skin<const MOOD: usize>(p: V) -> (Rgb, f32) {
    let (b, at) = (&BURNS[MOOD], look_up(p));
    let pool = at[3] < 1.0 && at[0] < HIGH - b.level;
    let flow = noise(p[0] * 11.0 + b.shift, p[2] * 9.0 - b.shift * 1.4, 80);
    let runs = smooth(b.wide, b.wide * 0.55, at[1])
        * smooth(b.far, b.far - 0.22, at[2])
        * if at[3] < 0.97 { 0.0 } else { 1.0 };
    let on = if pool { 1.0 } else { runs };
    let dark = smooth(0.62 - 1.25 * b.crust, 0.86 - 1.25 * b.crust, flow) * if pool { 0.90 } else { 0.70 };
    // it cools on its way down
    let heat = b.heat
        * (0.45 + 0.55 * on)
        * (1.0 - dark)
        * if pool { 1.0 } else { 1.0 - 0.60 * smooth(b.far * 0.35, b.far, at[2]) };
    let c = if heat < 0.5 {
        mix(lin(0x3a1213), lin(0xc92c0c), heat / 0.5)
    } else {
        mix(lin(0xc92c0c), lin(0xff8f2a), (heat - 0.5) / 0.5)
    };
    // the rock beside it takes its light
    let lit = b.lights
        * if at[3] < 1.0 {
            smooth(0.40, 0.0, at[0] - HIGH + b.level)
        } else {
            smooth(b.wide + 1.7, b.wide, at[1]) * smooth(b.far + 0.1, b.far - 0.2, at[2]) * 0.55
        };
    (
        mix(mix(rock(p, at[0]), lin(0xb5401a), 0.55 * lit), c, smooth(0.10, 0.45, on)),
        b.glow * heat * smooth(0.10, 0.45, on) + 0.35 * lit * (1.0 - on),
    )
}

/// Solid in the middle, gone at the foot, with a ragged edge.
fn fading(p: V) -> f32 {
    let r = p[0].hypot(p[2]) + 0.10 * fbm(p[0] * 4.0, p[2] * 4.0, 90, 3);
    if p[1] > 0.45 { 1.0 } else { smooth(1.27, 0.98, r) }
}
fn veil(p: V, _: &Stuff) -> f32 {
    fading(p)
}
/// Only what glows, as strongly as it does.
fn embers(p: V, s: &Stuff) -> f32 {
    fading(p) * smooth(0.45, 1.1, s.glow)
}

pub fn peak(i: usize, px: usize) -> Image {
    let mut m = Model::default();
    let (away, paint) = [
        (away::<0> as fn(V) -> f32, skin::<0> as fn(V) -> (Rgb, f32)),
        (away::<1>, skin::<1>),
        (away::<2>, skin::<2>),
        (away::<2>, skin::<2>),
        (away::<3>, skin::<3>),
    ][i];
    m.form([0.0; 3], 2.1, away, Stuff { gloss: 0.14, paint: Some(paint), ..Stuff::matt([0.1; 3]) });
    if i >= 2 {
        fountain(&mut m, if i == 4 { 1.0 } else { 0.0 });
    }
    m.quick();
    render_to(
        &m,
        Shot { rise: RISE, yaw: 0.0, mid: MID, span: SPAN, ground: false },
        px,
        Edge::Bare(if i < 3 { veil } else { embers }),
    )
}

/// Lava thrown up out of the crater: thin jets that bend over and break into drops, each beat a little higher.
fn fountain(m: &mut Model, beat: f32) {
    let root = [0.0, HIGH - 0.13, 0.0];
    let jet = Stuff { gloss: 0.0, ..Stuff::glowing(lin(0xffa23c), 1.7) }.fading(1, 0.06, 0.42, lin(0xf04a14));
    for (n, (x, z, _)) in around(9, 1.0, 12.0).enumerate() {
        let (far, up) = (
            [0.13, 0.05, 0.17, 0.08, 0.12, 0.03, 0.18, 0.07, 0.11][n],
            [0.34, 0.62, 0.27, 0.50, 0.40, 0.74, 0.30, 0.56, 0.38][n] * (1.0 + 0.12 * beat * [1.0, -0.6, 0.8][n % 3]),
        );
        let at = |t: f32, y: f32| add(root, [x * (0.07 + far * t), up * y, z * (0.07 + far * t)]);
        bend(
            m,
            &[(at(0.0, 0.0), 0.034), (at(0.35, 0.60), 0.024), (at(0.85, 0.96), 0.015), (at(1.45, 0.94), 0.004)],
            jet,
        );
        for (k, d) in [0.05f32, 0.13, 0.23].into_iter().enumerate() {
            // the drops it breaks into
            let o = add(at(1.45 + 0.35 * k as f32 + 0.2 * beat, 0.94), [0.0, -d * (0.6 + 0.5 * beat), 0.0]);
            m.rod(
                o,
                add(o, [-x * 0.012, 0.034, -z * 0.012]),
                0.013 - 0.002 * k as f32,
                0.003,
                Stuff { gloss: 0.0, ..Stuff::glowing(lin(0xf4561a), 1.5) },
            );
        }
    }
}
