//! The people of the map: settlers. A bean with a pale face and two dark eyes, stubby limbs and the gear of its
//! trade (`outfits.rs`), in six cloths and sixteen poses. What moves has the drawings between its two ends too,
//! so it moves instead of jumping. Nothing about them is a person's anatomy.
use crate::figure::{Model, Place, Shot, Stuff, V, render, sub};
use crate::look::{Rgb, lin, scale};
use crate::outfits::{self, Face, Outfit};
use crate::render::Image;

pub const POSES: usize = 16;
/// Work, Call and Turn (from looking ahead to looking aside) go from 0 to 1.
#[derive(Clone, Copy, PartialEq)]
pub enum Pose {
    Idle,
    Blink,
    Watch,
    Sleep,
    Turn(f32),
    Work(f32),
    Call(f32),
    Hop(f32),
}
/// Every pose with the name of its picture; the numbered ones are one movement each (the mod's people.js).
pub fn poses() -> [(String, Pose); POSES] {
    std::array::from_fn(|i| match i {
        0 => ("idle".into(), Pose::Idle),
        1 => ("blink".into(), Pose::Blink),
        2 => ("watch".into(), Pose::Watch),
        3 => ("sleep".into(), Pose::Sleep),
        4..=6 => (format!("turn-{}", i - 3), Pose::Turn((i - 3) as f32 / 3.0)),
        7..=11 => (format!("work-{}", i - 7), Pose::Work((i - 7) as f32 / 4.0)),
        _ => (format!("call-{}", i - 12), Pose::Call((i - 12) as f32 / 3.0)),
    })
}

/// The picture's square: its width, the height of its middle, and how far down it the feet stand.
pub const SPAN: f32 = 1.70;
pub const MID: f32 = 0.56;
pub const RISE: f32 = 24.0;
pub const FOOT: f32 = 0.5 + MID / SPAN;
pub const CLOTHS: [u32; 6] = [0xb5463b, 0x3f73a8, 0x5f8a4a, 0x7a5a9c, 0xcf9234, 0x2f8c86];
pub const FACE: u32 = 0xf2e4ca;
pub const HEAD: V = [0.206, 0.200, 0.200];
const INK: Rgb = [0.010, 0.010, 0.016];

#[derive(Clone, Copy)]
pub struct Settler {
    pub outfit: Outfit,
    pub cloth: Rgb,
    pub turned: f32,
}
impl Settler {
    pub fn new(outfit: Outfit, cloth: usize) -> Settler {
        Settler {
            outfit,
            cloth: lin(CLOTHS[cloth]),
            turned: if (outfit as usize + cloth).is_multiple_of(2) { -14.0 } else { 12.0 },
        }
    }
    pub fn suit(&self) -> Stuff {
        Stuff { gloss: 0.10, ..Stuff::matt(self.cloth) }
    }
    pub fn deep(&self) -> Stuff {
        Stuff { gloss: 0.10, ..Stuff::matt(scale(self.cloth, 0.45)) }
    }
}
pub fn pale() -> Stuff {
    Stuff { gloss: 0.12, ..Stuff::matt(lin(FACE)) }
}

