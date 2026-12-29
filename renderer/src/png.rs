//! A small RGBA PNG writer (miniz for the compression).
use anyhow::{Context, Result};
use std::{fs, path::Path};

fn crc(bytes: &[&[u8]]) -> u32 {
    let mut c = 0xffff_ffffu32;
    for part in bytes {
        for &b in *part {
            c ^= u32::from(b);
            for _ in 0..8 {
                c = if c & 1 == 1 { 0xedb8_8320 ^ (c >> 1) } else { c >> 1 };
            }
        }
    }
    !c
}

fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend((data.len() as u32).to_be_bytes());
    out.extend(kind);
    out.extend(data);
    out.extend(crc(&[kind, data]).to_be_bytes());
}

pub fn encode(rgba: &[u8], w: usize, h: usize) -> Vec<u8> {
    let stride = w * 4;
    let mut raw = Vec::with_capacity((stride + 1) * h);
    for y in 0..h {
        let row = &rgba[y * stride..(y + 1) * stride];
        if y == 0 {
            raw.push(0);
            raw.extend(row);
        } else {
            raw.push(2); // "up": good on land, cheap
            let up = &rgba[(y - 1) * stride..y * stride];
            raw.extend(row.iter().zip(up).map(|(a, b)| a.wrapping_sub(*b)));
        }
    }
    let mut out = vec![0x89, b'P', b'N', b'G', 13, 10, 26, 10];
    let mut head = Vec::with_capacity(13);
    head.extend((w as u32).to_be_bytes());
    head.extend((h as u32).to_be_bytes());
    head.extend([8, 6, 0, 0, 0]);
    chunk(&mut out, b"IHDR", &head);
    chunk(&mut out, b"IDAT", &miniz_oxide::deflate::compress_to_vec_zlib(&raw, 4));
    chunk(&mut out, b"IEND", &[]);
    out
}

/// Written beside its place, then renamed: a reader never sees half an image.
pub fn save(path: &Path, rgba: &[u8], w: usize, h: usize) -> Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, encode(rgba, w, h)).with_context(|| format!("writing {}", tmp.display()))?;
    fs::rename(&tmp, path).with_context(|| format!("placing {}", path.display()))
}

/// Reads back an image this module wrote (its two row filters, nothing else).
pub fn load(path: &Path, px: usize) -> Result<crate::render::Image> {
    let bytes = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
    let (mut at, mut packed) = (8, Vec::new());
    while at + 12 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]) as usize;
        if &bytes[at + 4..at + 8] == b"IDAT" {
            packed.extend(bytes.get(at + 8..at + 8 + len).context("a cut-off image")?);
        }
        at += 12 + len;
    }
    let raw = miniz_oxide::inflate::decompress_to_vec_zlib(&packed)
        .map_err(|e| anyhow::anyhow!("{}: {e}", path.display()))?;
    let stride = px * 4;
    anyhow::ensure!(raw.len() == (stride + 1) * px, "{} is not {px} px", path.display());
    let mut rgba = Vec::with_capacity(stride * px);
    for y in 0..px {
        let row = &raw[y * (stride + 1) + 1..(y + 1) * (stride + 1)];
        for (x, v) in row.iter().enumerate() {
            let up = if raw[y * (stride + 1)] == 2 { rgba[(y - 1) * stride + x] } else { 0 };
            rgba.push(v.wrapping_add(up));
        }
    }
    Ok(crate::render::Image { w: px, h: px, rgba })
}
