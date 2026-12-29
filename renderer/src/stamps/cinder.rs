//! What stands in the cinder: basalt columns, lava pools, ribs half buried, vents, charred stumps, boulders.
use super::Dice;
use crate::grid::{Grid, Point, Wall};
use crate::look::{Rgb, lin, mix, scale};
use crate::noise::{noise, smooth};
use std::f32::consts::{PI, TAU};

/// A clear spot of dry ground, and its height.
fn ground(g: &Grid, x: f32, y: f32) -> Option<f32> {
    g.height_at(x, y)
        .filter(|p| p.sea > 0.17 && p.lake < -0.12 && p.wall == Wall::Same && p.ash > 0.5 && p.h < 0.4)
        .map(|p| p.h)
}

/// One great thing to a hex, chosen by its seed, and small litter around it. Never on a hex someone stands on.
pub fn furnish(g: &mut Grid, x: f32, y: f32, seed: u32) {
    let d = &mut Dice { seed, n: 40 };
    let (mx, my) = (x + d.span(-0.18, 0.18), y + d.span(-0.15, 0.15));
    match (seed >> 7) % 8 {
        0 | 1 => columns(g, mx, my, d),
        2 | 3 => pool(g, (x, y), d),
        4 => ribs(g, mx, my, d),
        5 => vent(g, mx, my, d),
        6 => grove(g, mx, my, d),
        _ => {
            for _ in 0..3 {
                let (bx, by, r) = (mx + d.span(-0.3, 0.3), my + d.span(-0.25, 0.25), d.span(0.07, 0.13));
                boulder(g, bx, by, r, d);
            }
        }
    }
    let a = d.span(0.0, TAU);
    let (ox, oy) = (x + a.cos() * 0.55, y + a.sin() * 0.50);
    match (seed >> 11) % 4 {
        0 => prisms(g, ox, oy, d),
        1 => stump(g, ox, oy, d.span(0.9, 1.2), d),
        2 => boulder(g, ox, oy, d.span(0.07, 0.11), d),
        _ => bone(g, ox, oy, d.span(0.0, PI), d.span(0.08, 0.12)),
    }
    for _ in 0..3 + (d.roll() * 4.0) as u32 {
        let (a, r) = (d.span(0.0, TAU), d.span(0.35, 0.82));
        let (sx, sy) = (x + a.cos() * r, y + a.sin() * r);
        let kind = d.roll();
        if kind < 0.55 {
            let size = d.span(0.022, 0.055);
            boulder(g, sx, sy, size, d);
        } else if kind < 0.78 {
            prism(g, sx, sy, d.span(0.028, 0.045), d.span(0.03, 0.10), d);
        } else if kind < 0.93 {
            stump(g, sx, sy, d.span(0.6, 0.9), d);
        } else {
            bone(g, sx, sy, d.span(0.0, PI), d.span(0.05, 0.08));
        }
    }
}

/// A six-sided basalt column with a tilted, broken top.
fn prism(g: &mut Grid, x: f32, y: f32, r: f32, tall: f32, d: &mut Dice) {
    let Some(z) = ground(g, x, y) else { return };
    let (tx, ty, turn) = (d.span(-0.7, 0.7), d.span(-0.2, 0.8), d.span(0.0, 1.0));
    let top = scale(lin(0x3d3a46), d.span(0.70, 1.35));
    g.stamp(x, y, r * 1.15, |dx, dy| {
        let a = dy.atan2(dx) + turn;
        let side = r * (PI / 6.0).cos() / (a.rem_euclid(PI / 3.0) - PI / 6.0).cos();
        let q = dx.hypot(dy) / side;
        if q > 1.0 {
            return None;
        }
        let n = noise((x + dx) * 55.0, (y + dy) * 55.0, 319);
        let c = scale(top, 1.0 + 0.22 * n + if q > 0.72 { 0.65 } else { 0.0 });
        Some((z + tall + tx * dx + ty * dy + 0.008 * n, c, Wall::Basalt))
    });
}

