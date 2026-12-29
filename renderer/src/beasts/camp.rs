//! What stands around the monsters: eggs, graves, camps, the clash of two weapons.
use super::{MID, RISE, SIDES, SPAN, Thing, add, bone, flame, hide, iron, skin, skull, steel};
use crate::crew::{around, bend};
use crate::figure::{Edge, Model, Place, Shot, Stuff, V, len, render, render_to};
use crate::look::{Rgb, lin, mix};
use crate::noise::{fbm, smooth};
use crate::render::Image;

pub fn draw(what: Thing, px: usize) -> Image {
    let mut m = Model::default();
    let shot = Shot { rise: RISE, yaw: 0.0, mid: MID, span: SPAN, ground: true };
    match what {
        Thing::Egg(n) => egg(&mut m, n),
        Thing::Grave => grave(&mut m),
        Thing::Den(n) => {
            den(&mut m, n);
            m.quick();
            return render(&m, Shot { rise: 34.0, ..shot }, px);
        }
        Thing::Spark(n) => {
            spark(&mut m, n);
            return render_to(&m, Shot { rise: 0.0, mid: 0.0, ground: false, ..shot }, px, Edge::Bare(|_, _| 1.0));
        }
        Thing::Beast(..) => {}
    }
    m.quick();
    render(&m, shot, px)
}

fn basalt() -> Stuff {
    Stuff { gloss: 0.30, ..skin(0x57505f) }
}
fn lava(glow: f32) -> Stuff {
    Stuff { gloss: 0.0, ..Stuff::glowing(lin(0xff6a1a), glow) }
}

const EGG: V = [0.340, 0.430, 0.330];
/// How far a place on the egg is from its crack: a jagged line around it with branches.
fn crack(p: V) -> f32 {
    let a = p[0].atan2(p[2]);
    let saw = |x: f32| (x - x.floor() - 0.5).abs() * 2.0;
    let main = (p[1] - 0.085 - 0.16 * (saw(a * 1.45 + 0.15) - 0.5) - 0.045 * (saw(a * 3.7) - 0.5)).abs();
    let branch = |at: f32, from: f32, to: f32, lean: f32| {
        if p[1] > from && p[1] < to {
            (a - at - lean * p[1] - 0.10 * (saw(p[1] * 7.0) - 0.5)).abs() * 0.30
        } else {
            1.0
        }
    };
    main.min(branch(0.18, -0.24, 0.12, 0.5)).min(branch(-0.55, 0.05, 0.27, -0.7)).min(branch(0.85, -0.12, 0.10, 0.6))
}
fn stone(p: V) -> f32 {
    let k = len([p[0] / EGG[0], p[1] / EGG[1] * if p[1] > 0.0 { 0.92 } else { 1.06 }, p[2] / EGG[2]]);
    let knobs = fbm(p[0] * 5.0 + p[2] * 2.2 + 9.0, p[1] * 5.2 - p[2] * 3.0, 17, 2).abs();
    ((k - 1.0) * 0.33 - 0.030 * (0.35 - knobs).max(0.0)) * 0.72
}
fn shell_paint<const OPEN: usize>(p: V) -> (Rgb, f32) {
    let rock =
        mix(lin(0x4a4452), lin(0x7d7384), smooth(-0.3, 0.45, fbm(p[0] * 7.0 + 3.0, p[1] * 7.0 + p[2] * 3.0, 5, 3)));
    let near = if OPEN == 0 { 1.0 } else { crack(p) };
    let hot = smooth(0.030, 0.010, near);
    let warm = smooth(0.13, 0.0, near) * 0.45;
    (mix(mix(rock, lin(0xc23a12), warm), lin(0xffa03a), hot), 1.9 * hot + 0.35 * warm)
}