#[derive(Clone, Copy)]
enum Eyes {
    Open(f32),
    Wide,
    Shut,
}
/// How it holds itself: its hands, how squashed it is, how far off the ground, its lean and its head's.
#[derive(Clone, Copy)]
struct Stance {
    hands: [V; 2],
    squash: f32,
    lift: f32,
    lean: V,
    look: V,
    eyes: Eyes,
}
impl Stance {
    fn toward(self, to: Stance, t: f32) -> Stance {
        let (n, v) = (|a: f32, b: f32| a + (b - a) * t, |a: V, b: V| mix(a, b, t));
        let eyes = match (self.eyes, to.eyes) {
            (Eyes::Open(a), Eyes::Open(b)) => Eyes::Open(n(a, b)),
            (e, _) => e,
        };
        Stance {
            hands: [v(self.hands[0], to.hands[0]), v(self.hands[1], to.hands[1])],
            squash: n(self.squash, to.squash),
            lift: n(self.lift, to.lift),
            lean: v(self.lean, to.lean),
            look: v(self.look, to.look),
            eyes,
        }
    }
}
fn mix(a: V, b: V, t: f32) -> V {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t)
}
fn stance(pose: Pose) -> Stance {
    let rest = Stance {
        hands: [[-0.262, 0.250, 0.075], [0.262, 0.250, 0.075]],
        squash: 1.0,
        lift: 0.0,
        lean: [0.0; 3],
        look: [-6.0, 0.0, 0.0],
        eyes: Eyes::Open(0.0),
    };
    match pose {
        Pose::Idle => rest,
        Pose::Blink => Stance { eyes: Eyes::Shut, squash: 0.99, ..rest },
        Pose::Work(t) => {
            let up = Stance {
                hands: [[-0.325, 0.610, 0.080], [0.262, 0.310, 0.100]],
                squash: 1.02,
                lean: [0.0, 0.0, -4.0],
                look: [-3.0, -10.0, 0.0],
                ..rest
            };
            up.toward(
                Stance {
                    hands: [[-0.300, 0.300, 0.200], [0.270, 0.360, 0.070]],
                    squash: 0.96,
                    lean: [5.0, 0.0, 5.0],
                    look: [-4.0, -14.0, 2.0],
                    ..rest
                },
                t,
            )
        }
        Pose::Call(t) => {
            let low = Stance {
                hands: [[-0.350, 0.570, 0.080], [0.262, 0.260, 0.080]],
                lean: [0.0, 0.0, 3.0],
                look: [-8.0, 0.0, -2.0],
                eyes: Eyes::Wide,
                ..rest
            };
            low.toward(
                Stance {
                    hands: [[-0.335, 0.660, 0.080], [0.270, 0.280, 0.070]],
                    squash: 1.03,
                    lift: 0.055,
                    lean: [0.0, 0.0, -2.0],
                    look: [-8.0, 0.0, 2.0],
                    eyes: Eyes::Wide,
                },
                t,
            )
        }
        Pose::Watch => Stance { lean: [3.0, 6.0, -5.0], look: [-5.0, 24.0, -3.0], eyes: Eyes::Open(0.020), ..rest },
        Pose::Turn(t) => rest.toward(
            Stance {
                hands: [[-0.232, 0.290, 0.125], [0.266, 0.245, 0.060]],
                lean: [0.0, -5.0, 3.0],
                look: [-8.0, -30.0, 2.0],
                eyes: Eyes::Open(-0.014),
                squash: 0.99,
                ..rest
            },
            t,
        ),
        Pose::Hop(t) => rest.toward(Stance { squash: 1.03, lift: 0.075, ..rest }, t),
        Pose::Sleep => Stance {
            hands: [[-0.190, 0.200, 0.165], [0.190, 0.200, 0.165]],
            squash: 0.90,
            lean: [4.0, 0.0, 4.0],
            look: [4.0, 0.0, 11.0],
            eyes: Eyes::Shut,
            ..rest
        },
    }
}

/// Two eyes and nothing else: `out(x, y)` is how far forward the skin lies there.
fn eyes(m: &mut Model, s: &Stance, y: f32, k: f32, stuff: Stuff, out: impl Fn(f32, f32) -> f32) {
    for side in [-1.0f32, 1.0] {
        match s.eyes {
            Eyes::Shut => {
                let at = |dx: f32, dy: f32| {
                    ([side * 0.066 + dx * k, y - 0.006 + dy * k, out(side * 0.066 + dx * k, y + dy * k)], 0.0085 * k)
                };
                bend(m, &[at(-0.032, 0.006), at(0.0, -0.007), at(0.032, 0.006)], stuff);
            }
            Eyes::Open(aside) => {
                m.egg(
                    [side * 0.066 + aside, y, out(side * 0.066 + aside, y) - 0.003],
                    [0.0235 * k, 0.037 * k, 0.012],
                    stuff,
                );
            }
            Eyes::Wide => {
                m.egg([side * 0.066, y + 0.004, out(side * 0.066, y) - 0.003], [0.0265 * k, 0.044 * k, 0.012], stuff);
            }
        }
    }
}