/// A stand of columns, tallest at the back of its middle, some with fire at their feet.
fn columns(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    let hot = d.roll() < 0.75;
    let (r, peak) = (d.span(0.064, 0.080), d.span(0.42, 0.60));
    for j in -2i32..=2 {
        for i in -3i32..=3 {
            let px = x + (i as f32 + if j & 1 == 0 { 0.0 } else { 0.5 }) * r * 1.75;
            let py = y + j as f32 * r * 1.52;
            let far = ((px - x) / 0.38).hypot((py - y + 0.05) / 0.24) + d.span(-0.30, 0.30);
            if far > 1.0 {
                continue;
            }
            let tall = peak * (1.0 - 0.80 * far.max(0.0)) * d.span(0.55, 1.30);
            prism(g, px, py, r, tall, d);
        }
    }
    if hot {
        spill(g, x, y + 0.08, 0.55, 0.40);
    }
}

/// Two or three short columns on their own.
fn prisms(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    for i in 0..3 {
        let tall = d.span(0.08, 0.24);
        prism(g, x + i as f32 * 0.085 - 0.085, y + d.span(-0.05, 0.05), 0.052, tall, d);
    }
}

/// Warm light thrown on the ground around something hot.
fn spill(g: &mut Grid, x: f32, y: f32, r: f32, most: f32) {
    g.each(x, y, r, |dx, dy, p| {
        if (p.wall == Wall::Same || p.wall == Wall::Basalt) && p.h > 0.04 && p.ash > 0.5 {
            let k = (1.0 - dx.hypot(dy) / r).max(0.0);
            p.fire = p.fire.max(most * k * k * if p.wall == Wall::Same { 1.0 } else { 0.5 });
        }
    });
}

/// A pool of lava: a raised black lip, a dark skin torn open over the bright melt.
fn pool(g: &mut Grid, home: (f32, f32), d: &mut Dice) {
    let (x, y) = (home.0 + d.span(-0.10, 0.10), home.1 + d.span(-0.08, 0.08));
    let Some(z) = ground(g, x, y) else { return };
    let (rx, ry, turn) = (d.span(0.34, 0.50), d.span(0.22, 0.32), d.span(-0.5, 0.5));
    let (ca, sa) = (turn.cos(), turn.sin());
    let shape = move |dx: f32, dy: f32| {
        let (u, v) = (dx * ca + dy * sa, dy * ca - dx * sa);
        (u / rx).hypot(v / ry)
            + 0.30 * noise((x + dx) * 7.0, (y + dy) * 7.0, 320)
            + 0.10 * noise((x + dx) * 19.0, (y + dy) * 19.0, 321)
    };
    let reach = rx * 1.9;
    g.each(x, y, reach, |dx, dy, p: &mut Point| {
        if p.h < 0.04 || p.sea < 0.12 || p.ash < 0.5 || p.wall != Wall::Same {
            return;
        }
        let q = shape(dx, dy);
        let (wx, wy) = (x + dx, y + dy);
        if q < 1.0 {
            let skin = smooth(
                0.02,
                0.30,
                noise(wx * 11.0, wy * 13.0, 322) + 0.5 * noise(wx * 27.0, wy * 27.0, 323) + 0.45 * (q - 0.55),
            );
            p.h = z - 0.012 + 0.005 * skin;
            p.c = lin(0x1c1216);
            p.fire = (0.90 + 0.10 * noise(wx * 23.0, wy * 23.0, 324) - 0.16 * q) * (1.0 - skin) + 0.30 * skin;
        } else if q < 1.30 {
            let lip = 1.0 - ((q - 1.13) / 0.17).abs().min(1.0);
            p.h = p.h.max(z + 0.020 * lip);
            p.c = scale(lin(0x27242b), 1.0 + 0.35 * noise(wx * 40.0, wy * 40.0, 325));
            p.fire = 0.42 * (1.0 - smooth(1.0, 1.10, q));
        } else {
            let k = (1.0 - (q - 1.30) / 0.90).max(0.0);
            p.fire = p.fire.max(0.20 * k * k);
        }
    });
    let first = d.span(0.3, 2.8);
    for (i, from) in [first, first + d.span(2.2, 4.0)].into_iter().enumerate() {
        let (u, v) = (from.cos() * rx * 0.9, from.sin() * ry * 0.9);
        let long = d.span(0.35, 0.60) * if i == 0 { 1.0 } else { 0.65 };
        run(g, home, (x + u * ca - v * sa, y + u * sa + v * ca), from + turn, long, d);
    }
    for _ in 0..9 {
        let a = d.span(0.0, TAU);
        let (u, v) = (a.cos() * rx * 1.20, a.sin() * ry * 1.20);
        let (bx, by, size) = (x + u * ca - v * sa, y + u * sa + v * ca, d.span(0.025, 0.060));
        boulder(g, bx, by, size, d);
    }
}

