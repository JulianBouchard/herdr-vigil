//! Small modelled things (people, their tools, animals) rendered one by one, with a clear background and a
//! dark outline that keeps them readable on any ground. A model is a list of rounded solids; x is right,
//! y up, z toward the viewer, and one unit is a person's height.
use crate::look::{Rgb, mix};
use crate::par;
use crate::render::{Image, byte};

pub type V = [f32; 3];
const SUN: V = [-0.545, 0.640, 0.542];
const SUN_LIGHT: Rgb = [2.35, 2.12, 1.80];
const SKY_LIGHT: Rgb = [0.62, 0.72, 0.92];
const EARTH_LIGHT: Rgb = [0.36, 0.30, 0.22];
const INK: Rgb = [0.0045, 0.0075, 0.0150];
const TILE: usize = 16;

pub fn add(a: V, b: V) -> V {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
pub fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
pub fn mul(a: V, k: f32) -> V {
    [a[0] * k, a[1] * k, a[2] * k]
}
pub fn dot(a: V, b: V) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn len(a: V) -> f32 {
    dot(a, a).sqrt()
}
pub fn unit(a: V) -> V {
    mul(a, 1.0 / len(a).max(1e-6))
}
pub fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/// Where a part stands: its origin and its three axes (stretched ones make it slimmer or taller).
#[derive(Clone, Copy)]
pub struct Place {
    pub o: V,
    pub axes: [V; 3],
}
impl Place {
    pub const HOME: Place = Place { o: [0.0; 3], axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]] };
    /// Moved to `o` and turned by degrees about x, then y, then z.
    pub fn at(o: V, turn: V) -> Place {
        let [(sx, cx), (sy, cy), (sz, cz)] = turn.map(|d| d.to_radians().sin_cos());
        let spin = |v: V| {
            let v = [v[0], v[1] * cx - v[2] * sx, v[1] * sx + v[2] * cx];
            let v = [v[0] * cy + v[2] * sy, v[1], v[2] * cy - v[0] * sy];
            [v[0] * cz - v[1] * sz, v[0] * sz + v[1] * cz, v[2]]
        };
        Place { o, axes: Place::HOME.axes.map(spin) }
    }
    /// At `o` with its y axis along `dir`; `front` is roughly where its z axis points.
    pub fn along(o: V, dir: V, front: V) -> Place {
        let y = unit(dir);
        let x = unit(cross(y, front));
        Place { o, axes: [x, y, cross(x, y)] }
    }
    pub fn out(&self, p: V) -> V {
        add(self.o, self.turn(p))
    }
    pub fn turn(&self, p: V) -> V {
        let [x, y, z] = self.axes;
        add(add(mul(x, p[0]), mul(y, p[1])), mul(z, p[2]))
    }
    pub fn sized(self, by: V) -> Place {
        Place { axes: [mul(self.axes[0], by[0]), mul(self.axes[1], by[1]), mul(self.axes[2], by[2])], ..self }
    }
    /// The way back from outside to inside, as rows.
    fn inverse(&self) -> [V; 3] {
        let [x, y, z] = self.axes;
        let k = 1.0 / dot(x, cross(y, z));
        [mul(cross(y, z), k), mul(cross(z, x), k), mul(cross(x, y), k)]
    }
    fn then(&self, inner: Place) -> Place {
        Place { o: self.out(inner.o), axes: inner.axes.map(|a| self.turn(a)) }
    }
}

