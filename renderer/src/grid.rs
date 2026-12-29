//! A patch of ground as columns of samples: heights, colours, and what the steep faces are made of.
use crate::land::{Land, Macro, spline};
use crate::look::{Rgb, mix};
use crate::noise::smooth;
use crate::par;

/// What a steep face shows between its top and its foot.
#[derive(Clone, Copy, PartialEq, Eq, Default)]
#[repr(u8)]
pub enum Wall {
    #[default]
    Same,
    Leaf,
    Plaster,
    Stone,
    Cloth,
    Marble,
    Basalt,
}

#[derive(Clone, Copy)]
pub struct Point {
    pub h: f32,
    pub sea: f32,
    pub lake: f32,
    pub c: Rgb,
    pub wall: Wall,
    /// Of the cinder island, 0 to 1, and how hot it glows there.
    pub ash: f32,
    pub fire: f32,
}

/// Something held up in the air (a palm's crown, an acacia's): the ground under it stays visible.
#[derive(Clone, Copy)]
pub struct Float {
    pub iy: usize,
    pub z: f32,
    pub thick: f32,
    pub c: Rgb,
    pub lit: f32,
}

pub struct Grid {
    pub x0: f32,
    pub y0: f32,
    pub res: f32,
    pub cols: usize,
    pub rows: usize,
    pub at: Vec<Point>,
    pub floats: Vec<Vec<Float>>,
}

const COARSE: f32 = 26.0; // macro samples per unit

impl Grid {
    pub fn new(land: &Land, x0: f32, y0: f32, w: f32, h: f32, res: f32) -> Grid {
        let (cols, rows) = ((w * res).ceil() as usize, (h * res).ceil() as usize);
        let (mc, mr) = ((w * COARSE) as usize + 5, (h * COARSE) as usize + 5);
        let mut coarse = vec![Macro::default(); mc * mr];
        par::columns(&mut coarse, mr, |ix, col| {
            for (iy, m) in col.iter_mut().enumerate() {
                *m = land.sample(x0 + (ix as f32 - 1.0) / COARSE, y0 + (iy as f32 - 1.0) / COARSE);
            }
        });
        let blank = Point { h: -1.0, sea: -2.0, lake: -9.0, c: [0.0; 3], wall: Wall::Same, ash: 0.0, fire: 0.0 };
        let mut at = vec![blank; cols * rows];
        let step = 1.0 / res;
        par::columns(&mut at, rows, |ix, col| {
            let x = x0 + ix as f32 * step;
            let (cx, wx) = spline((x - x0) * COARSE + 1.0);
            let line: Vec<Macro> =
                (0..mr).map(|j| Macro::blend([0, 1, 2].map(|k| &coarse[(cx + k - 1) * mr + j]), wx)).collect();
            let field = |iy: usize| {
                let (cy, wy) = spline(iy as f32 * step * COARSE + 1.0);
                Macro::blend([&line[cy - 1], &line[cy], &line[cy + 1]], wy)
            };
            for (iy, p) in col.iter_mut().enumerate() {
                let m = field(iy);
                let y = y0 + iy as f32 * step;
                p.sea = m.sea;
                p.lake = m.lake;
                p.ash = m.ash;
                if m.sea < -1.75 {
                    continue;
                }
                p.h = Land::height(&m, x, y);
                if p.h > 0.0 {
                    let e = 0.02;
                    let slope = ((Land::height(&m, x + e, y) - p.h) / e).hypot((Land::height(&m, x, y + e) - p.h) / e);
                    let (c, fire) = Land::colour(&m, x, y, p.h, slope);
                    p.c = mix(c, [0.95, 0.97, 0.90], 0.30 * land.seam(x, y) * (1.0 - smooth(0.2, 0.8, m.ash)));
                    p.fire = fire;
                } else {
                    p.c = mix([0.62, 0.54, 0.36], [0.015, 0.014, 0.018], smooth(0.20, 0.65, m.ash)); // the sand under shallow water
                }
            }
        });
        Grid { x0, y0, res, cols, rows, at, floats: vec![Vec::new(); cols] }
    }

    /// Level ground at height `z`, for something drawn on its own.
    pub fn site(x0: f32, y0: f32, w: f32, h: f32, res: f32, z: f32, c: Rgb) -> Grid {
        let (cols, rows) = ((w * res).ceil() as usize, (h * res).ceil() as usize);
        let p = Point { h: z, sea: 2.0, lake: -9.0, c, wall: Wall::Same, ash: 0.0, fire: 0.0 };
        Grid { x0, y0, res, cols, rows, at: vec![p; cols * rows], floats: vec![Vec::new(); cols] }
    }

    pub fn height_at(&self, x: f32, y: f32) -> Option<&Point> {
        let (ix, iy) = ((x - self.x0) * self.res, (y - self.y0) * self.res);
        if ix < 0.0 || iy < 0.0 || ix >= self.cols as f32 || iy >= self.rows as f32 {
            return None;
        }
        Some(&self.at[ix as usize * self.rows + iy as usize])
    }