fn settler(p: &Settler, pose: Pose) -> Model {
    let (mut m, s, asleep) = (Model::default(), stance(pose), pose == Pose::Sleep);
    let (suit, shown) = (outfits::suit(p), p.outfit.face());
    let wide = 1.0 / s.squash.sqrt();
    // the feet stay where they are; everything else squashes and stretches
    let trunk = Place { o: [0.0, s.lift, 0.0], ..Place::at([0.0; 3], s.lean) }.sized([wide, s.squash, wide]);
    m.within(trunk, |m| {
        let at = Place::at([0.0, 0.640, 0.0], s.look);
        // the gear first: what is cut out of it must not cut the body or the face
        outfits::cape(m, p);
        m.within(at, |m| outfits::head(m, p));
        m.egg([0.0, 0.300, 0.0], [0.225, 0.290, 0.200], suit);
        m.within(at, |m| {
            const INNER: V = [0.186, 0.180, 0.172];
            let ink = Stuff { gloss: 0.6, ..Stuff::matt(INK) };
            match shown {
                Face::Bare => {
                    m.egg([0.0; 3], HEAD, pale());
                    eyes(m, &s, -0.012, 1.0, ink, |x, y| on_egg(HEAD, x, y));
                }
                Face::Hooded => {
                    m.egg([0.0, -0.010, 0.010], INNER, pale());
                    eyes(m, &s, -0.014, 0.95, ink, |x, y| 0.010 + on_egg(INNER, x, y + 0.010));
                }
                Face::Visor => {
                    m.egg([0.0, 0.0, -0.010], INNER, Stuff::matt(INK));
                    let y = if p.outfit == Outfit::Crusader { 0.038 } else { 0.0 };
                    eyes(m, &s, y, 0.62, Stuff::glowing(lin(0xfff0cf), 1.4), |x, y| -0.008 + on_egg(INNER, x, y));
                }
                Face::Screen => outfits::screen(m, p, !matches!(s.eyes, Eyes::Shut), matches!(s.eyes, Eyes::Wide)),
            }
            outfits::front(m, p);
        });
        outfits::body(m, p);
        for (i, side) in [-1.0f32, 1.0].into_iter().enumerate() {
            m.rod([side * 0.172, 0.415, 0.020], s.hands[i], 0.056, 0.050, suit).melt(0.03);
            m.ball(s.hands[i], 0.056, outfits::gloves(p));
        }
        if let Pose::Work(down) = pose {
            let along = mix([-0.30, 0.94, 0.05], [-0.80, -0.10, 0.58], down);
            m.within(Place::along(s.hands[0], along, [0.0, 0.1, 1.0]), |m| outfits::tool(m, p));
        }
        if let Pose::Call(high) = pose {
            let along = mix([-0.36, 0.93, 0.05], [-0.10, 0.99, 0.05], high);
            m.within(Place::along(s.hands[0], along, [0.0, 0.1, 1.0]), |m| outfits::signal(m, high));
        }
    });
    for side in [-1.0f32, 1.0] {
        let (o, r) = if asleep {
            ([side * 0.115, 0.060, 0.200], [0.070, 0.082, 0.050])
        } else {
            ([side * 0.095, 0.042 + s.lift * 0.80, 0.035], [0.076, 0.050, 0.100])
        };
        m.egg(o, r, outfits::boots(p));
    }
    m
}
pub fn on_egg(r: V, x: f32, y: f32) -> f32 {
    r[2] * (1.0 - (x / r[0]).powi(2) - (y / r[1]).powi(2)).max(0.0).sqrt()
}

pub fn person(p: &Settler, pose: Pose, px: usize) -> Image {
    render(&settler(p, pose), Shot { rise: RISE, yaw: p.turned, mid: MID, span: SPAN, ground: true }, px)
}

/// A little one: what a session's background agent looks like, hopping from 0 to 1. A hooded novice in its cloth.
pub fn little(cloth: usize, up: f32, px: usize) -> Image {
    let p = Settler { turned: -12.0 + 22.0 * up, ..Settler::new(Outfit::Novice, cloth) };
    let mut m = settler(&p, Pose::Hop(up));
    m.resize(0.62);
    render(&m, Shot { rise: RISE, yaw: p.turned, mid: MID, span: SPAN, ground: true }, px)
}

/// Rods meeting at bends, for anything curved.
pub fn bend(m: &mut Model, pts: &[(V, f32)], s: Stuff) {
    let part = |a: (V, f32), b: (V, f32), t: f32| {
        (std::array::from_fn(|i| a.0[i] + (b.0[i] - a.0[i]) * t), a.1 + (b.1 - a.1) * t)
    };
    let mut smooth: Vec<(V, f32)> = vec![pts[0]]; // the corners cut once
    for w in pts.windows(2) {
        smooth.extend([part(w[0], w[1], 0.25), part(w[0], w[1], 0.75)]);
    }
    smooth.push(pts[pts.len() - 1]);
    for w in smooth.windows(2) {
        m.rod(w[0].0, w[1].0, w[0].1, w[1].1, s.moved(sub(w[0].0, pts[0].0))).melt(w[0].1 * 0.4);
    }
}
/// Points evenly round an upright ring: (x, z) and the angle in degrees.
pub fn around(n: usize, r: f32, first: f32) -> impl Iterator<Item = (f32, f32, f32)> {
    (0..n).map(move |i| {
        let a = first + 360.0 * i as f32 / n as f32;
        (r * a.to_radians().sin(), r * a.to_radians().cos(), a)
    })
}
