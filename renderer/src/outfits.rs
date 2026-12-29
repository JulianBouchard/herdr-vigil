//! What the settlers wear: the gear of travellers, builders and soldiers of every age. `head` is what sits on
//! or around the head (drawn before the face, so what it cuts away never cuts the face), `front` what lies over
//! the face, both around the head's centre; `body` is worn around the ground between the feet.
use crate::crew::{Settler, around, bend};
use crate::figure::{Model, Place, Stuff, V};
use crate::look::{Rgb, lin, mix, scale};

#[derive(Clone, Copy, PartialEq)]
pub enum Outfit {
    Knight,
    Wizard,
    Viking,
    Explorer,
    Ranger,
    Samurai,
    Astronaut,
    Pirate,
    Scholar,
    Pharaoh,
    Centurion,
    Miner,
    Aviator,
    Plague,
    Musketeer,
    Cowboy,
    Nomad,
    Ninja,
    Diver,
    Arctic,
    Fox,
    Wolf,
    Detective,
    King,
    General,
    Druid,
    Builder,
    Wanderer,
    Crusader,
    Smith,
    Robot,
    Novice,
}
use Outfit::*;
/// Everyone who can be a session; the last is every agent that is not Claude. (`Novice` is for the little ones.)
pub const OUTFITS: [Outfit; 31] = [
    Knight, Wizard, Viking, Explorer, Ranger, Samurai, Astronaut, Pirate, Scholar, Pharaoh, Centurion, Miner, Aviator,
    Plague, Musketeer, Cowboy, Nomad, Ninja, Diver, Arctic, Fox, Wolf, Detective, King, General, Druid, Builder,
    Wanderer, Crusader, Smith, Robot,
];
/// How much of the head shows: all of it, what a hood leaves open, or two lights in the dark of a helmet.
#[derive(Clone, Copy, PartialEq)]
pub enum Face {
    Bare,
    Hooded,
    Visor,
    Screen,
}
impl Outfit {
    pub fn face(self) -> Face {
        match self {
            Ranger | Astronaut | Ninja | Diver | Arctic | Fox | Wolf | Druid | Novice => Face::Hooded,
            Knight | Crusader => Face::Visor,
            Robot => Face::Screen,
            _ => Face::Bare,
        }
    }
}
fn cloth(hex: u32) -> Stuff {
    Stuff { gloss: 0.10, ..Stuff::matt(lin(hex)) }
}
fn steel() -> Stuff {
    Stuff::metal(lin(0xbcc5ce))
}
fn iron() -> Stuff {
    Stuff::metal(lin(0x727d8a))
}
fn brass() -> Stuff {
    Stuff::metal(lin(0xd9a94a))
}
fn leather() -> Stuff {
    Stuff { gloss: 0.25, ..Stuff::matt(lin(0x6f4728)) }
}
fn hide() -> Stuff {
    Stuff { gloss: 0.20, ..Stuff::matt(lin(0x47301f)) }
}
fn felt() -> Stuff {
    cloth(0x2b2932)
}
fn linen() -> Stuff {
    cloth(0xe6dcc6)
}
fn bone() -> Stuff {
    cloth(0xe8dabd)
}
fn khaki() -> Stuff {
    cloth(0xc9ae7c)
}
fn fur(hex: u32) -> Stuff {
    Stuff { gloss: 0.02, ..Stuff::matt(lin(hex)) }
}
fn shell() -> Stuff {
    Stuff { gloss: 0.35, ..Stuff::matt(lin(0xdfe3e6)) }
}
const SIDES: [f32; 2] = [-1.0, 1.0];

pub fn suit(p: &Settler) -> Stuff {
    match p.outfit {
        Knight => steel(),
        Crusader => iron(),
        Astronaut => shell(),
        Explorer => khaki(),
        Pharaoh => linen(),
        Diver => cloth(0xa58a5e),
        Detective => cloth(0xa88d63),
        Plague => cloth(0x34313a),
        Ninja => Stuff { gloss: 0.08, ..Stuff::matt(scale(p.cloth, 0.30)) },
        Scholar => p.deep(),
        Robot => Stuff { gloss: 0.45, ..Stuff::matt(mix(p.cloth, lin(0xaeb9c3), 0.86)) },
        _ => p.suit(),
    }
}
pub fn gloves(p: &Settler) -> Stuff {
    match p.outfit {
        Knight | Crusader | Centurion | Robot => iron(),
        Astronaut | Novice | Ninja => p.suit(),
        General | Musketeer | King => linen(),
        Plague | Pirate => hide(),
        _ => leather(),
    }
}
pub fn boots(p: &Settler) -> Stuff {
    match p.outfit {
        Knight | Crusader | Robot => iron(),
        Astronaut => cloth(0x9aa4ae),
        _ => hide(),
    }
}

/// Cuts a hole; what shows inside it is dark.
fn opening(m: &mut Model, o: V, r: V) {
    m.egg(o, r, cloth(0x1a1614)).carve();
}
fn slot(m: &mut Model, o: V, half: V) {
    m.slab(o, half, 0.018, cloth(0x0c0b0e)).carve();
}
/// A cap down to the brow.
fn cap(m: &mut Model, s: Stuff) {
    m.egg([0.0, 0.050, -0.005], [0.206, 0.180, 0.200], s);
    m.slab([0.0, -0.110, 0.10], [0.30, 0.160, 0.30], 0.01, s).carve();
}
fn hood(m: &mut Model, s: Stuff, peaked: bool) {
    m.egg([0.0, 0.010, -0.022], [0.226, 0.226, 0.210], s);
    if peaked {
        bend(m, &[([0.0, 0.14, -0.07], 0.130), ([0.0, 0.235, -0.17], 0.070), ([0.0, 0.235, -0.30], 0.015)], s);
    }
    opening(m, [0.0, -0.030, 0.190], [0.158, 0.156, 0.160]);
}

