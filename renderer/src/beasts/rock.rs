//! Rock (Submissions): boulders that hold together by themselves, amethyst growing out of them. Its fists float.
use super::{Age, Face, Mood, both, face, ink, shard, stone};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::lin;

const LIGHT: u32 = 0xe2c6ff;
fn slate(hex: u32) -> Stuff {
    Stuff { gloss: 0.26, ..Stuff::matt(lin(hex)) }
}
fn amethyst(s: &Mood) -> Stuff {
    Stuff { gloss: 0.95, clear: 0.25, ..Stuff::glowing(lin(0xa66bff), 0.35 + 1.3 * s.rage) }
}
/// Crystals out of one place, the middle one longest.
fn cluster(m: &mut Model, s: &Mood, o: V, k: f32) {
    let k = k * s.roused(1.0, 1.18);
    for (way, long, wide) in [
        ([0.05, 1.0, 0.05], 0.340, 0.062),
        ([-0.55, 1.0, 0.10], 0.240, 0.050),
        ([0.60, 1.0, 0.05], 0.225, 0.048),
        ([0.10, 1.0, 0.75], 0.170, 0.042),
    ] {
        shard(m, o, way, long * k, wide * k, amethyst(s));
    }
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.74,
        Age::Grown => 0.98,
        Age::Boss => 1.12,
    };
    let boss = age == Age::Boss;
    m.within(Place::HOME.sized([size; 3]), |m| {
        both(m, |m, i| {
            stone(m, [0.185, 0.070 + s.step[i], 0.050], [0.135, 0.085, 0.165], [0.0, 25.0, 0.0], slate(0x5c5084));
        });
        m.within(s.trunk(), |m| {
            stone(m, [0.0, 0.420, 0.0], [0.415, 0.355, 0.350], [0.0, 14.0, 0.0], slate(0x8272b4));
            m.within(Place::at([0.0, 0.430, 0.0], s.gaze()), |m| {
                // the eyes lie in a cleft
                m.slab([0.0, 0.022, 0.300], [0.235, 0.098, 0.060], 0.060, ink());
                stone(
                    m,
                    [0.0, 0.215 - 0.050 * s.rage, 0.200],
                    [0.290, 0.085, 0.165],
                    [8.0 - 6.0 * s.rage, 40.0, 0.0],
                    slate(0x9384c6),
                );
                face(
                    m,
                    s,
                    Place::at([0.0, 0.018, 0.366], [0.0; 3]),
                    Face { gap: 0.105, r: 0.058, bow: 0.8, light: LIGHT, mouth: 0.0, chin: 0.0 },
                );
            });
            match age {
                Age::Pup => cluster(m, s, [0.06, 0.690, -0.06], 0.86),
                Age::Grown => {
                    cluster(m, s, [0.12, 0.700, -0.08], 1.0);
                    cluster(m, s, [-0.24, 0.610, -0.10], 0.66);
                }
                Age::Boss => both(m, |m, i| {
                    stone(m, [0.370, 0.660, -0.03], [0.200, 0.165, 0.190], [0.0, 60.0, 12.0], slate(0x7466a4));
                    m.within(Place::at([0.390, 0.760, -0.05], [0.0, 0.0, -20.0]), |m| {
                        cluster(m, s, [0.0; 3], if i == 0 { 1.12 } else { 0.96 })
                    });
                }),
            }
            if boss {
                cluster(m, s, [0.0, 0.715, -0.12], 1.05);
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand = s.fist(i, [0.560, 0.260, 0.120], [0.600, 0.740, 0.120]);
                    let k = if boss { 1.22 } else { 1.0 };
                    stone(m, hand, [0.150 * k, 0.155 * k, 0.145 * k], [20.0, 50.0, 0.0], slate(0x7466a4));
                    stone(
                        m,
                        [hand[0] - 0.03, hand[1] - 0.075 * k, hand[2] + 0.085 * k],
                        [0.110 * k, 0.070 * k, 0.075 * k],
                        [0.0, 10.0, 0.0],
                        slate(0x9384c6),
                    );
                });
            }
        });
    });
}
