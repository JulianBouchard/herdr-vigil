//! The monsters of the Cinders: six elements in three ages. Made like the crew: a few large clean
//! shapes, one material each, lit eyes in the dark. Each models itself (`beasts/`) from a `Mood`: how it holds itself in one
//! drawing of a movement. Here are the moods, what they share (the face, stones, crystals, crust, limbs) and the list
//! of every picture.
mod air;
mod camp;
mod ice;
mod lava;
mod rock;
mod slime;
mod volcano;
mod wood;

use crate::crew::bend;
use crate::figure::{Model, Place, Shot, Stuff, V, dot, render};
use crate::look::{Rgb, lin, mix};
use crate::noise::smooth;
use crate::render::Image;
use std::sync::LazyLock;
pub use volcano::{FOOT as VOLCANO_FOOT, RIM_AT as VOLCANO_RIM, SPAN as VOLCANO_SPAN};

/// The square of every picture but the volcano's: its width, the height of its middle, how far down it feet stand.
pub const SPAN: f32 = 2.2;
const MID: f32 = 0.64;
const RISE: f32 = 24.0;
pub const FOOT: f32 = 0.5 + MID / SPAN;

#[derive(Clone, Copy, PartialEq)]
pub enum Species {
    Slime,
    Rock,
    Air,
    Wood,
    Ice,
    Lava,
}
#[derive(Clone, Copy, PartialEq)]
pub enum Age {
    Pup,
    Grown,
    Boss,
}
/// The numbers say how far into its movement the drawing is, 0 to 1.
#[derive(Clone, Copy, PartialEq)]
pub enum Act {
    Idle(f32),
    Rage(f32),
    Fight(f32),
    Sleep,
}
#[derive(Clone, Copy)]
pub enum Thing {
    Beast(Species, Age, Act),
    Egg(usize),
    Grave,
    Den(usize),
    Spark(usize),
}