fn egg(m: &mut Model, n: usize) {
    let shell = Stuff { gloss: 0.35, ..basalt() };
    if n < 2 {
        let paint = if n == 0 { shell_paint::<0> } else { shell_paint::<1> };
        m.form([0.0, 0.415, 0.0], 0.46, stone, Stuff { paint: Some(paint), ..shell }).turn(0.0, 0.0, -4.0);
    } else {
        // the lower half, the fire in it and the cap it lifts
        m.form([0.0, 0.415, 0.0], 0.46, stone, Stuff { paint: Some(shell_paint::<2>), ..shell });
        for (x, z, a) in around(9, 0.21, 0.0) {
            m.within(Place::at([x, 0.560 + 0.035 * (a / 40.0).sin().signum(), z], [0.0, a, 0.0]), |m| {
                m.slab([0.0; 3], [0.095, 0.095, 0.30], 0.002, shell).turn(0.0, 0.0, 45.0).carve();
            });
        }
        m.slab([0.0, 0.840, 0.0], [0.60, 0.260, 0.60], 0.01, shell).carve();
        m.egg([0.0, 0.470, 0.0], [0.270, 0.250, 0.262], lava(1.1));
        m.within(Place::at([0.055, 0.735, -0.015], [-10.0, 0.0, -20.0]), |m| {
            m.dome([0.0; 3], [0.300, 0.225, 0.295], 0.045, Stuff { paint: Some(shell_paint::<0>), ..shell });
            for (x, z, a) in around(8, 0.262, 12.0) {
                m.within(Place::at([x, 0.045, z], [0.0, a, 0.0]), |m| {
                    m.cone([0.0, -0.030, 0.0], 0.006, 0.070, 0.040, shell);
                });
            }
        });
    }
    for (i, (x, z, a)) in around(7, 0.360, 20.0).enumerate() {
        let k = [1.0, 0.75, 1.15, 0.85, 1.05, 0.7, 0.9][i];
        m.slab([x, 0.045 * k, z], [0.085 * k, 0.060 * k, 0.070 * k], 0.022, basalt()).turn(12.0 * k, a + 20.0, 9.0);
        if n > 0 && i % 2 == 0 {
            m.egg([x * 0.93, 0.012, z * 0.93], [0.11, 0.018, 0.09], lava(0.9));
        }
    }
}

/// A cairn over what was closed, its weapon driven into it.
fn grave(m: &mut Model) {
    let rock = |hex: u32| Stuff { gloss: 0.06, ..skin(hex) };
    m.egg([0.0, 0.010, 0.030], [0.400, 0.050, 0.290], skin(0x3a3338));
    for (i, (x, y, z, k, a)) in [
        (-0.22, 0.060, 0.12, 1.05, 12.0),
        (0.06, 0.055, 0.21, 0.95, -20.0),
        (0.25, 0.060, 0.06, 1.10, 34.0),
        (-0.05, 0.070, -0.10, 1.20, 5.0),
        (-0.12, 0.165, 0.05, 0.95, -28.0),
        (0.10, 0.170, 0.05, 1.00, 18.0),
        (-0.01, 0.262, 0.03, 0.80, 40.0),
    ]
    .into_iter()
    .enumerate()
    {
        m.slab([x, y, z], [0.120 * k, 0.062 * k, 0.092 * k], 0.034, rock([0x6d666c, 0x7b7378, 0x5e585f][i % 3])).turn(
            7.0 * k,
            a,
            -5.0,
        );
    }
    m.within(Place::at([0.03, 0.300, 0.02], [-5.0, 24.0, -9.0]), |m| {
        m.plate(
            [0.0, 0.0, 0.0],
            &[[-0.026, -0.08], [0.026, -0.08], [0.034, 0.32], [-0.034, 0.32]],
            0.012,
            0.0,
            steel(),
        );
        m.slab([0.0, 0.335, 0.0], [0.105, 0.020, 0.026], 0.008, iron());
        m.rod([0.0, 0.340, 0.0], [0.0, 0.470, 0.0], 0.020, 0.022, hide());
        m.ball([0.0, 0.490, 0.0], 0.032, iron());
    });
}