/// How a surface looks. `gloss` 0..1, `metal` mirrors the sky, `glow` shines by itself, `clear` 0..1 is a jelly
/// that shows what is in it, `paint` gives colour and glow by the place on the part.
#[derive(Clone, Copy)]
pub struct Stuff {
    pub c: Rgb,
    pub gloss: f32,
    pub metal: bool,
    pub glow: f32,
    pub stripe: Option<Stripe>,
    pub fade: Option<Fade>,
    pub clear: f32,
    pub paint: Option<fn(V) -> (Rgb, f32)>,
}
/// Turns into a second colour along the part's own axis, between two places on it.
#[derive(Clone, Copy)]
pub struct Fade {
    pub axis: usize,
    pub from: f32,
    pub to: f32,
    pub c: Rgb,
}
/// Bands of a second colour across the part's own axis (0 x, 1 y, 2 z).
#[derive(Clone, Copy)]
pub struct Stripe {
    pub axis: usize,
    pub every: f32,
    pub wide: f32,
    pub c: Rgb,
}
impl Stuff {
    pub const fn matt(c: Rgb) -> Stuff {
        Stuff { c, gloss: 0.12, metal: false, glow: 0.0, stripe: None, fade: None, clear: 0.0, paint: None }
    }
    pub const fn shiny(c: Rgb) -> Stuff {
        Stuff { gloss: 0.7, ..Stuff::matt(c) }
    }
    pub const fn metal(c: Rgb) -> Stuff {
        Stuff { gloss: 0.9, metal: true, ..Stuff::matt(c) }
    }
    pub const fn glowing(c: Rgb, glow: f32) -> Stuff {
        Stuff { gloss: 0.3, glow, ..Stuff::matt(c) }
    }
    pub const fn fading(self, axis: usize, from: f32, to: f32, c: Rgb) -> Stuff {
        Stuff { fade: Some(Fade { axis, from, to, c }), ..self }
    }
    /// For a part whose origin lies `by` further along: its fade stays where it was.
    pub fn moved(self, by: V) -> Stuff {
        Stuff { fade: self.fade.map(|f| Fade { from: f.from - by[f.axis], to: f.to - by[f.axis], ..f }), ..self }
    }
    pub const fn striped(self, axis: usize, every: f32, wide: f32, c: Rgb) -> Stuff {
        Stuff { stripe: Some(Stripe { axis, every, wide, c }), ..self }
    }
}

#[derive(Clone, Copy)]
enum Shape {
    Egg(V),
    Rod {
        b: V,
        ra: f32,
        rb: f32,
    },
    Slab {
        half: V,
        round: f32,
    },
    /// About the y axis: radius `ra` at -h, `rb` at +h.
    Cone {
        ra: f32,
        rb: f32,
        h: f32,
        round: f32,
    },
    /// About the y axis.
    Ring {
        big: f32,
        small: f32,
    },
    /// What is left of an egg above a height.
    Dome {
        r: V,
        cut: f32,
    },
    /// A flat outline (x, y) with a thickness, bent back or forth like a leaf by `bow`.
    Plate {
        edge: &'static [[f32; 2]],
        half: f32,
        bow: f32,
        reach: f32,
    },
    /// Any other solid: about how far a place is from it.
    Form {
        away: fn(V) -> f32,
        reach: f32,
    },
}
impl Shape {
    /// The middle and the radius of a ball that holds it; a rod's is about its foot unless it should be `tight`.
    fn ball(&self, tight: bool) -> (V, f32) {
        match *self {
            Shape::Rod { b, ra, rb } if !tight => ([0.0; 3], len(b) + ra.max(rb)),
            Shape::Rod { b, ra, rb } => (mul(b, 0.5), len(b) * 0.5 + ra.max(rb)),
            Shape::Egg(r) | Shape::Dome { r, .. } => ([0.0; 3], r[0].max(r[1]).max(r[2])),
            Shape::Slab { half, round } => ([0.0; 3], len(half) + round),
            Shape::Cone { ra, rb, h, round } => ([0.0; 3], (ra.max(rb).powi(2) + h * h).sqrt() + round),
            Shape::Ring { big, small } => ([0.0; 3], big + small),
            Shape::Plate { reach, .. } | Shape::Form { reach, .. } => ([0.0; 3], reach),
        }
    }
    fn away(&self, p: V) -> f32 {
        match *self {
            Shape::Egg(r) => egg(p, r),
            Shape::Dome { r, cut } => -melt(-egg(p, r), p[1] - cut, 0.012),
            Shape::Form { away, .. } => away(p),
            Shape::Plate { edge, half, bow, reach } => {
                let far = len(p) - reach;
                if far > 0.1 { far } else { plate(p, edge, half, bow) }
            }
            Shape::Rod { b, ra, rb } => {
                let t = (dot(p, b) / dot(b, b).max(1e-9)).clamp(0.0, 1.0);
                len(sub(p, mul(b, t))) - (ra + (rb - ra) * t)
            }
            Shape::Slab { half, round } => {
                let q: V = std::array::from_fn(|i| p[i].abs() - half[i]);
                len(q.map(|v| v.max(0.0))) + q[0].max(q[1]).max(q[2]).min(0.0) - round
            }
            Shape::Cone { ra, rb, h, round } => {
                let q = [(p[0] * p[0] + p[2] * p[2]).sqrt(), p[1]];
                let (k1, k2) = ([rb, h], [rb - ra, 2.0 * h]);
                let ca = [q[0] - q[0].min(if q[1] < 0.0 { ra } else { rb }), q[1].abs() - h];
                let t = (((k1[0] - q[0]) * k2[0] + (k1[1] - q[1]) * k2[1]) / (k2[0] * k2[0] + k2[1] * k2[1]))
                    .clamp(0.0, 1.0);
                let cb = [q[0] - k1[0] + k2[0] * t, q[1] - k1[1] + k2[1] * t];
                let s = if cb[0] < 0.0 && ca[1] < 0.0 { -1.0 } else { 1.0 };
                s * (ca[0] * ca[0] + ca[1] * ca[1]).min(cb[0] * cb[0] + cb[1] * cb[1]).sqrt() - round
            }
            Shape::Ring { big, small } => {
                let q = (p[0] * p[0] + p[2] * p[2]).sqrt() - big;
                (q * q + p[1] * p[1]).sqrt() - small
            }
        }
    }
}