pub const SPECIES: [(&str, Species); 6] = [
    ("slime", Species::Slime),
    ("rock", Species::Rock),
    ("air", Species::Air),
    ("wood", Species::Wood),
    ("ice", Species::Ice),
    ("lava", Species::Lava),
];
pub const AGES: [(&str, Age); 3] = [("pup", Age::Pup), ("grown", Age::Grown), ("boss", Age::Boss)];
/// The drawings of one movement, evenly through it: the map steps through them and does the timing.
pub const BEATS: usize = 12;
/// Each movement, and how far into it the one still drawing of it is.
type Movement = (&'static str, fn(f32) -> Act, f32);
const ACTS: [Movement; 3] = [("idle", Act::Idle, 0.35), ("rage", Act::Rage, 0.35), ("fight", Act::Fight, 0.0)];
fn each_age() -> impl Iterator<Item = (String, Species, Age)> {
    SPECIES.into_iter().flat_map(|(kind, species)| AGES.map(|(old, age)| (format!("{kind}-{old}"), species, age)))
}
/// Every film with its picture's name, a species and age after the other.
pub fn films() -> Vec<(String, [Thing; BEATS])> {
    each_age()
        .flat_map(|(name, species, age)| {
            ACTS.map(|(pose, act, _)| {
                (
                    format!("{name}-{pose}"),
                    std::array::from_fn(|i| Thing::Beast(species, age, act(i as f32 / (BEATS - 1) as f32))),
                )
            })
        })
        .collect()
}
/// Every single figure with its picture's name.
pub fn every() -> Vec<(String, Thing)> {
    let mut all = Vec::new();
    for (name, species, age) in each_age() {
        all.extend(ACTS.map(|(pose, act, t)| (format!("{name}-{pose}-still"), Thing::Beast(species, age, act(t)))));
        all.push((format!("{name}-sleep"), Thing::Beast(species, age, Act::Sleep)));
    }
    all.extend((0..3).map(|i| (format!("egg-{i}"), Thing::Egg(i))));
    all.push(("grave".into(), Thing::Grave));
    all.extend((0..4).map(|i| (format!("den-{i}"), Thing::Den(i))));
    all.extend((0..3).map(|i| (format!("spark-{i}"), Thing::Spark(i))));
    all
}
/// The volcano's pictures, all of the same square.
pub const PEAKS: [&str; 5] = ["volcano-calm", "volcano-smoke", "volcano-fire", "lava-0", "lava-1"];
pub fn peak(i: usize, px: usize) -> Image {
    volcano::peak(i, px)
}

pub fn draw(what: Thing, px: usize) -> Image {
    let Thing::Beast(species, age, act) = what else { return camp::draw(what, px) };
    let (mut m, s) = (Model::default(), mood(act));
    match species {
        Species::Slime => slime::model(&mut m, age, &s),
        Species::Rock => rock::model(&mut m, age, &s),
        Species::Air => air::model(&mut m, age, &s),
        Species::Wood => wood::model(&mut m, age, &s),
        Species::Ice => ice::model(&mut m, age, &s),
        Species::Lava => lava::model(&mut m, age, &s),
    }
    m.quick();
    render(&m, Shot { rise: RISE, yaw: s.yaw, mid: MID, span: SPAN, ground: true }, px)
}

/// How a monster holds itself. `tall` squashes and stretches, `jaw` and `rage` go from 0 to 1, `asleep` shuts its
/// eyes, `step` is how far each foot is off the ground.
#[derive(Clone, Copy)]
pub struct Mood {
    pub act: Act,
    pub yaw: f32,
    pub tall: f32,
    pub lift: f32,
    pub ahead: V,
    pub lean: V,
    pub look: V,
    pub jaw: f32,
    pub rage: f32,
    pub aside: f32,
    pub step: [f32; 2],
}
fn mood(act: Act) -> Mood {
    let calm = Mood {
        act,
        yaw: 20.0,
        tall: 1.0,
        lift: 0.0,
        ahead: [0.0; 3],
        lean: [0.0; 3],
        look: [0.0; 3],
        jaw: 0.0,
        rage: 0.0,
        aside: 0.0,
        step: [0.0; 2],
    };
    let to = |a: f32, b: f32, t: f32| a + (b - a) * t;
    match act {
        Act::Idle(t) => Mood {
            tall: to(0.976, 1.024, t),
            lean: [to(2.25, 0.0, t), 0.0, 0.0],
            look: [to(4.0, -2.0, t), to(-3.25, -1.75, t), 0.0],
            ..calm
        },
        Act::Rage(t) => Mood {
            yaw: 16.0,
            tall: to(0.98, 1.03, t),
            lean: [to(7.0, 2.0, t), 0.0, to(2.0, -2.0, t)],
            look: [to(-2.0, -11.0, t), to(-5.0, 5.0, t), 0.0],
            jaw: to(0.55, 1.0, t),
            rage: 1.0,
            step: [to(0.0, 0.035, t), 0.0],
            ..calm
        },
        Act::Fight(t) => Mood {
            yaw: 40.0,
            tall: to(1.03, 0.97, t),
            ahead: [to(-0.05, 0.07, t), 0.0, to(-0.05, 0.08, t)],
            lean: [to(-6.0, 11.0, t), 0.0, to(4.0, -5.0, t)],
            look: [to(-4.0, -6.0, t), to(0.0, 8.0, t), 0.0],
            jaw: to(0.80, 0.35, t),
            rage: 0.70,
            aside: 0.25,
            step: [to(0.0, 0.03, t), to(0.05, 0.0, t)],
            ..calm
        },
        Act::Sleep => {
            Mood { yaw: 26.0, tall: 0.90, lift: -0.11, lean: [15.0, 0.0, 4.0], look: [20.0, 0.0, 8.0], ..calm }
        }
    }
}
impl Mood {
    pub fn asleep(&self) -> bool {
        self.act == Act::Sleep
    }
    /// The body over its feet: squashed, leaning, thrown ahead.
    pub fn trunk(&self) -> Place {
        let wide = 1.0 / self.tall.sqrt();
        Place { o: add(self.ahead, [0.0, self.lift, 0.0]), ..Place::at([0.0; 3], self.lean) }
            .sized([wide, self.tall, wide])
    }
    /// Where a hand or what it holds is: at rest, spread in rage, drawn back and then at the end of a blow.
    pub fn hold(&self, rest: V, up: V, back: V, hit: V) -> V {
        match self.act {
            Act::Idle(t) => add(rest, [0.0, 0.015 * t, 0.0]),
            Act::Rage(t) => blend(blend(rest, up, 0.80), up, t),
            Act::Fight(t) => blend(back, hit, t),
            Act::Sleep => [rest[0] * 0.90, rest[1] * 0.95, rest[2] + 0.06],
        }
    }
    /// Something that is one way at rest and another in rage, a little livelier with the beat.
    pub fn roused(&self, rest: f32, up: f32) -> f32 {
        match self.act {
            Act::Idle(t) => rest + (up - rest) * 0.105 * t,
            Act::Rage(t) => rest + (up - rest) * (0.78 + 0.22 * t),
            Act::Fight(t) => rest + (up - rest) * (0.85 - 0.45 * t),
            Act::Sleep => rest,
        }
    }
    /// A soft body on the ground: it squashes more than a hard one and never leaves its place.
    pub fn blob(&self) -> Place {
        let tall = if self.asleep() { 0.78 } else { 1.0 + (self.tall - 1.0) * 2.2 };
        let wide = 1.0 / tall.sqrt();
        Place { o: self.ahead, ..Place::at([0.0; 3], crate::figure::mul(self.lean, 0.7)) }.sized([wide, tall, wide])
    }
    /// How the face turns; asleep it nods, but stays to be seen.
    pub fn gaze(&self) -> V {
        if self.asleep() { [-6.0, 0.0, 6.0] } else { self.look }
    }
    /// Where its fists are. The right one strikes, past the face at whoever stands there.
    pub fn fist(&self, i: usize, rest: V, up: V) -> V {
        if i == 1 {
            self.hold(rest, up, [up[0] * 0.92, up[1] * 1.10, -0.06], [0.400, up[1] * 0.62, 0.470])
        } else {
            self.hold(
                rest,
                [up[0], up[1] * 0.90, up[2]],
                add(rest, [-0.03, 0.150, 0.03]),
                add(rest, [-0.03, 0.090, 0.0]),
            )
        }
    }
    /// -1 to 1 along a movement.
    pub fn sway(&self) -> f32 {
        match self.act {
            Act::Idle(t) => (t - 0.5) * 1.5,
            Act::Rage(t) | Act::Fight(t) => t * 2.0 - 1.0,
            Act::Sleep => 0.0,
        }
    }
}

pub const SIDES: [f32; 2] = [-1.0, 1.0];
pub fn add(a: V, b: V) -> V {
    crate::figure::add(a, b)
}
pub fn blend(a: V, b: V, t: f32) -> V {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t)
}
/// Models one side and its mirror image.
pub fn both(m: &mut Model, mut f: impl FnMut(&mut Model, usize)) {
    for (i, s) in SIDES.into_iter().enumerate() {
        m.within(Place::HOME.sized([s, 1.0, 1.0]), |m| f(m, i));
    }
}