pub fn head(m: &mut Model, p: &Settler) {
    m.within(Place::at([0.0; 3], [0.0; 3]).sized([1.08; 3]), |m| gear(m, p));
}
fn gear(m: &mut Model, p: &Settler) {
    let (own, deep) = (p.suit(), p.deep());
    match p.outfit {
        Knight => {
            m.egg([0.0, 0.012, 0.0], [0.206, 0.212, 0.205], steel());
            slot(m, [0.0, -0.002, 0.190], [0.150, 0.030, 0.100]);
            for x in [-0.075, -0.045, 0.045, 0.075] {
                slot(m, [x, -0.090, 0.205], [0.008, 0.036, 0.060]);
            }
            m.rod([0.0, 0.055, 0.195], [0.0, 0.215, -0.09], 0.014, 0.014, brass());
            m.ring([0.0, 0.052, 0.0], 0.203, 0.013, brass());
            bend(
                m,
                &[
                    ([0.0, 0.21, -0.02], 0.026),
                    ([0.0, 0.34, -0.05], 0.050),
                    ([0.0, 0.38, -0.17], 0.056),
                    ([0.0, 0.28, -0.29], 0.040),
                    ([0.0, 0.16, -0.32], 0.012),
                ],
                own,
            );
        }
        Crusader => {
            m.cone([0.0, 0.010, 0.0], 0.196, 0.190, 0.185, iron());
            m.slab([0.0, -0.020, 0.186], [0.018, 0.175, 0.018], 0.006, brass());
            m.slab([0.0, 0.036, 0.180], [0.140, 0.050, 0.022], 0.010, brass());
            slot(m, [0.0, 0.036, 0.190], [0.122, 0.024, 0.090]);
            m.ring([0.0, 0.170, 0.0], 0.172, 0.030, own);
            m.ring([0.0, 0.205, 0.0], 0.150, 0.026, linen());
        }
        Wizard => {
            m.egg([0.0, 0.100, 0.0], [0.330, 0.022, 0.310], deep).turn(-3.0, 0.0, 4.0);
            bend(
                m,
                &[
                    ([0.0, 0.11, 0.0], 0.176),
                    ([0.015, 0.31, -0.02], 0.098),
                    ([0.070, 0.44, -0.05], 0.052),
                    ([0.155, 0.49, -0.05], 0.026),
                    ([0.215, 0.45, -0.03], 0.012),
                ],
                deep,
            );
            m.ring([0.0, 0.135, 0.0], 0.172, 0.021, leather());
            m.slab([0.0, 0.140, 0.186], [0.030, 0.026, 0.012], 0.006, brass());
        }
        Viking => {
            cap(m, iron());
            m.ring([0.0, 0.052, 0.0], 0.203, 0.018, brass());
            m.rod([0.0, 0.055, 0.195], [0.0, 0.225, -0.02], 0.014, 0.014, brass());
            for s in SIDES {
                bend(
                    m,
                    &[
                        ([s * 0.19, 0.10, 0.0], 0.044),
                        ([s * 0.295, 0.145, 0.01], 0.036),
                        ([s * 0.345, 0.250, 0.02], 0.022),
                        ([s * 0.330, 0.340, 0.03], 0.006),
                    ],
                    bone(),
                );
            }
        }
        Explorer => {
            m.egg([0.0, 0.098, 0.0], [0.285, 0.020, 0.275], khaki()).turn(-3.0, 0.0, 0.0);
            m.egg([0.0, 0.112, -0.010], [0.200, 0.160, 0.196], khaki());
            m.ring([0.0, 0.122, -0.008], 0.196, 0.019, own);
            m.ball([0.0, 0.274, -0.005], 0.020, leather());
        }
        Ranger => {
            hood(m, own, true);
            bend(
                m,
                &[([0.150, 0.150, 0.040], 0.010), ([0.215, 0.260, -0.04], 0.024), ([0.235, 0.370, -0.15], 0.006)],
                bone(),
            );
        }
        Novice => hood(m, own, true),
        Samurai => {
            m.cone([0.0, -0.030, -0.020], 0.285, 0.200, 0.062, felt().striped(1, 0.040, 0.35, p.cloth));
            opening(m, [0.0, -0.065, 0.225], [0.205, 0.170, 0.225]);
            cap(m, Stuff::shiny(scale(p.cloth, 0.60)));
            m.egg([0.0, 0.080, 0.165], [0.165, 0.014, 0.070], felt()).turn(2.0, 0.0, 0.0);
            for s in SIDES {
                bend(
                    m,
                    &[
                        ([s * 0.018, 0.105, 0.200], 0.018),
                        ([s * 0.095, 0.180, 0.190], 0.021),
                        ([s * 0.145, 0.280, 0.165], 0.016),
                        ([s * 0.145, 0.370, 0.140], 0.004),
                    ],
                    brass(),
                );
            }
            m.ball([0.0, 0.105, 0.200], 0.030, brass());
        }
        Astronaut => {
            m.egg([0.0, 0.005, 0.0], [0.246, 0.240, 0.236], shell());
            opening(m, [0.0, -0.010, 0.215], [0.176, 0.150, 0.170]);
            m.within(Place::at([0.0, -0.010, 0.158], [90.0, 0.0, 0.0]).sized([1.12, 1.0, 0.96]), |m| {
                m.ring([0.0; 3], 0.156, 0.018, own);
            });
            for s in SIDES {
                m.cone([s * 0.242, 0.0, 0.0], 0.058, 0.052, 0.022, iron()).turn(0.0, 0.0, 90.0);
            }
            m.rod([0.246, 0.03, 0.0], [0.270, 0.25, 0.0], 0.008, 0.006, iron());
        }
        Pirate => {
            m.egg([0.0, 0.110, 0.0], [0.196, 0.110, 0.190], felt());
            m.egg([0.0, 0.158, 0.085], [0.310, 0.112, 0.034], felt()).turn(-16.0, 0.0, 0.0);
            m.egg([0.0, 0.158, -0.085], [0.310, 0.112, 0.034], felt()).turn(16.0, 0.0, 0.0);
            bend(
                m,
                &[
                    ([-0.305, 0.146, 0.112], 0.011),
                    ([-0.19, 0.238, 0.082], 0.011),
                    ([0.0, 0.274, 0.070], 0.011),
                    ([0.19, 0.238, 0.082], 0.011),
                    ([0.305, 0.146, 0.112], 0.011),
                ],
                brass(),
            );
            bend(m, &[([0.240, 0.20, 0.03], 0.016), ([0.330, 0.29, -0.04], 0.034), ([0.320, 0.39, -0.12], 0.010)], own);
        }
        Scholar => {
            m.cone([0.0, 0.130, 0.0], 0.180, 0.164, 0.045, deep);
            m.slab([0.0, 0.186, 0.0], [0.215, 0.013, 0.215], 0.006, felt()).turn(-4.0, 42.0, 0.0);
            m.ball([0.0, 0.208, 0.0], 0.017, brass());
            bend(
                m,
                &[([0.0, 0.208, 0.0], 0.008), ([0.205, 0.198, 0.10], 0.008), ([0.220, 0.09, 0.115], 0.008)],
                brass(),
            );
            m.rod([0.220, 0.09, 0.115], [0.220, 0.03, 0.115], 0.014, 0.020, brass());
        }
        Pharaoh => {
            let band = cloth(0xd6ab48).striped(1, 0.068, 0.46, p.cloth);
            m.egg([0.0, 0.025, -0.030], [0.236, 0.206, 0.200], band);
            m.slab([0.0, -0.110, -0.095], [0.205, 0.130, 0.055], 0.045, band).melt(0.03);
            opening(m, [0.0, -0.050, 0.185], [0.170, 0.160, 0.170]);
            m.ring([0.0, 0.080, -0.010], 0.196, 0.018, brass()).turn(-6.0, 0.0, 0.0);
            for s in SIDES {
                m.slab([s * 0.182, -0.165, 0.085], [0.046, 0.115, 0.026], 0.020, band).turn(-6.0, 0.0, s * 5.0);
            }
            bend(
                m,
                &[
                    ([0.0, 0.085, 0.190], 0.018),
                    ([0.0, 0.150, 0.215], 0.026),
                    ([0.0, 0.185, 0.200], 0.016),
                    ([0.0, 0.195, 0.230], 0.011),
                ],
                brass(),
            );
        }
        Centurion => {
            m.egg([0.0, 0.250, -0.010], [0.285, 0.150, 0.046], own.striped(0, 0.062, 0.28, scale(p.cloth, 0.6)));
            opening(m, [0.0, 0.045, -0.010], [0.212, 0.190, 0.090]);
            m.egg([0.0, 0.022, 0.0], [0.206, 0.200, 0.202], brass());
            opening(m, [0.0, -0.060, 0.190], [0.150, 0.135, 0.150]);
            m.egg([0.0, 0.080, 0.145], [0.160, 0.013, 0.080], brass()).turn(-8.0, 0.0, 0.0);
        }
        Miner => {
            cap(m, iron());
            m.ring([0.0, 0.050, 0.0], 0.208, 0.020, leather());
            m.cone([0.0, 0.115, 0.196], 0.048, 0.056, 0.024, brass()).turn(78.0, 0.0, 0.0);
            m.egg([0.0, 0.119, 0.226], [0.040, 0.040, 0.016], Stuff::glowing(lin(0xffe9a8), 2.6));
        }
        Aviator => {
            m.egg([0.0, 0.015, -0.012], [0.212, 0.206, 0.200], leather());
            opening(m, [0.0, -0.060, 0.190], [0.160, 0.148, 0.160]);
            m.ring([0.0, 0.098, -0.004], 0.190, 0.014, hide()).turn(-10.0, 0.0, 0.0);
            for s in SIDES {
                m.cone([s * 0.074, 0.122, 0.180], 0.060, 0.060, 0.022, brass()).turn(68.0, 0.0, 0.0);
                m.egg([s * 0.074, 0.130, 0.200], [0.047, 0.047, 0.014], Stuff { gloss: 1.0, ..cloth(0x3d6678) })
                    .turn(-22.0, 0.0, 0.0);
            }
        }
        Plague => {
            m.egg([0.0, 0.092, 0.0], [0.300, 0.020, 0.285], felt()).turn(-3.0, 0.0, 0.0);
            m.cone([0.0, 0.170, -0.005], 0.158, 0.134, 0.080, felt());
            m.ring([0.0, 0.116, -0.003], 0.158, 0.020, own);
        }
        Musketeer => {
            m.egg([0.0, 0.105, 0.0], [0.320, 0.022, 0.290], deep).turn(-4.0, 0.0, 9.0);
            m.cone([0.0, 0.180, -0.010], 0.168, 0.128, 0.078, deep).turn(0.0, 0.0, 5.0);
            m.ring([0.0, 0.130, -0.004], 0.168, 0.018, brass()).turn(0.0, 0.0, 6.0);
            bend(
                m,
                &[
                    ([0.150, 0.150, 0.060], 0.018),
                    ([0.250, 0.290, 0.0], 0.046),
                    ([0.280, 0.330, -0.140], 0.044),
                    ([0.260, 0.250, -0.270], 0.012),
                ],
                linen(),
            );
        }
        Cowboy => {
            let brown = cloth(0x8b633d);
            m.egg([0.0, 0.098, 0.0], [0.275, 0.018, 0.300], brown);
            for s in SIDES {
                bend(
                    m,
                    &[
                        ([s * 0.215, 0.105, 0.210], 0.020),
                        ([s * 0.300, 0.175, 0.040], 0.026),
                        ([s * 0.300, 0.175, -0.060], 0.026),
                        ([s * 0.215, 0.105, -0.210], 0.020),
                    ],
                    brown,
                );
            }
            m.cone([0.0, 0.185, -0.005], 0.170, 0.128, 0.088, brown);
            m.egg([0.0, 0.300, -0.005], [0.040, 0.050, 0.130], brown).carve();
            m.ring([0.0, 0.124, -0.004], 0.168, 0.017, hide());
        }
        Nomad => {
            m.egg([0.0, 0.085, -0.010], [0.200, 0.140, 0.192], deep);
            m.ring([0.0, 0.092, -0.008], 0.158, 0.070, own).turn(-6.0, 0.0, 8.0);
            m.ring([0.0, 0.165, -0.014], 0.112, 0.066, own).turn(-6.0, 0.0, -8.0);
            m.ball([0.0, 0.218, -0.016], 0.080, own);
            m.egg([0.0, 0.118, 0.212], [0.026, 0.034, 0.016], brass());
        }
        Ninja => {
            let wrap = suit(p);
            m.egg([0.0, 0.008, -0.004], [0.212, 0.206, 0.204], wrap);
            m.egg([0.0, 0.000, 0.190], [0.160, 0.060, 0.140], cloth(0x1a1614)).carve();
            m.ring([0.0, 0.092, -0.004], 0.192, 0.022, own);
            m.slab([0.0, 0.095, 0.206], [0.060, 0.026, 0.010], 0.006, steel()).turn(-24.0, 0.0, 0.0);
            for (x, y) in [(0.31, 0.02), (0.27, -0.08)] {
                bend(m, &[([0.12, 0.09, -0.16], 0.024), ([0.22, 0.09, -0.20], 0.022), ([x, y, -0.20], 0.010)], own);
            }
        }
        Diver => {
            m.egg([0.0, 0.005, 0.0], [0.244, 0.238, 0.234], brass());
            opening(m, [0.0, -0.010, 0.215], [0.158, 0.150, 0.170]);
            m.within(Place::at([0.0, -0.010, 0.176], [90.0, 0.0, 0.0]), |m| {
                m.ring([0.0; 3], 0.152, 0.024, brass());
                for (x, z, _) in around(8, 0.152, 22.0) {
                    m.ball([x, 0.022, z], 0.013, iron());
                }
            });
            for s in SIDES {
                m.cone([s * 0.232, 0.020, 0.02], 0.066, 0.056, 0.022, iron()).turn(0.0, 0.0, s * -90.0);
            }
            m.cone([0.0, 0.250, 0.0], 0.050, 0.044, 0.026, iron());
        }
        Arctic => {
            hood(m, own, false);
            m.within(Place::at([0.0, -0.026, 0.128], [90.0, 0.0, 0.0]), |m| {
                m.ring([0.0; 3], 0.170, 0.042, fur(0xcbb99a));
                for (x, z, _) in around(14, 0.176, 0.0) {
                    m.ball([x, 0.014, z], 0.038, fur(0xd8c8ab)).melt(0.02);
                }
            });
        }
        Fox | Wolf => {
            let (coat, dark, light) = if p.outfit == Fox {
                (fur(0xb4602c), fur(0x3a2620), fur(0xe6d5bb))
            } else {
                (fur(0x7c7f87), fur(0x3c3e45), fur(0xb9babd))
            };
            hood(m, coat, false);
            for s in SIDES {
                m.cone([s * 0.135, 0.215, -0.020], 0.076, 0.008, 0.088, coat).turn(0.0, 0.0, s * -16.0).melt(0.03);
                m.cone([s * 0.133, 0.206, 0.016], 0.044, 0.005, 0.060, dark).turn(6.0, 0.0, s * -16.0);
            }
            // the pelt's own muzzle, over the brow
            m.egg([0.0, 0.142, 0.150], [0.076, 0.044, 0.110], coat).turn(12.0, 0.0, 0.0).melt(0.04);
            m.egg([0.0, 0.122, 0.180], [0.060, 0.026, 0.080], light).turn(12.0, 0.0, 0.0);
            m.ball([0.0, 0.128, 0.258], 0.021, dark);
        }
        Detective => {
            m.egg([0.0, 0.098, 0.0], [0.262, 0.017, 0.262], own).turn(-2.0, 0.0, 0.0);
            m.cone([0.0, 0.175, -0.005], 0.168, 0.136, 0.078, own);
            m.egg([0.0, 0.275, -0.005], [0.040, 0.046, 0.140], own).carve();
            m.ring([0.0, 0.122, -0.004], 0.166, 0.020, felt());
        }
        King => {
            let band = brass();
            m.cone([0.0, 0.150, 0.0], 0.176, 0.190, 0.050, band);
            m.cone([0.0, 0.215, 0.0], 0.160, 0.176, 0.080, band).carve();
            for (x, z, a) in around(7, 0.182, 0.0) {
                m.cone([x, 0.222, z], 0.040, 0.004, 0.044, band).turn(0.0, a, 0.0);
            }
            m.egg([0.0, 0.150, 0.186], [0.024, 0.028, 0.014], Stuff::shiny(p.cloth));
            m.egg([0.0, 0.140, 0.0], [0.160, 0.120, 0.160], deep);
        }
        General => {
            m.egg([0.0, 0.110, 0.0], [0.194, 0.110, 0.186], felt());
            m.egg([0.0, 0.150, 0.060], [0.325, 0.150, 0.034], felt()).turn(-10.0, 0.0, 0.0);
            m.egg([0.0, 0.150, -0.060], [0.325, 0.165, 0.034], felt()).turn(10.0, 0.0, 0.0);
            m.slab([0.0, -0.080, 0.0], [0.40, 0.155, 0.30], 0.01, felt()).carve();
            bend(
                m,
                &[
                    ([-0.300, 0.120, 0.080], 0.010),
                    ([-0.20, 0.245, 0.060], 0.010),
                    ([0.0, 0.300, 0.045], 0.010),
                    ([0.20, 0.245, 0.060], 0.010),
                    ([0.300, 0.120, 0.080], 0.010),
                ],
                brass(),
            );
            m.cone([0.115, 0.190, 0.090], 0.044, 0.044, 0.010, own).turn(80.0, 0.0, 0.0);
            m.ball([0.115, 0.192, 0.104], 0.017, brass());
        }
        Druid => {
            hood(m, deep, false);
            let horn = cloth(0xb79a70);
            for s in SIDES {
                bend(
                    m,
                    &[
                        ([s * 0.110, 0.180, 0.0], 0.026),
                        ([s * 0.200, 0.300, -0.02], 0.022),
                        ([s * 0.225, 0.420, 0.0], 0.016),
                        ([s * 0.180, 0.520, 0.02], 0.006),
                    ],
                    horn,
                );
                bend(
                    m,
                    &[
                        ([s * 0.190, 0.290, -0.02], 0.018),
                        ([s * 0.290, 0.340, 0.0], 0.014),
                        ([s * 0.330, 0.430, 0.02], 0.005),
                    ],
                    horn,
                );
            }
            m.ring([0.0, 0.130, -0.020], 0.186, 0.018, cloth(0x6d8a45)).turn(-8.0, 0.0, 0.0);
        }
        Builder => {
            let shell = Stuff { gloss: 0.5, ..Stuff::matt(lin(0xe0a82c)) };
            m.egg([0.0, 0.080, -0.005], [0.208, 0.160, 0.206], shell);
            m.slab([0.0, -0.090, 0.10], [0.30, 0.160, 0.30], 0.01, shell).carve();
            m.egg([0.0, 0.086, 0.095], [0.192, 0.016, 0.165], shell).turn(4.0, 0.0, 0.0);
            m.ring([0.0, 0.080, -0.005], 0.206, 0.016, shell);
            m.egg([0.0, 0.106, -0.005], [0.038, 0.150, 0.196], shell);
            m.slab([0.0, 0.135, 0.190], [0.045, 0.028, 0.010], 0.006, own).turn(-28.0, 0.0, 0.0);
        }
        Wanderer => {
            m.cone([0.0, 0.165, 0.0], 0.330, 0.018, 0.095, cloth(0xcaa866).striped(1, 0.034, 0.26, lin(0xa58348)));
            m.ball([0.0, 0.262, 0.0], 0.022, leather());
        }
        Smith => {
            cap(m, own);
            m.ring([0.0, 0.052, 0.0], 0.200, 0.018, deep);
            bend(m, &[([0.15, 0.05, -0.13], 0.024), ([0.24, 0.02, -0.17], 0.026), ([0.29, -0.07, -0.17], 0.010)], own);
        }
        Robot => {
            m.rod([0.0, 0.18, 0.0], [0.0, 0.275, 0.0], 0.012, 0.010, iron());
            m.ball([0.0, 0.290, 0.0], 0.026, Stuff::glowing(p.cloth, 1.2));
            for s in SIDES {
                m.cone([s * 0.200, 0.0, 0.0], 0.052, 0.042, 0.026, iron()).turn(0.0, 0.0, s * -90.0);
            }
        }
    }
}