fn plate(p: V, edge: &[[f32; 2]], half: f32, bow: f32) -> f32 {
    const ROUND: f32 = 0.008;
    let q = [outside(edge, [p[0], p[1]]) + ROUND, (p[2] - bow * p[0] * p[0]).abs() - half + ROUND];
    let d = (q[0].max(0.0).powi(2) + q[1].max(0.0).powi(2)).sqrt() + q[0].max(q[1]).min(0.0) - ROUND;
    d / (1.0 + (2.0 * bow * p[0]).powi(2)).sqrt()
}
/// Two balls and the skin stretched over both.
fn taper(p: V, b: V, ra: f32, rb: f32) -> f32 {
    let (long, dr) = (dot(b, b), ra - rb);
    let slope = long - dr * dr;
    if slope <= 0.0 {
        return (len(p) - ra).min(len(sub(p, b)) - rb);
    }
    let y = dot(p, b);
    let x = len(sub(mul(p, long), mul(b, y)));
    let (from_a, from_b) = (y * y.abs() * long * slope, (y - long) * (y - long).abs() * long * slope);
    let edge = dr * dr.abs() * x * x;
    if from_b > edge {
        len(sub(p, b)) - rb
    } else if from_a < edge {
        len(p) - ra
    } else {
        (x * (slope / long).sqrt() + y * dr) / long - ra
    }
}
fn egg(p: V, r: V) -> f32 {
    let a = len([p[0] / r[0], p[1] / r[1], p[2] / r[2]]);
    let b = len([p[0] / (r[0] * r[0]), p[1] / (r[1] * r[1]), p[2] / (r[2] * r[2])]);
    if b < 1e-6 { -r[0].min(r[1]).min(r[2]) } else { a * (a - 1.0) / b }
}
/// How far a point is from a closed outline, negative inside it.
fn outside(edge: &[[f32; 2]], p: [f32; 2]) -> f32 {
    let (mut near, mut inside, mut b) = (f32::MAX, false, edge[edge.len() - 1]);
    for &a in edge {
        let (e, w) = ([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
        let t = ((w[0] * e[0] + w[1] * e[1]) / (e[0] * e[0] + e[1] * e[1]).max(1e-9)).clamp(0.0, 1.0);
        near = near.min((w[0] - e[0] * t).powi(2) + (w[1] - e[1] * t).powi(2));
        if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < e[0] * w[1] / e[1] + a[0] {
            inside = !inside;
        }
        b = a;
    }
    if inside { -near.sqrt() } else { near.sqrt() }
}

#[derive(Clone, Copy)]
pub struct Part {
    shape: Shape,
    place: Place,
    stuff: Stuff,
    blend: f32,
    carve: bool,
    back: [V; 3],
    least: f32,
    mid: V,
    round: f32,
    quick: bool,
}
impl Part {
    fn local(&self, p: V) -> V {
        let d = sub(p, self.place.o);
        self.back.map(|row| dot(row, d))
    }
    /// Never more than the true distance, also where the part is stretched.
    fn away(&self, p: V) -> f32 {
        let at = self.local(p);
        let d = match self.shape {
            Shape::Plate { edge, half, bow, .. } if self.quick => plate(at, edge, half, bow), // a rough distance from afar would show in its shadow
            Shape::Rod { b, ra, rb } if self.quick => taper(at, b, ra, rb), // the plain rod has a step where two of them meet
            shape => shape.away(at),
        };
        d * self.least
    }
    /// Ready to be drawn, seen from a side.
    fn seen(&self, from: Place) -> Part {
        let place = from.then(self.place);
        let size = place.axes.map(len);
        let least = size[0].min(size[1]).min(size[2]);
        let (mid, reach) = self.shape.ball(self.quick);
        Part {
            place,
            back: place.inverse(),
            least,
            mid: place.out(mid),
            round: reach * size[0].max(size[1]).max(size[2]),
            blend: self.blend * least,
            ..*self
        }
    }
    /// Whether it is surely further than `d` from a place, by the ball around it.
    fn beyond(&self, p: V, d: f32) -> bool {
        let to = sub(p, self.mid);
        dot(to, to) > (d + self.round).powi(2)
    }
    /// Melts into what was modelled before it.
    pub fn melt(&mut self, k: f32) -> &mut Part {
        self.blend = k;
        self
    }
    /// Turns about its own origin, by degrees.
    pub fn turn(&mut self, x: f32, y: f32, z: f32) -> &mut Part {
        self.place = self.place.then(Place::at([0.0; 3], [x, y, z]));
        self
    }
    /// Takes away instead of adding.
    pub fn carve(&mut self) -> &mut Part {
        self.carve = true;
        self
    }
}

pub struct Model {
    parts: Vec<Part>,
    here: Place,
}
impl Default for Model {
    fn default() -> Model {
        Model { parts: Vec::new(), here: Place::HOME }
    }
}
impl Model {
    fn push(&mut self, shape: Shape, o: V, stuff: Stuff) -> &mut Part {
        let place = self.here.then(Place { o, ..Place::HOME });
        self.parts.push(Part {
            shape,
            place,
            stuff,
            blend: 0.0,
            carve: false,
            back: Place::HOME.axes,
            least: 1.0,
            mid: [0.0; 3],
            round: 0.0,
            quick: false,
        });
        self.parts.last_mut().expect("just pushed")
    }
    pub fn egg(&mut self, o: V, r: V, s: Stuff) -> &mut Part {
        self.push(Shape::Egg(r), o, s)
    }
    pub fn ball(&mut self, o: V, r: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Egg([r; 3]), o, s)
    }
    pub fn rod(&mut self, a: V, b: V, ra: f32, rb: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Rod { b: sub(b, a), ra, rb }, a, s)
    }
    pub fn slab(&mut self, o: V, half: V, round: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Slab { half: half.map(|h| (h - round).max(0.001)), round }, o, s)
    }
    pub fn cone(&mut self, o: V, ra: f32, rb: f32, h: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Cone { ra, rb, h, round: 0.006 }, o, s)
    }
    pub fn ring(&mut self, o: V, big: f32, small: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Ring { big, small }, o, s)
    }
    pub fn dome(&mut self, o: V, r: V, cut: f32, s: Stuff) -> &mut Part {
        self.push(Shape::Dome { r, cut }, o, s)
    }
    pub fn plate(&mut self, o: V, edge: &'static [[f32; 2]], half: f32, bow: f32, s: Stuff) -> &mut Part {
        let reach = edge.iter().map(|p| len([p[0], p[1], half + (bow * p[0] * p[0]).abs()])).fold(0.0, f32::max);
        self.push(Shape::Plate { edge, half, bow, reach }, o, s)
    }
    pub fn form(&mut self, o: V, reach: f32, away: fn(V) -> f32, s: Stuff) -> &mut Part {
        self.push(Shape::Form { away, reach }, o, s)
    }
    /// Drawn several times faster: what is far from a place is left out of its light. A flat egg darkens a little
    /// less than it would, so the crew, who are done, do without.
    pub fn quick(&mut self) {
        self.parts.iter_mut().for_each(|q| q.quick = true);
    }
    /// Smaller or larger as a whole, about the ground between the feet.
    pub fn resize(&mut self, k: f32) {
        for q in &mut self.parts {
            q.place = Place { o: mul(q.place.o, k), ..q.place.sized([k; 3]) };
        }
    }
    /// Models inside a place of its own.
    pub fn within(&mut self, place: Place, f: impl FnOnce(&mut Model)) {
        let before = self.here;
        self.here = before.then(place);
        f(self);
        self.here = before;
    }
}