/// A winding tongue of lava run out from a pool, thinning until it cools, never into the next hex.
fn run(g: &mut Grid, home: (f32, f32), (x, y): (f32, f32), a: f32, long: f32, d: &mut Dice) {
    let (ca, sa) = (a.cos(), a.sin());
    let (bend, phase) = (d.span(0.05, 0.10), d.span(0.0, TAU));
    g.each(x + ca * long / 2.0, y + sa * long / 2.0, long / 2.0 + 0.2, |dx, dy, p| {
        if p.h < 0.04 || p.sea < 0.14 || p.ash < 0.5 || p.wall != Wall::Same {
            return;
        }
        let (wx, wy) = (x + ca * long / 2.0 + dx, y + sa * long / 2.0 + dy);
        let (rx, ry) = (wx - x, wy - y);
        let t = ((rx * ca + ry * sa) / long).max(smooth(0.60, 0.86, (wx - home.0).hypot(wy - home.1)));
        if !(0.0..1.0).contains(&t) || rx * ca + ry * sa < 0.0 {
            return;
        }
        let off = (ry * ca - rx * sa - bend * (t * 7.0 + phase).sin() * t.sqrt()
            + 0.030 * noise(wx * 9.0, wy * 9.0, 343))
        .abs();
        let wide = 0.048 * (1.0 - 0.75 * t) * (1.0 + 0.45 * noise(wx * 13.0, wy * 13.0, 344));
        if off < wide {
            let crust = smooth(0.15, 0.45, noise(wx * 24.0, wy * 24.0, 345) + 0.5 * off / wide + 0.5 * t - 0.45);
            p.h -= 0.008;
            p.c = lin(0x1c1216);
            p.fire = (0.97 - 0.30 * t - 0.25 * off / wide) * (1.0 - crust) + 0.30 * crust;
        } else {
            let k = (1.0 - (off - wide) / 0.11).max(0.0);
            p.c = scale(p.c, 1.0 - 0.45 * (1.0 - smooth(0.0, 0.025, off - wide)));
            p.fire = p.fire.max(0.28 * k * k * (1.0 - t));
        }
    });
}

/// A rough dark rock, sometimes split by an ember.
fn boulder(g: &mut Grid, x: f32, y: f32, r: f32, d: &mut Dice) {
    let Some(z) = ground(g, x, y) else { return };
    let c = scale(lin(0x454149), d.span(0.75, 1.25));
    let (a, ember) = (d.span(0.0, PI), r > 0.04 && d.roll() < 0.55);
    let (ca, sa) = (a.cos(), a.sin());
    g.each(x, y, r * 1.2, |dx, dy, p| {
        let lumpy = 1.0 + 0.55 * noise((x + dx) * 28.0, (y + dy) * 28.0, 326);
        let q = 1.0 - (dx * dx + dy * dy) / (r * r) * lumpy;
        let h = z + r * 1.05 * q.max(0.0).sqrt() + 0.010 * noise((x + dx) * 50.0, (y + dy) * 50.0, 327);
        if q <= 0.0 || h <= p.h {
            return;
        }
        let split = (dy * ca - dx * sa + 0.014 * noise((x + dx) * 45.0, (y + dy) * 45.0, 328)).abs();
        p.h = h;
        p.c = scale(c, 0.85 + 0.35 * q + 0.20 * noise((x + dx) * 75.0, (y + dy) * 75.0, 329));
        p.wall = Wall::Same;
        p.fire = if ember { 0.80 * (1.0 - smooth(0.003, 0.014, split)) * smooth(0.0, 0.4, q) } else { 0.0 };
    });
}

