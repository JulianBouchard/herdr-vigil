//! The cinder island's ground: basalt plates, the cracks between them with lava in some, ash drifted over.
use crate::look::{Rgb, lin, mix, scale};
use crate::noise::{fbm, hash, noise, smooth, unit};

/// The nearest crack: how far, and the plate a point lies on. Plates are cells of a jittered grid, their edges bent.
fn plate(x: f32, y: f32) -> (f32, u32) {
    const SIZE: f32 = 0.56;
    let (x, y) = (x + 0.30 * fbm(x * 1.6, y * 1.6, 301, 4), y + 0.30 * fbm(x * 1.6, y * 1.6, 302, 4));
    let (u, v) = (x / SIZE, y / SIZE);
    let (iu, iv) = (u.floor() as i32, v.floor() as i32);
    let (mut first, mut second, mut id) = (9.0f32, 9.0f32, 0);
    for a in -1..=1 {
        for b in -1..=1 {
            let h = hash(iu + a, iv + b, 303);
            let d = (u - ((iu + a) as f32 + 0.02 + 0.96 * unit(h)))
                .hypot(v - ((iv + b) as f32 + 0.02 + 0.96 * unit(hash(iv + b, iu + a, 304))));
            if d < first {
                (first, second, id) = (d, first, h);
            } else if d < second {
                second = d;
            }
        }
    }
    ((second - first) * SIZE * 0.5, id)
}

/// How thick the grey ash lies, 0..1: broad drifts, bent the way the wind took them.
fn drift(x: f32, y: f32) -> f32 {
    let (u, v) = (x * 0.94 + y * 0.34, y * 0.94 - x * 0.34);
    let v = v + 0.35 * fbm(u * 0.9, v * 0.9, 305, 3);
    smooth(0.07, 0.22, fbm(u * 0.62, v * 1.15, 306, 5) + 0.025 * noise(u * 13.0, v * 13.0, 341))
}

/// Where the rock is broken at all: elsewhere old flows lie whole.
fn broken(x: f32, y: f32) -> f32 {
    smooth(-0.22, 0.12, fbm(x * 1.3, y * 1.3, 334, 3))
}

/// What the plates and drifts add to the ground's height. `flat`: how level a settlement wants it.
pub fn relief(x: f32, y: f32, flat: f32) -> f32 {
    let (edge, id) = plate(x, y);
    let ash = drift(x, y);
    let tip = (unit(id >> 3) - 0.5) * 0.022 + 0.004 * noise(x * 6.0, y * 6.0, 307);
    let groove = -0.018 * (1.0 - smooth(0.0, 0.045, edge)) * broken(x, y);
    // ropes on the old flows, ripples on the ash
    let rope = 0.0045
        * ((x * 1.3 + y) * 34.0 + 9.0 * fbm(x * 2.2, y * 2.2, 335, 3)).sin()
        * smooth(0.05, 0.25, fbm(x * 1.1, y * 1.1, 336, 3));
    let swell = 0.030 * fbm(x * 2.1, y * 2.1, 337, 3);
    ((tip + groove + rope) * (1.0 - 0.8 * ash) + 0.026 * ash + swell + 0.006 * fbm(x * 9.0, y * 9.0, 308, 3))
        * (1.0 - 0.85 * flat)
}

/// The bare ground's colour, and how hot it is: 0 cold, up to 1 molten.
pub fn ground(x: f32, y: f32, slope: f32, flat: f32) -> (Rgb, f32) {
    let (edge, id) = plate(x, y);
    let ash = drift(x, y);
    let (n1, n2) = (noise(x * 31.0, y * 31.0, 309), noise(x * 85.0, y * 85.0, 310));
    let broke = broken(x, y);
    let mut c = mix(lin(0x302e36), lin(0x403c45), unit(id));
    c = mix(c, lin(0x25242c), smooth(0.05, 0.35, fbm(x * 0.8, y * 0.8, 338, 3)));
    c = mix(c, lin(0x3d312f), 0.8 * smooth(0.0, 0.35, fbm(x * 1.7, y * 1.7, 311, 3)));
    c = scale(c, 1.0 + 0.22 * fbm(x * 7.0, y * 7.0, 312, 3) + 0.16 * n1 + 0.14 * n2);
    // a plate's lip catches the light, the crack beside it is black
    c = scale(c, 1.0 + 0.30 * (1.0 - smooth(0.014, 0.050, edge)) * broke);
    let warm = 1.0 - smooth(0.0, 0.11, edge);
    c = mix(c, lin(0x4c2f28), 0.55 * warm * broke);
    let crack = 1.0 - smooth(0.006, 0.020 + 0.008 * n1, edge);
    c = mix(c, lin(0x141216), 0.85 * crack * broke);
    let ripple = (y * 62.0 + x * 22.0 + 7.0 * fbm(x * 2.0, y * 2.0, 339, 3)).sin();
    let grey =
        scale(mix(lin(0x45444c), lin(0x5b5a64), smooth(0.4, 1.0, ash)), 1.0 + 0.07 * n1 + 0.09 * n2 + 0.055 * ripple);
    c = mix(c, grey, 0.88 * ash);
    // grit: pale pumice and black glass
    let grit = noise(x * 57.0, y * 57.0, 313);
    c = mix(c, lin(0x74707a), 0.45 * smooth(0.60, 0.80, grit));
    c = mix(c, lin(0x17161b), 0.6 * smooth(0.52, 0.72, -grit));
    c = scale(c, 1.0 - 0.25 * smooth(0.8, 2.0, slope));

    let open = 1.0 - smooth(0.0, 0.28, flat);
    let heat = smooth(-0.20, 0.20, fbm(x * 0.95, y * 0.95, 314, 3));
    let fire = if edge > 0.12 {
        0.0
    } else {
        let core = 1.0 - smooth(0.005, 0.016 + 0.022 * heat * heat, edge);
        let halo = 1.0 - smooth(0.0, 0.12, edge);
        let flicker = 0.80 + 0.35 * noise(x * 8.0, y * 8.0, 315);
        let wild =
            heat * (core * flicker + 0.24 * halo * halo) * (1.0 - smooth(0.25, 0.85, ash)) * smooth(0.0, 0.5, broke);
        // where someone stands, only a thin dull seam out toward the hex's edge
        let faint = 0.36
            * (1.0 - smooth(0.002, 0.010, edge))
            * smooth(0.04, 0.20, flat)
            * (1.0 - smooth(0.35, 0.65, flat))
            * smooth(0.0, 0.25, noise(x * 2.3, y * 2.3, 316));
        (wild * open).max(faint * (1.0 - 0.6 * ash))
    };
    (c, fire.clamp(0.0, 1.0))
}

/// What a point this hot gives off by itself, and how much of the lit ground it covers.
pub fn glow(c: Rgb, fire: f32) -> Rgb {
    let hot = mix(
        [0.34, 0.012, 0.0],
        mix([1.25, 0.17, 0.004], [2.3, 0.95, 0.13], smooth(0.68, 1.0, fire)),
        smooth(0.20, 0.72, fire),
    );
    mix(c, hot, smooth(0.0, 0.62, fire))
}