fn scene(parts: &[&Part], p: V) -> f32 {
    let mut d = f32::MAX;
    for q in parts {
        if q.quick && d < 1.0 && q.beyond(p, d.abs() + q.blend) {
            continue;
        }
        let e = q.away(p);
        d = if q.carve { d.max(-e) } else { melt(d, e, q.blend) };
    }
    d
}
fn melt(a: f32, b: f32, k: f32) -> f32 {
    if k <= 0.0 || (a - b).abs() >= k {
        return a.min(b);
    }
    let h = k - (a - b).abs();
    a.min(b) - h * h * 0.25 / k
}
/// The surface at `p`: its nearest part's, eased over where two melt together.
fn surface(parts: &[&Part], p: V) -> Stuff {
    let mut best = (f32::MAX, Stuff::matt([0.5; 3]));
    for q in parts {
        let at = q.local(p);
        let d = if q.quick { q.away(p) } else { q.shape.away(at) * q.least };
        // where two parts melt the skin lies outside both: what is near it, like an eye, must not colour it
        let skin = if q.quick && !q.carve { melt(best.0, d, q.blend) } else { d.min(best.0) };
        if q.carve {
            best.0 = best.0.max(-d);
            continue;
        }
        let soft = q.blend * 0.35;
        if d >= best.0 + soft {
            best.0 = skin;
            continue;
        }
        let mut s = q.stuff;
        if let Some(b) = s.stripe
            && (at[b.axis] / b.every).rem_euclid(1.0) < b.wide
        {
            s.c = b.c;
        }
        if let Some(f) = s.fade {
            let t = ((at[f.axis] - f.from) / (f.to - f.from)).clamp(0.0, 1.0);
            s.c = mix(s.c, f.c, t * t * (3.0 - 2.0 * t));
        }
        if let Some(paint) = s.paint {
            (s.c, s.glow) = paint(at);
        }
        if soft > 0.0 && (d - best.0).abs() < soft {
            let t = 0.5 + 0.5 * (best.0 - d) / soft;
            s.c = std::array::from_fn(|i| best.1.c[i] + (s.c[i] - best.1.c[i]) * t);
            best = (skin, s);
        } else if d < best.0 {
            best = (skin, s);
        }
    }
    best.1
}