/// A burnt trunk broken off high, a bare limb or two still reaching up.
fn stump(g: &mut Grid, x: f32, y: f32, size: f32, d: &mut Dice) {
    let Some(z) = ground(g, x, y) else { return };
    let (r, tall, turn) = (0.034 * size, d.span(0.17, 0.34) * size, d.span(0.0, TAU));
    let ember = d.roll() < 0.2;
    let char = lin(0x2b2224);
    g.stamp(x, y, r * 1.5, |dx, dy| {
        let (a, q) = (dy.atan2(dx) + turn, dx.hypot(dy) / r);
        if q < 1.0 {
            let splinter = (a * 2.0).sin() * q;
            Some((z + tall * (0.78 + 0.30 * splinter), scale(char, if q > 0.6 { 2.1 } else { 0.8 }), Wall::Basalt))
        } else {
            (q < 1.45).then_some((z + 0.030 * (1.45 - q), char, Wall::Same))
        }
    });
    if ember {
        g.each(x, y, r * 0.6, |dx, dy, p| {
            if dx.hypot(dy) < r * 0.55 {
                p.fire = 0.40;
            }
        });
    }
    let first = if d.roll() < 0.5 { 1.0 } else { -1.0 };
    for side in [first, -first].into_iter().take(1 + usize::from(d.roll() < 0.4)) {
        let (long, lift) = (d.span(0.05, 0.10) * size, tall * d.span(0.35, 0.60));
        g.hang(x + side * long / 2.0, y, long / 2.0 + 0.004, |dx, dy| {
            let along = (dx * side + long / 2.0) / long;
            (dy.abs() < 0.009 && (0.0..1.0).contains(&along))
                .then(|| (z + lift + along.powf(1.6) * 0.13 * size, 0.020 + 0.035 * along, char, 1.1))
        });
    }
}

const BONE: u32 = 0xc9bda2;

/// One bone lying in the ash.
fn bone(g: &mut Grid, x: f32, y: f32, a: f32, long: f32) {
    let Some(z) = ground(g, x, y) else { return };
    let (ca, sa) = (a.cos(), a.sin());
    g.stamp(x, y, long, |dx, dy| {
        let (u, v) = (dx * ca + dy * sa, dy * ca - dx * sa);
        let knob = (u.abs() - long * 0.75).hypot(v) < 0.014;
        (knob || (u.abs() < long * 0.75 && v.abs() < 0.008)).then(|| (z + 0.014, scale(lin(BONE), 0.8), Wall::Same))
    });
}

/// A great beast's ribs rising from a drift, its skull beside them.
fn ribs(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    let a = PI / 2.0 + d.span(-0.55, 0.55);
    let (ca, sa) = (a.cos(), a.sin());
    let Some(z) = ground(g, x, y) else { return };
    let bone_c: Rgb = lin(BONE);
    g.tint(x, y, 0.36, lin(0x74737c), |dx, dy| {
        0.7 * (1.0 - smooth(0.12, 0.36, dx.hypot(dy) + 0.09 * noise((x + dx) * 9.0, (y + dy) * 9.0, 330)))
    });
    for k in 0..5 {
        let s = -0.25 + k as f32 * 0.115;
        let size = 1.0 - 0.13 * (k as f32 - 1.5).abs();
        let (wide, tall) = (0.185 * size, 0.240 * size * d.span(0.8, 1.1));
        let broken = if d.roll() < 0.35 { d.span(-0.2, 0.5) } else { 2.0 };
        let (cx, cy) = (x + ca * s, y + sa * s);
        g.hang(cx, cy, wide + 0.02, |dx, dy| {
            let (along, across) = (dx * ca + dy * sa, dy * ca - dx * sa);
            let u = across / wide;
            // bowed back toward the tail
            if u.abs() > 1.0
                || u * (if sa > 0.0 { -1.0 } else { 1.0 }) > broken
                || (along + 0.040 * u * u).abs() > 0.014
            {
                return None;
            }
            let h = (1.0 - u * u).sqrt();
            Some((z + tall * h, 0.021 + 0.080 * (u.abs() - 0.7).max(0.0), scale(bone_c, 0.70 + 0.30 * h), 0.95))
        });
    }
    g.stamp(x, y, 0.35, |dx, dy| {
        let (along, across) = (dx * ca + dy * sa, dy * ca - dx * sa);
        (across.abs() < 0.018 && along.abs() < 0.31)
            .then(|| (z + 0.020 + 0.009 * (along * 95.0).sin().abs(), scale(bone_c, 0.85), Wall::Same))
    });
    // the skull at the head, turned to the viewer
    let (hx, hy) = (x + ca * 0.41 * sa.signum(), y + sa * 0.41 * sa.signum());
    let Some(zh) = ground(g, hx, hy) else { return };
    g.stamp(hx, hy, 0.14, |dx, dy| {
        let (dx, dy) = (dx / 1.35, dy / 1.35);
        let skull = (dx / 0.062).hypot((dy + 0.012) / 0.052);
        let jaw = (dx / 0.034).hypot((dy - 0.045) / 0.040);
        let eye = ((dx.abs() - 0.026) / 0.017).hypot((dy - 0.006) / 0.017) < 1.0;
        if skull < 1.0 {
            let c = if eye { lin(0x251c1c) } else { scale(bone_c, 1.05 - 0.2 * skull) };
            Some((zh + 0.02 + 0.055 * (1.0 - skull * skull).sqrt(), c, Wall::Same))
        } else {
            (jaw < 1.0).then(|| (zh + 0.022, scale(bone_c, 0.85), Wall::Same))
        }
    });
    for side in [-1.0, 1.0] {
        g.hang(hx + side * 0.10, hy - 0.02, 0.066, |dx, dy| {
            let u = dx * side / 0.062;
            (dy.abs() < 0.013 && u.abs() < 1.0)
                .then(|| (zh + 0.09 + 0.065 * (u + 1.0) * (u + 1.0) / 4.0, 0.016, scale(bone_c, 0.9), 0.9))
        });
    }
}

