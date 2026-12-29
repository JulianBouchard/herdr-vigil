//! How each nature looks: ground colours, how hilly it is, what grows there.
use crate::scene::Nature;

pub type Rgb = [f32; 3];

/// Inlined so the table below is worked out at compile time: at run time `powf` rounds some colours one step apart.
#[inline(always)]
pub fn lin(hex: u32) -> Rgb {
    let c = |s: u32| {
        let v = ((hex >> s) & 255) as f32 / 255.0;
        if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
    };
    [c(16), c(8), c(0)]
}
pub fn mix(a: Rgb, b: Rgb, t: f32) -> Rgb {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
pub fn scale(a: Rgb, k: f32) -> Rgb {
    [a[0] * k, a[1] * k, a[2] * k]
}

#[derive(Clone, Copy, PartialEq)]
pub enum Tree { Oak, Fir, Birch, Palm, Acacia, Dead, Bush }

pub struct Look {
    pub grass: Rgb,
    pub grass2: Rgb,
    pub soil: Rgb,
    pub rock: Rgb,
    pub hill: f32,
    pub snow: f32,
    /// Of 100 empty hexes: how many carry a wood, and how many a mountain.
    pub woods: u32,
    pub mounts: u32,
    /// Trees scattered over a hex without a wood.
    pub stray: u32,
    pub trees: [Tree; 3],
    pub leaves: [Rgb; 3],
    pub flowers: Option<Rgb>,
    pub farms: bool,
}

#[inline(always)]
#[allow(clippy::too_many_arguments)]
fn l(g: u32, g2: u32, soil: u32, rock: u32, hill: f32, snow: f32, woods: u32, mounts: u32, stray: u32, trees: [Tree; 3], leaves: [u32; 3], flowers: Option<u32>, farms: bool) -> Look {
    Look {
        grass: lin(g), grass2: lin(g2), soil: lin(soil), rock: lin(rock), hill, snow, woods, mounts, stray, trees,
        leaves: [lin(leaves[0]), lin(leaves[1]), lin(leaves[2])], flowers: flowers.map(lin),
        farms,
    }
}

pub fn look(n: Nature) -> Look {
    use Tree::{Acacia, Birch, Bush, Dead, Fir, Oak, Palm};
    match n {
        Nature::Slate => l(0x7f9a4e, 0x9aa861, 0x8b7a55, 0x8d8a86, 0.9, 0.0, 34, 26, 5, [Fir, Oak, Fir], [0x3f6b3a, 0x5b8640, 0x35603a], None, true),
        Nature::Moss => l(0x6b9440, 0x8aa84e, 0x8a6f45, 0x8a857a, 0.6, 0.0, 44, 9, 6, [Oak, Oak, Birch], [0x4c8a2e, 0x639c35, 0x7fae3f], Some(0xf2d35a), true),
        Nature::Pine => l(0x5c8a4a, 0x74995a, 0x776a4a, 0x7f8486, 0.8, 0.0, 58, 16, 7, [Fir, Fir, Birch], [0x2c5f41, 0x3a7048, 0x6d9c48], None, false),
        Nature::Fjord => l(0x688f5a, 0x86a068, 0x7d7560, 0x84898f, 1.1, 0.16, 38, 34, 5, [Fir, Fir, Fir], [0x2f6350, 0x3b7257, 0x4c8061], None, false),
        Nature::Lichen => l(0xa89a45, 0xbfa850, 0x8d6b42, 0x8f8679, 0.7, 0.0, 52, 12, 7, [Oak, Birch, Oak], [0xd1742a, 0xe0a030, 0xb8492a], Some(0xe8c04a), true),
        Nature::Tarn => l(0x7d8f63, 0x9b86a8, 0x7a6a58, 0x827f8c, 0.8, 0.0, 28, 20, 6, [Fir, Birch, Bush], [0x40695a, 0x86a052, 0x8a66a8], Some(0xa57fd0), false),
        Nature::Landing => l(0xd9c48a, 0x9db257, 0xcdb27a, 0xa89a80, 0.25, 0.0, 24, 0, 6, [Palm, Palm, Bush], [0x5f9a3a, 0x74ab42, 0x86a84a], None, false),
        Nature::Fallows => l(0x9b9180, 0x857d6f, 0x73695b, 0x7c766c, 0.5, 0.0, 30, 10, 4, [Dead, Dead, Bush], [0x6d6152, 0x7a6d5b, 0x857b62], None, false),
        Nature::Meadow => l(0x82a848, 0xa3bc5a, 0x94784a, 0x918b7f, 0.35, 0.0, 22, 5, 5, [Oak, Birch, Bush], [0x5c9a34, 0x86b545, 0x6da63d], Some(0xf4f0e4), true),
        Nature::Forest => l(0x4f8238, 0x679643, 0x6f5d3c, 0x7c7a72, 0.6, 0.0, 78, 7, 10, [Oak, Fir, Oak], [0x35702c, 0x2f6238, 0x4a8433], None, false),
        Nature::Desert => l(0xe0bd78, 0xd2a45e, 0xc58f52, 0xb9774a, 0.7, 0.0, 6, 16, 3, [Acacia, Palm, Bush], [0x8f9a45, 0x6d9a45, 0xa39a55], None, false),
        Nature::Tundra => l(0xdfe6ea, 0xb9bfae, 0x8d8a78, 0x858b93, 0.6, 0.8, 30, 26, 5, [Fir, Fir, Dead], [0x3f6b5c, 0x4a7767, 0x7a7468], None, false),
        Nature::Marsh => l(0x68804a, 0x54744f, 0x5a5238, 0x6e7068, 0.15, 0.0, 40, 0, 9, [Bush, Oak, Dead], [0x5b7a3a, 0x496f3c, 0x7a7355], None, false),
        Nature::Heath => l(0x9a7fa0, 0x86905a, 0x7a6350, 0x86808c, 0.9, 0.0, 20, 12, 6, [Bush, Fir, Bush], [0x9a62a8, 0x456f50, 0xb07fbd], Some(0xc88fe0), false),
        Nature::Steppe => l(0xc9b45c, 0xb0a656, 0xa1804c, 0x9c8a70, 0.5, 0.0, 14, 8, 4, [Acacia, Acacia, Bush], [0x7d9440, 0x94a24a, 0xa89f50], None, true),
        Nature::Cinder => l(0x34323a, 0x46444c, 0x3d312f, 0x3a3840, 0.55, 0.0, 0, 0, 0, [Dead, Dead, Dead], [0x2a2428, 0x2a2428, 0x2a2428], None, false),
    }
}