/// The camera: how high it looks from, the square it sees (its middle's height, its width), and whether
/// there is ground to cast a shadow on.
#[derive(Clone, Copy)]
pub struct Shot {
    pub rise: f32,
    pub yaw: f32,
    pub mid: f32,
    pub span: f32,
    pub ground: bool,
}

/// How a picture ends: in an ink line, or bare and as solid as a rule says for a place and what lies there.
#[derive(Clone, Copy)]
pub enum Edge {
    Ink,
    Bare(fn(V, &Stuff) -> f32),
}

/// `px` square, clear where nothing stands, with an ink line around it.
pub fn render(model: &Model, shot: Shot, px: usize) -> Image {
    render_to(model, shot, px, Edge::Ink)
}
pub fn render_to(model: &Model, shot: Shot, px: usize, edge: Edge) -> Image {
    const SS: usize = 2;
    let n = px * SS;
    let (s, c) = shot.rise.to_radians().sin_cos();
    let spin = Place::at([0.0; 3], [0.0, shot.yaw, 0.0]);
    let parts: Vec<Part> = model.parts.iter().map(|q| q.seen(spin)).collect();
    let (up, near): (V, V) = ([0.0, c, -s], [0.0, s, c]);
    let step = shot.span / n as f32;
    let all: Vec<&Part> = parts.iter().collect();
    let round: Vec<(f32, f32, f32)> =
        parts.iter().map(|q| (q.mid[0], dot(q.mid, up), q.round + q.blend + 0.02)).collect();
    let mut film = vec![[0.0f32; 4]; n * n]; // column by column; a shadow on the ground is a negative cover
    // one ray in four, spread over its neighbours by the blur in `outline`
    let ground = |ix: usize, iy: usize, u: f32, v: f32| {
        let edge = ((shot.span * 0.5 - u) / (shot.span * 0.10)).clamp(0.0, 1.0);
        [
            0.0,
            0.0,
            0.0,
            if shot.ground && ix.is_multiple_of(2) && iy.is_multiple_of(2) && cast(&parts, u, v, up, near) {
                -edge
            } else {
                0.0
            },
        ]
    };
    par::columns(&mut film, n, |ix, col| {
        let u = (ix as f32 + 0.5) * step - shot.span * 0.5;
        for (block, cells) in col.chunks_mut(TILE).enumerate() {
            let v_of = |i: usize| shot.mid + shot.span * 0.5 - ((block * TILE + i) as f32 + 0.5) * step;
            let (hi, lo) = (v_of(0), v_of(cells.len()));
            let here: Vec<&Part> = parts
                .iter()
                .zip(&round)
                .filter(|(_, r)| (r.0 - u).abs() < r.2 && r.1 - r.2 < hi && r.1 + r.2 > lo)
                .map(|(q, _)| q)
                .collect();
            let empty = here.iter().all(|q| q.carve);
            let within: Vec<&Part> = if here.iter().any(|q| q.stuff.clear > 0.0) {
                here.iter().copied().filter(|q| q.stuff.clear <= 0.0).collect()
            } else {
                Vec::new()
            };
            // no ray meets anything before the nearest ball or behind the furthest
            let quick = here.iter().any(|q| q.quick);
            let first = if !quick {
                0.0
            } else {
                here.iter().map(|q| 1.6 - dot(q.mid, near) - q.round - q.blend).fold(f32::MAX, f32::min).max(0.0)
            };
            let last = if !quick {
                3.2
            } else {
                here.iter().map(|q| 1.6 - dot(q.mid, near) + q.round + q.blend).fold(0.0, f32::max).min(3.2)
            };
            for (i, out) in cells.iter_mut().enumerate() {
                if empty {
                    *out = ground(ix, block * TILE + i, u, v_of(i));
                    continue;
                }
                let from = add(add([u, 0.0, 0.0], mul(up, v_of(i))), mul(near, 1.6));
                let mut t = first;
                for _ in 0..90 {
                    let d = scene(&here, sub(from, mul(near, t)));
                    if d < 0.0008 || t > last {
                        break;
                    }
                    t += d * 0.92;
                }
                if t <= last {
                    let p = sub(from, mul(near, t));
                    let s = surface(&here, p);
                    let mut c = shade(&here, &all, p, near, s);
                    if s.clear > 0.0 {
                        c = see_through(c, s, &here, &within, p, near);
                    }
                    let solid = match edge {
                        Edge::Ink => 1.0,
                        Edge::Bare(rule) => rule(p, &s),
                    };
                    *out = [c[0], c[1], c[2], solid];
                } else {
                    *out = ground(ix, block * TILE + i, u, v_of(i));
                }
            }
        }
    });
    match edge {
        Edge::Ink => outline(&film, n, px, SS),
        Edge::Bare(_) => bare(&film, n, px, SS),
    }
}