pub fn mix_hex(a: u32, b: u32, t: f32) -> Rgb {
    mix(lin(a), lin(b), t)
}
pub fn skin(hex: u32) -> Stuff {
    Stuff { gloss: 0.08, ..Stuff::matt(lin(hex)) }
}
pub fn bone() -> Stuff {
    skin(0xc9b996)
}
pub fn iron() -> Stuff {
    Stuff::metal(lin(0x565e68))
}
pub fn steel() -> Stuff {
    Stuff::metal(lin(0x98a1aa))
}
pub fn hide() -> Stuff {
    skin(0x3f2d21)
}
pub fn ink() -> Stuff {
    Stuff { gloss: 0.0, ..Stuff::matt([0.006, 0.006, 0.010]) }
}

/// Two lit eyes `gap` from the middle, `mouth` wide a small mouth below them (none at 0), `chin` further back, on a
/// body as round as `bow` says.
#[derive(Clone, Copy)]
pub struct Face {
    pub gap: f32,
    pub r: f32,
    pub bow: f32,
    pub light: u32,
    pub mouth: f32,
    pub chin: f32,
}
/// The one face they all have: upright ovals of light, wide apart; their tops slant in rage, asleep they are two arcs.
pub fn face(m: &mut Model, s: &Mood, at: Place, f: Face) {
    let (r, hue) = (f.r, lin(f.light));
    let (lit, line) = (
        Stuff { gloss: 0.0, ..Stuff::glowing(hue, 1.5 + 0.9 * s.rage) },
        Stuff { gloss: 0.0, ..Stuff::glowing(hue, 0.2) },
    );
    m.within(at, |m| {
        for side in SIDES {
            let x = side * f.gap;
            m.within(Place::at([x, 0.0, -f.gap * f.gap * f.bow], [0.0, side * f.gap * f.bow * 70.0, 0.0]), |m| {
                if s.asleep() {
                    limb(
                        m,
                        &[
                            ([-r * 0.80, 0.0, r * 0.12], r * 0.15),
                            ([0.0, -r * 0.40, r * 0.22], r * 0.18),
                            ([r * 0.80, 0.0, r * 0.12], r * 0.15),
                        ],
                        line,
                    );
                    return;
                }
                let (size, o) = ([r * 0.80, r * 1.12, r * 0.50], [s.aside * r * 0.55, 0.0, 0.0]);
                if s.rage > 0.0 {
                    m.within(Place::at(o, [0.0, 0.0, 180.0 + side * 24.0]), |m| {
                        m.dome([0.0; 3], size, -r * (0.42 - 0.16 * s.rage), lit);
                    });
                } else {
                    m.egg(o, size, lit);
                }
            });
        }
        let w = f.mouth;
        if w <= 0.0 {
            return;
        }
        m.within(Place::at([0.0, -r * 1.05, -f.chin], [0.0; 3]), |m| {
            if s.jaw < 0.2 {
                return if !s.asleep() {
                    limb(
                        m,
                        &[
                            ([-w, 0.0, -w * w * f.bow], w * 0.13),
                            ([0.0, -w * 0.42, 0.0], w * 0.15),
                            ([w, 0.0, -w * w * f.bow], w * 0.13),
                        ],
                        line,
                    )
                };
            }
            let high = w * (0.34 + 0.72 * s.jaw);
            let size = [w * 1.50, high * 0.62, 0.030];
            m.egg([0.0, -high * 0.62, -w * w * f.bow * 0.4], size, lit);
            for x in SIDES {
                m.rod(
                    [x * size[0] * 0.52, size[1] - high * 0.64, 0.012],
                    [x * size[0] * 0.48, size[1] * 0.36 - high * 0.62, 0.020],
                    w * 0.20,
                    w * 0.03,
                    skin(0x2a1c1c),
                );
            }
        });
    });
}
/// Eyes in the dark: a hollow with its front at `at`, half as wide and high as `size` says, and nothing else to be seen.
pub fn hollow(m: &mut Model, s: &Mood, at: V, size: [f32; 2], light: u32) {
    m.slab(add(at, [0.0, 0.0, -0.060]), [size[0], size[1], 0.060], 0.058, ink());
    face(
        m,
        s,
        Place::at(add(at, [0.0, -0.004, 0.006]), [0.0; 3]),
        Face { gap: size[0] * 0.45, r: 0.058, bow: 0.8, light, mouth: 0.0, chin: 0.0 },
    );
}