/// What lies over the face: beards, glasses, a patch, a beak.
pub fn front(m: &mut Model, p: &Settler) {
    let beard = |m: &mut Model, c: Rgb, down: f32, wide: f32| {
        let s = Stuff { gloss: 0.03, ..Stuff::matt(c) };
        m.egg([0.0, -0.118, 0.085], [wide, 0.080, 0.118], s);
        bend(
            m,
            &[
                ([0.0, -0.140, 0.120], wide * 0.76),
                ([0.0, -0.140 - down * 0.6, 0.165], wide * 0.52),
                ([0.0, -0.140 - down, 0.175], 0.022),
            ],
            s,
        );
        for x in SIDES {
            m.egg(
                [x * 0.044, -0.070, 0.190],
                [0.050, 0.020, 0.022],
                Stuff { gloss: 0.03, ..Stuff::matt(mix(c, [1.0; 3], 0.10)) },
            )
            .turn(0.0, 0.0, x * -14.0);
        }
    };
    let moustache = |m: &mut Model, c: Rgb, wide: f32| {
        for x in SIDES {
            bend(
                m,
                &[
                    ([x * 0.010, -0.066, 0.200], 0.018),
                    ([x * wide * 0.55, -0.078, 0.190], 0.019),
                    ([x * wide, -0.050, 0.165], 0.006),
                ],
                Stuff::matt(c),
            );
        }
    };
    match p.outfit {
        Wizard => beard(m, lin(0xd9d6cf), 0.20, 0.138),
        Viking => beard(m, lin(0xa4552a), 0.12, 0.148),
        Miner => beard(m, lin(0x5d4634), 0.09, 0.144),
        King => beard(m, lin(0x9c9791), 0.06, 0.140),
        Smith => beard(m, lin(0x2f2622), 0.05, 0.146),
        Musketeer => {
            moustache(m, lin(0x3a2a20), 0.105);
            m.egg([0.0, -0.140, 0.155], [0.024, 0.040, 0.020], Stuff::matt(lin(0x3a2a20)));
        }
        Explorer => moustache(m, lin(0x7b5a3a), 0.085),
        Pharaoh => {
            m.rod([0.0, -0.170, 0.130], [0.0, -0.275, 0.175], 0.022, 0.028, brass());
        }
        Pirate => {
            m.egg([0.068, -0.012, 0.186], [0.042, 0.042, 0.016], cloth(0x141316));
            m.rod([0.068, 0.005, 0.192], [-0.150, 0.085, 0.115], 0.008, 0.008, cloth(0x141316));
        }
        Scholar => {
            for x in SIDES {
                m.ring([x * 0.068, -0.012, 0.197], 0.045, 0.0075, brass()).turn(86.0, x * 14.0, 0.0);
            }
            m.rod([-0.024, -0.008, 0.206], [0.024, -0.008, 0.206], 0.006, 0.006, brass());
        }
        Cowboy => {
            m.egg([0.0, -0.110, 0.008], [0.196, 0.098, 0.198], p.suit());
            m.cone([0.0, -0.180, 0.130], 0.004, 0.100, 0.060, p.suit()).melt(0.03);
        }
        Nomad => {
            m.egg([0.0, -0.112, 0.006], [0.196, 0.092, 0.198], linen());
        }
        Plague => {
            for x in SIDES {
                m.ring([x * 0.068, -0.012, 0.194], 0.040, 0.010, leather()).turn(86.0, x * 14.0, 0.0);
            }
            bend(
                m,
                &[([0.0, -0.062, 0.170], 0.056), ([0.0, -0.080, 0.300], 0.036), ([0.0, -0.140, 0.390], 0.008)],
                bone(),
            );
        }
        _ => {}
    }
}

