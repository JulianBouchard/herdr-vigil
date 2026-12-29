//! What stands beside a person: the little ones its background agents are, the watches it keeps, a full pack,
//! the banner of its rank. Same scale and square as the people, so they are drawn at the same size.
use crate::crew::{CLOTHS, MID, RISE, SPAN, bend, little};
use crate::figure::{Model, Place, Shot, Stuff, render};
use crate::look::{Rgb, lin, scale};
use crate::render::Image;

pub const FAMILIES: [u32; 4] = [0xa98bff, 0xe27bd6, 0x7ab8ff, 0xd3dce4]; // `FAMILY` colours in the mod's model/, same order
const BEATS: usize = 5; // drawings in a hop, or a swing of the bell
#[derive(Clone, Copy)]
pub enum Extra {
    Little(usize, f32),
    Bell(f32),
    Spyglass,
    Pack,
    Banner(usize),
    Pennon(usize),
    Streamer(usize),
}

pub fn every() -> Vec<(String, Extra)> {
    let mut all: Vec<(String, Extra)> = Vec::new();
    for beat in 0..BEATS {
        let t = beat as f32 / (BEATS - 1) as f32;
        all.push((format!("bell-{beat}"), Extra::Bell(t)));
        all.extend((0..CLOTHS.len()).map(|c| (format!("little{c}-{beat}"), Extra::Little(c, t))));
    }
    all.extend([("spy".into(), Extra::Spyglass), ("pack".into(), Extra::Pack)]);
    for i in 0..FAMILIES.len() {
        all.extend([
            (format!("commander{i}"), Extra::Banner(i)),
            (format!("captain{i}"), Extra::Pennon(i)),
            (format!("crew{i}"), Extra::Streamer(i)),
        ]);
    }
    all
}

