//! Air (Messages): a thunderhead on a whirl of wind, lightning standing out of it. Angry it goes nearly black.
use super::{Age, Mood, add, billow, both, hollow, mix_hex};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::lin;

const LIGHT: u32 = 0xffd9ec;
const BOLT: [[f32; 2]; 7] =
    [[-0.12, 0.0], [0.10, 0.0], [0.05, 0.40], [0.23, 0.40], [0.02, 1.0], [0.03, 0.56], [-0.18, 0.56]];
/// Rose above, plum below; `y` is where the part stands.
fn vapour(s: &Mood, y: f32) -> Stuff {
    let (top, low) = (mix_hex(0xbe6b97, 0x7d5088, 0.90 * s.rage), mix_hex(0x54285c, 0x2c183f, 0.90 * s.rage));
    Stuff { gloss: 0.04, ..Stuff::matt(top).fading(1, 0.94 - y, 0.44 - y, low) }
}
/// `y` is how high it is in the whole.
fn puff(m: &mut Model, s: &Mood, o: V, r: V, turn: f32, y: f32) {
    let c = vapour(s, y);
    let c = Stuff { fade: c.fade.map(|f| crate::figure::Fade { from: f.from / r[1], to: f.to / r[1], ..f }), ..c };
    m.within(Place::at(o, [0.0, turn, 0.0]).sized(r), |m| {
        m.form([0.0; 3], 1.10, billow, c).melt(0.022);
    });
}
fn bolt(m: &mut Model, s: &Mood, o: V, turn: V, k: f32) {
    m.within(Place::at(o, turn).sized([k; 3]), |m| {
        m.plate(
            [0.0; 3],
            &BOLT,
            0.075,
            0.0,
            Stuff { gloss: 0.4, ..Stuff::glowing(lin(0xffcf5a), 0.55 + 1.5 * s.rage) },
        );
    });
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.74,
        Age::Grown => 0.98,
        Age::Boss => 1.10,
    };
    let (boss, sway) = (age == Age::Boss, s.sway());
    let float = if s.asleep() { -0.16 } else { 0.05 * sway };
    m.within(Place::HOME.sized([size; 3]), |m| {
        // the whirl it rides on, narrow at the ground
        if !s.asleep() {
            m.cone([s.ahead[0] * 0.4, 0.200, 0.0], 0.050, 0.215, 0.165, vapour(s, 0.50));
            for (i, (y, r)) in
                [(0.035, 0.075), (0.095, 0.115), (0.160, 0.160), (0.230, 0.205), (0.305, 0.250)].into_iter().enumerate()
            {
                let a = i as f32 * 1.9 + sway * 1.4;
                m.within(
                    Place::at(
                        [a.cos() * 0.035 + s.ahead[0] * y * 2.0, y, a.sin() * 0.035],
                        [9.0 * a.sin(), 0.0, 9.0 * a.cos()],
                    ),
                    |m| {
                        m.ring([0.0; 3], r * 0.80, r * 0.24, vapour(s, 0.66 - 0.16 * (i % 2) as f32));
                    },
                );
            }
        }
        m.within(Place { o: add(s.ahead, [0.0, float, 0.0]), ..Place::at([0.0; 3], s.lean) }, |m| {
            puff(m, s, [0.0, 0.580, 0.0], [0.350, 0.240, 0.345], 10.0, 0.62);
            let head: &[(f32, f32, f32, f32, f32)] = if boss {
                &[
                    (0.02, 0.890, -0.10, 0.220, 20.0),
                    (-0.225, 0.815, -0.07, 0.195, 40.0),
                    (0.250, 0.805, -0.07, 0.200, 80.0),
                    (-0.350, 0.660, -0.03, 0.175, 10.0),
                    (0.360, 0.655, -0.03, 0.175, 60.0),
                    (-0.500, 0.745, -0.06, 0.140, 0.0),
                    (0.515, 0.740, -0.06, 0.145, 30.0),
                    (-0.115, 0.985, -0.13, 0.130, 70.0),
                    (0.165, 0.975, -0.13, 0.125, 50.0),
                ]
            } else {
                &[
                    (0.02, 0.830, -0.09, 0.195, 20.0),
                    (-0.190, 0.760, -0.06, 0.165, 40.0),
                    (0.210, 0.750, -0.06, 0.170, 80.0),
                    (-0.310, 0.630, -0.03, 0.145, 10.0),
                    (0.320, 0.625, -0.03, 0.145, 60.0),
                    (-0.095, 0.915, -0.12, 0.110, 70.0),
                ]
            };
            for &(x, y, z, r, turn) in head {
                puff(m, s, [x, y + 0.012 * sway * x.signum(), z], [r, r * 0.86, r * 0.94], turn, y);
            }
            let horn = s.roused(1.0, 1.30);
            match age {
                Age::Pup => bolt(m, s, [0.07, 0.990, -0.10], [0.0, 0.0, -12.0], 0.24 * horn),
                Age::Grown => both(m, |m, _| bolt(m, s, [0.215, 0.860, -0.08], [0.0, 0.0, -28.0], 0.31 * horn)),
                Age::Boss => both(m, |m, _| {
                    bolt(m, s, [0.200, 1.040, -0.13], [0.0, 0.0, -18.0], 0.27 * horn);
                    bolt(m, s, [0.500, 0.840, -0.06], [0.0, 0.0, -36.0], 0.30 * horn);
                }),
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand = s.fist(i, [0.580, 0.340, 0.130], [0.640, 0.760, 0.100]);
                    let k = if boss { 1.18 } else { 1.0 };
                    puff(m, s, hand, [0.140 * k, 0.126 * k, 0.136 * k], 30.0, 0.70);
                    puff(m, s, add(hand, [0.080 * k, -0.055 * k, -0.03]), [0.094 * k; 3], 0.0, 0.56);
                    puff(m, s, add(hand, [-0.075 * k, -0.050 * k, 0.05]), [0.080 * k; 3], 70.0, 0.56);
                });
            }
            m.within(Place::at([0.0, 0.580, 0.0], s.gaze()), |m| {
                hollow(m, s, [0.0, 0.0, 0.350], [0.222, 0.098], LIGHT);
                for (x, r) in [(-0.255, 0.112), (0.258, 0.108)] {
                    puff(m, s, [x, -0.030, 0.215], [r, r * 1.10, r * 1.05], 20.0, 0.60);
                }
                puff(m, s, [0.0, 0.172 - 0.042 * s.rage, 0.170], [0.325, 0.090, 0.225], 28.0, 0.76);
            });
        });
    });
}