fn hides(i: usize) -> Stuff {
    Stuff { gloss: 0.06, ..skin([0x58443a, 0x49393f, 0x5f5041][i % 3]) }
}
fn stake() -> Stuff {
    skin(0x57432f)
}
/// A hide tent: sewn skins over poles that cross at the top, open to the front.
fn tent(m: &mut Model, o: V, k: f32, turn: f32, i: usize) {
    m.within(Place::at(o, [0.0, turn, 0.0]).sized([k; 3]), |m| {
        m.cone([0.0, 0.300, 0.0], 0.400, 0.060, 0.300, hides(i));
        m.within(Place::at([0.0, 0.0, 0.390], [-29.0, 0.0, 0.0]), |m| {
            m.plate(
                [0.0; 3],
                &[[-0.140, 0.0], [0.140, 0.0], [0.030, 0.400], [-0.030, 0.400]],
                0.045,
                0.0,
                Stuff { gloss: 0.0, ..skin(0x150f14) },
            );
            m.rod([-0.150, 0.0, 0.040], [-0.020, 0.420, 0.030], 0.020, 0.014, bone());
            m.rod([0.150, 0.0, 0.040], [0.020, 0.420, 0.030], 0.020, 0.014, bone());
        });
        for (a, w) in [(70.0f32, 0.15), (-75.0, 0.13), (150.0, 0.14)] {
            let (x, z) = a.to_radians().sin_cos();
            m.within(Place::at([x * 0.255, 0.215, z * 0.255], [0.0, a, 0.0]), |m| {
                m.slab([0.0; 3], [w * 0.75, 0.095, 0.020], 0.012, hides(i + 1)).turn(-29.0, 0.0, 12.0);
            });
        }
        for (x, z, _) in around(5, 0.090, 30.0) {
            m.rod([x * 0.6, 0.520, z * 0.6], [-x * 1.2, 0.760, -z * 1.2], 0.017, 0.012, stake());
        }
        m.ring([0.0, 0.615, 0.0], 0.052, 0.022, hide());
    });
}
/// A pole with a horned skull: whose land this is.
fn totem(m: &mut Model, o: V, k: f32) {
    m.within(Place::at(o, [0.0; 3]).sized([k; 3]), |m| {
        m.rod([0.0; 3], [0.0, 0.640, 0.0], 0.026, 0.022, stake());
        skull(m, Place::at([0.0, 0.720, 0.020], [-8.0, 0.0, 0.0]), 0.210);
        for x in SIDES {
            bend(
                m,
                &[([x * 0.080, 0.780, 0.0], 0.026), ([x * 0.165, 0.830, 0.0], 0.020), ([x * 0.175, 0.920, 0.0], 0.005)],
                bone(),
            );
        }
    });
}
/// A plain round shield, for the map to put its camp's colour beside.
fn shield(m: &mut Model, at: Place, k: f32) {
    m.within(at.sized([k; 3]), |m| {
        m.egg([0.0; 3], [0.150, 0.150, 0.030], skin(0x7a6c5a));
        m.within(Place::at([0.0; 3], [90.0, 0.0, 0.0]), |m| {
            m.ring([0.0; 3], 0.145, 0.018, iron());
        });
        m.egg([0.0, 0.0, 0.026], [0.040, 0.040, 0.024], iron());
    });
}
fn fire(m: &mut Model, o: V, k: f32) {
    for (x, z, a) in around(7, 0.125 * k, 0.0) {
        m.egg(add(o, [x, 0.022 * k, z]), [0.040 * k, 0.030 * k, 0.034 * k], basalt()).turn(0.0, a, 0.0);
    }
    for a in [20.0, 80.0, 140.0] {
        m.within(Place::at(add(o, [0.0, 0.030 * k, 0.0]), [0.0, a, 0.0]), |m| {
            m.rod([-0.10 * k, 0.0, 0.0], [0.10 * k, 0.03 * k, 0.0], 0.020 * k, 0.018 * k, stake());
        });
    }
    for (x, h, sway) in [(-0.045, 0.17, -0.7), (0.0, 0.27, 0.5), (0.050, 0.15, 0.9)] {
        flame(m, add(o, [x * k, 0.030 * k, 0.0]), h * k, 0.055 * k, sway, lin(0xff9a3a), lin(0xe8301a));
    }
}
/// Sharpened stakes along a ring from one angle to another.
fn palisade(m: &mut Model, r: f32, from: f32, to: f32, n: usize, high: f32) {
    for i in 0..n {
        let a = (from + (to - from) * i as f32 / (n - 1) as f32).to_radians();
        let h = high * (1.0 + 0.10 * ((i * 7 % 5) as f32 / 4.0 - 0.5));
        let (x, z) = (r * a.sin(), r * 0.86 * a.cos());
        m.rod([x, 0.0, z], [x * 1.02, h, z * 1.02], 0.043, 0.040, if i % 3 == 0 { hides(2) } else { stake() });
        m.cone([x * 1.02, h + 0.045, z * 1.02], 0.038, 0.003, 0.050, skin(0x7d6648));
    }
}
/// A torn flag of hide.
fn banner(m: &mut Model, o: V, high: f32, k: f32) {
    m.rod(o, add(o, [0.0, high, 0.0]), 0.020 * k, 0.016 * k, stake());
    m.rod(
        add(o, [-0.13 * k, high - 0.04 * k, 0.012]),
        add(o, [0.13 * k, high - 0.04 * k, 0.012]),
        0.013 * k,
        0.013 * k,
        bone(),
    );
    m.within(Place::at(add(o, [0.0, high - 0.05 * k, 0.020]), [0.0; 3]).sized([k; 3]), |m| {
        m.plate(
            [0.0; 3],
            &[
                [-0.115, 0.0],
                [0.115, 0.0],
                [0.110, -0.27],
                [0.055, -0.21],
                [0.0, -0.30],
                [-0.06, -0.22],
                [-0.110, -0.26],
            ],
            0.012,
            0.0,
            hides(1),
        );
        for x in [-0.050, 0.0, 0.050] {
            m.rod([x, -0.050, 0.012], [x * 0.8 + 0.012, -0.175, 0.012], 0.008, 0.002, skin(0x8a2f22));
        } // three claw marks
    });
}
/// A lookout on four legs.
fn tower(m: &mut Model, o: V, k: f32, roof: bool) {
    m.within(Place::at(o, [0.0, 18.0, 0.0]).sized([k; 3]), |m| {
        for (x, z) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
            m.rod([x * 0.170, 0.0, z * 0.170], [x * 0.120, 0.640, z * 0.120], 0.030, 0.026, stake());
            if roof {
                m.rod([x * 0.125, 0.640, z * 0.125], [x * 0.125, 0.880, z * 0.125], 0.018, 0.018, stake());
            }
        }
        for s in SIDES {
            m.rod([-0.160 * s, 0.120, 0.165], [0.130 * s, 0.560, 0.130], 0.016, 0.016, stake());
        }
        m.slab([0.0, 0.650, 0.0], [0.195, 0.026, 0.195], 0.010, skin(0x8a6a48));
        for (x, z, a) in [(0.0, 0.180, 0.0), (0.180, 0.0, 90.0), (-0.180, 0.0, 90.0), (0.0, -0.180, 0.0)] {
            m.slab([x, 0.725, z], [0.185, 0.050, 0.014], 0.008, hides(1)).turn(0.0, a, 0.0);
        }
        if roof {
            m.cone([0.0, 0.960, 0.0], 0.250, 0.020, 0.100, hides(0));
        }
    });
}