/// A steaming vent: a low cone crusted pale and yellow round a hot throat.
fn vent(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    let Some(z) = ground(g, x, y) else { return };
    let r = d.span(0.18, 0.23);
    g.tint(x, y, r * 2.2, lin(0x6e5c34), |dx, dy| {
        let n = noise((x + dx) * 14.0, (y + dy) * 14.0, 331);
        0.65 * (1.0 - smooth(0.7, 2.1, dx.hypot(dy) / r + 0.8 * n))
    });
    g.each(x, y, r * 1.2, |dx, dy, p| {
        let q = dx.hypot(dy) / r + 0.14 * noise((x + dx) * 22.0, (y + dy) * 22.0, 332);
        if q > 1.0 || p.ash < 0.5 {
            return;
        }
        let throat = q < 0.34;
        let h = if throat { z + 0.015 } else { z + 0.145 * (1.0 - q) / 0.66 };
        let streak = noise(dy.atan2(dx) * 7.0, q * 2.0, 333);
        p.h = p.h.max(h);
        p.c = if throat {
            lin(0x140d0e)
        } else {
            mix(
                lin(0x36313a),
                mix(lin(0x8d7a45), lin(0x8b8785), smooth(-0.2, 0.3, streak)),
                smooth(0.80, 0.36, q) * (0.6 + streak),
            )
        };
        p.fire = if throat { 0.90 * (1.0 - smooth(0.10, 0.34, q)) } else { 0.0 };
    });
    for _ in 0..3 {
        let (bx, by, size) = (x + d.span(-0.3, 0.3), y + d.span(-0.1, 0.3), d.span(0.02, 0.04));
        boulder(g, bx, by, size, d);
    }
}

/// A fallen trunk, burnt black, grey along its back.
fn log(g: &mut Grid, x: f32, y: f32, a: f32, long: f32) {
    let Some(z) = ground(g, x, y) else { return };
    let (ca, sa) = (a.cos(), a.sin());
    g.stamp(x, y, long + 0.04, |dx, dy| {
        let (u, v) = (dx * ca + dy * sa, (dy * ca - dx * sa) / 0.034);
        let round = 1.0 - v * v;
        (u.abs() < long && round > 0.0).then(|| {
            (
                z + 0.050 * round.sqrt(),
                scale(lin(0x3a3236), 0.7 + 0.6 * round + 0.5 * noise(u * 60.0, v * 3.0, 342)),
                Wall::Same,
            )
        })
    });
}

/// What is left of a wood.
fn grove(g: &mut Grid, x: f32, y: f32, d: &mut Dice) {
    g.tint(x, y, 0.55, lin(0x6a6872), |dx, dy| {
        0.75 * (1.0 - smooth(0.18, 0.55, dx.hypot(dy) + 0.14 * noise((x + dx) * 6.0, (y + dy) * 6.0, 340)))
    });
    for _ in 0..2 {
        let (lx, ly) = (x + d.span(-0.3, 0.3), y + d.span(-0.2, 0.3));
        log(g, lx, ly, d.span(-0.7, 0.7), d.span(0.11, 0.17));
    }
    for i in 0..6 {
        let a = i as f32 * 2.4 + d.span(-0.4, 0.4);
        let r = 0.19 * (i as f32).sqrt();
        stump(g, x + a.cos() * r, y + a.sin() * r * 0.8, d.span(0.8, 1.3), d);
    }
}