pub fn extra(kind: Extra, px: usize) -> Image {
    if let Extra::Little(c, step) = kind {
        return little(c, step, px);
    }
    let mut m = Model::default();
    let (wood, gold) = (Stuff::matt(lin(0x8a5a2f)), Stuff::metal(lin(0xf2bf4b)));
    let cloth = |c: Rgb| Stuff::matt(c);
    match kind {
        Extra::Little(..) => {}
        Extra::Bell(swung) => {
            for s in [-1.0f32, 1.0] {
                m.rod([s * 0.30, 0.0, 0.0], [s * 0.22, 0.78, 0.0], 0.036, 0.030, wood);
            }
            m.rod([-0.29, 0.77, 0.0], [0.29, 0.77, 0.0], 0.036, 0.036, wood);
            m.within(Place::at([0.0, 0.76, 0.0], [0.0, 0.0, -22.0 + 44.0 * swung]), |m| {
                m.cone([0.0, -0.215, 0.0], 0.185, 0.100, 0.130, gold);
                m.egg([0.0, -0.090, 0.0], [0.108, 0.080, 0.108], gold);
                m.ring([0.0, -0.345, 0.0], 0.186, 0.026, gold);
                m.rod([0.0, 0.0, 0.0], [0.0, -0.08, 0.0], 0.026, 0.026, wood);
                m.ball([0.0, -0.385, 0.0], 0.050, Stuff::metal(lin(0x6f7a88)));
            });
        }
        Extra::Spyglass => {
            for (x, z) in [(-0.24, 0.10), (0.20, 0.14), (0.02, -0.24)] {
                m.rod([0.0, 0.46, 0.0], [x, 0.0, z], 0.028, 0.022, wood);
            }
            m.within(Place::along([0.0, 0.54, 0.0], [-0.86, 0.42, 0.30], [0.0, 0.0, 1.0]), |m| {
                m.cone([0.0, -0.17, 0.0], 0.052, 0.058, 0.100, gold);
                m.cone([0.0, 0.03, 0.0], 0.070, 0.074, 0.120, Stuff::matt(lin(0x9a3b34)));
                m.cone([0.0, 0.24, 0.0], 0.088, 0.094, 0.110, gold);
                m.cone([0.0, 0.350, 0.0], 0.078, 0.078, 0.008, Stuff::glowing(lin(0x57d8ff), 1.2));
            });
        }
        Extra::Pack => {
            let hide = Stuff::matt(lin(0x9a6a3c));
            m.within(Place::at([0.0, 0.37, 0.0], [0.0; 3]).sized([0.56, 0.66, 0.60]), |m| {
                m.slab([0.0, 0.42, -0.16], [0.270, 0.250, 0.130], 0.070, hide);
                m.slab([0.0, 0.30, -0.10], [0.300, 0.110, 0.110], 0.050, Stuff::matt(lin(0x7c5230)));
                m.rod(
                    [-0.310, 0.720, -0.16],
                    [0.310, 0.720, -0.16],
                    0.098,
                    0.098,
                    Stuff::matt(lin(0xd9a441)).striped(0, 0.16, 0.16, lin(0x7c5230)),
                );
                m.rod([0.33, 0.30, -0.12], [0.36, 0.86, -0.14], 0.026, 0.026, Stuff::matt(lin(0xf1e0b4)));
            });
        }
        Extra::Banner(i) => {
            let c = lin(FAMILIES[i]);
            m.rod([0.0, 0.0, 0.0], [0.0, 1.36, 0.0], 0.022, 0.018, wood);
            m.rod([-0.03, 1.26, 0.0], [0.36, 1.26, 0.0], 0.016, 0.016, gold);
            m.slab([0.185, 1.00, 0.0], [0.165, 0.250, 0.012], 0.008, cloth(c));
            m.slab([0.185, 0.735, 0.0], [0.080, 0.080, 0.030], 0.002, cloth(c)).turn(0.0, 0.0, 45.0).carve();
            m.slab([0.185, 1.205, 0.004], [0.165, 0.018, 0.014], 0.004, gold);
            m.egg([0.185, 1.03, 0.014], [0.074, 0.074, 0.012], gold);
            m.egg([0.185, 1.03, 0.024], [0.044, 0.044, 0.010], cloth(scale(c, 0.5)));
            m.ball([0.0, 1.40, 0.0], 0.044, gold);
        }
        Extra::Pennon(i) => {
            let c = lin(FAMILIES[i]);
            m.rod([0.0, 0.0, 0.0], [0.0, 1.20, 0.0], 0.020, 0.016, wood);
            m.cone([0.185, 1.04, 0.0], 0.135, 0.004, 0.180, cloth(c)).turn(0.0, 0.0, -90.0);
            m.slab([0.185, 1.04, 0.110], [0.40, 0.20, 0.090], 0.002, cloth(c)).carve();
            m.slab([0.185, 1.04, -0.110], [0.40, 0.20, 0.090], 0.002, cloth(c)).carve();
            m.rod([0.0, 0.0, 0.0], [0.0, 1.20, 0.0], 0.020, 0.016, wood);
            m.ball([0.0, 1.22, 0.0], 0.034, gold);
        }
        Extra::Streamer(i) => {
            let c = lin(FAMILIES[i]);
            m.rod([0.0, 0.0, 0.0], [0.0, 1.02, 0.0], 0.018, 0.014, wood);
            bend(
                &mut m,
                &[([0.0, 0.975, 0.0], 0.040), ([0.12, 0.990, 0.0], 0.036), ([0.23, 0.945, 0.0], 0.020)],
                cloth(c),
            );
        }
    }
    let yaw = if matches!(kind, Extra::Pack | Extra::Banner(_) | Extra::Pennon(_) | Extra::Streamer(_)) {
        0.0
    } else {
        -20.0
    };
    render(&m, Shot { rise: RISE, yaw, mid: MID, span: SPAN, ground: !matches!(kind, Extra::Pack) }, px)
}