fn den(m: &mut Model, level: usize) {
    match level {
        0 => {
            tent(m, [-0.06, 0.0, -0.05], 1.05, 14.0, 0);
            totem(m, [0.470, 0.0, 0.120], 0.92);
            shield(m, Place::at([-0.420, 0.140, 0.290], [-22.0, -18.0, 0.0]), 0.90);
        }
        1 => {
            tent(m, [-0.420, 0.0, -0.140], 0.92, 32.0, 0);
            tent(m, [0.420, 0.0, -0.160], 0.88, -30.0, 1);
            tent(m, [0.0, 0.0, -0.480], 1.05, 0.0, 2);
            fire(m, [0.0, 0.0, 0.220], 1.15);
            totem(m, [-0.700, 0.0, 0.260], 0.74);
            shield(m, Place::at([0.640, 0.130, 0.170], [-22.0, 24.0, 0.0]), 0.82);
        }
        2 => {
            palisade(m, 0.800, 70.0, 290.0, 27, 0.360);
            tent(m, [-0.320, 0.0, -0.050], 0.82, 26.0, 0);
            tent(m, [0.080, 0.0, -0.380], 0.90, -4.0, 2);
            tower(m, [0.470, 0.0, -0.140], 1.05, true);
            fire(m, [0.060, 0.0, 0.220], 0.95);
            palisade(m, 0.800, 34.0, 66.0, 5, 0.310);
            palisade(m, 0.800, -34.0, -66.0, 5, 0.310);
            for x in SIDES {
                banner(m, [x * 0.400, 0.0, 0.590], 0.660, 1.0);
            }
            shield(m, Place::at([-0.660, 0.150, 0.500], [-14.0, -44.0, 0.0]), 0.80);
        }
        _ => {
            palisade(m, 0.860, 62.0, 298.0, 30, 0.420);
            // the keep: stones, a rotten roof of stakes, a gate between two tusks
            m.cone(
                [0.0, 0.250, -0.200],
                0.440,
                0.360,
                0.250,
                Stuff { gloss: 0.08, ..skin(0x6d6570) }.striped(1, 0.125, 0.10, lin(0x443e49)),
            );
            for (x, z, a) in around(11, 0.365, 0.0) {
                m.slab([x, 0.545, z - 0.200], [0.062, 0.060, 0.040], 0.012, skin(0x6d6570)).turn(0.0, a, 0.0);
            }
            m.cone(
                [0.0, 0.660, -0.200],
                0.290,
                0.250,
                0.170,
                Stuff { gloss: 0.08, ..skin(0x5f5763) }.striped(1, 0.115, 0.10, lin(0x3d3742)),
            );
            m.cone([0.0, 0.960, -0.200], 0.350, 0.030, 0.140, hides(0));
            for (x, z, _) in around(9, 0.330, 10.0) {
                m.rod([x, 0.830, z - 0.200], [x * 1.18, 0.740, z * 1.18 - 0.200], 0.018, 0.010, stake());
            }
            m.within(Place::at([0.0, 0.0, 0.225], [-6.0, 0.0, 0.0]), |m| {
                m.plate(
                    [0.0; 3],
                    &[
                        [-0.150, 0.0],
                        [0.150, 0.0],
                        [0.155, 0.200],
                        [0.100, 0.290],
                        [0.0, 0.320],
                        [-0.100, 0.290],
                        [-0.155, 0.200],
                    ],
                    0.040,
                    0.0,
                    Stuff { gloss: 0.0, ..skin(0x150f14) },
                );
                for x in SIDES {
                    bend(
                        m,
                        &[
                            ([x * 0.180, 0.0, 0.05], 0.044),
                            ([x * 0.235, 0.220, 0.05], 0.036),
                            ([x * 0.170, 0.420, 0.06], 0.008),
                        ],
                        bone(),
                    );
                }
            });
            skull(m, Place::at([0.0, 0.425, 0.215], [-10.0, 0.0, 0.0]), 0.170);
            tower(m, [-0.560, 0.0, -0.060], 0.90, false);
            tower(m, [0.580, 0.0, -0.080], 1.00, true);
            palisade(m, 0.860, 26.0, 58.0, 5, 0.330);
            palisade(m, 0.860, -26.0, -58.0, 5, 0.330);
            for x in SIDES {
                banner(m, [x * 0.330, 0.0, 0.690], 0.620, 0.95);
            }
            banner(m, [0.0, 1.060, -0.200], 0.330, 0.80);
            shield(m, Place::at([-0.665, 0.160, 0.660], [-14.0, -40.0, 0.0]), 0.80);
        }
    }
}

/// Steel on hide: a hot point and what flies off it, thin, further out with every picture.
fn spark(m: &mut Model, n: usize) {
    let shine = |hex: u32, glow: f32| Stuff { gloss: 0.0, ..Stuff::glowing(lin(hex), glow) };
    if n < 2 {
        m.egg([0.0; 3], [[0.110, 0.080][n], [0.045, 0.030][n], 0.02], shine(0xfff0cf, 2.4)).turn(0.0, 0.0, 34.0);
    }
    for (i, (x, y, _)) in around(11, 1.0, 14.0).enumerate() {
        let far = [0.24, 0.46, 0.66][n] * [1.0, 0.62, 0.84, 0.50][i % 4];
        let (a, long) = ([x * far, y * far - 0.10 * far * far, 0.0], [0.13, 0.17, 0.10][n] * [1.0, 0.7, 0.85][i % 3]);
        m.rod(
            a,
            [x * (far + long), y * (far + long) - 0.16 * (far + long).powi(2), 0.0],
            0.004,
            0.013,
            if i % 3 == 0 { shine(0xfff0cf, 2.2) } else { shine(0xff7a34, 1.3) },
        );
    }
}
