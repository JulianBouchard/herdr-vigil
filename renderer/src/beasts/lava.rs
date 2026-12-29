//! Lava (Other): a molten blob under cooling crust. Grown it swings two lumps of rock, the boss is a small volcano.
use super::{Age, Face, Mood, add, blend, both, crust, crusted, face, flame, limb};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::lin;

const LIGHT: u32 = 0xffdf7a;
fn melted(s: &Mood) -> Stuff {
    Stuff {
        gloss: 0.55,
        ..Stuff::glowing(
            if s.asleep() { [0.66, 0.080, 0.014] } else { [1.0, 0.185 + 0.06 * s.rage, 0.020] },
            0.75 + 0.55 * s.rage,
        )
    }
}
fn lump(m: &mut Model, s: &Mood, o: V, r: V, turn: V) {
    m.within(Place::at(o, turn).sized(r), |m| {
        m.form([0.0; 3], 1.02, crust, crusted(s));
    });
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.74,
        Age::Grown => 0.98,
        Age::Boss => 1.14,
    };
    let (boss, sway) = (age == Age::Boss, s.sway());
    m.within(Place::HOME.sized([size; 3]), |m| {
        m.egg([0.0, 0.028, 0.0], [0.430, 0.040, 0.390], melted(s));
        for (x, z, r) in [(-0.38, 0.20, 0.10), (0.36, 0.26, 0.11), (0.44, -0.06, 0.07)] {
            m.egg([x, 0.018, z], [r * 1.3, 0.026, r], melted(s)).melt(0.05);
        }
        m.within(s.blob(), |m| {
            m.egg([0.0, 0.140, 0.0], [0.375, 0.150, 0.340], melted(s)).melt(0.08);
            lump(m, s, [0.0, 0.390, 0.0], [0.385, 0.340, 0.345], [0.0, 20.0, 0.0]);
            if boss {
                // a crater for a crown, and what runs out of it
                m.cone([0.0, 0.735, -0.02], 0.235, 0.150, 0.095, Stuff { gloss: 0.22, ..Stuff::matt(lin(0x40292a)) })
                    .melt(0.06);
                m.egg([0.0, 0.825, -0.02], [0.128, 0.045, 0.128], melted(s));
                for (x, l, r) in [(-0.075, 0.150, 0.036), (0.060, 0.090, 0.030), (0.120, 0.210, 0.030)] {
                    limb(
                        m,
                        &[
                            ([x, 0.830, 0.085], r),
                            ([x * 1.35, 0.745, 0.165], r * 0.95),
                            ([x * 1.6, 0.745 - l * 0.7, 0.215 + 0.03 * l], r),
                        ],
                        melted(s),
                    );
                }
            }
            let (high, r) = match age {
                Age::Pup => (0.22, 0.085),
                Age::Grown => (0.25, 0.090),
                Age::Boss => (0.27, 0.080),
            };
            let (high, y) = (high * s.roused(1.0, 1.45), if boss { 0.80 } else { 0.70 });
            for (x, k) in if s.asleep() { [(0.0, 0.0); 3] } else { [(0.0, 1.0), (-0.085, 0.62), (0.090, 0.70)] } {
                if k > 0.0 {
                    flame(
                        m,
                        [x, y - x.abs() * 0.4, -0.02],
                        high * k,
                        r * k,
                        sway * x.signum(),
                        [1.0, 0.36, 0.03],
                        [1.0, 0.10, 0.012],
                    );
                }
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand = s.fist(i, [0.500, 0.190, 0.130], [0.560, 0.640, 0.120]);
                    let elbow = add(blend([0.300, 0.420, 0.02], hand, 0.5), [0.055, 0.03, 0.0]);
                    limb(m, &[([0.300, 0.430, 0.02], 0.085), (elbow, 0.060), (hand, 0.070)], melted(s));
                    let k = if boss { 0.165 } else { 0.140 };
                    lump(m, s, hand, [k, k * 0.95, k], [30.0, 70.0, 10.0]);
                });
            }
            m.within(Place::at([0.0, 0.420, 0.0], s.gaze()), |m| {
                m.egg([0.0, -0.010, 0.235], [0.255, 0.165, 0.135], Stuff { gloss: 0.22, ..Stuff::matt(lin(0x3a2426)) })
                    .melt(0.05);
                face(
                    m,
                    s,
                    Place::at([0.0, 0.028, 0.382], [-7.0, 0.0, 0.0]),
                    Face { gap: 0.108, r: 0.054, bow: 1.2, light: LIGHT, mouth: 0.055, chin: 0.012 },
                );
            });
        });
    });
}
