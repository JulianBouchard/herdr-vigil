//! Ice (Features): blocks off a glacier under old snow, with a mane of crystals that grows with the years.
use super::{Age, Mood, add, both, hollow, shard, stone};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::lin;

const LIGHT: u32 = 0xd4f4ff;
fn ice(s: &Mood) -> Stuff {
    Stuff { gloss: 0.96, clear: 0.35, ..Stuff::glowing(lin(0x4aa6ea), 0.14 + 0.55 * s.rage) }
}
fn glacier(hex: u32) -> Stuff {
    Stuff { gloss: 0.55, clear: 0.10, ..Stuff::matt(lin(hex)) }
}
fn snow() -> Stuff {
    Stuff { gloss: 0.10, ..Stuff::matt(lin(0xdbe8f4)) }
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.74,
        Age::Grown => 0.98,
        Age::Boss => 1.08,
    };
    let boss = age == Age::Boss;
    let grow = s.roused(1.0, 1.18);
    m.within(Place::HOME.sized([size; 3]), |m| {
        both(m, |m, i| {
            stone(m, [0.175, 0.065 + s.step[i], 0.060], [0.125, 0.080, 0.155], [0.0, 60.0, 0.0], glacier(0x35638f));
        });
        m.within(s.trunk(), |m| {
            stone(m, [0.0, 0.390, 0.0], [0.405, 0.350, 0.345], [0.0, 14.0, 0.0], glacier(0x5790c4));
            stone(m, [0.0, 0.225, 0.120], [0.265, 0.135, 0.215], [0.0, 70.0, 0.0], glacier(0x4a80b2));
            let mane: &[(f32, f32, f32, f32)] = match age {
                // aside, up, long, wide
                Age::Pup => &[(0.0, 1.0, 0.36, 0.080), (-0.62, 0.9, 0.29, 0.066), (0.62, 0.9, 0.27, 0.066)],
                Age::Grown => &[
                    (0.0, 1.0, 0.50, 0.088),
                    (-0.50, 0.95, 0.40, 0.076),
                    (0.52, 0.95, 0.38, 0.076),
                    (-1.10, 0.62, 0.31, 0.066),
                    (1.10, 0.62, 0.29, 0.066),
                ],
                Age::Boss => &[
                    (0.0, 1.0, 0.66, 0.104),
                    (-0.42, 1.0, 0.54, 0.088),
                    (0.44, 1.0, 0.51, 0.088),
                    (-0.95, 0.75, 0.46, 0.080),
                    (0.95, 0.75, 0.44, 0.080),
                    (-1.40, 0.28, 0.35, 0.070),
                    (1.40, 0.28, 0.33, 0.070),
                ],
            };
            for &(x, y, long, wide) in mane {
                let way = crate::figure::unit([x, y, -0.25]);
                shard(
                    m,
                    add([0.0, 0.420, -0.100], [way[0] * 0.235, way[1] * 0.200, 0.0]),
                    way,
                    long * grow,
                    wide,
                    ice(s),
                );
            }
            if boss {
                both(m, |m, _| {
                    stone(m, [0.335, 0.600, 0.0], [0.180, 0.140, 0.180], [0.0, 30.0, 14.0], glacier(0x4a80b2));
                    m.egg([0.335, 0.690, 0.0], [0.150, 0.062, 0.150], snow());
                });
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand: V = s.fist(i, [0.540, 0.250, 0.130], [0.590, 0.700, 0.120]);
                    let k = if boss { 1.22 } else { 1.0 };
                    stone(m, hand, [0.138 * k, 0.140 * k, 0.132 * k], [15.0, 40.0, 0.0], glacier(0x4a80b2));
                    for (x, y, l) in [(-0.045, 0.060, 0.15), (0.052, 0.045, 0.12)] {
                        shard(
                            m,
                            add(hand, [x * k, y * k, 0.03]),
                            [x * 5.0 + 0.1, 0.9, 0.10],
                            l * k * grow,
                            0.034 * k,
                            ice(s),
                        );
                    }
                });
            }
            m.within(Place::at([0.0, 0.400, 0.0], s.gaze()), |m| {
                hollow(m, s, [0.0, 0.0, 0.350], [0.225, 0.098], LIGHT);
                let low = 0.185 - 0.045 * s.rage;
                stone(m, [0.0, low, 0.180], [0.290, 0.090, 0.180], [6.0, 20.0, 0.0], glacier(0x6fa6d6));
                m.egg([0.0, low + 0.085, 0.120], [0.265, 0.070, 0.200], snow());
                m.egg([-0.130, low + 0.060, 0.235], [0.110, 0.060, 0.090], snow()).melt(0.05);
                m.egg([0.150, low + 0.065, 0.225], [0.090, 0.055, 0.085], snow()).melt(0.05);
                for (x, l) in [(-0.205, 0.120), (-0.145, 0.065), (0.165, 0.060), (0.215, 0.105)] {
                    let z = 0.345 - x * x * 1.9;
                    m.rod([x, low - 0.030, z], [x * 1.02, low - 0.040 - l, z + 0.010], 0.026, 0.004, ice(s));
                }
            });
        });
    });
}
