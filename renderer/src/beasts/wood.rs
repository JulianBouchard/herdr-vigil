//! Wood (Platform UI): what is left of a broken tree, something awake in its knothole; it grows branches again.
use super::{Age, Mood, add, blend, both, hollow, limb, shard, stone};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::{Rgb, lin, mix};
use crate::noise::{noise, smooth};

const LIGHT: u32 = 0xffe2a0;
const LEAF: [[f32; 2]; 9] = [
    [0.0, 0.0],
    [0.16, 0.16],
    [0.26, 0.40],
    [0.23, 0.66],
    [0.0, 1.0],
    [-0.23, 0.66],
    [-0.26, 0.40],
    [-0.16, 0.16],
    [-0.02, 0.0],
];
/// Long furrows up the trunk, never quite straight.
fn furrow(a: f32, y: f32) -> f32 {
    smooth(0.34, 0.10, (a * 5.5 + 2.6 * noise(a * 1.6 + 4.0, y * 3.4, 5)).sin().abs())
}
fn bark(p: V) -> (Rgb, f32) {
    (mix(lin(0xa88f6b), lin(0x4d3a29), 0.80 * furrow(p[0].atan2(p[2]), p[1])), 0.0)
}
/// The cut end of a log.
fn rings(p: V) -> (Rgb, f32) {
    let r = (p[0] * p[0] + p[2] * p[2]).sqrt();
    (mix(lin(0xd9b983), lin(0xa07a4b), smooth(0.1, 0.8, (r * 110.0).sin())), 0.0)
}
/// A piece of trunk with both ends cut.
fn log(m: &mut Model, o: V, turn: V, r: f32, half: f32) {
    m.within(Place::at(o, turn), |m| {
        m.cone([0.0; 3], r, r * 0.94, half, trunk());
        m.cone([0.0; 3], r * 0.80, r * 0.76, half + 0.012, Stuff { paint: Some(rings), ..plain(0xc9a873) });
    });
}
fn trunk() -> Stuff {
    Stuff { gloss: 0.12, paint: Some(bark), ..Stuff::matt([0.5; 3]) }
}
fn plain(hex: u32) -> Stuff {
    Stuff { gloss: 0.14, ..Stuff::matt(lin(hex)) }
}
fn leaf(m: &mut Model, s: &Mood, o: V, way: V, k: f32) {
    let c = lin(if s.rage > 0.0 { 0xf06a1c } else { 0x5f9a3c });
    m.within(Place::along(o, way, [0.0, 0.5, 1.0]).sized([k; 3]), |m| {
        m.plate([0.0; 3], &LEAF, 0.045, 0.9, Stuff { gloss: 0.30, ..Stuff::glowing(c, 0.06 + 0.7 * s.rage) });
    });
}
/// A branch with leaves at its end.
fn branch(m: &mut Model, s: &Mood, pts: &[(V, f32)], k: f32) {
    limb(m, pts, plain(0x77603f));
    let (tip, before) = (pts[pts.len() - 1].0, pts[pts.len() - 2].0);
    let way = crate::figure::unit(crate::figure::sub(tip, before));
    leaf(m, s, tip, way, k);
    leaf(m, s, blend(before, tip, 0.55), add(way, [0.9, 0.1, 0.35]), k * 0.82);
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.76,
        Age::Grown => 0.98,
        Age::Boss => 1.08,
    };
    let (boss, sway) = (age == Age::Boss, s.sway());
    let (r, high) = match age {
        Age::Pup => (0.285, 0.50),
        Age::Grown => (0.295, 0.60),
        Age::Boss => (0.375, 0.64),
    };
    m.within(Place::HOME.sized([size; 3]), |m| {
        for (i, a) in [35.0f32, 100.0, 160.0, 215.0, 290.0, 335.0].into_iter().enumerate() {
            // roots
            let (sn, c) = a.to_radians().sin_cos();
            let up = s.step[i % 2] * 0.6;
            limb(
                m,
                &[
                    ([c * r * 0.72, 0.160, sn * r * 0.72], 0.090),
                    ([c * r * 1.12, 0.060 + up, sn * r * 1.12], 0.066),
                    ([c * r * 1.55, 0.028 + up, sn * r * 1.55], 0.026),
                ],
                plain(0x7d6647),
            );
        }
        m.within(s.trunk(), |m| {
            m.cone([0.0, high * 0.5 + 0.03, 0.0], r * 1.08, r * 0.98, high * 0.5 - 0.03, trunk()).melt(0.05);
            m.egg([0.0, high * 0.50, 0.0], [r * 1.12, high * 0.40, r * 1.12], trunk()).melt(0.08);
            // broken off: splinters around the rim
            m.cone([0.0, high + 0.004, 0.0], r * 0.90, r * 0.84, 0.030, plain(0xcfae78));
            for (i, long) in
                [0.16f32, 0.27, 0.13, 0.21, 0.32, 0.15, 0.24, 0.12, 0.29, 0.18, 0.13].into_iter().enumerate()
            {
                let (sn, c) = (i as f32 * 0.5712 + 0.2).sin_cos();
                let way = [c * 0.16, 1.0, sn * 0.16];
                shard(
                    m,
                    [c * r * 0.88, high - 0.080, sn * r * 0.88],
                    way,
                    (long + 0.05) * (r / 0.30),
                    r * 0.215,
                    plain(if i % 2 == 0 { 0x8f7752 } else { 0x79613f }),
                );
                shard(
                    m,
                    [c * r * 0.76, high - 0.060, sn * r * 0.76],
                    way,
                    (long + 0.01) * (r / 0.30),
                    r * 0.200,
                    plain(0xcfae78),
                );
            }
            let top = high + 0.01;
            match age {
                Age::Pup => {
                    let o = [0.03 * sway, top + 0.165, 0.0];
                    limb(
                        m,
                        &[([0.0, top, 0.0], 0.030), ([0.012 * sway, top + 0.10, 0.0], 0.024), (o, 0.016)],
                        plain(0x77603f),
                    );
                    leaf(m, s, o, [0.95, 0.62 + 0.10 * sway, 0.12], 0.24);
                    leaf(m, s, o, [-0.75, 0.90 - 0.10 * sway, 0.12], 0.20);
                }
                Age::Grown => both(m, |m, i| {
                    branch(
                        m,
                        s,
                        &[
                            ([0.150, top - 0.02, -0.06], 0.052),
                            ([0.270, top + 0.15, -0.07], 0.040),
                            ([0.255 + 0.01 * sway, top + 0.31, -0.05], 0.022),
                        ],
                        if i == 0 { 0.23 } else { 0.20 },
                    )
                }),
                Age::Boss => both(m, |m, i| {
                    let k = if i == 0 { 1.0 } else { 0.90 };
                    branch(
                        m,
                        s,
                        &[
                            ([0.200, top - 0.02, -0.08], 0.074),
                            ([0.360, top + 0.16 * k, -0.08], 0.056),
                            ([0.350, top + 0.40 * k, -0.05], 0.026),
                        ],
                        0.25,
                    );
                    branch(
                        m,
                        s,
                        &[
                            ([0.340, top + 0.12 * k, -0.08], 0.048),
                            ([0.490, top + 0.16 * k, -0.04], 0.036),
                            ([0.580, top + 0.27 * k, -0.02], 0.020),
                        ],
                        0.21,
                    );
                }),
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand = s.fist(i, [0.520, 0.200, 0.150], [0.590, 0.700, 0.120]);
                    let k = if boss { 1.30 } else { 1.0 };
                    let from = [r * 0.90, high * 0.66, 0.0];
                    let elbow = add(blend(from, hand, 0.5), [0.060, 0.02, -0.02]);
                    limb(m, &[(from, 0.062 * k), (elbow, 0.046 * k), (hand, 0.056 * k)], plain(0x77603f));
                    log(m, hand, [62.0, 0.0, 14.0], 0.098 * k, 0.092 * k);
                });
            }
            m.within(Place::at([0.0, high * 0.60, 0.0], s.gaze()), |m| {
                let (z, k) = (r * 1.12, r / 0.295);
                hollow(m, s, [0.0, 0.0, z + 0.012], [0.200 * k, 0.096], LIGHT);
                stone(
                    m,
                    [0.0, 0.152 - 0.042 * s.rage, z - 0.110],
                    [0.285 * k, 0.074, 0.170],
                    [7.0, 24.0, 0.0],
                    plain(0x86704e),
                );
            });
        });
    });
}