/// Even directions around a ball, each pushed a little off its place.
fn around<const N: usize>(seed: f32) -> [V; N] {
    std::array::from_fn(|i| {
        let y = 1.0 - (i as f32 + 0.5) / N as f32 * 2.0;
        let a = i as f32 * 2.399_963 + seed;
        let r = (1.0 - y * y).sqrt();
        let off = |k: f32| 0.34 * ((i as f32 + 1.0) * k + seed).sin();
        crate::figure::unit([a.cos() * r + off(12.9), y + off(78.2), a.sin() * r + off(37.7)])
    })
}
fn most(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0);
    a.max(b) + h * h * 0.25 / k
}
/// A boulder about one unit in radius: flat faces, worn edges.
pub fn boulder(p: V) -> f32 {
    static FACES: LazyLock<[V; 15]> = LazyLock::new(|| around(1.7));
    FACES.iter().enumerate().fold(f32::MIN, |d, (i, n)| most(d, dot(*n, p) - 0.84 - 0.05 * (i % 3) as f32, 0.10))
}
/// The same one of cloud: its edges are blown soft.
pub fn billow(p: V) -> f32 {
    static FACES: LazyLock<[V; 15]> = LazyLock::new(|| around(3.1));
    FACES.iter().fold(f32::MIN, |d, n| most(d, dot(*n, p) - 0.80, 0.42))
}
/// A six-sided crystal standing on its place, one unit high and a fifth of that in radius.
pub fn crystal(p: V) -> f32 {
    const TIP: (f32, f32) = (0.507, 0.862);
    static SIDES6: LazyLock<[[f32; 2]; 6]> = LazyLock::new(|| {
        std::array::from_fn(|i| {
            let (s, c) = (i as f32 * 1.047_198 + 0.3).sin_cos();
            [c, s]
        })
    });
    let mut d = -p[1] - 0.02;
    for n in SIDES6.iter() {
        let out = n[0] * p[0] + n[1] * p[2];
        d = most(d, (out - 0.20).max(TIP.1 * out + TIP.0 * (p[1] - 1.0)), 0.018);
    }
    d
}
/// How far a direction is from the seam between two plates of crust.
fn seam(p: V) -> f32 {
    static PLATES: LazyLock<[V; 17]> = LazyLock::new(|| around(0.4));
    let u = crate::figure::unit(p);
    let (mut a, mut b) = (f32::MAX, f32::MAX);
    for q in PLATES.iter() {
        let d = crate::figure::len(crate::figure::sub(u, *q));
        if d < a {
            (a, b) = (d, a);
        } else if d < b {
            b = d;
        }
    }
    (b - a) * 0.5
}
/// A ball of cooled crust, one unit in radius, split into plates.
pub fn crust(p: V) -> f32 {
    (crate::figure::len(p) - 1.0 + 0.085 * smooth(0.100, 0.020, seam(p))) * 0.75
}
/// `hot`: 0 at rest, 1 in rage, -1 asleep.
fn molten(p: V, hot: f32) -> (Rgb, f32) {
    let open = smooth(0.062 + 0.02 * hot, 0.030 + 0.02 * hot, seam(p));
    let lava: Rgb = if hot < 0.0 { [0.62, 0.060, 0.012] } else { [1.0, 0.200 + 0.12 * hot, 0.022] };
    (mix(lin(0x40292a), lava, open), open * (1.7 + if hot < 0.0 { 1.3 } else { 0.8 } * hot))
}
/// What shows between the plates.
pub fn crusted(s: &Mood) -> Stuff {
    Stuff {
        gloss: 0.22,
        paint: Some(if s.rage > 0.0 {
            |p| molten(p, 1.0)
        } else if s.asleep() {
            |p| molten(p, -1.0)
        } else {
            |p| molten(p, 0.0)
        }),
        ..Stuff::matt([0.1; 3])
    }
}