/// A jelly's colour with what lies in it, and brighter where it is thin.
fn see_through(c: Rgb, s: Stuff, here: &[&Part], within: &[&Part], p: V, eye: V) -> Rgb {
    const THICK: f32 = 0.22;
    let thin = (1.0 + scene(here, sub(p, mul(eye, THICK))) / THICK).clamp(0.0, 1.0);
    let c: Rgb = std::array::from_fn(|i| c[i] + s.c[i] * (0.25 + 0.75 * thin));
    let mut t = 0.0;
    while t < 0.6 && !within.is_empty() {
        let q = sub(p, mul(eye, t));
        let d = scene(within, q);
        if d < 0.001 {
            let seen = shade(within, within, q, eye, surface(within, q));
            return mix(c, std::array::from_fn(|i| seen[i] * (0.25 + 0.9 * s.c[i])), s.clear * (-3.2 * t).exp());
        }
        t += d;
    }
    c
}

/// Whether the ground is in shadow where a ray that met nothing meets it.
fn cast(parts: &[Part], u: f32, v: f32, up: V, near: V) -> bool {
    const HIGH: V = [-0.500, 0.780, 0.376]; // a higher sun than the one that lights: the shadow stays in the picture
    let from = add([u, 0.0, 0.0], mul(up, v));
    let p = sub(from, mul(near, from[1] / near[1]));
    let way: Vec<&Part> = parts
        .iter()
        .filter(|q| {
            let to = sub(q.mid, p);
            let off = sub(to, mul(HIGH, dot(to, HIGH)));
            !q.carve && dot(off, off) < q.round.powi(2)
        })
        .collect();
    let mut t = 0.004;
    for _ in 0..if way.is_empty() { 0 } else { 48 } {
        let d = scene(&way, add(p, mul(HIGH, t)));
        if d < 0.0015 {
            return true;
        }
        t += d.max(0.003);
        if t > 2.0 {
            break;
        }
    }
    false
}