/// A robot's head and its face: a dark screen with two lights.
pub fn screen(m: &mut Model, p: &Settler, awake: bool, wide: bool) {
    m.slab([0.0, 0.0, 0.0], [0.200, 0.168, 0.176], 0.075, suit(p));
    m.slab([0.0, 0.0, 0.150], [0.156, 0.100, 0.036], 0.032, Stuff { gloss: 0.9, ..cloth(0x10161f) });
    let light = Stuff::glowing(lin(0x7fdcea), 1.6);
    for s in SIDES {
        m.egg(
            [s * 0.066, 0.0, 0.186],
            [
                0.024,
                if !awake {
                    0.006
                } else if wide {
                    0.040
                } else {
                    0.030
                },
                0.008,
            ],
            light,
        );
    }
}

pub fn body(m: &mut Model, p: &Settler) {
    let (own, deep) = (p.suit(), p.deep());
    let girdle = |m: &mut Model, y: f32, thick: f32, s: Stuff| {
        m.within(Place::at([0.0, y, 0.0], [0.0; 3]).sized([1.10, 1.0, 0.98]), |m| {
            let r = 0.200 * (1.0 - ((y - 0.300) / 0.290).powi(2)).max(0.0).sqrt();
            m.ring([0.0; 3], r, thick, s);
        })
    };
    let belt = |m: &mut Model, s: Stuff| {
        girdle(m, 0.235, 0.022, s);
        m.slab([0.0, 0.235, 0.212], [0.034, 0.028, 0.012], 0.006, brass());
    };
    let strap = |m: &mut Model, s: Stuff| {
        bend(
            m,
            &[
                ([-0.170, 0.440, 0.090], 0.018),
                ([-0.060, 0.370, 0.190], 0.018),
                ([0.080, 0.270, 0.200], 0.018),
                ([0.200, 0.190, 0.090], 0.018),
            ],
            s,
        )
    };
    let tabard = |m: &mut Model, s: Stuff| {
        m.egg([0.0, 0.285, 0.032], [0.140, 0.262, 0.182], s);
    };
    let pads = |m: &mut Model, s: Stuff| {
        for x in SIDES {
            m.egg([x * 0.190, 0.440, 0.0], [0.082, 0.062, 0.090], s).turn(0.0, 0.0, x * -20.0);
        }
    };
    match p.outfit {
        Knight => {
            m.egg([0.0, 0.285, 0.035], [0.172, 0.262, 0.186], own);
            pads(m, steel());
            belt(m, leather());
        }
        Crusader => {
            tabard(m, linen());
            m.slab([0.0, 0.360, 0.208], [0.018, 0.075, 0.016], 0.004, own).turn(-8.0, 0.0, 0.0);
            m.slab([0.0, 0.375, 0.206], [0.058, 0.018, 0.016], 0.004, own).turn(-8.0, 0.0, 0.0);
            pads(m, own);
            belt(m, leather());
        }
        Wizard | Druid => {
            m.cone([0.0, 0.125, 0.0], 0.262, 0.214, 0.110, own);
            belt(m, leather());
        }
        Viking => {
            girdle(m, 0.440, 0.066, fur(0x8a7355));
            strap(m, leather());
            belt(m, leather());
        }
        Explorer => {
            girdle(m, 0.455, 0.036, own);
            strap(m, leather());
            belt(m, leather());
        }
        Ranger => {
            girdle(m, 0.440, 0.046, deep);
            strap(m, leather());
            m.rod([0.10, 0.30, -0.200], [0.20, 0.60, -0.190], 0.045, 0.050, leather());
            for (x, z) in [(0.18, -0.20), (0.22, -0.17), (0.235, -0.215)] {
                m.rod([x - 0.02, 0.56, z], [x + 0.01, 0.69, z], 0.008, 0.008, bone());
                m.egg([x + 0.012, 0.705, z], [0.020, 0.036, 0.008], bone());
            }
            belt(m, leather());
        }
        Samurai => {
            for (y, w) in [(0.400, 0.020), (0.340, 0.022), (0.280, 0.022)] {
                girdle(m, y, w, Stuff::shiny(scale(p.cloth, 0.55)));
            }
            for x in SIDES {
                m.slab(
                    [x * 0.232, 0.385, 0.010],
                    [0.022, 0.078, 0.082],
                    0.016,
                    Stuff::shiny(p.cloth).striped(1, 0.052, 0.24, lin(0x1c1a20)),
                )
                .turn(0.0, 0.0, x * 20.0);
            }
            girdle(m, 0.215, 0.026, linen());
        }
        Astronaut => {
            m.slab([0.0, 0.330, 0.190], [0.088, 0.058, 0.030], 0.016, cloth(0x9aa4ae));
            m.ball([-0.040, 0.335, 0.224], 0.014, Stuff::glowing(p.cloth, 0.8));
            m.rod([0.0, 0.335, 0.222], [0.048, 0.335, 0.222], 0.008, 0.008, iron());
            m.slab([0.0, 0.340, -0.215], [0.155, 0.180, 0.075], 0.040, cloth(0xb6bec6));
            girdle(m, 0.470, 0.026, own);
            girdle(m, 0.200, 0.014, own);
        }
        Pirate => {
            tabard(m, linen());
            for x in SIDES {
                for y in [0.420, 0.355] {
                    m.ball([x * 0.135, y, 0.158], 0.014, brass());
                }
            }
            girdle(m, 0.225, 0.030, felt());
            m.slab([0.0, 0.225, 0.214], [0.034, 0.030, 0.012], 0.006, brass());
        }
        Scholar => {
            for x in SIDES {
                m.slab([x * 0.066, 0.300, 0.192], [0.028, 0.190, 0.014], 0.010, own).turn(-2.0, x * 14.0, 0.0);
            }
            girdle(m, 0.470, 0.022, linen());
        }
        Pharaoh => {
            girdle(m, 0.440, 0.050, brass());
            girdle(m, 0.385, 0.022, own);
            m.slab([0.0, 0.150, 0.190], [0.046, 0.110, 0.018], 0.008, own.striped(1, 0.05, 0.4, lin(0xd6ab48)))
                .turn(6.0, 0.0, 0.0);
            belt(m, brass());
        }
        Centurion => {
            m.egg([0.0, 0.350, 0.0], [0.236, 0.200, 0.210], steel().striped(1, 0.052, 0.18, lin(0x3e4650)));
            m.cone([0.0, 0.165, 0.0], 0.240, 0.216, 0.070, leather().striped(0, 0.062, 0.40, lin(0x47301f)));
            pads(m, steel());
            belt(m, brass());
        }
        Miner | Smith => {
            m.egg([0.0, 0.245, 0.055], [0.152, 0.215, 0.168], leather());
            m.slab([0.0, 0.215, 0.218], [0.056, 0.034, 0.010], 0.006, hide());
            girdle(m, 0.285, 0.012, hide());
        }
        Aviator => {
            m.egg([0.0, 0.350, 0.0], [0.232, 0.190, 0.208], leather());
            m.slab([0.0, 0.350, 0.208], [0.006, 0.130, 0.010], 0.004, brass());
            girdle(m, 0.470, 0.046, own);
            bend(m, &[([0.10, 0.46, -0.16], 0.036), ([0.24, 0.44, -0.22], 0.034), ([0.36, 0.36, -0.22], 0.016)], own);
        }
        Plague => {
            m.cone([0.0, 0.125, 0.0], 0.262, 0.214, 0.110, cloth(0x34313a));
            m.cone([0.0, 0.400, 0.0], 0.262, 0.160, 0.075, own);
            m.ball([0.0, 0.430, 0.205], 0.022, brass());
        }
        Musketeer => {
            tabard(m, deep);
            m.slab([0.0, 0.330, 0.212], [0.014, 0.080, 0.012], 0.004, linen());
            m.slab([0.0, 0.345, 0.212], [0.052, 0.014, 0.012], 0.004, linen());
            girdle(m, 0.465, 0.034, linen());
            belt(m, leather());
        }
        Cowboy => {
            m.egg([0.0, 0.330, 0.0], [0.234, 0.200, 0.206], leather());
            m.egg([0.0, 0.330, 0.100], [0.090, 0.215, 0.120], khaki());
            belt(m, hide());
        }
        Nomad => {
            m.cone([0.0, 0.125, 0.0], 0.262, 0.214, 0.110, linen());
            m.egg([0.0, 0.310, 0.050], [0.080, 0.270, 0.168], linen());
            girdle(m, 0.240, 0.034, deep);
        }
        Ninja => {
            girdle(m, 0.225, 0.028, own);
            strap(m, own);
            m.rod([-0.200, 0.300, -0.170], [0.130, 0.660, -0.200], 0.022, 0.022, hide());
            m.rod([0.130, 0.660, -0.200], [0.200, 0.735, -0.205], 0.024, 0.020, own);
        }
        Diver => {
            m.cone([0.0, 0.450, 0.0], 0.225, 0.170, 0.040, brass());
            for (x, z, _) in around(8, 0.200, 22.0) {
                m.ball([x, 0.462, z], 0.014, iron());
            }
            girdle(m, 0.215, 0.026, leather());
            m.slab([0.0, 0.340, 0.196], [0.062, 0.044, 0.018], 0.010, own);
            girdle(m, 0.290, 0.012, own);
        }
        Arctic => {
            girdle(m, 0.115, 0.040, fur(0xd8c8ab));
            m.rod([0.0, 0.160, 0.186], [0.0, 0.440, 0.176], 0.018, 0.018, fur(0xd8c8ab));
            belt(m, leather());
        }
        Fox | Wolf => {
            girdle(m, 0.440, 0.066, if p.outfit == Fox { fur(0xb4602c) } else { fur(0x7c7f87) });
            strap(m, leather());
            belt(m, leather());
            if p.outfit == Fox {
                bend(
                    m,
                    &[([0.08, 0.14, -0.18], 0.040), ([0.25, 0.14, -0.25], 0.066), ([0.36, 0.26, -0.24], 0.056)],
                    fur(0xb4602c),
                );
                m.egg([0.375, 0.315, -0.235], [0.044, 0.060, 0.044], fur(0xe6d5bb)).melt(0.03);
            }
        }
        Detective => {
            for x in SIDES {
                m.slab([x * 0.070, 0.420, 0.170], [0.040, 0.070, 0.016], 0.010, cloth(0x8c7350)).turn(
                    -20.0,
                    x * 16.0,
                    x * 24.0,
                );
            }
            m.slab([0.0, 0.400, 0.188], [0.024, 0.090, 0.012], 0.008, own).turn(-10.0, 0.0, 0.0);
            belt(m, leather());
        }
        King => {
            m.egg([0.0, 0.290, 0.050], [0.095, 0.275, 0.172], deep);
            for (x, z, _) in around(12, 0.185, 0.0) {
                m.ball([x * 1.08, 0.440, z], 0.052, fur(0xe9e4d8)).melt(0.02);
            }
            girdle(m, 0.080, 0.030, fur(0xe9e4d8));
            belt(m, brass());
        }
        General => {
            m.egg([0.0, 0.300, 0.050], [0.105, 0.275, 0.168], linen());
            for x in SIDES {
                m.egg([x * 0.200, 0.458, 0.0], [0.070, 0.026, 0.074], brass()).turn(0.0, 0.0, x * -16.0);
                for y in [0.400, 0.340, 0.280] {
                    m.ball([x * 0.110, y, 0.190], 0.013, brass());
                }
            }
            strap(m, own);
            girdle(m, 0.470, 0.030, deep);
        }
        Builder => {
            m.egg([0.0, 0.350, 0.0], [0.234, 0.190, 0.208], cloth(0xc8642a));
            m.egg([0.0, 0.350, 0.100], [0.060, 0.200, 0.116], own);
            girdle(m, 0.335, 0.016, Stuff::glowing(lin(0xd8dcc0), 0.2));
            belt(m, leather());
        }
        Wanderer => {
            m.cone([0.0, 0.360, 0.0], 0.292, 0.150, 0.110, own);
            m.ring([0.0, 0.262, 0.0], 0.284, 0.014, deep);
            girdle(m, 0.480, 0.036, deep);
        }
        Robot => {
            m.slab([0.0, 0.320, 0.178], [0.100, 0.085, 0.034], 0.024, own);
            m.cone([0.0, 0.320, 0.214], 0.036, 0.036, 0.008, Stuff::glowing(lin(0x7fdcea), 1.2)).turn(90.0, 0.0, 0.0);
            girdle(m, 0.190, 0.016, iron());
        }
        Novice => girdle(m, 0.235, 0.022, leather()),
    }
}