/// A crystal from `o`, `long`, as thick as `wide` says.
pub fn shard(m: &mut Model, o: V, way: V, long: f32, wide: f32, s: Stuff) {
    m.within(Place::along(o, way, [0.2, 0.1, 1.0]).sized([wide / 0.2, long, wide / 0.2]), |m| {
        m.form([0.0; 3], 1.04, crystal, s);
    });
}
pub fn stone(m: &mut Model, o: V, r: V, turn: V, s: Stuff) {
    m.within(Place::at(o, turn).sized(r), |m| {
        m.form([0.0; 3], 1.08, boulder, s);
    });
}

/// A limb along a smooth line through its joints, as thick as each says. Its root melts in.
pub fn limb(m: &mut Model, pts: &[(V, f32)], s: Stuff) {
    let steps = if pts.len() > 2 { 5 } else { 1 };
    let at = |i: isize| pts[i.clamp(0, pts.len() as isize - 1) as usize];
    let along = |a: f32, b: f32, c: f32, d: f32, t: f32| {
        0.5 * (2.0 * b
            + (c - a) * t
            + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t
            + (3.0 * b - a - 3.0 * c + d) * t * t * t)
    };
    let mut before = pts[0];
    for i in 0..pts.len() as isize - 1 {
        let (a, b, c, d) = (at(i - 1), at(i), at(i + 1), at(i + 2));
        for n in 1..=steps {
            let t = n as f32 / steps as f32;
            let next: (V, f32) =
                (std::array::from_fn(|k| along(a.0[k], b.0[k], c.0[k], d.0[k], t)), b.1 + (c.1 - b.1) * t);
            m.rod(before.0, next.0, before.1, next.1, s.moved(crate::figure::sub(before.0, pts[0].0)))
                .melt(if i == 0 && n == 1 { before.1 * 0.4 } else { 0.0 });
            before = next;
        }
    }
}

/// A tongue of flame from its root upward: hot below, `c` at the tip, swaying with `sway`.
pub fn flame(m: &mut Model, o: V, high: f32, r: f32, sway: f32, hot: Rgb, c: Rgb) {
    let s = Stuff { gloss: 0.0, ..Stuff::glowing(hot, 0.9) }.fading(1, 0.0, high * 0.7, c);
    let at = |x: f32, y: f32, k: f32| (add(o, [x * high, y * high, 0.0]), r * k);
    bend(
        m,
        &[at(0.0, 0.05, 0.92), at(sway * 0.05, 0.28, 1.0), at(-sway * 0.10, 0.58, 0.60), at(sway * 0.16, 0.98, 0.06)],
        s,
    );
}
/// A skull facing its place's front, one unit wide.
pub fn skull(m: &mut Model, at: Place, wide: f32) {
    m.within(at.sized([wide; 3]), |m| {
        m.egg([0.0, 0.10, 0.0], [0.50, 0.46, 0.46], bone());
        m.slab([0.0, -0.34, 0.12], [0.27, 0.20, 0.24], 0.08, bone()).melt(0.10);
        for x in SIDES {
            m.egg([x * 0.20, 0.03, 0.40], [0.145, 0.165, 0.10], ink());
        }
        m.egg([0.0, -0.16, 0.44], [0.05, 0.07, 0.05], ink());
        for x in [-0.12, 0.0, 0.12] {
            m.rod([x, -0.36, 0.36], [x, -0.52, 0.35], 0.022, 0.022, ink());
        }
    });
}