fn shade(here: &[&Part], all: &[&Part], p: V, eye: V, s: Stuff) -> Rgb {
    const E: f32 = 0.0016;
    let slope = |i: usize| {
        let mut a = p;
        let mut b = p;
        a[i] += E;
        b[i] -= E;
        scene(here, a) - scene(here, b)
    };
    let n = unit([slope(0), slope(1), slope(2)]);
    let start = add(p, mul(n, 0.006));
    let (mut sun, mut t) = (1.0f32, 0.012);
    // only what comes near the way to the sun can darken it
    let mut way = [all[0]; 96];
    let mut n_way = 0;
    for q in all {
        let to = sub(q.mid, start);
        let along = dot(to, SUN);
        if n_way < way.len()
            && (!q.quick || along > -q.round - 0.1 && dot(to, to) - along * along < (q.round + 0.1).powi(2))
        {
            way[n_way] = q;
            n_way += 1;
        }
    }
    for _ in 0..if n_way == 0 { 0 } else { 18 } {
        let d = scene(&way[..n_way], add(start, mul(SUN, t)));
        sun = sun.min(9.0 * d / t);
        if sun < 0.02 || t > 0.9 {
            break;
        }
        t += d.clamp(0.012, 0.09);
    }
    let sun = sun.clamp(0.0, 1.0);
    let mut open = 0.0;
    for i in 1..=4 {
        let h = 0.018 * i as f32;
        open += (h - scene(here, add(p, mul(n, h)))).max(0.0) / h * [0.42, 0.28, 0.18, 0.12][i - 1];
    }
    let open = (1.0 - 0.95 * open).clamp(0.12, 1.0);
    // a soft terminator: these are toys in the sun, not photographs
    let key = ((dot(n, SUN) + 0.18) / 1.18).max(0.0) * (0.10 + 0.90 * sun);
    let (above, below) = (0.5 + 0.5 * n[1], 0.5 - 0.5 * n[1]);
    let look = dot(n, eye).clamp(0.0, 1.0);
    let rim = (1.0 - look).powi(3) * (0.35 + 0.65 * above) * open * (0.55 + 0.45 * (n[0] * 0.9).clamp(-1.0, 1.0));
    let half = unit(add(SUN, eye));
    let shine = dot(n, half).max(0.0).powf(8.0 + 90.0 * s.gloss) * s.gloss * sun;
    if s.metal {
        let r = sub(mul(n, 2.0 * dot(n, eye)), eye); // what it mirrors: bright sky, a dark horizon, warm ground
        let sky = if r[1] > 0.0 { 0.34 + 1.05 * r[1].powf(0.6) } else { 0.16 + 0.22 * -r[1] };
        return std::array::from_fn(|i| {
            s.c[i] * (sky * open * [0.95, 1.0, 1.10][i] + SUN_LIGHT[i] * key * 0.52) + shine * 2.6 + rim * 0.55
        });
    }
    std::array::from_fn(|i| {
        let l = SUN_LIGHT[i] * key + (SKY_LIGHT[i] * above + EARTH_LIGHT[i] * below) * open;
        s.c[i] * (l + s.glow) + shine * 0.9 + rim * [0.42, 0.48, 0.58][i]
    })
}