    /// Runs `f(dx, dy, point)` over every sample within `r` of (x, y).
    pub fn each(&mut self, x: f32, y: f32, r: f32, mut f: impl FnMut(f32, f32, &mut Point)) {
        let span = |c: f32, o: f32, n: usize| {
            let a = ((c - r - o) * self.res).floor().clamp(0.0, n as f32) as usize;
            let b = ((c + r - o) * self.res).ceil().clamp(0.0, n as f32) as usize;
            a..b
        };
        for ix in span(x, self.x0, self.cols) {
            let dx = self.x0 + ix as f32 / self.res - x;
            for iy in span(y, self.y0, self.rows) {
                let dy = self.y0 + iy as f32 / self.res - y;
                f(dx, dy, &mut self.at[ix * self.rows + iy]);
            }
        }
    }

    /// Raises the ground to `shape(dx, dy)` where that is higher, with its colour and face.
    pub fn stamp(&mut self, x: f32, y: f32, r: f32, shape: impl Fn(f32, f32) -> Option<(f32, Rgb, Wall)>) {
        self.each(x, y, r, |dx, dy, p| {
            if let Some((z, c, wall)) = shape(dx, dy).filter(|s| s.0 > p.h) {
                (p.h, p.c, p.wall, p.fire) = (z, c, wall, 0.0);
            }
        });
    }

    pub fn tint(&mut self, x: f32, y: f32, r: f32, c: Rgb, strength: impl Fn(f32, f32) -> f32) {
        self.each(x, y, r, |dx, dy, p| {
            if p.h > 0.012 && p.wall == Wall::Same {
                p.c = crate::look::mix(p.c, c, strength(dx, dy).clamp(0.0, 1.0));
            }
        });
    }

    pub fn hang(&mut self, x: f32, y: f32, r: f32, shape: impl Fn(f32, f32) -> Option<(f32, f32, Rgb, f32)>) {
        let (res, rows) = (self.res, self.rows);
        let a = ((x - r - self.x0) * res).floor().clamp(0.0, self.cols as f32) as usize;
        let b = ((x + r - self.x0) * res).ceil().clamp(0.0, self.cols as f32) as usize;
        for ix in a..b {
            let dx = self.x0 + ix as f32 / res - x;
            let ya = ((y - r - self.y0) * res).floor().clamp(0.0, rows as f32) as usize;
            let yb = ((y + r - self.y0) * res).ceil().clamp(0.0, rows as f32) as usize;
            for iy in ya..yb {
                if let Some((z, thick, c, lit)) = shape(dx, self.y0 + iy as f32 / res - y) {
                    self.floats[ix].push(Float { iy, z, thick, c, lit });
                }
            }
        }
    }

    /// Open sky over a point, 0..1: low where the ground around stands higher.
    pub fn sky(&self) -> Vec<f32> {
        const K: usize = 4;
        let (cols, rows) = (self.cols.div_ceil(K), self.rows.div_ceil(K));
        let mut low = vec![0.0f32; cols * rows];
        par::columns(&mut low, rows, |ix, col| {
            for (iy, v) in col.iter_mut().enumerate() {
                *v = self.at[(ix * K).min(self.cols - 1) * self.rows + (iy * K).min(self.rows - 1)].h.max(0.0);
            }
        });
        let per = self.res / K as f32;
        let near = blur(&low, cols, rows, (0.045 * per).max(1.0) as usize);
        let wide = blur(&low, cols, rows, (0.17 * per).max(2.0) as usize);
        let mut out = vec![0.0f32; self.cols * self.rows];
        par::columns(&mut out, self.rows, |ix, col| {
            let gx = ix as f32 / K as f32;
            let (cx, tx) = ((gx as usize).min(cols - 1), gx.fract());
            let nx = (cx + 1).min(cols - 1);
            for (iy, v) in col.iter_mut().enumerate() {
                let gy = iy as f32 / K as f32;
                let (cy, ty) = ((gy as usize).min(rows - 1), gy.fract());
                let ny = (cy + 1).min(rows - 1);
                let pick = |m: &[f32]| {
                    let l = m[cx * rows + cy] * (1.0 - ty) + m[cx * rows + ny] * ty;
                    let r = m[nx * rows + cy] * (1.0 - ty) + m[nx * rows + ny] * ty;
                    l * (1.0 - tx) + r * tx
                };
                let h = self.at[ix * self.rows + iy].h.max(0.0);
                let shut = 5.2 * (pick(&near) - h).max(0.0) + 2.6 * (pick(&wide) - h).max(0.0);
                *v = 1.0 / (1.0 + 1.5 * shut) + 0.10 * smooth(0.0, 0.05, h - pick(&wide));
            }
        });
        out
    }
}

impl Grid {
    pub fn soften(src: &[f32], cols: usize, rows: usize, r: usize) -> Vec<f32> {
        blur(src, cols, rows, r.max(1))
    }
}

fn blur(src: &[f32], cols: usize, rows: usize, r: usize) -> Vec<f32> {
    let pass = |src: &[f32], a: usize, b: usize| {
        // along the contiguous axis, written transposed; twice brings it back
        let mut out = vec![0.0f32; src.len()];
        let n = (2 * r + 1) as f32;
        for i in 0..a {
            let line = &src[i * b..(i + 1) * b];
            let get = |k: isize| line[k.clamp(0, b as isize - 1) as usize];
            let mut sum: f32 = (-(r as isize)..=r as isize).map(get).sum();
            for j in 0..b {
                out[j * a + i] = sum / n;
                sum += get(j as isize + r as isize + 1) - get(j as isize - r as isize);
            }
        }
        out
    };
    let once = pass(&pass(src, cols, rows), rows, cols);
    pass(&pass(&once, cols, rows), rows, cols)
}