/// What hangs down its back, drawn first: the front of it is cut away.
pub fn cape(m: &mut Model, p: &Settler) {
    let s = match p.outfit {
        Knight | Centurion | King | Samurai | Crusader => p.suit(),
        Wizard | Ranger | Viking | Musketeer | General | Druid | Fox | Wolf => p.deep(),
        _ => return,
    };
    m.cone([0.0, 0.245, -0.050], 0.275, 0.150, 0.215, s);
    m.slab([0.0, 0.25, 0.24], [0.40, 0.30, 0.230], 0.01, s).carve();
}

/// The flag it waves for you, from its hand upward: amber, like every call on the map.
pub fn signal(m: &mut Model, high: f32) {
    let amber = Stuff { gloss: 0.05, ..Stuff::glowing(lin(0xffae33), 0.35) };
    m.rod([0.0, -0.10, 0.0], [0.0, 0.440, 0.0], 0.017, 0.013, cloth(0x86603a));
    m.ball([0.0, 0.455, 0.0], 0.024, brass());
    let wave = -14.0 + 28.0 * high;
    m.slab([-0.075, 0.335, 0.0], [0.075, 0.092, 0.011], 0.008, amber).turn(0.0, wave, 0.0);
    m.slab([-0.205, 0.335 - wave * 0.0012, wave * 0.0012], [0.072, 0.086, 0.011], 0.008, amber)
        .turn(0.0, -wave, wave * 0.4)
        .melt(0.02);
}

