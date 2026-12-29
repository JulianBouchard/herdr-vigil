//! Slime (Data): a heap of thick jelly that hangs over its own eyes; bubbles glow where they come out of it.
use super::{Age, Mood, add, blend, both, hollow, limb};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::lin;

const LIGHT: u32 = 0xeaffb0;
/// Lighter above, deeper toward the ground; `y` is where the part stands.
fn jelly(s: &Mood, y: f32) -> Stuff {
    let top = if s.rage > 0.9 { 0x86ab2c } else { 0x4f9a40 };
    Stuff { gloss: 0.62, clear: 0.22, ..Stuff::matt(lin(top)).fading(1, 0.70 - y, 0.04 - y, lin(0x144a3c)) }
}
fn bubbles(m: &mut Model, s: &Mood, o: V, k: f32) {
    let (k, stuff) = (
        k * s.roused(1.0, 1.16),
        Stuff { gloss: 1.0, clear: 0.25, ..Stuff::glowing(lin(0x9be23a), 0.12 + 0.75 * s.rage) },
    );
    for (at, r) in [
        ([0.0, 0.010, 0.0], 0.096),
        ([-0.110, -0.012, 0.040], 0.058),
        ([0.105, -0.006, 0.030], 0.066),
        ([0.040, 0.050, 0.075], 0.040),
        ([-0.060, 0.105, 0.0], 0.026),
    ] {
        m.ball(add(o, at.map(|x| x * k)), r * k, stuff);
    }
}

pub fn model(m: &mut Model, age: Age, s: &Mood) {
    let size = match age {
        Age::Pup => 0.74,
        Age::Grown => 0.98,
        Age::Boss => 1.14,
    };
    let (boss, sway) = (age == Age::Boss, s.sway());
    m.within(Place::HOME.sized([size; 3]), |m| {
        m.egg([0.0, 0.028, 0.0], [0.450, 0.042, 0.400], jelly(s, 0.03));
        for (x, z, r) in [(-0.40, 0.20, 0.10), (0.38, 0.24, 0.12), (0.10, 0.38, 0.09)] {
            m.egg([x, 0.018, z], [r * 1.3, 0.028, r], jelly(s, 0.02)).melt(0.05);
        }
        m.within(s.blob(), |m| {
            m.egg([0.0, 0.210, 0.0], [0.375, 0.230, 0.320], jelly(s, 0.21)).melt(0.08);
            m.egg([0.0, 0.460, -0.03], [0.330, 0.250, 0.285], jelly(s, 0.46)).melt(0.10);
            if boss {
                both(m, |m, _| {
                    m.egg([0.330, 0.510, -0.03], [0.200, 0.170, 0.195], jelly(s, 0.51)).melt(0.07);
                });
            }
            m.within(Place::at([0.0, 0.420, 0.0], s.gaze()), |m| {
                // the brow hangs over it and drips
                let low = 0.140 - 0.040 * s.rage;
                for (x, y, r) in [
                    (-0.150, 0.0, [0.145, 0.070, 0.120]),
                    (0.150, 0.004, [0.145, 0.072, 0.120]),
                    (0.0, 0.020, [0.170, 0.075, 0.130]),
                ] {
                    m.egg([x, low + y, 0.240 - x * x * 1.8], r, jelly(s, 0.42 + low)).melt(0.09);
                }
                for (x, long, r) in
                    [(-0.212, 0.205, 0.036), (-0.150, 0.066, 0.028), (0.012, 0.058, 0.026), (0.205, 0.140, 0.033)]
                {
                    let z = 0.352 - x * x * 1.5;
                    m.rod(
                        [x, low, z - 0.035],
                        [x, low - long * (1.0 - 0.3 * s.rage) - 0.012 * sway, z],
                        r * 0.80,
                        r * 1.08,
                        jelly(s, 0.42 + low),
                    )
                    .melt(0.04);
                }
                hollow(m, s, [0.0, 0.0, 0.340], [0.230, 0.105], LIGHT);
            });
            match age {
                Age::Pup => bubbles(m, s, [0.05, 0.690, -0.05], 0.90),
                Age::Grown => {
                    bubbles(m, s, [0.09, 0.690, -0.06], 1.15);
                    bubbles(m, s, [-0.225, 0.600, -0.08], 0.74);
                }
                Age::Boss => {
                    m.egg([0.0, 0.660, -0.06], [0.200, 0.130, 0.180], jelly(s, 0.66)).melt(0.09);
                    bubbles(m, s, [0.0, 0.775, -0.06], 1.25);
                    both(m, |m, i| bubbles(m, s, [0.375, 0.655, -0.04], if i == 0 { 1.10 } else { 0.86 }));
                }
            }
            if age != Age::Pup {
                both(m, |m, i| {
                    let hand = s.fist(i, [0.500, 0.150, 0.150], [0.570, 0.640, 0.120]);
                    let k = if boss { 1.18 } else { 1.0 };
                    let from = if boss { [0.370, 0.480, 0.0] } else { [0.270, 0.450, 0.0] };
                    let elbow = add(blend(from, hand, 0.5), [if boss { 0.020 } else { 0.060 }, 0.03, 0.0]);
                    limb(m, &[(from, 0.110 * k), (elbow, 0.078 * k), (hand, 0.100 * k)], jelly(s, from[1]));
                    m.egg(hand, [0.140 * k, 0.128 * k, 0.140 * k], jelly(s, hand[1])).melt(0.05);
                    for (x, z, l) in [(-0.050, 0.080, 0.110f32), (0.060, 0.050, 0.075)] {
                        let l = l.min(hand[1] - 0.03);
                        m.rod(
                            add(hand, [x, -0.06 * k, z]),
                            add(hand, [x, -0.07 * k - l * 0.8, z]),
                            0.036 * k,
                            0.026 * k,
                            jelly(s, hand[1]),
                        )
                        .melt(0.03);
                    }
                });
            }
        });
    });
}