/// Shrinks the film and leaves its edge as it is.
fn bare(film: &[[f32; 4]], n: usize, px: usize, ss: usize) -> Image {
    let mut rgba = vec![0u8; px * px * 4];
    for (i, out) in rgba.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let (x, y) = (i % px * ss, i / px * ss);
        let mut sum = [0.0f32; 4];
        for f in (0..ss * ss).map(|k| film[(x + k % ss) * n + y + k / ss]).filter(|f| f[3] > 0.0) {
            (0..3).for_each(|k| sum[k] += f[k] * f[3]);
            sum[3] += f[3];
        }
        if sum[3] > 0.0 {
            (0..3).for_each(|k| out[k] = tone(sum[k] / sum[3]));
            out[3] = (sum[3] / (ss * ss) as f32 * 255.0 + 0.5) as u8;
        }
    }
    Image { w: px, h: px, rgba }
}

/// Shrinks the film and lays the ink line around it.
fn outline(film: &[[f32; 4]], n: usize, px: usize, ss: usize) -> Image {
    let cover = |x: i32, y: i32| {
        if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
            0.0
        } else {
            film[x as usize * n + y as usize][3].max(0.0)
        }
    };
    let r = (n as f32 * 0.0050).max(1.0);
    let ri = r.ceil() as i32;
    let ring: Vec<(i32, i32)> = (-ri..=ri)
        .flat_map(|a| (-ri..=ri).map(move |b| (a, b)))
        .filter(|&(a, b)| ((a * a + b * b) as f32).sqrt() <= r)
        .collect();
    let soft = (n as f32 * 0.006).ceil() as i32 * 2;
    let shadow = |x: i32, y: i32| {
        let (mut dark, mut all) = (0.0, 0.0f32);
        for i in (-soft..=soft).step_by(2) {
            for j in (-soft..=soft).step_by(2) {
                let (a, b) = ((x & !1) + i, (y & !1) + j);
                if a >= 0 && b >= 0 && a < n as i32 && b < n as i32 && i * i + j * j <= soft * soft {
                    let c = film[a as usize * n + b as usize][3];
                    if c <= 0.0 {
                        dark -= c;
                        all += 1.0;
                    }
                }
            }
        }
        0.44 * dark / all.max(1.0)
    };
    let mut rgba = vec![0u8; px * px * 4];
    for y in 0..px {
        for x in 0..px {
            let mut sum = [0.0f32; 4];
            let mut dark = None; // the same all over the pixel
            for a in 0..ss {
                for b in 0..ss {
                    let (fx, fy) = (x * ss + a, y * ss + b);
                    let f = film[fx * n + fy];
                    if f[3] > 0.0 {
                        (0..3).for_each(|k| sum[k] += f[k]);
                        sum[3] += 1.0;
                    } else if ring.iter().any(|&(i, j)| cover(fx as i32 + i, fy as i32 + j) > 0.0) {
                        (0..3).for_each(|k| sum[k] += INK[k] * 0.85);
                        sum[3] += 0.85;
                    } else {
                        let dark = *dark.get_or_insert_with(|| shadow(fx as i32, fy as i32));
                        (0..3).for_each(|k| sum[k] += INK[k] * dark);
                        sum[3] += dark;
                    }
                }
            }
            if sum[3] > 0.0 {
                let o = (y * px + x) * 4;
                (0..3).for_each(|k| rgba[o + k] = tone(sum[k] / sum[3]));
                rgba[o + 3] = (sum[3] / (ss * ss) as f32 * 255.0 + 0.5) as u8;
            }
        }
    }
    Image { w: px, h: px, rgba }
}
/// A gentle shoulder: colours stay strong, the lightest parts keep their shape.
fn tone(v: f32) -> u8 {
    let v = (v * 0.70).max(0.0);
    byte(v * (1.0 + v / 9.0) / (1.0 + v * 0.42))
}