/// What it works with, from its hand upward.
pub fn tool(m: &mut Model, p: &Settler) {
    let wood = cloth(0x86603a);
    match p.outfit {
        Wizard | Druid | Pharaoh | Plague | Nomad | Wanderer => {
            m.rod([0.0, -0.20, 0.0], [0.0, 0.280, 0.0], 0.018, 0.020, wood);
            m.ball([0.0, 0.320, 0.0], 0.044, Stuff::glowing(p.cloth, 1.0));
            for (x, z, _) in around(3, 0.040, 0.0) {
                bend(
                    m,
                    &[
                        ([x * 0.4, 0.260, z * 0.4], 0.014),
                        ([x * 1.25, 0.310, z * 1.25], 0.012),
                        ([x * 0.7, 0.375, z * 0.7], 0.004),
                    ],
                    wood,
                );
            }
        }
        Viking | Wolf | Fox | Ranger => {
            m.rod([0.0, -0.08, 0.0], [0.0, 0.300, 0.0], 0.018, 0.016, wood);
            m.slab([-0.055, 0.245, 0.0], [0.062, 0.058, 0.014], 0.006, steel());
            m.cone([-0.112, 0.245, 0.0], 0.082, 0.082, 0.010, steel()).turn(90.0, 0.0, 0.0);
        }
        Explorer | Miner | Arctic | Diver => {
            m.rod([0.0, -0.08, 0.0], [0.0, 0.290, 0.0], 0.018, 0.016, wood);
            bend(
                m,
                &[
                    ([-0.150, 0.215, 0.0], 0.006),
                    ([-0.070, 0.275, 0.0], 0.022),
                    ([0.0, 0.290, 0.0], 0.026),
                    ([0.070, 0.275, 0.0], 0.022),
                    ([0.150, 0.215, 0.0], 0.006),
                ],
                steel(),
            );
        }
        Scholar | Detective => {
            m.rod([0.0, -0.05, 0.0], [0.0, 0.130, 0.0], 0.018, 0.016, wood);
            m.ring([0.0, 0.215, 0.0], 0.078, 0.014, brass()).turn(90.0, 0.0, 0.0);
            m.egg([0.0, 0.215, 0.0], [0.070, 0.070, 0.010], Stuff { gloss: 1.0, ..cloth(0xa9c9d2) });
        }
        Robot | Astronaut | Aviator => {
            m.rod([0.0, -0.06, 0.0], [0.0, 0.200, 0.0], 0.020, 0.018, steel());
            m.ball([0.0, 0.245, 0.0], 0.052, steel());
            m.slab([0.0, 0.295, 0.0], [0.022, 0.050, 0.080], 0.004, steel()).carve();
        }
        _ => {
            m.rod([0.0, -0.07, 0.0], [0.0, 0.250, 0.0], 0.018, 0.016, wood);
            m.slab([0.0, 0.265, 0.0], [0.098, 0.048, 0.048], 0.012, iron());
        }
    }
}
