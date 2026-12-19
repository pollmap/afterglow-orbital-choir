#!/usr/bin/env python3
"""
AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
Deterministic Production Dark Gothic Art & Normal-Map Pipeline (PIL + numpy).

Generates all production spritesheets, tangent-space normal maps (*_n.png),
6 biome tilesets + shared gothic_stone_32, 6-zone 3-layer seamless parallax,
title key art, world map backdrop, 7 NPC sprites, 8 gothic portraits,
world props, combat VFX sprite sheets, and UI icons.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"
TILESET_DIR = ASSETS / "tilesets"
BG_DIR = ASSETS / "backgrounds"
PORTRAIT_DIR = ASSETS / "portraits"
UI_DIR = ASSETS / "ui"
SPRITE_DIR = ASSETS / "sprites"
CHAR_DIR = SPRITE_DIR / "characters"
WEAPON_DIR = SPRITE_DIR / "weapons"
ENEMY_DIR = SPRITE_DIR / "enemies"
BOSS_DIR = SPRITE_DIR / "bosses"
NPC_DIR = SPRITE_DIR / "npcs"
PROP_DIR = SPRITE_DIR / "props"

for d in (
    TILESET_DIR, BG_DIR, PORTRAIT_DIR, UI_DIR,
    SPRITE_DIR, CHAR_DIR, WEAPON_DIR, ENEMY_DIR, BOSS_DIR, NPC_DIR, PROP_DIR,
):
    d.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# V4.0 Canonical Palette
# ---------------------------------------------------------------------------
C = {
    "obsidian": (11, 12, 16),
    "void": (18, 20, 27),
    "stone_dark": (36, 39, 48),
    "stone_mid": (66, 71, 82),
    "stone_light": (114, 120, 130),
    "stone_warm": (89, 84, 76),
    "iron_dark": (28, 32, 39),
    "iron_mid": (62, 70, 82),
    "iron_hi": (132, 144, 160),
    "steel_dark": (40, 46, 56),
    "steel_mid": (88, 98, 114),
    "steel_hi": (172, 184, 200),
    "brass_dark": (92, 66, 26),
    "brass_mid": (176, 134, 54),
    "brass_hi": (236, 196, 108),
    "gold_glow": (250, 224, 148),
    "ivory": (232, 222, 204),
    "ivory_hi": (248, 240, 224),
    "crimson_deep": (108, 20, 32),
    "crimson_mid": (162, 34, 48),
    "crimson_hi": (216, 72, 80),
    "amber_deep": (166, 82, 20),
    "amber_hi": (246, 176, 62),
    "cyan_deep": (14, 78, 112),
    "cyan_mid": (56, 189, 248),
    "cyan_hi": (176, 242, 255),
    "moss_dark": (38, 58, 42),
    "moss_mid": (64, 92, 58),
    "moss_hi": (106, 138, 86),
    "rust": (104, 56, 36),
    "leather_dark": (44, 32, 26),
    "leather_mid": (78, 56, 42),
    "leather_hi": (122, 92, 68),
    "indigo_dark": (24, 30, 52),
    "indigo_mid": (46, 58, 92),
    "indigo_hi": (92, 114, 158),
    "violet_dark": (44, 32, 64),
    "violet_hi": (138, 108, 192),
    "rad_dark": (34, 58, 40),
    "rad_glow": (142, 224, 118),
    "skin_pale": (192, 166, 144),
    "skin_mid": (158, 132, 112),
    "skin_shade": (110, 88, 74),
}


def rgba(rgb: tuple[int, int, int], a: int = 255) -> tuple[int, int, int, int]:
    return (int(rgb[0]), int(rgb[1]), int(rgb[2]), int(a))


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    k = max(0.0, min(1.0, t))
    return (
        int(round(c1[0] + (c2[0] - c1[0]) * k)),
        int(round(c1[1] + (c2[1] - c1[1]) * k)),
        int(round(c1[2] + (c2[2] - c1[2]) * k)),
    )


def shade(rgb: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    return (
        max(0, min(255, int(round(rgb[0] * factor)))),
        max(0, min(255, int(round(rgb[1] * factor)))),
        max(0, min(255, int(round(rgb[2] * factor)))),
    )


# ---------------------------------------------------------------------------
# Fast Vectorized Noise & Sobel Normal Map Utilities
# ---------------------------------------------------------------------------
def fbm_grid(w: int, h: int, scale: float = 16.0, octaves: int = 4, seed: int = 1337, tile_x: bool = False) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        gw = min(w, max(3, int(round(w / max(1.0, scale) * (2 ** i)))))
        gh = min(h, max(3, int(round(h / max(1.0, scale) * (2 ** i)))))
        grid = rng.random((gh, gw), dtype=np.float32)
        if tile_x:
            grid[:, -1] = grid[:, 0]
        img = Image.fromarray((grid * 255.0).astype(np.uint8), mode="L").resize((w, h), Image.Resampling.BICUBIC)
        acc += (np.asarray(img, dtype=np.float32) / 255.0) * amp
        norm += amp
        amp *= 0.5
    return np.clip(acc / max(1e-6, norm), 0.0, 1.0)


def sobel_normal_from_height(height: np.ndarray, alpha: np.ndarray, strength: float = 2.6) -> Image.Image:
    hp = np.pad(height.astype(np.float32), 1, mode="edge")
    tl, t, tr = hp[:-2, :-2], hp[:-2, 1:-1], hp[:-2, 2:]
    l, r = hp[1:-1, :-2], hp[1:-1, 2:]
    bl, b, br = hp[2:, :-2], hp[2:, 1:-1], hp[2:, 2:]

    gx = (tr + 2.0 * r + br - (tl + 2.0 * l + bl)) * strength
    gy = (bl + 2.0 * b + br - (tl + 2.0 * t + tr)) * strength
    nx, ny, nz = -gx, gy, np.ones_like(gx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv
    ny *= inv
    nz *= inv

    out = np.zeros((height.shape[0], height.shape[1], 4), dtype=np.uint8)
    mask = alpha > 8
    out[..., 0] = 128
    out[..., 1] = 128
    out[..., 2] = 255
    out[..., 3] = 0
    out[mask, 0] = np.clip((nx[mask] * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[mask, 1] = np.clip((ny[mask] * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[mask, 2] = np.clip((nz[mask] * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[mask, 3] = alpha[mask]
    return Image.fromarray(out, mode="RGBA")


def build_sprite_normal_map(img: Image.Image, strength: float = 2.4, seed: int = 42) -> Image.Image:
    arr = np.asarray(img, dtype=np.float32)
    alpha = arr[..., 3]
    lum = (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]) / 255.0
    mask_u8 = (alpha > 16).astype(np.uint8) * 255
    blur_dome = np.asarray(Image.fromarray(mask_u8, mode="L").filter(ImageFilter.GaussianBlur(radius=3.5)), dtype=np.float32) / 255.0
    fine_grain = fbm_grid(img.width, img.height, scale=8.0, octaves=2, seed=seed) * 0.08
    height = np.clip(blur_dome * 0.55 + lum * 0.42 + fine_grain, 0.0, 1.0)
    return sobel_normal_from_height(height, alpha.astype(np.uint8), strength=strength)


def apply_painterly_finish(
    img: Image.Image,
    seed: int = 101,
    texture_strength: float = 0.15,
    rim_strength: float = 0.34,
    alpha_cutoff: int = 10,
) -> Image.Image:
    """Add weathered stone/metal/cloth grain, soft directional rim light, and clean 0-alpha outside silhouette."""
    arr = np.asarray(img, dtype=np.float32)
    alpha_raw = arr[..., 3]
    # Purge faint stray fringes so sprite alpha outside silhouette is 100% clean 0
    alpha_clean = np.where(alpha_raw < alpha_cutoff, 0.0, alpha_raw)
    a = alpha_clean / 255.0
    rgb = arr[..., :3]

    # Dual-scale painterly grain (broad brushstroke + fine hammered metal/linen weave)
    broad = fbm_grid(img.width, img.height, scale=14.0, octaves=3, seed=seed) - 0.5
    fine = fbm_grid(img.width, img.height, scale=4.0, octaves=2, seed=seed + 77) - 0.5
    grain = (broad * 0.65 + fine * 0.35)[..., None]
    rgb = rgb * (1.0 + grain * texture_strength)

    # Top-left directional rim light + bottom-right ambient occlusion
    alpha_pad = np.pad(a, 1, mode="constant")
    tl_edge = np.clip(a - alpha_pad[:-2, :-2], 0.0, 1.0)[..., None]
    br_edge = np.clip(a - alpha_pad[2:, 2:], 0.0, 1.0)[..., None]
    rgb = rgb + tl_edge * (rim_strength * 130.0) - br_edge * 38.0
    rgb[alpha_clean == 0] = 0.0

    out = np.concatenate([np.clip(rgb, 0, 255), alpha_clean[..., None]], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def save_png(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(str(path), format="PNG", optimize=False)


# ---------------------------------------------------------------------------
# Smooth Volumetric Gradient Shading Helpers (Zero Low-Poly Triangle Artifacts)
# ---------------------------------------------------------------------------
def draw_smooth_poly(
    canvas: Image.Image,
    pts: list[tuple[float, float]],
    base: tuple[int, int, int],
    hi: tuple[int, int, int] | None = None,
    lo: tuple[int, int, int] | None = None,
    outline: tuple[int, int, int] | None = None,
    width: int = 2,
    alpha: int = 255,
) -> None:
    """Fill a polygon with smooth directional gradient shading + optional crisp dark outline."""
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    x0 = max(0, int(math.floor(min(xs))) - 2)
    y0 = max(0, int(math.floor(min(ys))) - 2)
    x1 = min(canvas.width, int(math.ceil(max(xs))) + 3)
    y1 = min(canvas.height, int(math.ceil(max(ys))) + 3)
    pw, ph = x1 - x0, y1 - y0
    if pw <= 0 or ph <= 0:
        return

    local_pts = [(p[0] - x0, p[1] - y0) for p in pts]
    mask_img = Image.new("L", (pw, ph), 0)
    md = ImageDraw.Draw(mask_img)
    md.polygon(local_pts, fill=255)
    mask = np.asarray(mask_img, dtype=np.float32) / 255.0

    yy, xx = np.mgrid[0:ph, 0:pw]
    u = (xx / max(1.0, pw - 1)) * 0.55 + (yy / max(1.0, ph - 1)) * 0.45  # 0 (top-left) .. 1 (bottom-right)

    hi_col = np.array(hi if hi is not None else shade(base, 1.28), dtype=np.float32)
    mid_col = np.array(base, dtype=np.float32)
    lo_col = np.array(lo if lo is not None else shade(base, 0.58), dtype=np.float32)

    t_hi = np.clip(1.0 - u * 2.0, 0.0, 1.0)[..., None]
    t_lo = np.clip((u - 0.45) * 1.85, 0.0, 1.0)[..., None]
    col = mid_col * (1.0 - t_hi) + hi_col * t_hi
    col = col * (1.0 - t_lo) + lo_col * t_lo

    patch = np.zeros((ph, pw, 4), dtype=np.uint8)
    patch[..., :3] = np.clip(col, 0, 255).astype(np.uint8)
    patch[..., 3] = np.clip(mask * alpha, 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(patch, mode="RGBA"), dest=(x0, y0))

    if outline is not None:
        d = ImageDraw.Draw(canvas, "RGBA")
        d.line(pts + [pts[0]], fill=rgba(outline, alpha), width=width)


def draw_glow_disc(canvas: Image.Image, cx: float, cy: float, radius: float, inner: tuple[int, int, int], outer: tuple[int, int, int], alpha: int = 200) -> None:
    r_i = int(math.ceil(radius)) + 2
    x0, y0 = max(0, int(cx) - r_i), max(0, int(cy) - r_i)
    x1, y1 = min(canvas.width, int(cx) + r_i + 1), min(canvas.height, int(cy) + r_i + 1)
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(1.0, radius)
    mask = np.clip(1.0 - d, 0.0, 1.0) ** 1.7
    patch = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
    for ch in range(3):
        patch[..., ch] = np.clip(outer[ch] + (inner[ch] - outer[ch]) * np.sqrt(mask), 0, 255).astype(np.uint8)
    patch[..., 3] = np.clip(mask * alpha, 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(patch, mode="RGBA"), dest=(x0, y0))


def draw_slash_arc(
    canvas: Image.Image, cx: float, cy: float, rx: float, ry: float, a0_deg: float, a1_deg: float,
    color_core: tuple[int, int, int], color_edge: tuple[int, int, int], thickness: float = 12.0, alpha: int = 230,
) -> None:
    draw = ImageDraw.Draw(canvas, "RGBA")
    steps = 28
    outer_pts, inner_pts = [], []
    for i in range(steps + 1):
        t = i / steps
        ang = math.radians(a0_deg + (a1_deg - a0_deg) * t)
        taper = math.sin(t * math.pi) ** 0.75
        outer_pts.append((cx + math.cos(ang) * rx, cy + math.sin(ang) * ry))
        inner_pts.append((cx + math.cos(ang) * max(4.0, rx - thickness * taper), cy + math.sin(ang) * max(4.0, ry - thickness * 0.85 * taper)))
    draw.polygon(outer_pts + list(reversed(inner_pts)), fill=rgba(color_edge, int(alpha * 0.72)))
    mid_outer = [(outer_pts[i][0] * 0.75 + inner_pts[i][0] * 0.25, outer_pts[i][1] * 0.75 + inner_pts[i][1] * 0.25) for i in range(len(outer_pts))]
    mid_inner = [(outer_pts[i][0] * 0.35 + inner_pts[i][0] * 0.65, outer_pts[i][1] * 0.35 + inner_pts[i][1] * 0.65) for i in range(len(outer_pts))]
    draw.polygon(mid_outer + list(reversed(mid_inner)), fill=rgba(color_core, alpha))


def draw_feathered_wing(
    canvas: Image.Image, ox: float, oy: float, side: int, span: float, lift: float,
    col_base: tuple[int, int, int], col_hi: tuple[int, int, int], col_lo: tuple[int, int, int],
    exposed_tech: bool = False, plumes: int = 8, outline: tuple[int, int, int] | None = C["obsidian"],
) -> None:
    """Draw a rich multi-plume gothic seraph wing (or shattered servo-steel mechanical wing)."""
    for i in range(plumes):
        t = i / max(1, plumes - 1)
        p_len = span * (1.0 - t * 0.48)
        ang = math.radians((-38 + t * 56) if side > 0 else (218 - t * 56))
        if lift != 0:
            ang -= math.radians(side * lift * (1.0 - t * 0.4))
        tip_x = ox + math.cos(ang) * p_len
        tip_y = oy + math.sin(ang) * p_len
        px, py = -math.sin(ang), math.cos(ang)
        w = (10.0 - t * 3.5) * (span / 100.0)
        pts = [
            (ox + px * w * 0.4, oy + py * w * 0.4),
            (ox + math.cos(ang) * p_len * 0.65 + px * w, oy + math.sin(ang) * p_len * 0.65 + py * w),
            (tip_x, tip_y),
            (ox + math.cos(ang) * p_len * 0.65 - px * w * 0.7, oy + math.sin(ang) * p_len * 0.65 - py * w * 0.7),
            (ox - px * w * 0.35, oy - py * w * 0.35),
        ]
        draw_smooth_poly(canvas, pts, col_base, col_hi, col_lo, outline=outline, width=2 if outline else 0, alpha=235)
        if exposed_tech and i % 2 == 0:
            d = ImageDraw.Draw(canvas, "RGBA")
            d.line([(ox, oy), (tip_x * 0.85 + ox * 0.15, tip_y * 0.85 + oy * 0.15)], fill=rgba(C["cyan_hi"], 220), width=2)


# ---------------------------------------------------------------------------
# 1. Tileset Generator (gothic_stone_32 + 6 Biome Tilesets + Tile-Clamped Normals)
# ---------------------------------------------------------------------------
BIOME_PALETTES = {
    "gothic_stone_32": {
        "stone_shadow": (36, 40, 48), "stone_mid": (64, 70, 80), "stone_light": (102, 108, 118),
        "brick_dark": (24, 26, 34), "brick_mid": (44, 48, 58), "moss_dark": (40, 58, 42), "moss_hi": (84, 114, 68),
        "iron_dark": (26, 30, 38), "iron_mid": (58, 66, 78), "iron_hi": (122, 134, 150),
        "brass_dark": (94, 68, 28), "brass_mid": (166, 126, 50), "brass_hi": (232, 192, 104),
        "glass_core": (246, 186, 72), "glass_edge": (132, 28, 40),
        "water_dark": (20, 32, 46), "water_hi": (112, 154, 182),
        "rad_dark": (34, 58, 40), "rad_glow": (146, 224, 118),
        "cyan": (56, 189, 248), "seed": 100,
    },
    "tileset_bellwether": {
        "stone_shadow": (40, 41, 49), "stone_mid": (72, 73, 82), "stone_light": (112, 110, 116),
        "brick_dark": (26, 25, 32), "brick_mid": (50, 47, 56), "moss_dark": (46, 60, 44), "moss_hi": (92, 112, 70),
        "iron_dark": (30, 30, 36), "iron_mid": (64, 64, 74), "iron_hi": (126, 128, 138),
        "brass_dark": (106, 74, 30), "brass_mid": (184, 138, 54), "brass_hi": (244, 206, 114),
        "glass_core": (252, 204, 96), "glass_edge": (148, 34, 42),
        "water_dark": (24, 34, 46), "water_hi": (124, 158, 178),
        "rad_dark": (38, 60, 42), "rad_glow": (148, 218, 120),
        "cyan": (68, 196, 248), "seed": 200,
    },
    "tileset_causeway": {
        "stone_shadow": (33, 39, 46), "stone_mid": (58, 67, 78), "stone_light": (94, 106, 118),
        "brick_dark": (21, 25, 32), "brick_mid": (40, 47, 58), "moss_dark": (36, 56, 40), "moss_hi": (78, 108, 66),
        "iron_dark": (25, 30, 38), "iron_mid": (56, 66, 78), "iron_hi": (118, 134, 152),
        "brass_dark": (88, 66, 28), "brass_mid": (156, 122, 52), "brass_hi": (222, 184, 102),
        "glass_core": (242, 184, 76), "glass_edge": (122, 26, 38),
        "water_dark": (18, 32, 46), "water_hi": (118, 164, 196),
        "rad_dark": (34, 58, 42), "rad_glow": (140, 220, 118),
        "cyan": (56, 198, 252), "seed": 300,
    },
    "tileset_cistern": {
        "stone_shadow": (24, 36, 42), "stone_mid": (44, 62, 70), "stone_light": (76, 102, 110),
        "brick_dark": (16, 24, 30), "brick_mid": (30, 44, 52), "moss_dark": (28, 64, 54), "moss_hi": (66, 124, 96),
        "iron_dark": (26, 34, 38), "iron_mid": (58, 72, 76), "iron_hi": (112, 136, 138),
        "brass_dark": (86, 68, 34), "brass_mid": (144, 118, 56), "brass_hi": (204, 174, 96),
        "glass_core": (124, 214, 196), "glass_edge": (34, 94, 112),
        "water_dark": (14, 38, 48), "water_hi": (108, 206, 214),
        "rad_dark": (30, 74, 46), "rad_glow": (152, 242, 122),
        "cyan": (72, 228, 244), "seed": 400,
    },
    "tileset_cloister": {
        "stone_shadow": (38, 46, 44), "stone_mid": (70, 82, 76), "stone_light": (114, 128, 116),
        "brick_dark": (24, 30, 28), "brick_mid": (46, 56, 50), "moss_dark": (36, 72, 42), "moss_hi": (96, 152, 82),
        "iron_dark": (30, 38, 34), "iron_mid": (66, 78, 68), "iron_hi": (124, 142, 126),
        "brass_dark": (96, 78, 32), "brass_mid": (168, 142, 62), "brass_hi": (228, 204, 118),
        "glass_core": (196, 232, 154), "glass_edge": (54, 118, 74),
        "water_dark": (20, 42, 42), "water_hi": (120, 182, 168),
        "rad_dark": (36, 68, 44), "rad_glow": (156, 234, 128),
        "cyan": (88, 222, 214), "seed": 500,
    },
    "tileset_meridian": {
        "stone_shadow": (48, 38, 36), "stone_mid": (88, 68, 58), "stone_light": (138, 108, 88),
        "brick_dark": (32, 24, 24), "brick_mid": (58, 44, 40), "moss_dark": (66, 54, 36), "moss_hi": (122, 94, 58),
        "iron_dark": (34, 28, 28), "iron_mid": (74, 60, 56), "iron_hi": (142, 118, 108),
        "brass_dark": (112, 72, 28), "brass_mid": (188, 132, 54), "brass_hi": (244, 194, 104),
        "glass_core": (248, 174, 82), "glass_edge": (136, 44, 48),
        "water_dark": (32, 34, 44), "water_hi": (144, 152, 174),
        "rad_dark": (54, 64, 38), "rad_glow": (172, 214, 112),
        "cyan": (92, 196, 246), "seed": 600,
    },
    "tileset_spire": {
        "stone_shadow": (52, 54, 64), "stone_mid": (96, 98, 112), "stone_light": (158, 158, 172),
        "brick_dark": (32, 34, 44), "brick_mid": (60, 62, 76), "moss_dark": (58, 66, 78), "moss_hi": (112, 124, 140),
        "iron_dark": (36, 38, 48), "iron_mid": (78, 82, 98), "iron_hi": (154, 162, 182),
        "brass_dark": (124, 92, 34), "brass_mid": (206, 162, 68), "brass_hi": (252, 226, 142),
        "glass_core": (254, 236, 164), "glass_edge": (74, 144, 206),
        "water_dark": (24, 36, 56), "water_hi": (148, 194, 238),
        "rad_dark": (38, 68, 52), "rad_glow": (162, 236, 154),
        "cyan": (106, 224, 255), "seed": 700,
    },
}


def _draw_ashlar_tile_block(
    rgba_arr: np.ndarray, h_arr: np.ndarray, x0: int, y0: int, w: int, h: int,
    noise_grid: np.ndarray, mid: tuple[int, int, int], shadow: tuple[int, int, int], light: tuple[int, int, int],
) -> None:
    x1, y1 = min(32, x0 + w), min(32, y0 + h)
    if x1 <= x0 or y1 <= y0:
        return
    sub_n = noise_grid[y0:y1, x0:x1]
    yy, xx = np.mgrid[0 : (y1 - y0), 0 : (x1 - x0)]
    bevel = np.zeros_like(sub_n)
    bevel[yy == 0] += 0.28
    bevel[yy == 1] += 0.12
    bevel[xx == 0] += 0.14
    bevel[yy == (y1 - y0 - 1)] -= 0.30
    bevel[xx == (x1 - x0 - 1)] -= 0.18

    t = np.clip(sub_n * 0.85 + 0.12, 0.0, 1.0)[..., None]
    base = np.array(shadow, dtype=np.float32) * (1.0 - t) + np.array(mid, dtype=np.float32) * t
    pos = np.clip(bevel * 2.1, 0.0, 1.0)[..., None]
    neg = np.clip(-bevel * 2.1, 0.0, 1.0)[..., None]
    base = base * (1.0 - pos) + np.array(light, dtype=np.float32) * pos
    base = base * (1.0 - neg) + np.array((8, 10, 15), dtype=np.float32) * neg

    rgba_arr[y0:y1, x0:x1, :3] = np.clip(base, 0, 255).astype(np.uint8)
    rgba_arr[y0:y1, x0:x1, 3] = 255
    h_arr[y0:y1, x0:x1] = np.clip(0.58 + sub_n * 0.25 + bevel * 0.48, 0.12, 0.98)


def make_biome_tile(gid: int, pal: dict) -> tuple[np.ndarray, np.ndarray]:
    arr = np.zeros((32, 32, 4), dtype=np.uint8)
    hmap = np.full((32, 32), 0.5, dtype=np.float32)
    n_grid = fbm_grid(32, 32, scale=10.0, octaves=3, seed=pal["seed"] + gid * 13)
    mortar = (16, 18, 24)

    def fill_rect(x0: int, y0: int, w: int, h: int, col: tuple[int, int, int], a: int = 255, hv: float = 0.5) -> None:
        x1, y1 = min(32, max(0, x0 + w)), min(32, max(0, y0 + h))
        xs, ys = max(0, x0), max(0, y0)
        if x1 <= xs or y1 <= ys:
            return
        arr[ys:y1, xs:x1, :3] = col
        arr[ys:y1, xs:x1, 3] = a
        hmap[ys:y1, xs:x1] = hv

    if gid in (1, 17):
        fill_rect(0, 0, 32, 32, mortar, 255, 0.12)
        _draw_ashlar_tile_block(arr, hmap, 1, 1, 17, 14, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 19, 1, 12, 14, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 1, 16, 11, 15, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 13, 16, 18, 15, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        if gid == 17:
            img = Image.fromarray(arr, mode="RGBA")
            d = ImageDraw.Draw(img, "RGBA")
            d.line([(6, 3), (11, 10), (9, 17), (14, 25)], fill=(12, 13, 18, 220), width=1)
            d.line([(23, 6), (20, 14), (24, 22)], fill=(12, 13, 18, 210), width=1)
            arr = np.asarray(img, dtype=np.uint8).copy()
            hmap[3:26, 6:15] *= 0.72
    elif gid in (2, 18, 19):
        fill_rect(0, 0, 32, 32, mortar, 255, 0.12)
        _draw_ashlar_tile_block(arr, hmap, 0, 2, 15, 9, n_grid, pal["stone_light"], pal["stone_mid"], mix(pal["stone_light"], (220, 224, 230), 0.35))
        _draw_ashlar_tile_block(arr, hmap, 16, 2, 16, 9, n_grid, pal["stone_light"], pal["stone_mid"], mix(pal["stone_light"], (220, 224, 230), 0.35))
        fill_rect(0, 11, 32, 2, (12, 13, 18), 240, 0.08)
        _draw_ashlar_tile_block(arr, hmap, 1, 13, 12, 18, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 14, 13, 17, 18, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        for x in range(32):
            m_depth = int(2 + n_grid[2, x] * 7.5)
            for y in range(m_depth):
                if y < 2 or n_grid[y, x] > 0.36:
                    c = mix(pal["moss_dark"], pal["moss_hi"], max(0.0, min(1.0, n_grid[y, x] * 1.2 - y * 0.08)))
                    arr[y, x] = (c[0], c[1], c[2], 245 if y < m_depth - 1 else 185)
                    hmap[y, x] = 0.88 - y * 0.04
        if gid == 18:
            arr[:2, :2] = 0
            arr[:, :2, :3] = np.clip(arr[:, :2, :3].astype(np.int16) + 22, 0, 255).astype(np.uint8)
        elif gid == 19:
            arr[:2, 30:] = 0
            arr[:, 30:, :3] = (arr[:, 30:, :3].astype(np.float32) * 0.72).astype(np.uint8)
    elif gid == 3:
        fill_rect(0, 0, 32, 32, (14, 16, 22), 255, 0.18)
        for row in range(4):
            y = row * 8
            off = (row % 2) * 8
            for col in range(-1, 3):
                bx = col * 16 + off
                x0, x1 = max(0, bx + 1), min(32, bx + 15)
                if x1 > x0:
                    _draw_ashlar_tile_block(arr, hmap, x0, y + 1, x1 - x0, 6, n_grid, pal["brick_mid"], pal["brick_dark"], pal["stone_shadow"])
    elif gid == 4:
        yy, xx = np.mgrid[0:32, 0:32]
        nx = (xx - 15.5) / 15.5
        arch_y = 3.0 + (np.abs(nx) ** 1.45) * 24.0
        solid = (yy < arch_y) | (np.abs(nx) > 0.84)
        rim = solid & ((yy >= arch_y - 3.6) | (np.abs(nx) <= 0.92))
        base = np.array(pal["stone_shadow"], dtype=np.float32) * (1 - n_grid[..., None]) + np.array(pal["stone_mid"], dtype=np.float32) * n_grid[..., None]
        base[rim] = base[rim] * 0.55 + np.array(pal["stone_light"], dtype=np.float32) * 0.45
        arr[solid, :3] = np.clip(base[solid], 0, 255).astype(np.uint8)
        arr[solid, 3] = 255
        hmap[solid] = 0.65 + n_grid[solid] * 0.18
        hmap[rim] = 0.90
    elif gid == 5:
        for y in range(9):
            for x in range(32):
                if 2 < y < 7 and x % 4 >= 2:
                    arr[y, x] = (12, 14, 20, 140)
                    hmap[y, x] = 0.12
                else:
                    c = mix(pal["iron_dark"], pal["iron_mid"], n_grid[y, x] * 0.75 + (0.35 if y <= 2 else 0.0))
                    if y == 0:
                        c = mix(c, pal["iron_hi"], 0.6)
                    arr[y, x] = (c[0], c[1], c[2], 255)
                    hmap[y, x] = 0.92 if y <= 2 else 0.70
        for rx in (3, 11, 19, 27):
            arr[1, rx] = (*pal["brass_mid"], 255)
            hmap[1, rx] = 0.98
        img = Image.fromarray(arr, mode="RGBA")
        d = ImageDraw.Draw(img, "RGBA")
        d.line([(2, 9), (9, 17)], fill=(*pal["iron_dark"], 240), width=2)
        d.line([(29, 9), (22, 17)], fill=(*pal["iron_dark"], 240), width=2)
        d.line([(15, 9), (15, 14)], fill=(*pal["iron_mid"], 220), width=2)
        arr = np.asarray(img, dtype=np.uint8).copy()
    elif gid in (6, 21):
        if gid == 6:
            _draw_ashlar_tile_block(arr, hmap, 0, 0, 4, 32, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
            _draw_ashlar_tile_block(arr, hmap, 28, 0, 4, 32, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        else:
            _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        for y in range(32):
            for x in range(4, 28):
                if gid == 21 and y < 5 + (abs((x - 15.5) / 11.5) ** 1.45) * 20:
                    continue
                d1, d2 = abs(((x + y) % 8) - 4), abs(((x - y + 64) % 8) - 4)
                if d1 == 0 or d2 == 0 or x in (15, 16) or (gid == 6 and y == 15):
                    arr[y, x] = (16, 15, 20, 255)
                    hmap[y, x] = 0.84
                else:
                    radial = math.hypot((x - 15.5) / 12.0, (y - 15.5) / 16.0)
                    glare = max(0.0, 1.0 - math.hypot((x - 13.0) / 8.0, (y - 11.0) / 10.0))
                    c = mix(pal["glass_edge"], pal["glass_core"], max(0.0, min(1.0, (0.50 if (x < 8 or x > 23) else 1.05) - radial * 0.50 + n_grid[y, x] * 0.18)))
                    c = mix(c, (255, 246, 210), glare * 0.42)
                    arr[y, x] = (*c, 255)
                    hmap[y, x] = 0.34 + n_grid[y, x] * 0.1 + glare * 0.14
    elif gid in (7, 22, 23):
        for y in range(32):
            for x in range(4, 28):
                u = (x - 15.5) / 12.0
                cyl = math.sqrt(max(0.0, 1.0 - u * u))
                flute = math.sin(u * math.pi * 4.0) * 0.08
                f = max(0.2, min(1.1, 0.38 + cyl * 0.58 + flute + (n_grid[y, x] - 0.5) * 0.18))
                c = shade(pal["stone_mid"], f * 1.25)
                if y == 16 and gid == 7:
                    c = mix(c, (12, 14, 18), 0.72)
                arr[y, x] = (*c, 255)
                hmap[y, x] = max(0.1, min(0.98, 0.25 + cyl * 0.68 + flute * 0.5))
        if gid == 22:
            _draw_ashlar_tile_block(arr, hmap, 2, 18, 28, 6, n_grid, pal["stone_light"], pal["stone_mid"], (150, 154, 162))
            _draw_ashlar_tile_block(arr, hmap, 0, 24, 32, 8, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        elif gid == 23:
            _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 7, n_grid, pal["stone_light"], pal["stone_mid"], (150, 154, 162))
            _draw_ashlar_tile_block(arr, hmap, 2, 7, 28, 7, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
            fill_rect(3, 12, 26, 2, pal["brass_mid"], 240, 0.92)
    elif gid in (8, 24):
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        fill_rect(0, 3, 32, 9, (12, 14, 20), 255, 0.14)
        for x in range(32):
            rc = mix(pal["brass_dark"], pal["brass_hi"], 0.45 + n_grid[4, x] * 0.45)
            arr[4, x] = (*rc, 255); arr[5, x] = (*pal["brass_dark"], 255)
            arr[9, x] = (*rc, 255); arr[10, x] = (*pal["brass_dark"], 255)
            hmap[4, x] = hmap[9, x] = 0.88
            if gid == 24:
                glow = mix(pal["cyan"], (250, 232, 164), 0.5 + 0.5 * math.sin(x * 0.55))
                arr[6:9, x] = (*glow, 255); hmap[6:9, x] = 0.95
            else:
                arr[7, x] = (*mix(pal["brass_dark"], pal["brass_hi"], 0.35), 255)
        for cx in (4, 15, 26):
            fill_rect(cx, 2, 3, 11, pal["iron_mid"], 255, 0.94)
            arr[7, cx + 1] = (*pal["brass_hi"], 255)
    elif gid in (9, 25):
        for y in range(18, 32):
            dt = (y - 18) / 14.0
            for x in range(32):
                wave = 0.5 + 0.5 * math.sin(x * 0.55 + y * 0.3)
                c = mix(pal["water_hi"], pal["water_dark"], dt * 0.85) if y > 19 else mix(pal["water_dark"], pal["water_hi"], 0.65 + wave * 0.35)
                arr[y, x] = (*c, 180 if y == 18 else 228)
                hmap[y, x] = 0.48 + wave * 0.1
        if gid == 25:
            img = Image.fromarray(arr, mode="RGBA")
            d = ImageDraw.Draw(img, "RGBA")
            d.line([(1, 21), (9, 18), (16, 23), (24, 19), (30, 22)], fill=(*pal["cyan"], 240), width=2)
            d.line([(2, 26), (12, 24), (21, 27), (30, 25)], fill=(195, 246, 255, 210), width=1)
            arr = np.asarray(img, dtype=np.uint8).copy()
    elif gid == 10:
        for rail_x in (5, 24):
            fill_rect(rail_x, 0, 1, 32, pal["iron_dark"], 255, 0.65)
            fill_rect(rail_x + 1, 0, 1, 32, pal["iron_hi"], 255, 0.90)
            fill_rect(rail_x + 2, 0, 1, 32, pal["iron_dark"], 255, 0.55)
        for ry in (3, 11, 19, 27):
            fill_rect(6, ry, 20, 1, pal["iron_hi"], 255, 0.94)
            fill_rect(6, ry + 1, 20, 1, pal["iron_dark"], 255, 0.65)
    elif gid == 11:
        fill_rect(0, 0, 32, 32, mortar, 255, 0.14)
        _draw_ashlar_tile_block(arr, hmap, 1, 1, 14, 30, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 16, 1, 15, 19, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 16, 21, 15, 10, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        fill_rect(7, 4, 1, 24, (14, 15, 20), 180, 0.25)
    elif gid == 12:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 7, n_grid, pal["stone_light"], pal["stone_mid"], (155, 150, 140))
        _draw_ashlar_tile_block(arr, hmap, 2, 7, 28, 20, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 0, 27, 32, 5, n_grid, pal["stone_shadow"], (14, 16, 20), pal["stone_mid"])
        fill_rect(0, 6, 32, 2, pal["brass_mid"], 255, 0.92)
        fill_rect(11, 7, 10, 18, (118, 24, 34), 255, 0.78)
        fill_rect(15, 10, 2, 10, pal["brass_hi"], 255, 0.94)
        fill_rect(13, 13, 6, 2, pal["brass_hi"], 255, 0.94)
    elif gid == 13:
        for y in (2, 15, 26):
            fill_rect(0, y, 32, 4, pal["iron_dark"], 255, 0.72)
            fill_rect(0, y, 32, 1, pal["iron_hi"], 220, 0.94)
        for x in (3, 11, 19, 27):
            fill_rect(x, 0, 3, 32, pal["iron_mid"], 255, 0.85)
            fill_rect(x, 0, 1, 32, pal["iron_hi"], 230, 0.94)
            arr[3, x + 1] = (*pal["brass_mid"], 255)
            arr[16, x + 1] = (*pal["brass_mid"], 255)
    elif gid == 14:
        for y in range(32):
            for x in range(32):
                d = math.hypot((x - 15.5) / 16.0, (y - 15.5) / 16.0)
                c = mix(pal["rad_dark"], pal["rad_glow"], max(0.0, min(1.0, 0.88 - d * 0.62 + (n_grid[y, x] - 0.5) * 0.3)))
                arr[y, x] = (*c, 255)
                hmap[y, x] = 0.22
        fill_rect(0, 0, 32, 4, pal["iron_dark"], 255, 0.90); fill_rect(0, 28, 32, 4, pal["iron_dark"], 255, 0.90)
        fill_rect(0, 0, 4, 32, pal["iron_dark"], 255, 0.90); fill_rect(28, 0, 4, 32, pal["iron_dark"], 255, 0.90)
        for sx in (8, 14, 20, 25):
            fill_rect(sx, 3, 2, 26, pal["iron_mid"], 255, 0.84)
        fill_rect(3, 15, 26, 2, pal["iron_mid"], 255, 0.88)
    elif gid == 15:
        fill_rect(0, 0, 32, 5, pal["iron_mid"], 255, 0.92); fill_rect(0, 0, 32, 1, pal["brass_hi"], 220, 0.98)
        fill_rect(0, 0, 3, 32, pal["iron_dark"], 255, 0.86); fill_rect(29, 0, 3, 32, pal["iron_dark"], 255, 0.86)
        fill_rect(0, 28, 32, 4, pal["iron_dark"], 255, 0.84)
        img = Image.fromarray(arr, mode="RGBA")
        d = ImageDraw.Draw(img, "RGBA")
        d.line([(2, 6), (15, 28)], fill=(*pal["iron_mid"], 240), width=2)
        d.line([(15, 6), (2, 28)], fill=(*pal["iron_dark"], 240), width=2)
        d.line([(16, 6), (29, 28)], fill=(*pal["iron_mid"], 240), width=2)
        d.line([(29, 6), (16, 28)], fill=(*pal["iron_dark"], 240), width=2)
        arr = np.asarray(img, dtype=np.uint8).copy()
    elif gid == 16:
        fill_rect(13, 14, 6, 15, pal["iron_dark"], 255, 0.72); fill_rect(14, 15, 4, 13, pal["iron_mid"], 255, 0.84)
        fill_rect(9, 11, 14, 5, pal["iron_dark"], 255, 0.88); fill_rect(10, 11, 12, 2, pal["brass_mid"], 255, 0.94)
        img = Image.fromarray(arr, mode="RGBA")
        draw_glow_disc(img, 16, 8, 9, (255, 246, 200), (186, 88, 22), alpha=235)
        d = ImageDraw.Draw(img, "RGBA")
        d.ellipse([12, 6, 20, 13], fill=(246, 176, 62, 245))
        d.ellipse([14, 7, 18, 11], fill=(255, 246, 206, 255))
        arr = np.asarray(img, dtype=np.uint8).copy()
        hmap[6:14, 12:21] = 0.92
    elif gid == 20:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, pal["brick_mid"], pal["brick_dark"], pal["stone_shadow"])
        fill_rect(5, 4, 22, 24, (14, 16, 22), 180, 0.22)
        _draw_ashlar_tile_block(arr, hmap, 7, 6, 18, 20, n_grid, pal["brick_dark"], (16, 18, 24), pal["brick_mid"])
    elif gid == 26:
        for link in range(4):
            cy = link * 8 + 4
            if link % 2 == 0:
                fill_rect(13, cy - 3, 6, 7, pal["iron_dark"], 255, 0.78)
                arr[cy - 1 : cy + 2, 15:17] = 0
                arr[cy - 2, 13] = (*pal["iron_hi"], 255)
            else:
                fill_rect(15, cy - 3, 2, 7, pal["iron_mid"], 255, 0.90)
    elif gid == 27:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, mix(pal["stone_mid"], pal["water_hi"], 0.25), pal["water_dark"], pal["water_hi"])
        for x in range(32):
            if n_grid[1, x] > 0.35:
                arr[1, x] = (*pal["water_hi"], 255)
                arr[2, x] = (*mix(pal["stone_mid"], pal["water_hi"], 0.5), 255)
    elif gid == 28:
        _draw_ashlar_tile_block(arr, hmap, 0, 16, 32, 16, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        _draw_ashlar_tile_block(arr, hmap, 1, 4, 9, 13, n_grid, pal["stone_light"], pal["stone_mid"], (160, 166, 174))
        _draw_ashlar_tile_block(arr, hmap, 22, 4, 9, 13, n_grid, pal["stone_light"], pal["stone_mid"], (160, 166, 174))
        fill_rect(3, 1, 5, 3, pal["stone_light"], 255, 0.88); fill_rect(24, 1, 5, 3, pal["stone_light"], 255, 0.88)
    elif gid == 29:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 24, n_grid, pal["stone_shadow"], (14, 16, 22), pal["stone_mid"])
        _draw_ashlar_tile_block(arr, hmap, 0, 24, 32, 8, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        img = Image.fromarray(arr, mode="RGBA")
        d = ImageDraw.Draw(img, "RGBA")
        d.line([(0, 24), (16, 31), (31, 24)], fill=(*pal["stone_light"], 220), width=2)
        arr = np.asarray(img, dtype=np.uint8).copy()
    elif gid == 30:
        for x in (4, 12, 20, 28):
            fill_rect(x, 0, 2, 32, pal["iron_dark"], 235, 0.72)
            fill_rect(x, 0, 1, 32, pal["iron_hi"], 210, 0.88)
        fill_rect(0, 15, 32, 2, pal["iron_dark"], 245, 0.80)
    elif gid == 31:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, pal["brick_mid"], pal["brick_dark"], pal["stone_shadow"])
        fill_rect(4, 4, 24, 24, (14, 15, 20), 255, 0.16)
        fill_rect(4, 4, 24, 2, pal["brass_dark"], 255, 0.86); fill_rect(4, 26, 24, 2, pal["brass_dark"], 255, 0.86)
        for ly in range(8, 24, 3):
            fill_rect(6, ly, 20, 2, pal["brass_mid"], 255, 0.76)
            fill_rect(6, ly, 20, 1, pal["brass_hi"], 200, 0.88)
    elif gid == 32:
        _draw_ashlar_tile_block(arr, hmap, 0, 0, 32, 32, n_grid, pal["stone_mid"], pal["stone_shadow"], pal["stone_light"])
        img = Image.fromarray(arr, mode="RGBA")
        d = ImageDraw.Draw(img, "RGBA")
        d.ellipse([4, 4, 27, 27], outline=(*pal["brass_hi"], 220), width=1)
        d.ellipse([10, 10, 21, 21], outline=(*pal["brass_mid"], 210), width=1)
        d.line([(15, 3), (15, 28)], fill=(*pal["brass_mid"], 200), width=1)
        d.line([(3, 15), (28, 15)], fill=(*pal["brass_mid"], 200), width=1)
        d.ellipse([14, 14, 17, 17], fill=(*pal["brass_hi"], 245))
        arr = np.asarray(img, dtype=np.uint8).copy()
        hmap[14:18, 14:18] = 0.94

    return arr, hmap


def generate_all_tilesets() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    cols, rows, tsize = 8, 4, 32
    for name, pal in BIOME_PALETTES.items():
        diff_arr = np.zeros((rows * tsize, cols * tsize, 4), dtype=np.uint8)
        norm_arr = np.zeros((rows * tsize, cols * tsize, 4), dtype=np.uint8)
        for i in range(cols * rows):
            gid = i + 1
            col, row = i % cols, i // cols
            ox, oy = col * tsize, row * tsize
            tile_rgba, tile_h = make_biome_tile(gid, pal)
            tile_n = np.asarray(sobel_normal_from_height(tile_h, tile_rgba[..., 3], strength=2.6), dtype=np.uint8)
            diff_arr[oy : oy + tsize, ox : ox + tsize] = tile_rgba
            norm_arr[oy : oy + tsize, ox : ox + tsize] = tile_n

        diff_path = TILESET_DIR / f"{name}.png"
        norm_path = TILESET_DIR / f"{name}_n.png"
        save_png(Image.fromarray(diff_arr, mode="RGBA"), diff_path)
        save_png(Image.fromarray(norm_arr, mode="RGBA"), norm_path)
        out.append((diff_path, 256, 128))
        out.append((norm_path, 256, 128))
    return out


# ---------------------------------------------------------------------------
# 2. Painterly Articulated Character, Weapon, Enemy, Boss & NPC Renderer (2x SS)
# ---------------------------------------------------------------------------
CLASS_SPECS = {
    "wayfarer_knight": {
        "armor": C["steel_mid"], "armor_hi": C["steel_hi"], "armor_lo": C["steel_dark"],
        "cloak": (62, 54, 48), "cloak_hi": (98, 86, 76), "trim": C["brass_mid"],
        "helm": "sallet_hood", "weapon": "wayfarer_longsword", "shield": True, "eye": C["amber_hi"],
    },
    "choir_cleric": {
        "armor": C["ivory"], "armor_hi": C["ivory_hi"], "armor_lo": (146, 134, 114),
        "cloak": C["crimson_deep"], "cloak_hi": C["crimson_mid"], "trim": C["brass_hi"],
        "helm": "mitre", "weapon": "cathedral_mace", "shield": False, "eye": C["gold_glow"],
    },
    "star_reader": {
        "armor": C["indigo_mid"], "armor_hi": C["indigo_hi"], "armor_lo": C["indigo_dark"],
        "cloak": (28, 36, 56), "cloak_hi": (56, 74, 108), "trim": C["brass_hi"],
        "helm": "scholar_hood", "weapon": "astral_rapier", "shield": False, "eye": C["cyan_hi"],
    },
    "inquisitor": {
        "armor": (54, 44, 48), "armor_hi": (108, 84, 80), "armor_lo": (28, 22, 26),
        "cloak": C["crimson_mid"], "cloak_hi": C["crimson_hi"], "trim": C["brass_hi"],
        "helm": "capotain", "weapon": "cathedral_halberd", "shield": False, "eye": C["amber_hi"],
    },
    "leaden_penitent": {
        "armor": (68, 76, 86), "armor_hi": (134, 146, 160), "armor_lo": (34, 38, 46),
        "cloak": (52, 48, 44), "cloak_hi": (86, 78, 70), "trim": C["iron_hi"],
        "helm": "greathelm", "weapon": "leaden_greatsword", "shield": False, "eye": C["amber_hi"],
    },
    "excommunicated_blade": {
        "armor": (46, 40, 62), "armor_hi": (102, 86, 134), "armor_lo": (22, 20, 32),
        "cloak": C["violet_dark"], "cloak_hi": C["violet_hi"], "trim": C["steel_hi"],
        "helm": "cowl", "weapon": "curved_twin_daggers", "shield": False, "eye": C["cyan_mid"],
    },
}


def draw_weapon_in_hand(
    draw: ImageDraw.ImageDraw, canvas: Image.Image, weapon_id: str,
    hx: float, hy: float, angle_deg: float, scale: float = 1.0, glow: tuple[int, int, int] | None = None,
) -> None:
    rad = math.radians(angle_deg)
    ux, uy = math.cos(rad), math.sin(rad)
    px, py = -uy, ux

    def pt(fwd: float, side: float) -> tuple[float, float]:
        return (hx + ux * fwd * scale + px * side * scale, hy + uy * fwd * scale + py * side * scale)

    if weapon_id in ("wayfarer_longsword", "seraphic_relic_blade"):
        blade_col = C["gold_glow"] if weapon_id == "seraphic_relic_blade" else C["steel_hi"]
        draw.line([pt(-14, 0), pt(0, 0)], fill=rgba(C["leather_mid"]), width=max(2, int(4 * scale)))
        pm = pt(-14, 0)
        draw.ellipse([pm[0] - 3.5 * scale, pm[1] - 3.5 * scale, pm[0] + 3.5 * scale, pm[1] + 3.5 * scale], fill=rgba(C["brass_hi"]))
        draw.line([pt(0, -10), pt(0, 10)], fill=rgba(C["brass_hi"]), width=max(2, int(4 * scale)))
        draw_smooth_poly(canvas, [pt(1, -3.5), pt(48, -2.0), pt(58, 0), pt(48, 2.0), pt(1, 3.5)], blade_col, C["ivory_hi"], C["steel_dark"], outline=C["obsidian"], width=1)
        draw.line([pt(2, 0), pt(50, 0)], fill=rgba(C["steel_dark"], 180), width=max(1, int(1.5 * scale)))
    elif weapon_id == "leaden_greatsword":
        draw.line([pt(-18, 0), pt(0, 0)], fill=rgba(C["leather_dark"]), width=max(3, int(5 * scale)))
        draw.line([pt(0, -13), pt(0, 13)], fill=rgba(C["iron_hi"]), width=max(3, int(5 * scale)))
        draw_smooth_poly(canvas, [pt(2, -6.5), pt(60, -5.0), pt(74, 0), pt(60, 5.0), pt(2, 6.5)], C["steel_mid"], C["steel_hi"], C["iron_dark"], outline=C["obsidian"], width=2)
        draw.line([pt(5, 0), pt(62, 0)], fill=rgba(C["iron_dark"], 200), width=max(2, int(2.5 * scale)))
    elif weapon_id == "cathedral_mace":
        draw.line([pt(-10, 0), pt(34, 0)], fill=rgba(C["leather_mid"]), width=max(2, int(4 * scale)))
        draw.line([pt(20, 0), pt(38, 0)], fill=rgba(C["brass_mid"]), width=max(3, int(5 * scale)))
        draw_smooth_poly(canvas, [pt(34, -8), pt(44, -10), pt(52, 0), pt(44, 10), pt(34, 8)], C["brass_hi"], C["gold_glow"], C["brass_dark"], outline=C["obsidian"], width=2)
        draw.line([pt(42, -10), pt(42, 10)], fill=rgba(C["gold_glow"]), width=2)
    elif weapon_id in ("astral_rapier", "eclipse_estoc", "seraphic_estoc"):
        col = C["gold_glow"] if weapon_id == "seraphic_estoc" else (C["cyan_hi"] if weapon_id == "astral_rapier" else C["violet_hi"])
        gp = pt(1, 0)
        draw.ellipse([gp[0] - 6 * scale, gp[1] - 6 * scale, gp[0] + 6 * scale, gp[1] + 6 * scale], outline=rgba(C["brass_hi"]), width=max(2, int(3 * scale)))
        draw_smooth_poly(canvas, [pt(2, -2.2), pt(56, -0.9), pt(66, 0), pt(56, 0.9), pt(2, 2.2)], col, (240, 252, 255), C["brass_dark" if weapon_id == "seraphic_estoc" else "steel_dark"])
    elif weapon_id == "cathedral_halberd":
        draw.line([pt(-24, 0), pt(66, 0)], fill=rgba(C["leather_mid"]), width=max(2, int(4 * scale)))
        draw.line([pt(40, 0), pt(64, 0)], fill=rgba(C["brass_mid"]), width=max(2, int(4 * scale)))
        draw_smooth_poly(canvas, [pt(60, -3), pt(78, 0), pt(60, 3)], C["steel_hi"], C["ivory_hi"], C["steel_dark"])
        draw_smooth_poly(canvas, [pt(44, -2), pt(58, -14), pt(62, -6), pt(52, 2)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["brass_hi"], width=2)
    elif weapon_id == "meridian_greataxe":
        draw.line([pt(-24, 0), pt(64, 0)], fill=rgba(C["iron_dark"]), width=max(3, int(5 * scale)))
        draw.line([pt(36, 0), pt(60, 0)], fill=rgba(C["brass_hi"]), width=max(3, int(5 * scale)))
        draw_smooth_poly(canvas, [pt(58, -3), pt(78, 0), pt(58, 3)], C["steel_hi"], C["ivory_hi"], C["steel_dark"])
        draw_smooth_poly(canvas, [pt(36, -4), pt(52, -22), (pt(64, -14)[0], pt(64, -14)[1]), pt(56, 0), pt(64, 14), pt(52, 22), pt(36, 4)], C["steel_mid"], C["brass_hi"], C["iron_dark"], outline=C["obsidian"], width=2)
    elif weapon_id == "cloister_twinblade":
        draw.line([pt(-14, 0), pt(18, 0)], fill=rgba(C["leather_mid"]), width=max(2, int(4 * scale)))
        draw.ellipse([pt(2, 0)[0] - 4 * scale, pt(2, 0)[1] - 4 * scale, pt(2, 0)[0] + 4 * scale, pt(2, 0)[1] + 4 * scale], fill=rgba(C["cyan_hi"]), outline=rgba(C["brass_hi"]), width=2)
        draw_smooth_poly(canvas, [pt(18, -3.5), pt(56, -2.0), pt(68, 0), pt(56, 2.0), pt(18, 3.5)], C["moss_hi"], C["cyan_hi"], C["moss_dark"], outline=C["obsidian"], width=1)
        draw_smooth_poly(canvas, [pt(-14, -3.5), pt(-48, -2.0), pt(-60, 0), pt(-48, 2.0), pt(-14, 3.5)], C["moss_hi"], C["cyan_hi"], C["moss_dark"], outline=C["obsidian"], width=1)
    elif weapon_id == "cistern_flail":
        draw.line([pt(-12, 0), pt(24, 0)], fill=rgba(C["iron_dark"]), width=max(2, int(4 * scale)))
        draw.line([pt(24, 0), pt(40, -10)], fill=rgba(C["iron_hi"]), width=max(2, int(3 * scale)))
        bp = pt(48, -12)
        r = 10 * scale
        draw.ellipse([bp[0] - r, bp[1] - r, bp[0] + r, bp[1] + r], fill=rgba(C["steel_mid"]), outline=rgba(C["rad_glow"]), width=2)
    elif weapon_id == "curved_twin_daggers":
        draw.line([pt(-8, 0), pt(2, 0)], fill=rgba(C["leather_dark"]), width=max(2, int(3.5 * scale)))
        draw.line([pt(2, -6), pt(2, 6)], fill=rgba(C["steel_hi"]), width=max(2, int(3 * scale)))
        draw_smooth_poly(canvas, [pt(2, -2.5), pt(22, -4.5), pt(36, 1.5), pt(20, 2.0), pt(2, 2.5)], C["steel_hi"], C["cyan_hi"], C["steel_dark"])
    elif weapon_id == "sanctum_greathammer":
        draw.line([pt(-16, 0), pt(48, 0)], fill=rgba(C["leather_mid"]), width=max(3, int(5 * scale)))
        draw_smooth_poly(canvas, [pt(36, -15), pt(54, -15), pt(54, 15), pt(36, 15)], C["brass_mid"], C["brass_hi"], C["brass_dark"], outline=C["obsidian"], width=2)
    if glow is not None:
        tip = pt(44, 0)
        draw_glow_disc(canvas, tip[0], tip[1], 16 * scale, glow, C["obsidian"], alpha=110)


def draw_player_frame(class_id: str, frame_idx: int) -> Image.Image:
    S = 192
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")
    spec = CLASS_SPECS[class_id]

    bx, by = 96.0, 176.0
    bob, lean, stride, cloak_billow, arm_ang = 0.0, 0.0, 0.0, 1.0, -22.0
    slash_arc = None
    aura_col = None
    alpha_scale, kneel, collapse, is_plunge = 1.0, 0.0, 0.0, False

    if 0 <= frame_idx <= 3:
        bob = math.sin(frame_idx * math.pi / 2) * 2.4
        cloak_billow = 0.9 + 0.15 * math.sin(frame_idx * math.pi / 2)
        arm_ang = -18 + math.sin(frame_idx * math.pi / 2) * 4
    elif 4 <= frame_idx <= 9:
        t = (frame_idx - 4) / 6.0 * math.pi * 2
        bob = abs(math.sin(t)) * -5.0
        stride = math.sin(t) * 18.0
        lean = 10.0
        cloak_billow = 1.65 + 0.25 * math.cos(t)
        arm_ang = 12.0 + math.sin(t) * 14.0
    elif 10 <= frame_idx <= 11:
        bob = -10.0 - (frame_idx - 10) * 4.0; lean = 5.0; cloak_billow = 1.4; arm_ang = -45.0
    elif 12 <= frame_idx <= 13:
        bob = -4.0; lean = -4.0; cloak_billow = 1.8; arm_ang = -65.0
    elif 14 <= frame_idx <= 15:
        bob = (frame_idx - 14) * -4.0; stride = 8.0 if frame_idx == 14 else -8.0
        arm_ang = -80.0 if frame_idx == 14 else -100.0; cloak_billow = 0.6
    elif 16 <= frame_idx <= 19:
        step = frame_idx - 16
        lean = [-8, 12, 16, 10][step]; arm_ang = [-135, -35, 32, 48][step]; cloak_billow = [1.1, 1.6, 1.7, 1.2][step]
        if step in (1, 2): slash_arc = (-105, 42, 62, 52, C["ivory_hi"], spec["trim"])
    elif 20 <= frame_idx <= 23:
        step = frame_idx - 20
        lean = [10, 14, 16, 8][step]; arm_ang = [70, -10, -75, -95][step]; cloak_billow = 1.45
        if step in (1, 2): slash_arc = (65, -85, 64, 54, C["ivory_hi"], spec["trim"])
    elif 24 <= frame_idx <= 27:
        step = frame_idx - 24
        lean = [-10, 18, 22, 12][step]; stride = [0, 14, 18, 10][step]; arm_ang = [-150, -25, 22, 38][step]; cloak_billow = 1.85
        if step in (1, 2): slash_arc = (-120, 52, 72, 58, C["cyan_hi"], C["gold_glow"])
    elif 28 <= frame_idx <= 30:
        step = frame_idx - 28
        lean = -10.0 - step * 3.0; kneel = 5.0 + step * 2.0; arm_ang = -140.0 - step * 8.0
        aura_col = C["amber_hi"] if step < 2 else C["gold_glow"]
    elif frame_idx == 31:
        lean = 4.0; kneel = 6.0; arm_ang = -72.0
    elif 32 <= frame_idx <= 35:
        step = frame_idx - 32
        lean = [18, 24, 18, 10][step]; stride = [16, 20, 14, 8][step]; arm_ang = [-95, 10, 34, 42][step]; cloak_billow = 2.0
        if step in (1, 2): slash_arc = (-115, 58, 76, 60, C["gold_glow"], C["amber_hi"])
    elif 36 <= frame_idx <= 38:
        is_plunge = True; lean = 10.0; arm_ang = 88.0; cloak_billow = 2.1; aura_col = C["cyan_mid"]
    elif frame_idx == 39:
        lean = -6.0; arm_ang = -112.0; slash_arc = (-145, -35, 54, 48, C["cyan_hi"], C["gold_glow"]); aura_col = C["cyan_hi"]
    elif 40 <= frame_idx <= 43:
        step = frame_idx - 40
        lean = 26.0; kneel = 22.0; cloak_billow = 2.3; arm_ang = 155.0; alpha_scale = 0.78 if step in (1, 2) else 0.92
    elif 44 <= frame_idx <= 47:
        step = frame_idx - 44
        lean = [14, 24, 24, 10][step]; stride = [12, 22, 20, 8][step]; arm_ang = [-15, 0, 2, 12][step]
        if step in (1, 2): slash_arc = (-35, 35, 74, 34, C["crimson_hi"], C["gold_glow"]); aura_col = C["crimson_hi"]
    elif 48 <= frame_idx <= 50:
        lean = -4.0; arm_ang = -105.0; aura_col = C["cyan_hi"] if class_id == "star_reader" else C["gold_glow"]
    elif 51 <= frame_idx <= 52:
        lean = -18.0; bob = 4.0; arm_ang = 40.0; aura_col = C["crimson_hi"]
    elif 53 <= frame_idx <= 55:
        lean = -2.0; arm_ang = -85.0; aura_col = C["amber_hi"]
    elif 56 <= frame_idx <= 59:
        step = frame_idx - 56
        kneel = [12, 26, 38, 44][step]
        collapse = [0.2, 0.45, 0.78, 0.95][step]
        lean = [10, 20, 30, 36][step]
        arm_ang = [30, 55, 80, 95][step]
        alpha_scale = [1.0, 0.95, 0.85, 0.75][step]
    elif 60 <= frame_idx <= 63:
        step = frame_idx - 60
        lean = [4, 20, 18, 8][step]; stride = [0, 16, 14, 6][step]; arm_ang = [-80, 10, 32, 20][step]
        if step in (1, 2): slash_arc = (-95, 50, 70, 56, C["gold_glow"], C["cyan_hi"])

    if aura_col is not None:
        draw_glow_disc(canvas, bx + lean * 0.4, by - 58 + bob + kneel * 0.5, 52, aura_col, C["obsidian"], alpha=140)

    pelvis_x = bx - collapse * 18.0 + lean * 0.35
    pelvis_y = by - 52 + bob + kneel * 0.72
    torso_x = pelvis_x + lean * 0.60
    torso_y = pelvis_y - (38 * (1.0 - collapse * 0.48))
    head_x = torso_x + lean * 0.25
    head_y = torso_y - 22

    # 1) Flowing tattered gothic cloak
    c_tail_x = max(16.0, torso_x - 28 * cloak_billow - lean * 0.5)
    c_tail_y = by - 12 + bob - collapse * 8
    cloak_pts = [
        (torso_x - 8, torso_y - 8),
        (c_tail_x - 10, c_tail_y - 18),
        (c_tail_x, c_tail_y),
        (c_tail_x + 14, c_tail_y - 6),
        (c_tail_x + 22, c_tail_y + 2),
        (pelvis_x - 2, pelvis_y + 16),
    ]
    draw_smooth_poly(canvas, cloak_pts, spec["cloak"], spec["cloak_hi"], C["obsidian"], outline=C["obsidian"], width=2)

    # 2) Legs & sabatons
    for sign in (-1, 1):
        foot_x = max(24.0, min(168.0, bx - collapse * 18.0 + sign * (11 + stride) - collapse * 12 * sign))
        foot_y = by - (14 if is_plunge else 0)
        knee_x = (pelvis_x + foot_x) * 0.5 + 6 * sign
        knee_y = (pelvis_y + foot_y) * 0.5 - 2
        leg_col = spec["armor_lo"] if sign < 0 else spec["armor"]
        draw.line([(pelvis_x + sign * 4, pelvis_y), (knee_x, knee_y), (foot_x, foot_y - 4)], fill=rgba(leg_col), width=11)
        draw.line([(pelvis_x + sign * 4, pelvis_y), (knee_x, knee_y)], fill=rgba(spec["armor_hi"], 120), width=4)
        draw.polygon([(foot_x - 6, foot_y - 6), (foot_x + 9, foot_y - 4), (foot_x + 10, foot_y), (foot_x - 6, foot_y)], fill=rgba(C["leather_dark"]), outline=rgba(C["obsidian"]))

    # 3) Torso & tattered tabard
    bulk = 1.24 if class_id == "leaden_penitent" else 1.0
    torso_pts = [
        (torso_x - 15 * bulk, torso_y - 6), (torso_x + 16 * bulk, torso_y - 6),
        (pelvis_x + 11 * bulk, pelvis_y + 4), (pelvis_x - 11 * bulk, pelvis_y + 4),
    ]
    draw_smooth_poly(canvas, torso_pts, spec["armor"], spec["armor_hi"], spec["armor_lo"], outline=C["obsidian"], width=2)
    draw.line([(pelvis_x - 12 * bulk, pelvis_y), (pelvis_x + 12 * bulk, pelvis_y)], fill=rgba(C["leather_mid"]), width=5)
    draw_smooth_poly(canvas, [
        (pelvis_x - 8, pelvis_y + 2), (pelvis_x + 8, pelvis_y + 2),
        (pelvis_x + 10, pelvis_y + 24), (pelvis_x + 2, pelvis_y + 20), (pelvis_x - 9, pelvis_y + 25),
    ], spec["cloak"], spec["cloak_hi"], C["obsidian"], outline=C["obsidian"], width=1)
    if class_id == "leaden_penitent":
        draw.line([(torso_x - 14, torso_y - 2), (pelvis_x + 12, pelvis_y - 2)], fill=rgba(C["iron_hi"]), width=4)
        draw.line([(torso_x + 14, torso_y - 2), (pelvis_x - 12, pelvis_y - 2)], fill=rgba(C["iron_hi"]), width=4)
    elif class_id in ("choir_cleric", "inquisitor"):
        draw.line([(torso_x, torso_y - 3), (torso_x, pelvis_y - 3)], fill=rgba(spec["trim"]), width=3)
        draw.line([(torso_x - 7, torso_y + 6), (torso_x + 7, torso_y + 6)], fill=rgba(spec["trim"]), width=3)

    # 4) Pauldron
    draw.ellipse([torso_x - 14 * bulk, torso_y - 12, torso_x + 14 * bulk, torso_y + 6], fill=rgba(spec["armor"]), outline=rgba(C["obsidian"]), width=2)
    draw.arc([torso_x - 12 * bulk, torso_y - 11, torso_x + 10 * bulk, torso_y + 2], 190, 340, fill=rgba(spec["armor_hi"]), width=3)

    # 5) Head & Distinct Headgear
    draw.ellipse([head_x - 10, head_y - 11, head_x + 11, head_y + 11], fill=rgba(spec["armor_lo"]), outline=rgba(C["obsidian"]), width=2)
    helm = spec["helm"]
    if helm == "sallet_hood":
        draw_smooth_poly(canvas, [(head_x - 13, head_y - 2), (head_x - 5, head_y - 15), (head_x + 13, head_y - 11), (head_x + 16, head_y + 1), (head_x - 14, head_y + 6)], spec["armor"], spec["armor_hi"], spec["armor_lo"], outline=C["obsidian"], width=2)
        draw.line([(head_x + 2, head_y - 3), (head_x + 13, head_y - 3)], fill=rgba(spec["eye"]), width=3)
    elif helm == "mitre":
        draw_smooth_poly(canvas, [(head_x - 10, head_y - 4), (head_x, head_y - 30), (head_x + 11, head_y - 4)], C["ivory"], C["ivory_hi"], (150, 138, 114), outline=C["brass_hi"], width=2)
        draw.line([(head_x, head_y - 28), (head_x, head_y - 6)], fill=rgba(C["brass_hi"]), width=3)
        draw.ellipse([head_x - 8, head_y - 4, head_x + 9, head_y + 9], fill=rgba(C["skin_pale"]), outline=rgba(C["obsidian"]))
    elif helm == "scholar_hood":
        draw_smooth_poly(canvas, [(head_x - 15, head_y + 8), (head_x - 12, head_y - 14), (head_x + 2, head_y - 17), (head_x + 13, head_y - 6), (head_x + 6, head_y + 8)], spec["cloak"], spec["cloak_hi"], C["obsidian"], outline=C["obsidian"], width=2)
        draw.ellipse([head_x + 4, head_y - 4, head_x + 10, head_y + 2], fill=rgba(C["cyan_hi"]))
    elif helm == "capotain":
        draw_smooth_poly(canvas, [(head_x - 18, head_y - 5), (head_x + 18, head_y - 5), (head_x + 10, head_y - 9), (head_x - 10, head_y - 9)], spec["armor_lo"], spec["armor"], C["obsidian"], outline=C["obsidian"], width=2)
        draw_smooth_poly(canvas, [(head_x - 10, head_y - 7), (head_x - 7, head_y - 24), (head_x + 8, head_y - 24), (head_x + 10, head_y - 7)], spec["armor_lo"], spec["armor"], C["obsidian"], outline=C["brass_hi"], width=2)
        draw.line([(head_x + 2, head_y - 1), (head_x + 9, head_y - 1)], fill=rgba(spec["eye"]), width=2)
    elif helm == "greathelm":
        draw_smooth_poly(canvas, [(head_x - 13, head_y - 15), (head_x + 13, head_y - 15), (head_x + 14, head_y + 9), (head_x - 13, head_y + 9)], spec["armor"], spec["armor_hi"], spec["armor_lo"], outline=C["obsidian"], width=2)
        draw.line([(head_x - 2, head_y - 5), (head_x + 12, head_y - 5)], fill=rgba(C["obsidian"]), width=3)
        draw.line([(head_x + 4, head_y - 10), (head_x + 4, head_y + 4)], fill=rgba(C["obsidian"]), width=2)
    elif helm == "cowl":
        draw_smooth_poly(canvas, [(head_x - 16, head_y + 6), (head_x - 13, head_y - 14), (head_x + 12, head_y - 11), (head_x + 10, head_y + 4)], spec["cloak"], spec["cloak_hi"], C["obsidian"], outline=C["obsidian"], width=2)
        draw.ellipse([head_x + 3, head_y - 4, head_x + 8, head_y + 1], fill=rgba(spec["eye"]))

    # 6) Weapon arm + Weapon + Optional Shield
    sh_x, sh_y = torso_x + 6, torso_y + 2
    rad = math.radians(arm_ang)
    hand_x = sh_x + math.cos(rad) * 22
    hand_y = sh_y + math.sin(rad) * 22
    draw.line([(sh_x, sh_y), (hand_x, hand_y)], fill=rgba(spec["armor"]), width=9)
    draw.ellipse([hand_x - 4, hand_y - 4, hand_x + 4, hand_y + 4], fill=rgba(C["steel_hi"]))
    draw_weapon_in_hand(draw, canvas, spec["weapon"], hand_x, hand_y, arm_ang, scale=1.0, glow=aura_col)

    if spec["shield"]:
        sx, sy = torso_x + 14, torso_y + 10
        draw_smooth_poly(canvas, [(sx - 8, sy - 14), (sx + 10, sy - 12), (sx + 9, sy + 10), (sx, sy + 20), (sx - 8, sy + 8)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["brass_mid"], width=2)

    if slash_arc is not None:
        a0, a1, rx, ry, cc, ce = slash_arc
        draw_slash_arc(canvas, torso_x + 10, torso_y + 4, rx, ry, a0, a1, cc, ce, thickness=14.0, alpha=230)

    out = canvas.resize((96, 96), Image.Resampling.LANCZOS)
    if alpha_scale < 1.0:
        arr = np.asarray(out, dtype=np.float32)
        arr[..., 3] *= alpha_scale
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return apply_painterly_finish(out, seed=500 + frame_idx)


def generate_player_sheets() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    for class_id in CLASS_SPECS:
        sheet = Image.new("RGBA", (768, 768), (0, 0, 0, 0))
        norm = Image.new("RGBA", (768, 768), (128, 128, 255, 0))
        for idx in range(64):
            col, row = idx % 8, idx // 8
            frame = draw_player_frame(class_id, idx)
            fnorm = build_sprite_normal_map(frame, strength=2.3, seed=100 + idx)
            sheet.paste(frame, (col * 96, row * 96))
            norm.paste(fnorm, (col * 96, row * 96))
        p = CHAR_DIR / f"{class_id}.png"
        pn = CHAR_DIR / f"{class_id}_n.png"
        save_png(sheet, p); save_png(norm, pn)
        out.append((p, 768, 768)); out.append((pn, 768, 768))
    return out


# ---------------------------------------------------------------------------
# 3. Weapons (64x64)
# ---------------------------------------------------------------------------
WEAPON_IDS = [
    "wayfarer_longsword", "cathedral_mace", "astral_rapier",
    "cathedral_halberd", "leaden_greatsword", "curved_twin_daggers",
    "cistern_flail", "cloister_twinblade", "meridian_greataxe", "seraphic_estoc",
    "sanctum_greathammer", "eclipse_estoc", "seraphic_relic_blade",
]


def generate_weapon_icons() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    for wid in WEAPON_IDS:
        c = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        draw = ImageDraw.Draw(c, "RGBA")
        draw_glow_disc(c, 64, 64, 46, C["brass_dark"], C["obsidian"], alpha=85)
        if wid == "curved_twin_daggers":
            draw_weapon_in_hand(draw, c, wid, 34, 86, -42, scale=1.55, glow=C["cyan_mid"])
            draw_weapon_in_hand(draw, c, wid, 48, 98, -48, scale=1.45, glow=C["violet_hi"])
        elif wid == "cloister_twinblade":
            draw_weapon_in_hand(draw, c, wid, 64, 64, -45, scale=0.88, glow=C["cyan_hi"])
        else:
            glow = C["cyan_hi"] if ("rapier" in wid or "estoc" in wid) else C["rad_glow"] if "cistern" in wid else C["gold_glow"] if ("seraphic" in wid or "mace" in wid or "meridian" in wid) else None
            draw_weapon_in_hand(draw, c, wid, 34, 94, -45, scale=1.32, glow=glow)
        final = apply_painterly_finish(c.resize((64, 64), Image.Resampling.LANCZOS), seed=901)
        p = WEAPON_DIR / f"{wid}.png"
        save_png(final, p)
        out.append((p, 64, 64))
    return out


# ---------------------------------------------------------------------------
# 4. 6 Zone Enemies (768x384, 8x4 of 96x96 + _n.png)
# ---------------------------------------------------------------------------
ENEMY_SPECS = {
    "causeway_watcher": {"body": C["iron_mid"], "hi": C["iron_hi"], "cloth": (44, 48, 56), "eye": C["amber_hi"], "shape": "watcher"},
    "cathedral_sentinel": {"body": C["brass_mid"], "hi": C["brass_hi"], "cloth": C["crimson_deep"], "eye": C["gold_glow"], "shape": "sentinel"},
    "cistern_drudge": {"body": (58, 74, 72), "hi": (108, 134, 128), "cloth": C["moss_dark"], "eye": C["rad_glow"], "shape": "drudge"},
    "cloister_stalker": {"body": C["moss_mid"], "hi": C["moss_hi"], "cloth": (38, 46, 36), "eye": C["cyan_mid"], "shape": "stalker"},
    "meridian_arbalist": {"body": (84, 66, 56), "hi": (146, 114, 92), "cloth": (48, 34, 34), "eye": C["amber_hi"], "shape": "arbalist"},
    "spire_cantor": {"body": C["ivory"], "hi": C["ivory_hi"], "cloth": C["brass_mid"], "eye": C["gold_glow"], "shape": "cantor"},
}


def draw_enemy_frame(enemy_id: str, idx: int) -> Image.Image:
    S = 192
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")
    spec = ENEMY_SPECS[enemy_id]
    veil_broken = idx >= 24
    is_telegraph = 8 <= idx <= 11
    is_attack = (12 <= idx <= 15) or (28 <= idx <= 31)
    is_stagger = idx in (16, 17)
    is_hurt = idx in (18, 19)
    is_death = 20 <= idx <= 23

    bx, by = 96.0, 174.0
    bob = math.sin(idx * 1.4) * 3.0 if idx < 8 or idx >= 24 else 0.0
    lean = -14.0 if is_telegraph else (18.0 if is_attack else (-12.0 if is_hurt else (14.0 if is_stagger else 0.0)))
    kneel = 18.0 if is_stagger else (10.0 * (idx - 19) if is_death else 0.0)
    alpha_scale = 1.0 - (idx - 20) * 0.16 if is_death else 1.0

    body_col = C["steel_dark"] if veil_broken else spec["body"]
    hi_col = C["cyan_mid"] if veil_broken else spec["hi"]
    eye_col = C["cyan_hi"] if veil_broken else (C["crimson_hi"] if is_telegraph else spec["eye"])

    if is_telegraph or veil_broken:
        draw_glow_disc(canvas, bx + lean * 0.5, by - 68 + kneel, 48, eye_col, C["obsidian"], alpha=165)

    cx = bx + lean * 0.5
    cy = by - 66 + bob + kneel * 0.8
    shape = spec["shape"]

    if shape in ("watcher", "cantor"):
        for k in range(-2, 3):
            draw_smooth_poly(canvas, [(cx + k * 7, cy + 14), (cx + k * 9 - 5, by - 8), (cx + k * 9 + 4, by - 14)], spec["cloth"], C["stone_mid"], C["obsidian"], alpha=220)
    else:
        for sign in (-1, 1):
            draw.line([(cx - 6 * sign, cy + 16), (cx + sign * (12 + (10 if is_attack else 0)), by)], fill=rgba(body_col), width=12)

    if shape == "watcher":
        # Spherical gothic iron-and-brass lamp-eye sentry with domed cowl & riveted housing
        draw_smooth_poly(canvas, [(cx - 26, cy - 12), (cx - 18, cy - 34), (cx + 18, cy - 34), (cx + 26, cy - 12), (cx + 20, cy + 16), (cx - 20, cy + 16)], body_col, hi_col, C["obsidian"], outline=C["obsidian"], width=2)
        draw.arc([cx - 28, cy - 38, cx + 28, cy + 6], 180, 360, fill=rgba(C["brass_mid"]), width=4)
        draw.ellipse([cx - 14, cy - 14, cx + 16, cy + 14], fill=rgba(C["obsidian"]), outline=rgba(C["brass_hi"]), width=3)
        draw_glow_disc(canvas, cx + 3, cy, 12, eye_col, C["obsidian"], alpha=190)
        draw.ellipse([cx - 4, cy - 7, cx + 11, cy + 7], fill=rgba(eye_col))
        draw.ellipse([cx + 1, cy - 4, cx + 6, cy + 1], fill=rgba(C["ivory_hi"]))
    elif shape == "sentinel":
        draw_smooth_poly(canvas, [(cx - 20, cy - 22), (cx + 22, cy - 22), (cx + 16, cy + 20), (cx - 16, cy + 20)], body_col, hi_col, C["obsidian"], outline=C["obsidian"], width=2)
        draw_smooth_poly(canvas, [(cx - 10, cy - 44), (cx + 10, cy - 44), (cx + 12, cy - 22), (cx - 12, cy - 22)], body_col, hi_col, C["obsidian"], outline=C["brass_hi"], width=2)
        draw.line([(cx + 2, cy - 34), (cx + 12, cy - 34)], fill=rgba(eye_col), width=3)
        draw_weapon_in_hand(draw, canvas, "cathedral_halberd", cx + 18, cy - 6, -30 + (60 if is_attack else 0), scale=1.05, glow=eye_col if is_attack else None)
    elif shape == "drudge":
        draw.ellipse([cx - 28, cy - 28, cx + 26, cy + 22], fill=rgba(body_col), outline=rgba(C["obsidian"]), width=3)
        draw.ellipse([cx - 6, cy - 22, cx + 18, cy - 2], fill=rgba(C["brass_dark"]), outline=rgba(C["iron_hi"]), width=2)
        draw.ellipse([cx + 2, cy - 16, cx + 12, cy - 6], fill=rgba(eye_col))
        draw_weapon_in_hand(draw, canvas, "sanctum_greathammer", cx + 20, cy, 10 + (45 if is_attack else -40), scale=0.95)
    elif shape == "stalker":
        draw_smooth_poly(canvas, [(cx - 16, cy - 16), (cx + 16, cy - 16), (cx + 12, cy + 22), (cx - 14, cy + 22)], spec["cloth"], body_col, C["obsidian"], outline=C["obsidian"], width=2)
        draw_smooth_poly(canvas, [(cx - 8, cy - 36), (cx + 14, cy - 26), (cx + 4, cy - 16), (cx - 10, cy - 20)], C["ivory"], C["ivory_hi"], C["stone_dark"])
        draw.line([(cx - 4, cy - 34), (cx - 18, cy - 58), (cx - 24, cy - 64)], fill=rgba(C["ivory"]), width=3)
        draw.line([(cx + 2, cy - 34), (cx + 12, cy - 60), (cx + 20, cy - 66)], fill=rgba(C["ivory"]), width=3)
        draw.ellipse([cx + 2, cy - 30, cx + 8, cy - 24], fill=rgba(eye_col))
        draw_weapon_in_hand(draw, canvas, "curved_twin_daggers", cx + 16, cy, 20 if is_attack else -30, scale=1.2, glow=eye_col)
    elif shape == "arbalist":
        draw_smooth_poly(canvas, [(cx - 16, cy - 20), (cx + 16, cy - 20), (cx + 14, cy + 22), (cx - 14, cy + 22)], body_col, hi_col, C["obsidian"], outline=C["obsidian"], width=2)
        draw.ellipse([cx - 10, cy - 38, cx + 10, cy - 18], fill=rgba(spec["cloth"]), outline=rgba(C["brass_mid"]), width=2)
        draw.ellipse([cx + 2, cy - 31, cx + 8, cy - 25], fill=rgba(eye_col))
        draw.line([(cx + 4, cy - 8), (cx + 42, cy - 8)], fill=rgba(C["brass_hi"]), width=5)
        draw.arc([cx + 18, cy - 28, cx + 38, cy + 12], -80, 80, fill=rgba(C["iron_hi"]), width=4)
    elif shape == "cantor":
        draw.ellipse([cx - 22, cy - 54, cx + 22, cy - 14], outline=rgba(C["cyan_hi"] if veil_broken else C["brass_hi"]), width=3)
        draw_smooth_poly(canvas, [(cx - 18, cy - 24), (cx + 18, cy - 24), (cx + 24, cy + 24), (cx - 24, cy + 24)], body_col, hi_col, C["obsidian"], outline=C["brass_mid"], width=2)
        draw.ellipse([cx - 8, cy - 36, cx + 8, cy - 18], fill=rgba(body_col), outline=rgba(C["brass_hi"]), width=2)
        draw.ellipse([cx + 1, cy - 30, cx + 6, cy - 25], fill=rgba(eye_col))

    if veil_broken:
        for sx, sy in [(-24, -26), (-20, 6), (22, -30), (26, 12)]:
            draw.polygon([(cx + sx, cy + sy), (cx + sx + 8, cy + sy - 5), (cx + sx + 5, cy + sy + 7)], fill=rgba(C["gold_glow"], 210))
        draw.ellipse([cx - 5, cy - 8, cx + 5, cy + 2], fill=rgba(C["cyan_hi"]))

    if is_attack:
        draw_slash_arc(canvas, cx + 16, cy - 8, 56, 46, -90, 50, eye_col, hi_col, thickness=12.0, alpha=220)

    out = canvas.resize((96, 96), Image.Resampling.LANCZOS)
    if alpha_scale < 1.0:
        arr = np.asarray(out, dtype=np.float32)
        arr[..., 3] *= alpha_scale
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return apply_painterly_finish(out, seed=700 + idx)


def generate_enemy_sheets() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    for eid in ENEMY_SPECS:
        sheet = Image.new("RGBA", (768, 384), (0, 0, 0, 0))
        norm = Image.new("RGBA", (768, 384), (128, 128, 255, 0))
        for idx in range(32):
            col, row = idx % 8, idx // 8
            f = draw_enemy_frame(eid, idx)
            fn = build_sprite_normal_map(f, strength=2.4, seed=200 + idx)
            sheet.paste(f, (col * 96, row * 96))
            norm.paste(fn, (col * 96, row * 96))
        p = ENEMY_DIR / f"{eid}.png"
        pn = ENEMY_DIR / f"{eid}_n.png"
        save_png(sheet, p); save_png(norm, pn)
        out.append((p, 768, 384)); out.append((pn, 768, 384))
    return out


# ---------------------------------------------------------------------------
# 5. 5 Boss Sprite Sheets (1280x800, 8x5 of 160x160 + _n.png)
# ---------------------------------------------------------------------------
BOSS_SPECS = {
    "auriel_warden_04": {"armor": C["brass_mid"], "hi": C["gold_glow"], "lo": C["brass_dark"], "robe": C["ivory"], "wing": C["gold_glow"], "weapon": "seraphic_relic_blade", "motif": "seraph"},
    "drainer_02": {"armor": (76, 86, 84), "hi": (144, 162, 152), "lo": (34, 42, 42), "robe": C["rust"], "wing": C["rad_glow"], "weapon": "sanctum_greathammer", "motif": "colossus"},
    "orchard_prime": {"armor": C["moss_mid"], "hi": C["moss_hi"], "lo": C["moss_dark"], "robe": (132, 154, 118), "wing": C["brass_hi"], "weapon": "cathedral_halberd", "motif": "treant"},
    "vigil_nexus": {"armor": C["steel_mid"], "hi": C["steel_hi"], "lo": C["iron_dark"], "robe": C["crimson_deep"], "wing": C["cyan_mid"], "weapon": "cathedral_halberd", "motif": "nexus"},
    "golden_shepherd_crown": {"armor": C["brass_hi"], "hi": C["ivory_hi"], "lo": C["brass_dark"], "robe": C["ivory_hi"], "wing": C["gold_glow"], "weapon": "seraphic_relic_blade", "motif": "crown"},
}


def draw_boss_frame(boss_id: str, idx: int) -> Image.Image:
    S = 320
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas, "RGBA")
    spec = BOSS_SPECS[boss_id]

    veil_broken = (26 <= idx <= 29) or (32 <= idx <= 35)
    is_telegraph = 8 <= idx <= 11
    is_melee = (12 <= idx <= 15) or (32 <= idx <= 35)
    is_special = 16 <= idx <= 19
    is_roar = 20 <= idx <= 23
    is_stagger = idx in (24, 25)
    is_death = idx in (30, 31) or (36 <= idx <= 39)

    bx, by = 160.0, 294.0
    bob = math.sin(idx * 1.1) * 5.0 if idx < 8 or veil_broken else 0.0
    lean = -16.0 if is_telegraph else (22.0 if is_melee else (16.0 if is_stagger else 0.0))
    kneel = 30.0 if is_stagger else (20.0 * (idx - 35) if idx >= 36 else (14.0 if idx in (30, 31) else 0.0))
    alpha_scale = max(0.35, 1.0 - max(0, idx - 36) * 0.18) if idx >= 36 else 1.0

    cx = bx + lean * 0.5
    cy = by - 138 + bob + kneel * 0.75

    halo_col = C["cyan_hi"] if veil_broken else spec["wing"]
    if is_roar or is_special or veil_broken:
        draw_glow_disc(canvas, cx, cy - 28, 108, halo_col, C["obsidian"], alpha=165)

    draw.ellipse([cx - 54, cy - 96, cx + 54, cy + 12], outline=rgba(halo_col, 220), width=4)
    for k in range(12):
        ang = math.radians(k * 30 + idx * 5)
        r0, r1 = 54, (74 if k % 3 == 0 else 64)
        draw.line([(cx + math.cos(ang) * r0, cy - 42 + math.sin(ang) * r0), (cx + math.cos(ang) * r1, cy - 42 + math.sin(ang) * r1)], fill=rgba(halo_col, 230), width=4)

    motif = spec["motif"]
    if motif in ("seraph", "crown"):
        lift = 16.0 if (is_roar or is_special) else 0.0
        for side in (-1, 1):
            is_exposed = veil_broken and side == -1
            wcol = C["steel_dark"] if is_exposed else spec["wing"]
            whi = C["cyan_hi"] if is_exposed else C["ivory_hi"]
            wlo = C["obsidian"] if is_exposed else C["brass_dark"]
            draw_feathered_wing(canvas, cx + side * 18, cy - 22, side, 122.0, lift, wcol, whi, wlo, exposed_tech=is_exposed, plumes=8)
            draw_feathered_wing(canvas, cx + side * 16, cy + 4, side, 94.0, lift * 0.5 - 14, wcol, whi, wlo, exposed_tech=is_exposed, plumes=6)
    elif motif == "colossus":
        for side in (-1, 1):
            draw.ellipse([cx + side * 34 - 28, cy - 46, cx + side * 34 + 28, cy + 10], fill=rgba(C["iron_dark"]), outline=rgba(spec["hi"]), width=4)
            draw.ellipse([cx + side * 34 - 10, cy - 28, cx + side * 34 + 10, cy - 8], fill=rgba(C["cyan_hi"] if veil_broken else C["rad_glow"]))
    elif motif == "treant":
        for side in (-1, 1):
            draw.line([(cx + side * 14, cy - 40), (cx + side * 74, cy - 110), (cx + side * 96, cy - 130)], fill=rgba(C["ivory"]), width=6)
            draw.line([(cx + side * 46, cy - 75), (cx + side * 36, cy - 116)], fill=rgba(spec["hi"]), width=4)
    elif motif == "nexus":
        draw.ellipse([cx - 88, cy - 66, cx + 88, cy + 28], outline=rgba(C["cyan_mid"] if veil_broken else C["brass_hi"]), width=5)

    for sign in (-1, 1):
        col = C["steel_dark"] if (veil_broken and sign < 0) else spec["armor"]
        draw.line([(cx + sign * 14, cy + 44), (cx + sign * 22, by - 4)], fill=rgba(col), width=20)
    draw_smooth_poly(canvas, [(cx - 26, cy + 36), (cx + 26, cy + 36), (cx + 38, by - 26), (cx, by - 12), (cx - 34, by - 28)], spec["robe"], C["ivory_hi"], C["obsidian"], outline=spec["lo"], width=2)

    draw_smooth_poly(canvas, [(cx - 34, cy - 34), (cx + 36, cy - 34), (cx + 24, cy + 40), (cx - 24, cy + 40)], spec["armor"], spec["hi"], spec["lo"], outline=C["obsidian"], width=3)
    # Ornate etched golden breastplate trim
    d_b = ImageDraw.Draw(canvas, "RGBA")
    d_b.line([(cx, cy - 30), (cx, cy + 36)], fill=rgba(spec["hi"], 140), width=3)
    if veil_broken:
        # Shattered left carapace exposing dark recessed servo-steel ribcage, piston joints & subtle optical nodes (NO flat cyan box!)
        cavity_pts = [(cx - 34, cy - 34), (cx + 4, cy - 34), (cx - 3, cy - 16), (cx + 6, cy - 2), (cx - 5, cy + 16), (cx + 3, cy + 40), (cx - 24, cy + 40)]
        draw_smooth_poly(canvas, cavity_pts, (18, 22, 28), (36, 42, 52), C["obsidian"], outline=C["obsidian"], width=2)
        # Articulated cylindrical servo-steel ribs & diagonal piston struts inside cavity
        d_b.line([(cx - 24, cy - 26), (cx - 10, cy + 34)], fill=rgba(C["steel_mid"]), width=6)
        d_b.line([(cx - 22, cy - 26), (cx - 10, cy + 34)], fill=rgba(C["steel_hi"], 150), width=2)
        for ry in (-20, -6, 8, 22):
            d_b.line([(cx - 30, cy + ry), (cx - 2, cy + ry + 5)], fill=rgba(C["steel_dark"]), width=5)
            d_b.line([(cx - 28, cy + ry - 1), (cx - 4, cy + ry + 3)], fill=rgba(C["steel_hi"], 175), width=2)
        # Jagged golden armor fracture edge catching light
        fracture = [(cx + 4, cy - 34), (cx - 3, cy - 16), (cx + 6, cy - 2), (cx - 5, cy + 16), (cx + 3, cy + 40)]
        d_b.line(fracture, fill=rgba(C["gold_glow"], 225), width=2)
        # Recessed shoulder joint & chest aperture optical nodes (volumetric glow + small crisp lens core)
        for nx, ny, nr in [(-22, -20, 4), (-14, -2, 5), (-18, 16, 3)]:
            draw_glow_disc(canvas, cx + nx, cy + ny, nr * 3.4, C["cyan_mid"], (18, 22, 28), alpha=150)
            d_b.ellipse([cx + nx - nr, cy + ny - nr, cx + nx + nr, cy + ny + nr], fill=rgba(C["cyan_deep"]), outline=rgba(C["steel_hi"]), width=1)
            d_b.ellipse([cx + nx - nr * 0.55, cy + ny - nr * 0.55, cx + nx + nr * 0.55, cy + ny + nr * 0.55], fill=rgba(C["cyan_hi"]))
        # Subtle Veil-Break electric arc crackling across exposed ribs
        d_b.line([(cx - 28, cy - 24), (cx - 14, cy - 4), (cx - 20, cy + 12), (cx - 4, cy + 28)], fill=rgba(C["cyan_hi"], 195), width=2)

    draw_smooth_poly(canvas, [(cx - 18, cy - 72), (cx, cy - 86), (cx + 18, cy - 72), (cx + 16, cy - 36), (cx - 16, cy - 36)], C["steel_dark"] if veil_broken else spec["armor"], spec["hi"], spec["lo"], outline=C["obsidian"], width=3)
    draw.line([(cx - 8, cy - 54), (cx + 10, cy - 54)], fill=rgba(C["cyan_hi"] if veil_broken else C["gold_glow"]), width=4)

    ang = -125 if is_telegraph else (28 if is_melee else (-60 if is_special else -28))
    draw_weapon_in_hand(draw, canvas, spec["weapon"], cx + 30, cy - 8, ang, scale=1.85, glow=halo_col)
    if is_melee or is_special:
        draw_slash_arc(canvas, cx + 22, cy - 10, 118, 92, -125, 58, C["cyan_hi"] if veil_broken else C["gold_glow"], C["amber_hi"], thickness=22.0, alpha=230)

    if veil_broken:
        for sx, sy in [(-64, -52), (-52, 14), (-76, -18), (68, -42)]:
            draw.polygon([(cx + sx, cy + sy), (cx + sx + 14, cy + sy - 9), (cx + sx + 9, cy + sy + 12)], fill=rgba(C["gold_glow"], 225))

    out = canvas.resize((160, 160), Image.Resampling.LANCZOS)
    if alpha_scale < 1.0:
        arr = np.asarray(out, dtype=np.float32)
        arr[..., 3] *= alpha_scale
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
    return apply_painterly_finish(out, seed=1100 + idx)


def generate_boss_sheets() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    for bid in BOSS_SPECS:
        sheet = Image.new("RGBA", (1280, 800), (0, 0, 0, 0))
        norm = Image.new("RGBA", (1280, 800), (128, 128, 255, 0))
        for idx in range(40):
            col, row = idx % 8, idx // 8
            f = draw_boss_frame(bid, idx)
            fn = build_sprite_normal_map(f, strength=2.5, seed=300 + idx)
            sheet.paste(f, (col * 160, row * 160))
            norm.paste(fn, (col * 160, row * 160))
        p = BOSS_DIR / f"{bid}.png"
        pn = BOSS_DIR / f"{bid}_n.png"
        save_png(sheet, p); save_png(norm, pn)
        out.append((p, 1280, 800)); out.append((pn, 1280, 800))
    return out


# ---------------------------------------------------------------------------
# 6. 7 NPC Sprites (256x96 = 64x96 x 4f) & 8 Portraits (128x128)
# ---------------------------------------------------------------------------
NPC_SPECS = {
    "marcus_ash_friar": {"robe": (64, 56, 52), "hi": (106, 94, 86), "trim": C["brass_mid"], "head": "friar_hood", "prop": "lantern"},
    "lina_glasswright": {"robe": C["indigo_mid"], "hi": C["indigo_hi"], "trim": C["cyan_hi"], "head": "goggles_hood", "prop": "slate"},
    "cassian_unbound": {"robe": C["steel_mid"], "hi": C["steel_hi"], "trim": C["crimson_mid"], "head": "sallet", "prop": "sword"},
    "aurelius_inquisitor": {"robe": C["ivory"], "hi": C["ivory_hi"], "trim": C["brass_hi"], "head": "mitre", "prop": "halberd"},
    "valerius_curia": {"robe": C["crimson_mid"], "hi": C["crimson_hi"], "trim": C["brass_hi"], "head": "monocle", "prop": "codex"},
    "bert_leaden_order": {"robe": (72, 80, 90), "hi": (132, 144, 158), "trim": C["iron_hi"], "head": "greathelm", "prop": "chains"},
    "elena_cloister": {"robe": C["moss_mid"], "hi": C["moss_hi"], "trim": C["brass_hi"], "head": "veil", "prop": "staff"},
}


def generate_npcs_and_portraits(emit_portraits: bool = True) -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    for nid, spec in NPC_SPECS.items():
        strip = Image.new("RGBA", (256, 96), (0, 0, 0, 0))
        for fidx in range(4):
            c = Image.new("RGBA", (128, 192), (0, 0, 0, 0))
            d = ImageDraw.Draw(c, "RGBA")
            bob = math.sin(fidx * math.pi / 2) * 2.2
            sway = math.cos(fidx * math.pi / 2) * 1.6
            cx, by = 64.0, 178.0

            # Warm / arcane prop ambient glow behind NPC
            if spec["prop"] == "lantern":
                draw_glow_disc(c, cx + 26, by - 72 + bob, 32, C["amber_hi"], C["obsidian"], alpha=165)
            elif spec["prop"] in ("slate", "staff"):
                draw_glow_disc(c, cx + 24, by - 82 + bob, 28, spec["trim"], C["obsidian"], alpha=145)

            # 1) Grounded boots + trailing tattered back cloak/mantle
            for sx in (-9, 9):
                d.polygon([(cx + sx - 5, by - 12), (cx + sx + 6, by - 12), (cx + sx + 8, by), (cx + sx - 6, by)], fill=rgba(C["leather_dark"]), outline=rgba(C["obsidian"]))
            cloak_col = shade(spec["robe"], 0.68)
            draw_smooth_poly(
                c,
                [(cx - 18, by - 106 + bob), (cx + 16, by - 106 + bob), (cx + 28 + sway, by - 14), (cx + 14, by - 6), (cx - 12, by - 10), (cx - 28 - sway, by - 14)],
                cloak_col, spec["robe"], C["obsidian"], outline=C["obsidian"], width=2,
            )

            # 2) Sculpted Robe / Armor Torso with rounded shoulders, layered stole & cloth folds
            draw_smooth_poly(
                c,
                [(cx - 22, by - 104 + bob), (cx - 12, by - 114 + bob), (cx + 12, by - 114 + bob), (cx + 22, by - 104 + bob), (cx + 24, by - 10), (cx - 24, by - 10)],
                spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2,
            )
            # Vertical fabric folds & shadows on lower skirt
            for fx, fw in [(-11, 3), (-2, 2), (9, 3)]:
                d.line([(cx + fx, by - 64 + bob), (cx + fx * 1.25, by - 12)], fill=rgba(C["obsidian"], 145), width=fw)
                d.line([(cx + fx + 3, by - 62 + bob), (cx + fx * 1.25 + 3, by - 14)], fill=rgba(spec["hi"], 70), width=2)
            # Liturgical stole / scarf / chains / belt
            if nid in ("aurelius_inquisitor", "valerius_curia"):
                draw_smooth_poly(c, [(cx - 10, by - 110 + bob), (cx + 10, by - 110 + bob), (cx + 12, by - 22), (cx - 12, by - 22)], spec["trim"], C["gold_glow"], C["brass_dark"], outline=C["obsidian"], width=1)
            elif nid == "bert_leaden_order":
                d.line([(cx - 20, by - 102 + bob), (cx + 20, by - 58 + bob)], fill=rgba(C["iron_hi"]), width=4)
                d.line([(cx + 20, by - 102 + bob), (cx - 20, by - 58 + bob)], fill=rgba(C["iron_hi"]), width=4)
            d.line([(cx - 21, by - 64 + bob), (cx + 21, by - 64 + bob)], fill=rgba(C["leather_mid"]), width=5)
            d.line([(cx - 20, by - 64 + bob), (cx + 20, by - 64 + bob)], fill=rgba(spec["trim"], 200), width=2)

            # 3) Hood / Collar / Pauldrons connecting head cleanly to torso (NO floating gap!)
            draw_smooth_poly(c, [(cx - 18, by - 114 + bob), (cx + 18, by - 114 + bob), (cx + 24, by - 96 + bob), (cx, by - 90 + bob), (cx - 24, by - 96 + bob)], shade(spec["robe"], 0.85), spec["hi"], C["obsidian"], outline=C["obsidian"], width=2)

            # 4) Head & Face with deep overhang shadow + distinct headgear
            hy = by - 124 + bob
            if spec["head"] not in ("sallet", "greathelm"):
                d.ellipse([cx - 12, hy - 14, cx + 12, hy + 12], fill=rgba(C["skin_mid"]), outline=rgba(C["obsidian"]), width=2)
                d.ellipse([cx - 8, hy - 10, cx + 4, hy + 4], fill=rgba(C["skin_pale"], 170))
                d.line([(cx - 6, hy - 4), (cx - 1, hy - 4)], fill=rgba(C["obsidian"]), width=2)
                d.line([(cx + 3, hy - 4), (cx + 8, hy - 4)], fill=rgba(C["obsidian"]), width=2)
            if spec["head"] in ("friar_hood", "goggles_hood", "veil"):
                # Deep cowl wrapping around sides of face, leaving front face visible!
                draw_smooth_poly(
                    c,
                    [(cx - 17, hy + 12), (cx - 15, hy - 14), (cx, hy - 22), (cx + 15, hy - 14), (cx + 17, hy + 12), (cx + 10, hy + 8), (cx + 9, hy - 8), (cx, hy - 12), (cx - 9, hy - 8), (cx - 10, hy + 8)],
                    spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2,
                )
                if nid == "marcus_ash_friar":
                    # Grey-brown beard under hood
                    d.polygon([(cx - 7, hy + 2), (cx + 7, hy + 2), (cx + 5, hy + 14), (cx, hy + 16), (cx - 5, hy + 14)], fill=rgba((84, 74, 68)))
                if spec["head"] == "goggles_hood":
                    d.ellipse([cx + 1, hy - 6, cx + 10, hy + 3], fill=rgba(C["cyan_hi"]), outline=rgba(C["brass_hi"]), width=2)
                if nid == "elena_cloister":
                    d.line([(cx - 12, hy + 4), (cx - 17, hy - 10)], fill=rgba(C["moss_hi"]), width=3)
            elif spec["head"] == "mitre":
                draw_smooth_poly(c, [(cx - 12, hy - 6), (cx, hy - 38), (cx + 12, hy - 6)], C["ivory"], C["ivory_hi"], C["stone_dark"], outline=C["brass_hi"], width=2)
                d.line([(cx, hy - 34), (cx, hy - 8)], fill=rgba(C["brass_hi"]), width=3)
            elif spec["head"] == "monocle":
                draw_smooth_poly(c, [(cx - 12, hy - 12), (cx + 12, hy - 14), (cx + 12, hy - 4), (cx - 12, hy - 4)], (44, 32, 28), (76, 56, 48), C["obsidian"])
                d.ellipse([cx + 2, hy - 6, cx + 9, hy + 1], fill=rgba(C["cyan_hi"]), outline=rgba(C["brass_hi"]), width=1)
            elif spec["head"] in ("sallet", "greathelm"):
                draw_smooth_poly(c, [(cx - 14, hy - 16), (cx + 14, hy - 16), (cx + 14, hy + 10), (cx - 14, hy + 10)], spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2)
                d.line([(cx - 6, hy - 4), (cx + 10, hy - 4)], fill=rgba(C["obsidian"]), width=3)

            # 5) Articulated Foreground Arm & Detailed Prop
            d.line([(cx + 14, by - 100 + bob), (cx + 24, by - 82 + bob)], fill=rgba(spec["robe"]), width=9)
            d.line([(cx + 14, by - 100 + bob), (cx + 22, by - 82 + bob)], fill=rgba(spec["hi"], 140), width=3)
            if spec["prop"] == "lantern":
                # Brass hanging lantern with roof cap, handle ring & warm glowing glass
                d.line([(cx + 24, by - 84 + bob), (cx + 27, by - 76 + bob)], fill=rgba(C["iron_hi"]), width=2)
                d.polygon([(cx + 21, by - 74 + bob), (cx + 27, by - 79 + bob), (cx + 33, by - 74 + bob)], fill=rgba(C["brass_hi"]))
                d.rectangle([cx + 22, by - 74 + bob, cx + 32, by - 61 + bob], fill=rgba(C["amber_hi"]), outline=rgba(C["brass_dark"]), width=2)
                d.ellipse([cx + 25, by - 71 + bob, cx + 29, by - 65 + bob], fill=rgba(C["ivory_hi"]))
            elif spec["prop"] == "slate":
                draw_smooth_poly(c, [(cx + 18, by - 88 + bob), (cx + 32, by - 92 + bob), (cx + 34, by - 70 + bob), (cx + 20, by - 66 + bob)], C["stone_dark"], C["cyan_mid"], C["obsidian"], outline=C["cyan_hi"], width=2)
            elif spec["prop"] == "sword":
                draw_weapon_in_hand(d, c, "wayfarer_longsword", cx + 22, by - 78 + bob, 82, scale=0.9)
            elif spec["prop"] == "halberd":
                draw_weapon_in_hand(d, c, "cathedral_halberd", cx + 24, by - 68 + bob, -86, scale=1.0)
            elif spec["prop"] == "codex":
                draw_smooth_poly(c, [(cx + 16, by - 84 + bob), (cx + 30, by - 82 + bob), (cx + 28, by - 64 + bob), (cx + 14, by - 66 + bob)], C["crimson_deep"], C["brass_hi"], C["obsidian"], outline=C["brass_hi"], width=2)
            elif spec["prop"] == "staff":
                d.line([(cx + 22, by - 2), (cx + 22, by - 138 + bob)], fill=rgba(C["leather_mid"]), width=4)
                d.ellipse([cx + 16, by - 148 + bob, cx + 28, by - 136 + bob], outline=rgba(C["brass_hi"]), width=2)
                d.ellipse([cx + 19, by - 145 + bob, cx + 25, by - 139 + bob], fill=rgba(C["cyan_hi"]))

            frame = apply_painterly_finish(c.resize((64, 96), Image.Resampling.LANCZOS), seed=1500 + fidx, texture_strength=0.16, rim_strength=0.36)
            strip.paste(frame, (fidx * 64, 0))
        np_path = NPC_DIR / f"{nid}.png"
        save_png(strip, np_path)
        out.append((np_path, 256, 96))

        if emit_portraits:
            p_path = PORTRAIT_DIR / f"{nid}.png"
            save_png(make_portrait(nid, spec), p_path)
            out.append((p_path, 128, 128))

    if emit_portraits:
        mora_path = PORTRAIT_DIR / "mora_astrolabe.png"
        save_png(make_mora_portrait(), mora_path)
        out.append((mora_path, 128, 128))
    return out


def make_portrait(nid: str, spec: dict) -> Image.Image:
    """Chiaroscuro painterly dark gothic portrait (256x256 -> 128x128)."""
    S = 256
    c = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(c, "RGBA")
    # Dark painterly canvas inside brass frame
    d.rounded_rectangle([12, 12, S - 12, S - 12], radius=22, fill=(11, 12, 17, 255))
    draw_glow_disc(c, 118, 108, 108, mix(spec["robe"], C["brass_mid"], 0.42), (9, 10, 14), alpha=185)
    # Subtle atmospheric rim halo behind silhouette
    draw_glow_disc(c, 128, 116, 78, C["brass_dark"], (11, 12, 17), alpha=125)

    # Outer hood / mantle back layer with soft fold shadow
    if spec["head"] in ("friar_hood", "goggles_hood", "veil"):
        draw_smooth_poly(c, [(58, 198), (68, 52), (128, 26), (188, 52), (198, 198)], spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2)
        draw_smooth_poly(c, [(78, 176), (86, 62), (128, 44), (170, 62), (178, 176)], (14, 13, 18), (28, 26, 34), (8, 9, 12))

    # Sculpted shoulders & layered vestments with cloth folds
    draw_smooth_poly(c, [(34, 242), (66, 152), (190, 152), (222, 242)], spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2)
    # Diagonal drape folds on shoulders
    for fx0, fx1 in [(68, 102), (88, 116), (188, 154), (168, 140)]:
        d.line([(fx0, 162), (fx1, 236)], fill=rgba(C["obsidian"], 140), width=5)
        d.line([(fx0 + 3, 162), (fx1 + 3, 236)], fill=rgba(spec["hi"], 75), width=2)
    draw_smooth_poly(c, [(88, 154), (128, 212), (168, 154)], shade(spec["robe"], 0.65), spec["robe"], C["obsidian"])
    d.line([(88, 156), (128, 208), (168, 156)], fill=rgba(spec["trim"]), width=4)

    # Neck shadow & collar
    draw_smooth_poly(c, [(112, 130), (144, 130), (148, 172), (108, 172)], C["skin_shade"], C["skin_mid"], (48, 36, 30))

    if spec["head"] not in ("greathelm",):
        # Continuous chiaroscuro face painted on an anatomical oval mask (no faceted octagon!)
        yy, xx = np.mgrid[0:S, 0:S]
        fx = (xx - 128.0) / 34.0
        fy = (yy - 104.0) / 44.0
        # Narrower jaw at bottom
        jaw_taper = np.where(fy > 0.15, 1.0 - (fy - 0.15) * 0.34, 1.0)
        dist = np.sqrt((fx / np.maximum(0.45, jaw_taper)) ** 2 + fy ** 2)
        face_alpha = np.clip((1.0 - dist) * 14.0, 0.0, 1.0)

        # 3D spherical light from top-left (-0.45, -0.38) + deep right-cheek & chin chiaroscuro falloff
        nz = np.sqrt(np.clip(1.0 - np.minimum(1.0, dist ** 2), 0.0, 1.0))
        ndotl = np.clip((-0.48 * fx - 0.34 * fy + 0.72 * nz), 0.0, 1.0)
        # Eye socket hollows & brow ridge shadow
        left_sock = np.exp(-(((xx - 112.0) / 10.5) ** 2 + ((yy - 99.0) / 7.5) ** 2))
        right_sock = np.exp(-(((xx - 144.0) / 10.5) ** 2 + ((yy - 99.0) / 7.5) ** 2))
        under_nose = np.exp(-(((xx - 129.0) / 6.0) ** 2 + ((yy - 122.0) / 3.5) ** 2))
        cheek_hollow = np.exp(-(((xx - 148.0) / 12.0) ** 2 + ((yy - 118.0) / 12.0) ** 2)) * 0.4
        nose_ridge = np.exp(-(((xx - 127.0) / 3.8) ** 2 + ((yy - 105.0) / 13.0) ** 2)) * 0.32
        forehead_hi = np.exp(-(((xx - 120.0) / 18.0) ** 2 + ((yy - 78.0) / 11.0) ** 2)) * 0.25

        lit = np.clip(ndotl * 0.88 + nose_ridge + forehead_hi - (left_sock + right_sock) * 0.56 - under_nose * 0.35 - cheek_hollow, 0.0, 1.0)
        # Warm ivory-pale highlight -> weathered mid -> deep umber shadow
        hi_c = np.array((214, 184, 158), dtype=np.float32)
        mid_c = np.array((148, 118, 98), dtype=np.float32)
        lo_c = np.array((42, 30, 28), dtype=np.float32)
        face_rgb = lo_c * (1.0 - lit[..., None]) + mid_c * lit[..., None]
        spec_mask = np.clip((lit - 0.55) / 0.45, 0.0, 1.0)[..., None]
        face_rgb = face_rgb * (1.0 - spec_mask) + hi_c * spec_mask

        face_patch = np.zeros((S, S, 4), dtype=np.uint8)
        face_patch[..., :3] = np.clip(face_rgb, 0, 255).astype(np.uint8)
        face_patch[..., 3] = np.clip(face_alpha * 255.0, 0, 255).astype(np.uint8)
        c.alpha_composite(Image.fromarray(face_patch, mode="RGBA"))

        # Deep-set realistic eyes (dark almond lids + subtle catchlight glint, NO big white circles)
        for ex, ey in ((112, 99), (144, 99)):
            d.line([(ex - 10, ey - 5), (ex, ey - 7), (ex + 9, ey - 4)], fill=rgba((32, 22, 20), 235), width=3)
            d.ellipse([ex - 5, ey - 2, ex + 5, ey + 3], fill=rgba((26, 20, 20), 230))
            d.ellipse([ex - 2, ey - 1, ex + 2, ey + 2], fill=rgba((76, 68, 64), 240))
            d.point((ex - 1, ey - 1), fill=rgba(C["ivory_hi"], 245))
        # Subtle nose tip shadow & weathered mouth
        d.arc([123, 112, 133, 120], 15, 165, fill=rgba((52, 36, 32), 200), width=2)
        d.line([(118, 130), (128, 131), (138, 130)], fill=rgba((56, 38, 34), 220), width=3)
        d.line([(122, 134), (134, 134)], fill=rgba((168, 132, 114), 130), width=2)

        if nid == "marcus_ash_friar":
            # Painted grey-brown weathered beard with soft chin blend
            beard = Image.new("RGBA", (S, S), (0, 0, 0, 0))
            bd = ImageDraw.Draw(beard, "RGBA")
            bd.polygon([(97, 118), (116, 134), (140, 134), (159, 118), (150, 158), (128, 168), (106, 158)], fill=rgba((68, 60, 56), 235))
            for bx in range(106, 152, 5):
                bd.line([(bx, 132), (bx + (128 - bx) * 0.25, 162)], fill=rgba((112, 102, 94), 110), width=2)
            beard = beard.filter(ImageFilter.GaussianBlur(radius=1.4))
            c.alpha_composite(beard)
        elif nid == "cassian_unbound":
            d.line([(140, 86), (152, 128)], fill=rgba(C["crimson_mid"], 210), width=3)
            draw_smooth_poly(c, [(86, 148), (170, 148), (160, 174), (96, 174)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["obsidian"], width=2)
        elif nid == "valerius_curia":
            # Silver-streaked swept hair & aristocratic collar
            draw_smooth_poly(c, [(90, 74), (104, 48), (156, 52), (166, 78), (144, 64), (104, 64)], (44, 34, 32), (86, 74, 70), C["obsidian"])
            d.ellipse([135, 91, 155, 111], fill=rgba(C["cyan_mid"], 165), outline=rgba(C["brass_hi"]), width=3)
        elif nid == "elena_cloister":
            # Soft wimple & mossy botanical sprig on hood
            d.line([(84, 132), (76, 98)], fill=rgba(C["moss_hi"], 220), width=3)
            d.ellipse([70, 92, 82, 104], fill=rgba(C["moss_hi"], 210))

    # Foreground headgear overlays
    if spec["head"] == "goggles_hood":
        d.ellipse([133, 89, 157, 113], fill=rgba(C["cyan_mid"], 185), outline=rgba(C["brass_hi"]), width=4)
        d.ellipse([139, 95, 149, 105], fill=rgba(C["ivory_hi"], 210))
    elif spec["head"] == "mitre":
        draw_smooth_poly(c, [(94, 72), (128, 16), (162, 72)], C["ivory"], C["ivory_hi"], C["stone_dark"], outline=C["brass_hi"], width=3)
        d.line([(128, 20), (128, 70)], fill=rgba(C["brass_hi"]), width=5)
        for ang in (-50, -25, 0, 25, 50):
            rad = math.radians(ang - 90)
            d.line([(128 + math.cos(rad) * 34, 62 + math.sin(rad) * 34), (128 + math.cos(rad) * 56, 62 + math.sin(rad) * 56)], fill=rgba(C["gold_glow"]), width=4)
    elif spec["head"] == "sallet":
        draw_smooth_poly(c, [(86, 76), (96, 44), (160, 44), (170, 76), (158, 86), (98, 86)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["obsidian"], width=3)
    elif spec["head"] == "greathelm":
        draw_smooth_poly(c, [(84, 48), (172, 48), (176, 148), (80, 148)], spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=3)
        d.line([(98, 100), (158, 100)], fill=rgba(C["obsidian"]), width=8)
        d.line([(128, 70), (128, 134)], fill=rgba(C["obsidian"]), width=5)

    # Front hood overhang shadow so face sits naturally inside the hood
    if spec["head"] in ("friar_hood", "goggles_hood", "veil"):
        draw_smooth_poly(c, [(74, 152), (82, 54), (128, 34), (174, 54), (182, 152), (166, 142), (156, 68), (128, 56), (100, 68), (90, 142)], spec["robe"], spec["hi"], C["obsidian"], outline=C["obsidian"], width=2, alpha=235)

    # Ornate tarnished brass frame
    d.rounded_rectangle([12, 12, S - 12, S - 12], radius=22, outline=rgba(C["brass_mid"]), width=6)
    d.rounded_rectangle([18, 18, S - 18, S - 18], radius=16, outline=rgba(C["brass_hi"], 170), width=2)
    return apply_painterly_finish(c.resize((128, 128), Image.Resampling.LANCZOS), seed=hash(nid) & 0xFFFF, texture_strength=0.14)


def make_mora_portrait() -> Image.Image:
    S = 256
    c = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(c, "RGBA")
    d.rounded_rectangle([12, 12, S - 12, S - 12], radius=22, fill=(10, 14, 22, 255))
    draw_glow_disc(c, 128, 128, 88, C["cyan_mid"], (10, 14, 22), alpha=190)
    d.ellipse([54, 54, 202, 202], outline=rgba(C["brass_hi"]), width=6)
    d.ellipse([72, 72, 184, 184], outline=rgba(C["brass_mid"]), width=4)
    d.arc([48, 88, 208, 168], 0, 360, fill=rgba(C["gold_glow"]), width=4)
    d.ellipse([108, 108, 148, 148], fill=rgba(C["cyan_hi"]), outline=rgba(C["ivory_hi"]), width=2)
    d.rounded_rectangle([12, 12, S - 12, S - 12], radius=22, outline=rgba(C["brass_mid"]), width=6)
    return apply_painterly_finish(c.resize((128, 128), Image.Resampling.LANCZOS), seed=777)


# ---------------------------------------------------------------------------
# 7. 6-Zone 3-Layer Seamless Parallax + Painterly Title Key Art + World Map Backdrop
# ---------------------------------------------------------------------------
ZONE_BG_SPECS = {
    "bellwether": {"top": (14, 18, 28), "bot": (46, 50, 62), "fog": (92, 96, 104), "sil_far": (24, 26, 36), "sil_mid": (17, 19, 26), "accent": C["amber_hi"], "seed": 11},
    "causeway": {"top": (12, 17, 25), "bot": (38, 48, 58), "fog": (76, 92, 104), "sil_far": (22, 28, 36), "sil_mid": (15, 19, 26), "accent": C["cyan_mid"], "seed": 22},
    "cistern": {"top": (8, 18, 22), "bot": (22, 46, 50), "fog": (44, 88, 86), "sil_far": (14, 28, 32), "sil_mid": (10, 20, 24), "accent": C["rad_glow"], "seed": 33},
    "cloister": {"top": (20, 30, 26), "bot": (54, 74, 58), "fog": (108, 134, 102), "sil_far": (26, 38, 30), "sil_mid": (16, 26, 20), "accent": (176, 224, 136), "seed": 44},
    "meridian": {"top": (22, 18, 34), "bot": (84, 56, 44), "fog": (136, 96, 72), "sil_far": (36, 26, 28), "sil_mid": (22, 16, 18), "accent": C["amber_hi"], "seed": 55},
    "spire": {"top": (12, 16, 34), "bot": (78, 76, 98), "fog": (204, 178, 128), "sil_far": (38, 40, 56), "sil_mid": (22, 24, 34), "accent": C["gold_glow"], "seed": 66},
}


def _texture_masked_stone(img: Image.Image, seed: int, tint: tuple[int, int, int], course_h: int = 24) -> Image.Image:
    """Apply weathered ashlar stone courses & directional erosion noise onto opaque pixels of an architectural layer."""
    arr = np.asarray(img, dtype=np.float32)
    a = arr[..., 3]
    mask = a > 12
    if not np.any(mask):
        return img
    n = fbm_grid(img.width, img.height, scale=28.0, octaves=4, seed=seed, tile_x=True)
    fine = fbm_grid(img.width, img.height, scale=6.0, octaves=2, seed=seed + 91, tile_x=True)
    yy, xx = np.mgrid[0 : img.height, 0 : img.width]
    row_id = yy // course_h
    seam_h = (yy % course_h) == 0
    seam_v = ((xx + (row_id % 2) * 28) % 56) == 0
    mortar = seam_h | seam_v

    rgb = arr[..., :3]
    # Modulate stone color with weathering noise and subtle rim highlight
    stone_mod = (0.76 + n * 0.44 + fine * 0.14)[..., None]
    rgb[mask] = np.clip(rgb[mask] * stone_mod[mask] + np.array(tint, dtype=np.float32) * (n[mask, None] * 0.20), 0, 255)
    rgb[mask & mortar] *= 0.58
    # Bottom atmospheric mist fade for seamless depth blending
    mist_t = np.clip((yy - 500.0) / 220.0, 0.0, 1.0)[..., None]
    rgb[mask] = rgb[mask] * (1.0 - mist_t[mask] * 0.42) + np.array(tint, dtype=np.float32) * (mist_t[mask] * 0.42)

    out = np.concatenate([np.clip(rgb, 0, 255), a[..., None]], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def generate_zone_parallax() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    W, H = 1280, 720
    for zone, sp in ZONE_BG_SPECS.items():
        # 1) SKY — rich volumetric storm clouds & horizon mist
        t = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None, None]
        sky = np.array(sp["top"], dtype=np.float32) * (1.0 - t) + np.array(sp["bot"], dtype=np.float32) * t
        clouds = fbm_grid(W, H, scale=150.0, octaves=5, seed=sp["seed"], tile_x=True)[..., None]
        wisps = fbm_grid(W, H, scale=48.0, octaves=3, seed=sp["seed"] + 7, tile_x=True)[..., None]
        sky = sky * (0.72 + clouds * 0.46) + np.array(sp["fog"], dtype=np.float32) * (clouds * 0.22 + wisps * 0.08)
        sky_img = Image.fromarray(np.concatenate([np.clip(sky, 0, 255).astype(np.uint8), np.full((H, W, 1), 255, dtype=np.uint8)], axis=-1), mode="RGBA")
        if zone in ("bellwether", "spire", "meridian"):
            draw_glow_disc(sky_img, 860 if zone != "spire" else 640, 195, 250, sp["accent"], sp["top"], alpha=115)
        if zone in ("meridian", "spire"):
            d = ImageDraw.Draw(sky_img, "RGBA")
            d.arc([-160, 40, W + 160, 320], 195, 345, fill=rgba(C["gold_glow"], 65), width=2)
        p_sky = BG_DIR / f"bg_{zone}_sky.png"
        save_png(sky_img, p_sky)
        out.append((p_sky, W, H))

        # 2) FAR (1280x720 seamless tile) — misty mountain ridges & biome-specific gothic silhouettes
        far = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d_far = ImageDraw.Draw(far, "RGBA")
        far_col = sp["sil_far"]
        pts_far = [(0, H)]
        for x in range(0, W + 1, 12):
            ang = (x / W) * math.pi * 2.0
            y = 435 - math.sin(ang * 2 + sp["seed"]) * 44 - math.cos(ang * 5) * 26 - math.sin(ang * 9) * 10
            pts_far.append((x, y))
        pts_far.append((W, H))
        d_far.polygon(pts_far, fill=rgba(far_col, 235))
        for i in range(4):
            cx = int((i + 0.5) * (W / 4))
            if zone in ("meridian", "spire"):
                d_far.polygon([(cx - 46, 480), (cx - 18, 225), (cx, 150), (cx + 18, 225), (cx + 46, 480)], fill=rgba(far_col, 245))
                d_far.polygon([(cx - 72, 480), (cx - 52, 310), (cx - 34, 480)], fill=rgba(far_col, 230))
                d_far.polygon([(cx + 34, 480), (cx + 52, 310), (cx + 72, 480)], fill=rgba(far_col, 230))
                d_far.arc([cx - 64, 180, cx + 64, 280], 200, 340, fill=rgba(sp["accent"], 90), width=3)
            elif zone == "cloister":
                d_far.arc([cx - 145, 175, cx + 145, 560], 180, 360, fill=rgba(far_col, 235), width=10)
                d_far.arc([cx - 95, 190, cx + 95, 560], 180, 360, fill=rgba(mix(far_col, C["moss_hi"], 0.3), 180), width=4)
            elif zone == "cistern":
                d_far.ellipse([cx - 74, 260, cx + 74, 408], outline=rgba(far_col, 240), width=12)
                for spk in range(6):
                    a = spk * math.pi / 3
                    d_far.line([(cx + math.cos(a) * 68, 334 + math.sin(a) * 68), (cx - math.cos(a) * 68, 334 - math.sin(a) * 68)], fill=rgba(far_col, 210), width=5)
                draw_glow_disc(far, cx, 334, 62, sp["accent"], far_col, alpha=95)
            else:
                # Gothic Cathedral Nave + Flanking Turrets + Lancet Window Glow
                d_far.polygon([(cx - 52, 490), (cx - 38, 290), (cx - 22, 230), (cx - 10, 290), (cx + 10, 290), (cx + 22, 230), (cx + 38, 290), (cx + 52, 490)], fill=rgba(far_col, 245))
                d_far.polygon([(cx - 18, 290), (cx, 185), (cx + 18, 290)], fill=rgba(far_col, 245))
                d_far.rectangle([cx - 6, 325, cx + 6, 365], fill=rgba(sp["accent"], 150))
                draw_glow_disc(far, cx, 345, 36, sp["accent"], far_col, alpha=95)
        far = _texture_masked_stone(far, sp["seed"] + 50, sp["fog"], course_h=28)
        p_far = BG_DIR / f"bg_{zone}_far.png"
        save_png(far, p_far)
        out.append((p_far, W, H))

        # 3) MID (1280x720 seamless tile) — Sculpted Pointed Gothic Arches, Capitals, Plinths, Chains & Fog
        mid = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d_mid = ImageDraw.Draw(mid, "RGBA")
        span = W // 4  # 320px exact period
        sil = sp["sil_mid"]
        rim = mix(sil, C["stone_light"], 0.30)
        for i in range(4):
            x0 = i * span
            x1 = x0 + span
            xm = x0 + span // 2

            # True Pointed Lancet Gothic Arch (intersecting curves meeting at sharp apex xm)
            arch_pts = [(x0, 178), (x1, 178), (x1, H), (x1 - 26, H), (x1 - 26, 360)]
            for s_i in range(25):
                t_a = s_i / 24.0
                ax = (x1 - 26) * (1 - t_a) + (x0 + 26) * t_a
                # Pointed gothic profile: sharp cusp at t_a = 0.5
                dist_mid = abs(t_a - 0.5) * 2.0  # 0 at apex, 1 at impost
                ay = 222 + (dist_mid ** 1.55) * 138
                arch_pts.append((ax, ay))
            arch_pts.extend([(x0 + 26, 360), (x0 + 26, H), (x0, H)])
            d_mid.polygon(arch_pts, fill=rgba(sil, 245))

            # Upper parapet battlements / coping stone
            d_mid.line([(x0, 178), (x1, 178)], fill=rgba(rim, 220), width=4)
            for bx in range(x0 + 10, x1 - 10, 40):
                d_mid.rectangle([bx, 162, bx + 20, 178], fill=rgba(sil, 245))
                d_mid.line([(bx, 162), (bx + 20, 162)], fill=rgba(rim, 180), width=2)

            # Pier shaft + carved gothic Capital & Base Plinth
            d_mid.rectangle([x0 - 16, 178, x0 + 28, H], fill=rgba(sil, 250))
            d_mid.rectangle([x0 - 22, 348, x0 + 34, 368], fill=rgba(mix(sil, C["stone_mid"], 0.35), 250), outline=rgba(rim, 140), width=2)
            d_mid.rectangle([x0 - 24, H - 56, x0 + 36, H], fill=rgba(sil, 255), outline=rgba(rim, 100), width=2)

            # Decorative gothic spandrel oculi (quatrefoil ring) on either side of apex
            for sx_off in (72, span - 72):
                d_mid.ellipse([x0 + sx_off - 16, 198, x0 + sx_off + 16, 230], outline=rgba(rim, 130), width=3)

            # Chained hanging gothic censer / watcher lantern
            d_mid.line([(xm, 222), (xm, 274)], fill=rgba(C["iron_hi"], 190), width=2)
            for cy in range(228, 272, 8):
                d_mid.ellipse([xm - 2, cy, xm + 2, cy + 5], outline=rgba(rim, 170), width=1)
            draw_glow_disc(mid, xm, 286, 56, sp["accent"], sil, alpha=130)
            d_mid.polygon([(xm - 8, 274), (xm + 8, 274), (xm + 6, 294), (xm, 302), (xm - 6, 294)], fill=rgba(sp["accent"], 240), outline=rgba(C["obsidian"]), width=2)

            # Biome-specific mid-layer details
            if zone == "cloister":
                for vx in (x0 + 48, x1 - 48):
                    d_mid.line([(vx, 280), (vx + 8, 410), (vx - 4, 520)], fill=rgba(C["moss_mid"], 195), width=4)
            elif zone == "cistern":
                d_mid.rectangle([x0 + 36, 186, x1 - 36, 198], fill=rgba(C["rust"], 190))

        mid = _texture_masked_stone(mid, sp["seed"] + 99, sp["fog"], course_h=24)
        p_mid = BG_DIR / f"bg_{zone}_mid.png"
        save_png(mid, p_mid)
        out.append((p_mid, W, H))
    return out


def generate_title_and_map_art() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []
    # 1) Painterly Title Key Art (1280x720) — V4_KEY_ART_GILDED_SERAPH.png mood & composition (Tier 0 spoiler-free)
    W, H = 1280, 720
    t = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None, None]
    sky = np.array((9, 12, 18), dtype=np.float32) * (1.0 - t) + np.array((44, 50, 58), dtype=np.float32) * t
    clouds = fbm_grid(W, H, scale=145.0, octaves=5, seed=404)[..., None]
    wisps = fbm_grid(W, H, scale=42.0, octaves=3, seed=409)[..., None]
    sky = sky * (0.70 + clouds * 0.56) + np.array((86, 94, 102), dtype=np.float32) * (wisps * 0.16)
    title_img = Image.fromarray(np.concatenate([np.clip(sky, 0, 255).astype(np.uint8), np.full((H, W, 1), 255, dtype=np.uint8)], axis=-1), mode="RGBA")
    d = ImageDraw.Draw(title_img, "RGBA")

    # Luminous Golden Seraph & Volumetric God-Rays (NO satellites / NO cyan telemetry lines — pure Tier 0 gothic myth!)
    sx, sy = 875, 212
    draw_glow_disc(title_img, sx, sy, 340, C["gold_glow"], (26, 30, 38), alpha=195)
    # Soft volumetric god-rays via Gaussian-blurred light cones
    rays = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rays, "RGBA")
    for dx, a in [(-310, 26), (-180, 36), (-60, 44), (60, 44), (180, 36), (310, 26)]:
        rd.polygon([(sx, sy + 10), (sx + dx - 56, 620), (sx + dx + 56, 620)], fill=rgba(C["gold_glow"], a))
    rays = rays.filter(ImageFilter.GaussianBlur(radius=14))
    title_img.alpha_composite(rays)

    # Ornate golden halo rings around Seraph
    d.ellipse([sx - 155, sy - 155, sx + 155, sy + 155], outline=rgba(C["gold_glow"], 120), width=2)
    d.ellipse([sx - 44, sy - 86, sx + 44, sy + 2], outline=rgba(C["ivory_hi"], 215), width=3)

    # 4 Luminous Feathered Wings (soft golden glow, no black outline)
    for side in (-1, 1):
        draw_feathered_wing(title_img, sx + side * 14, sy - 10, side, 255.0, 12.0, C["gold_glow"], C["ivory_hi"], C["brass_mid"], plumes=12, outline=None)
        draw_feathered_wing(title_img, sx + side * 12, sy + 18, side, 195.0, -18.0, C["brass_hi"], C["gold_glow"], C["brass_dark"], plumes=9, outline=None)

    # Veiled Golden Seraph figure with flowing robes & outspread arms
    draw_smooth_poly(title_img, [(sx - 10, sy - 42), (sx, sy - 58), (sx + 10, sy - 42), (sx + 14, sy - 14), (sx + 26, sy + 92), (sx + 6, sy + 118), (sx - 10, sy + 104), (sx - 26, sy + 92), (sx - 14, sy - 14)], C["ivory_hi"], (255, 252, 238), C["brass_mid"], outline=None)
    d.line([(sx - 12, sy - 12), (sx - 42, sy + 14)], fill=rgba(C["ivory_hi"], 220), width=6)
    d.line([(sx + 12, sy - 12), (sx + 42, sy + 14)], fill=rgba(C["ivory_hi"], 220), width=6)

    # Distant Mountain Ridge & Walled Gothic Cathedral City
    d.polygon([(380, 535), (510, 445), (650, 495), (840, 420), (1035, 470), (1195, 415), (1280, 475), (1280, 720), (380, 720)], fill=(22, 26, 34, 255))

    city = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(city, "RGBA")
    # Pointed Cathedral spires, flying buttresses, and curved lancet windows (NO rectangular flat boxes!)
    spires = [
        (560, 44, 155), (645, 52, 195), (735, 62, 235),
        (820, 72, 295), (875, 84, 260), (930, 72, 295),
        (1015, 60, 230), (1105, 52, 185), (1190, 48, 150),
    ]
    for cx, w, h in spires:
        top_y = 630 - h
        # Tapered cathedral buttress silhouette
        cd.polygon([(cx - w * 0.62, 720), (cx - w * 0.48, top_y + 24), (cx, top_y - int(w * 1.1)), (cx + w * 0.48, top_y + 24), (cx + w * 0.62, 720)], fill=(24, 27, 35, 255))
        # Flying buttress arches flanking major towers
        if h >= 230:
            cd.arc([cx - w * 1.1, top_y + 50, cx - w * 0.25, top_y + 150], 200, 340, fill=(32, 36, 46, 240), width=6)
            cd.arc([cx + w * 0.25, top_y + 50, cx + w * 1.1, top_y + 150], 200, 340, fill=(32, 36, 46, 240), width=6)
        # Warm glowing pointed gothic lancet windows
        for wy in range(top_y + 42, 575, 38):
            cd.polygon([(cx - 4, wy + 18), (cx - 4, wy + 6), (cx, wy), (cx + 4, wy + 6), (cx + 4, wy + 18)], fill=rgba(C["amber_hi"], 220))
            draw_glow_disc(city, cx, wy + 10, 14, C["amber_hi"], (24, 27, 35), alpha=80)

    # Walled lower town curtain wall with crenellations & round watchtowers
    cd.polygon([(460, 588), (875, 558), (1280, 588), (1280, 720), (460, 720)], fill=(19, 21, 28, 255))
    for bx in range(475, 1270, 26):
        by_wall = int(588 - math.sin((bx - 460) / 820.0 * math.pi) * 28)
        cd.rectangle([bx, by_wall - 10, bx + 14, by_wall + 4], fill=(28, 31, 40, 255))
        if bx % 52 == 0:
            draw_glow_disc(city, bx + 7, by_wall + 14, 16, C["amber_hi"], (19, 21, 28), alpha=155)

    city = _texture_masked_stone(city, 412, (46, 52, 62), course_h=18)
    title_img.alpha_composite(city)

    # Valley mist gradient at base of city
    mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    yy_m = np.linspace(0.0, 1.0, 220, dtype=np.float32)[:, None]
    mist_a = np.clip(np.sin(yy_m * math.pi * 0.75) * 105.0, 0, 255).astype(np.uint8)
    mist_arr = np.zeros((220, W, 4), dtype=np.uint8)
    mist_arr[..., :3] = (46, 52, 60)
    mist_arr[..., 3] = mist_a
    mist.paste(Image.fromarray(mist_arr, mode="RGBA"), (0, 500))
    title_img.alpha_composite(mist)

    # Left Foreground Grounded Stone Gothic Arcade & Parapet (ZERO floating disconnected pieces!)
    fg = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fg, "RGBA")
    # Solid left cathedral pier & grounded gothic arcade spanning down into parapet
    fd.rectangle([0, 0, 118, H], fill=(24, 26, 34, 255))
    fd.rectangle([244, 145, 294, 595], fill=(26, 28, 36, 255))
    # Pointed lancet arch connecting left pier (x=118) to outer pier (x=244)
    arch_p = [(0, 0), (294, 0), (294, 215), (244, 215)]
    for s_i in range(19):
        ta = s_i / 18.0
        ax = 244 * (1 - ta) + 118 * ta
        ay = 112 + (abs(ta - 0.5) * 2.0) ** 1.45 * 103
        arch_p.append((ax, ay))
    arch_p.extend([(118, 215), (118, 560), (0, 560)])
    fd.polygon(arch_p, fill=(24, 26, 34, 255))
    # Stone gargoyle corbel silhouette jutting from outer pier
    fd.polygon([(294, 175), (346, 164), (354, 176), (326, 188), (294, 198)], fill=(32, 34, 42, 255))

    # Foreground sloped stone parapet & carved gothic balusters
    fd.polygon([(0, 540), (545, 588), (545, 720), (0, 720)], fill=(26, 28, 36, 255))
    fd.polygon([(0, 514), (548, 562), (548, 578), (0, 530)], fill=(42, 45, 54, 255))
    for px in range(28, 515, 54):
        py = int(532 + (px / 545.0) * 48)
        fd.polygon([(px, py - 12), (px + 18, py - 10), (px + 16, py + 24), (px - 2, py + 22)], fill=(34, 37, 46, 255))

    fg = _texture_masked_stone(fg, 477, (88, 92, 98), course_h=20)
    title_img.alpha_composite(fg)

    # Articulated Cloaked Pilgrim Knight on parapet holding warm-lit Brass Astrolabe
    kx, ky = 296.0, 584.0
    # Tattered flowing cloak with layered folds
    draw_smooth_poly(title_img, [(kx - 28, ky - 154), (kx - 178, ky + 66), (kx - 124, ky + 48), (kx - 88, ky + 74), (kx - 38, ky + 38), (kx + 18, ky - 78)], (38, 34, 32), (82, 74, 66), C["obsidian"], outline=C["obsidian"], width=2)
    d.line([(kx - 42, ky - 115), (kx - 135, ky + 38)], fill=rgba(C["obsidian"], 140), width=5)
    d.line([(kx - 24, ky - 96), (kx - 90, ky + 52)], fill=rgba(C["brass_mid"], 75), width=2)
    # Armored torso + layered steel pauldron + leather waist belt & scabbard
    draw_smooth_poly(title_img, [(kx - 28, ky - 166), (kx + 28, ky - 166), (kx + 20, ky - 56), (kx - 24, ky - 56)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["obsidian"], width=2)
    draw_smooth_poly(title_img, [(kx - 24, ky - 58), (kx + 20, ky - 58), (kx + 26, ky + 6), (kx - 28, ky + 6)], (48, 42, 38), (82, 72, 64), C["obsidian"])
    d.line([(kx - 26, ky - 56), (kx + 22, ky - 46)], fill=rgba(C["leather_mid"]), width=7)
    d.line([(kx - 18, ky - 38), (kx - 76, ky + 52)], fill=rgba(C["steel_dark"]), width=6)
    d.ellipse([kx - 36, ky - 174, kx + 18, ky - 124], fill=rgba(C["steel_mid"]), outline=rgba(C["obsidian"]), width=2)
    # Hooded head facing right toward Seraph
    draw_smooth_poly(title_img, [(kx - 26, ky - 210), (kx + 4, ky - 222), (kx + 28, ky - 196), (kx + 22, ky - 162), (kx - 24, ky - 162)], (46, 42, 40), (92, 82, 74), C["obsidian"], outline=C["obsidian"], width=2)
    # Raised arm & glowing Brass Astrolabe (warm gold/subtle cyan inner jewel)
    d.line([(kx + 16, ky - 140), (kx + 64, ky - 134)], fill=rgba(C["steel_mid"]), width=16)
    draw_glow_disc(title_img, kx + 86, ky - 152, 64, C["gold_glow"], (24, 28, 36), alpha=175)
    d.ellipse([kx + 54, ky - 184, kx + 118, ky - 120], outline=rgba(C["brass_hi"]), width=5)
    d.ellipse([kx + 64, ky - 174, kx + 108, ky - 130], outline=rgba(C["gold_glow"]), width=3)
    d.ellipse([kx + 77, ky - 161, kx + 95, ky - 143], fill=rgba(C["cyan_hi"], 230))

    # Diagonal storm rain streaks
    for rx in range(20, W, 38):
        ry = (rx * 41) % H
        d.line([(rx, ry), (rx - 14, ry + 52)], fill=(195, 218, 240, 48), width=1)

    p_title = BG_DIR / "title_seraph_key.png"
    save_png(title_img, p_title)
    out.append((p_title, W, H))

    # 2) Detailed Gothic Vertical Section World Map Backdrop (1024x640)
    MW, MH = 1024, 640
    bg = np.full((MH, MW, 4), (13, 17, 25, 255), dtype=np.uint8)
    noise = fbm_grid(MW, MH, scale=96.0, octaves=3, seed=888)
    bg[..., 0] = np.clip(12 + noise * 15, 0, 255).astype(np.uint8)
    bg[..., 1] = np.clip(16 + noise * 18, 0, 255).astype(np.uint8)
    bg[..., 2] = np.clip(24 + noise * 24, 0, 255).astype(np.uint8)
    map_img = Image.fromarray(bg, mode="RGBA")
    md = ImageDraw.Draw(map_img, "RGBA")

    md.line([(56, 84), (56, 560)], fill=rgba(C["brass_mid"], 160), width=2)
    for ey in range(96, 580, 80):
        md.line([(48, ey), (64, ey)], fill=rgba(C["brass_hi"], 190), width=2)
        md.line([(72, ey), (MW - 72, ey)], fill=rgba(C["brass_mid"], 34), width=1)

    md.arc([120, -40, 904, 150], 10, 170, fill=rgba(C["cyan_mid"], 75), width=2)
    for sx in range(80, 960, 48):
        sy = 46 + (sx * 19) % 72
        md.ellipse([sx, sy, sx + 2, sy + 2], fill=rgba(C["ivory"], 120))

    draw_smooth_poly(map_img, [(100, 470), (240, 320), (390, 220), (470, 115), (555, 115), (650, 225), (810, 320), (925, 470), (925, 595), (100, 595)], (24, 27, 36), (38, 42, 54), (14, 16, 22))
    draw_smooth_poly(map_img, [(260, 490), (760, 490), (780, 575), (240, 575)], (14, 26, 34), (20, 38, 46), (10, 16, 22), outline=C["brass_dark"], width=2)
    draw_glow_disc(map_img, 420, 545, 72, C["cyan_mid"], (14, 26, 34), alpha=95)
    for wx in (380, 455):
        md.ellipse([wx - 24, 515, wx + 24, 563], outline=rgba(C["steel_hi"], 140), width=3)
    draw_glow_disc(map_img, 512, 395, 85, C["amber_hi"], (24, 27, 36), alpha=90)
    md.arc([432, 340, 592, 460], 180, 360, fill=rgba(C["brass_hi"], 165), width=5)
    md.rectangle([135, 275, 375, 290], fill=rgba(C["stone_mid"], 185))
    for ax in range(135, 365, 58):
        md.rectangle([ax, 275, ax + 12, 365], fill=rgba(C["stone_mid"], 175))
        md.arc([ax + 6, 285, ax + 64, 345], 180, 360, fill=rgba(C["stone_light"], 165), width=5)
    draw_glow_disc(map_img, 785, 330, 88, C["moss_hi"], (24, 27, 36), alpha=105)
    md.arc([685, 225, 895, 425], 180, 360, fill=rgba(C["moss_hi"], 175), width=5)
    md.arc([720, 235, 860, 425], 180, 360, fill=rgba(C["ivory"], 95), width=2)
    draw_smooth_poly(map_img, [(455, 195), (485, 125), (512, 68), (538, 125), (568, 195)], (44, 48, 62), (76, 82, 102), (24, 27, 36), outline=C["brass_hi"], width=2)
    draw_smooth_poly(map_img, [(430, 195), (446, 145), (462, 195)], (38, 42, 54), (62, 68, 82), (20, 22, 30), outline=C["brass_mid"], width=1)
    draw_smooth_poly(map_img, [(562, 195), (578, 145), (594, 195)], (38, 42, 54), (62, 68, 82), (20, 22, 30), outline=C["brass_mid"], width=1)

    md.rectangle([20, 20, MW - 20, MH - 20], outline=rgba(C["brass_mid"], 210), width=4)
    md.rectangle([28, 28, MW - 28, MH - 28], outline=rgba(C["brass_hi"], 120), width=1)
    md.ellipse([MW - 110, MH - 110, MW - 46, MH - 46], outline=rgba(C["brass_hi"], 175), width=2)
    md.line([(MW - 78, MH - 118), (MW - 78, MH - 38)], fill=rgba(C["brass_hi"], 200), width=2)
    md.line([(MW - 118, MH - 78), (MW - 38, MH - 78)], fill=rgba(C["brass_hi"], 200), width=2)

    p_map = UI_DIR / "world_map_backdrop.png"
    save_png(map_img, p_map)
    out.append((p_map, MW, MH))
    return out


# ---------------------------------------------------------------------------
# 8. World Props, Combat VFX Sheets, Particles & UI Icons
# ---------------------------------------------------------------------------
def generate_props_vfx_ui() -> list[tuple[Path, int, int]]:
    out: list[tuple[Path, int, int]] = []

    c = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    draw_glow_disc(c, 40, 40, 32, C["gold_glow"], C["obsidian"], alpha=165)
    d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(40, 12), (56, 36), (48, 66), (32, 66), (24, 36)], C["brass_mid"], C["gold_glow"], C["brass_dark"], outline=C["ivory_hi"], width=2)
    d.ellipse([33, 32, 47, 46], fill=rgba(C["cyan_hi"]))
    p = PROP_DIR / "prop_relic.png"; save_png(apply_painterly_finish(c.resize((40, 40), Image.Resampling.LANCZOS)), p); out.append((p, 40, 40))

    c = Image.new("RGBA", (88, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(18, 12), (70, 12), (76, 68), (12, 68)], C["stone_dark"], C["stone_mid"], C["obsidian"], outline=C["cyan_mid"], width=2)
    for ry in (24, 36, 48): d.line([(24, ry), (64, ry)], fill=rgba(C["cyan_hi"], 210), width=3)
    p = PROP_DIR / "prop_tablet.png"; save_png(apply_painterly_finish(c.resize((44, 40), Image.Resampling.LANCZOS)), p); out.append((p, 44, 40))

    c = Image.new("RGBA", (176, 208), (0, 0, 0, 0))
    draw_glow_disc(c, 88, 66, 64, C["cyan_mid"], C["obsidian"], alpha=165); d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(36, 196), (140, 196), (126, 118), (50, 118)], C["stone_mid"], C["stone_light"], C["stone_dark"], outline=C["obsidian"], width=3)
    draw_smooth_poly(c, [(48, 118), (128, 118), (118, 84), (58, 84)], C["brass_mid"], C["brass_hi"], C["brass_dark"], outline=C["obsidian"], width=3)
    d.ellipse([48, 22, 128, 102], outline=rgba(C["brass_hi"]), width=5); d.ellipse([72, 46, 104, 78], fill=rgba(C["cyan_hi"]))
    p = PROP_DIR / "prop_l07_console.png"; save_png(apply_painterly_finish(c.resize((88, 104), Image.Resampling.LANCZOS)), p); out.append((p, 88, 104))

    c = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    draw_glow_disc(c, 48, 48, 38, C["gold_glow"], C["obsidian"], alpha=165); d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(24, 72), (72, 72), (66, 86), (30, 86)], C["stone_mid"], C["stone_light"], C["stone_dark"])
    draw_weapon_in_hand(d, c, "wayfarer_longsword", 48, 22, 90, scale=0.95, glow=C["gold_glow"])
    p = PROP_DIR / "prop_weapon_pickup.png"; save_png(apply_painterly_finish(c.resize((48, 48), Image.Resampling.LANCZOS)), p); out.append((p, 48, 48))

    c = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    draw_glow_disc(c, 48, 48, 38, C["cyan_mid"], C["obsidian"], alpha=175); d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(24, 24), (72, 20), (74, 72), (26, 76)], C["crimson_deep"], C["brass_hi"], C["obsidian"], outline=C["brass_hi"], width=3)
    d.ellipse([38, 38, 58, 58], outline=rgba(C["cyan_hi"]), width=3)
    p = PROP_DIR / "prop_rite_pickup.png"; save_png(apply_painterly_finish(c.resize((48, 48), Image.Resampling.LANCZOS)), p); out.append((p, 48, 48))

    strip = Image.new("RGBA", (88, 64), (0, 0, 0, 0))
    for fidx in range(2):
        c = Image.new("RGBA", (88, 128), (0, 0, 0, 0)); d = ImageDraw.Draw(c, "RGBA")
        draw_smooth_poly(c, [(18, 96), (70, 96), (76, 122), (12, 122)], C["iron_dark"], C["iron_mid"], C["obsidian"], outline=C["brass_mid"], width=3)
        ang = -125 if fidx == 0 else -55
        tx, ty = 44 + math.cos(math.radians(ang)) * 68, 98 + math.sin(math.radians(ang)) * 68
        d.line([(44, 98), (tx, ty)], fill=rgba(C["brass_hi"] if fidx else C["iron_hi"]), width=7)
        d.ellipse([tx - 8, ty - 8, tx + 8, ty + 8], fill=rgba(C["gold_glow"] if fidx else C["brass_dark"]))
        strip.paste(apply_painterly_finish(c.resize((44, 64), Image.Resampling.LANCZOS)), (fidx * 44, 0))
    p = PROP_DIR / "prop_shortcut_lever.png"; save_png(strip, p); out.append((p, 88, 64))

    # VFX Sheets
    slash_sheet = Image.new("RGBA", (768, 128), (0, 0, 0, 0))
    for i in range(6):
        f = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        a0 = -125 + i * 28; a1 = a0 + 135 - i * 12; alpha = int(255 * math.sin((i + 1) / 7 * math.pi))
        draw_slash_arc(f, 128, 128, 96, 82, a0, a1, C["ivory_hi"], C["gold_glow"] if i < 3 else C["cyan_hi"], thickness=24.0 - i * 2.5, alpha=alpha)
        slash_sheet.paste(f.resize((128, 128), Image.Resampling.LANCZOS), (i * 128, 0))
    p = SPRITE_DIR / "vfx_slash_sheet.png"; save_png(slash_sheet, p); out.append((p, 768, 128))

    parry_sheet = Image.new("RGBA", (480, 96), (0, 0, 0, 0))
    for i in range(5):
        f = Image.new("RGBA", (192, 192), (0, 0, 0, 0)); r = 24 + i * 16; alpha = max(60, 255 - i * 45)
        draw_glow_disc(f, 96, 96, r + 14, C["cyan_hi"], C["gold_glow"], alpha=alpha); d = ImageDraw.Draw(f, "RGBA")
        d.ellipse([96 - r, 96 - r, 96 + r, 96 + r], outline=rgba(C["ivory_hi"], alpha), width=6)
        for k in range(8):
            ang = k * math.pi / 4 + i * 0.15
            d.line([(96 + math.cos(ang) * r * 0.5, 96 + math.sin(ang) * r * 0.5), (96 + math.cos(ang) * (r + 18), 96 + math.sin(ang) * (r + 18))], fill=rgba(C["gold_glow"], alpha), width=4)
        parry_sheet.paste(f.resize((96, 96), Image.Resampling.LANCZOS), (i * 96, 0))
    p = SPRITE_DIR / "vfx_parry_burst.png"; save_png(parry_sheet, p); out.append((p, 480, 96))

    rip_sheet = Image.new("RGBA", (768, 128), (0, 0, 0, 0))
    for i in range(6):
        f = Image.new("RGBA", (256, 256), (0, 0, 0, 0)); alpha = max(55, 255 - i * 38)
        draw_glow_disc(f, 128, 128, 92 - i * 6, C["gold_glow"], C["crimson_mid"], alpha=alpha); d = ImageDraw.Draw(f, "RGBA")
        span = 30 + i * 16
        d.line([(128 - span, 128 - span), (128 + span, 128 + span)], fill=rgba(C["ivory_hi"], alpha), width=max(2, 14 - i * 2))
        d.line([(128 - span, 128 + span), (128 + span, 128 - span)], fill=rgba(C["crimson_hi"], alpha), width=max(2, 10 - i))
        rip_sheet.paste(f.resize((128, 128), Image.Resampling.LANCZOS), (i * 128, 0))
    p = SPRITE_DIR / "vfx_riposte_flash.png"; save_png(rip_sheet, p); out.append((p, 768, 128))

    plunge_sheet = Image.new("RGBA", (640, 64), (0, 0, 0, 0))
    for i in range(4):
        f = Image.new("RGBA", (320, 128), (0, 0, 0, 0)); d = ImageDraw.Draw(f, "RGBA"); w = 48 + i * 34; alpha = max(60, 245 - i * 50)
        d.arc([160 - w, 86 - i * 8, 160 + w, 124], 180, 360, fill=rgba(C["gold_glow"], alpha), width=max(3, 14 - i * 2))
        d.ellipse([160 - w * 0.7, 98, 160 + w * 0.7, 120], outline=rgba(C["cyan_hi"], alpha), width=4)
        plunge_sheet.paste(f.resize((160, 64), Image.Resampling.LANCZOS), (i * 160, 0))
    p = SPRITE_DIR / "vfx_plunge_shockwave.png"; save_png(plunge_sheet, p); out.append((p, 640, 64))

    bolt_sheet = Image.new("RGBA", (192, 48), (0, 0, 0, 0))
    for i in range(4):
        f = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
        draw_glow_disc(f, 62, 48, 28 + (i % 2) * 4, C["cyan_hi"], C["cyan_deep"], alpha=220); d = ImageDraw.Draw(f, "RGBA")
        d.polygon([(12, 48), (64, 34), (86, 48), (64, 62)], fill=rgba(C["ivory_hi"], 245))
        bolt_sheet.paste(f.resize((48, 48), Image.Resampling.LANCZOS), (i * 48, 0))
    p = SPRITE_DIR / "vfx_projectile_bolt.png"; save_png(bolt_sheet, p); out.append((p, 192, 48))

    # Core Sprites & Particles
    c = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); draw_glow_disc(c, 32, 32, 28, C["gold_glow"], C["amber_deep"], alpha=125)
    draw_smooth_poly(c, [(32, 6), (50, 22), (42, 58), (20, 50), (14, 24)], C["brass_hi"], C["ivory_hi"], C["brass_dark"])
    p = SPRITE_DIR / "particle_shard_gold.png"; save_png(c.resize((32, 32), Image.Resampling.LANCZOS), p); out.append((p, 32, 32))

    c = Image.new("RGBA", (48, 48), (0, 0, 0, 0)); draw_glow_disc(c, 24, 24, 22, C["cyan_hi"], C["cyan_deep"], alpha=215); d = ImageDraw.Draw(c, "RGBA")
    d.line([(24, 4), (24, 44)], fill=rgba(C["ivory_hi"]), width=4); d.line([(4, 24), (44, 24)], fill=rgba(C["ivory_hi"]), width=4)
    p = SPRITE_DIR / "particle_spark_cyan.png"; save_png(c.resize((24, 24), Image.Resampling.LANCZOS), p); out.append((p, 24, 24))

    c = Image.new("RGBA", (32, 32), (0, 0, 0, 0)); draw_glow_disc(c, 16, 16, 15, C["gold_glow"], C["crimson_mid"], alpha=240)
    p = SPRITE_DIR / "particle_ember.png"; save_png(c.resize((16, 16), Image.Resampling.LANCZOS), p); out.append((p, 16, 16))

    c = Image.new("RGBA", (16, 48), (0, 0, 0, 0)); d = ImageDraw.Draw(c, "RGBA")
    d.line([(12, 2), (3, 45)], fill=(184, 214, 240, 210), width=2)
    p = SPRITE_DIR / "particle_rain.png"; save_png(c, p); out.append((p, 16, 48))

    fg = fbm_grid(64, 192, scale=18.0, octaves=4, seed=5101)
    yy, xx = np.mgrid[0:192, 0:64]
    alpha = np.clip((0.35 + fg * 0.65) * np.clip(np.minimum(xx, 63 - xx) / 16.0, 0.0, 1.0) * (np.sin((yy / 191.0) * math.pi) ** 0.35) * 235, 0, 255).astype(np.uint8)
    rgb = np.zeros((192, 64, 3), dtype=np.uint8)
    rgb[..., 0] = np.clip(40 + fg * 195, 0, 255).astype(np.uint8)
    rgb[..., 1] = np.clip(34 + fg * 158, 0, 255).astype(np.uint8)
    rgb[..., 2] = np.clip(28 + fg * 94, 0, 255).astype(np.uint8)
    p = SPRITE_DIR / "fog_gate.png"; save_png(Image.fromarray(np.concatenate([rgb, alpha[..., None]], axis=-1), mode="RGBA"), p); out.append((p, 64, 192))

    c = Image.new("RGBA", (128, 192), (0, 0, 0, 0)); draw_glow_disc(c, 64, 56, 56, C["gold_glow"], C["amber_deep"], alpha=190)
    draw_smooth_poly(c, [(28, 168), (100, 168), (104, 188), (24, 188)], C["stone_mid"], C["stone_light"], C["stone_dark"], outline=C["obsidian"], width=2)
    draw_smooth_poly(c, [(54, 102), (74, 102), (80, 168), (48, 168)], C["iron_mid"], C["iron_hi"], C["iron_dark"], outline=C["obsidian"], width=2)
    draw_smooth_poly(c, [(24, 74), (104, 74), (90, 102), (38, 102)], C["iron_dark"], C["brass_hi"], C["obsidian"], outline=C["brass_mid"], width=3)
    draw_smooth_poly(c, [(42, 74), (64, 20), (86, 74)], C["amber_hi"], C["gold_glow"], C["crimson_hi"])
    p = SPRITE_DIR / "altar_brazier.png"; save_png(apply_painterly_finish(c.resize((64, 96), Image.Resampling.LANCZOS)), p); out.append((p, 64, 96))

    c = Image.new("RGBA", (128, 192), (0, 0, 0, 0)); draw_glow_disc(c, 64, 64, 52, C["cyan_mid"], C["cyan_deep"], alpha=155); d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(30, 164), (98, 164), (104, 188), (24, 188)], C["stone_dark"], C["stone_mid"], C["obsidian"], outline=C["obsidian"], width=2)
    draw_smooth_poly(c, [(52, 98), (76, 98), (82, 164), (46, 164)], C["iron_mid"], C["brass_mid"], C["iron_dark"])
    d.ellipse([28, 28, 100, 100], outline=rgba(C["brass_hi"]), width=5); d.ellipse([48, 48, 80, 80], fill=rgba(C["cyan_hi"]))
    p = SPRITE_DIR / "relay_anchor.png"; save_png(apply_painterly_finish(c.resize((64, 96), Image.Resampling.LANCZOS)), p); out.append((p, 64, 96))

    c = Image.new("RGBA", (256, 256), (0, 0, 0, 0)); draw_glow_disc(c, 128, 128, 118, C["gold_glow"], C["amber_deep"], alpha=110); d = ImageDraw.Draw(c, "RGBA")
    d.ellipse([42, 42, 214, 214], outline=rgba(C["brass_hi"]), width=8); d.ellipse([64, 64, 192, 192], outline=rgba(C["gold_glow"]), width=4)
    for k in range(12):
        ang = k * math.pi / 6; r1 = 124 if k % 3 == 0 else 108
        d.line([(128 + math.cos(ang) * 86, 128 + math.sin(ang) * 86), (128 + math.cos(ang) * r1, 128 + math.sin(ang) * r1)], fill=rgba(C["gold_glow"]), width=6)
    p = SPRITE_DIR / "seraph_halo.png"; save_png(c.resize((128, 128), Image.Resampling.LANCZOS), p); out.append((p, 128, 128))

    # UI Icons (64x64)
    for uid in ("icon_chalice", "icon_remnant", "icon_map", "icon_equip", "icon_altar", "crest_brass_frame"):
        c = Image.new("RGBA", (128, 128), (0, 0, 0, 0)); d = ImageDraw.Draw(c, "RGBA")
        if uid == "icon_chalice":
            draw_glow_disc(c, 64, 52, 42, C["crimson_hi"], C["obsidian"], alpha=145)
            draw_smooth_poly(c, [(36, 28), (92, 28), (78, 66), (50, 66)], C["brass_hi"], C["gold_glow"], C["brass_dark"], outline=C["obsidian"], width=3)
            d.rectangle([58, 66, 70, 96], fill=rgba(C["brass_mid"]), outline=rgba(C["obsidian"]), width=2)
            draw_smooth_poly(c, [(40, 96), (88, 96), (94, 110), (34, 110)], C["brass_hi"], C["gold_glow"], C["brass_dark"], outline=C["obsidian"], width=2)
            d.ellipse([54, 40, 74, 58], fill=rgba(C["crimson_hi"]))
        elif uid == "icon_remnant":
            draw_glow_disc(c, 64, 64, 48, C["gold_glow"], C["amber_deep"], alpha=175)
            draw_smooth_poly(c, [(64, 16), (92, 54), (64, 112), (36, 54)], C["amber_hi"], C["ivory_hi"], C["brass_dark"], outline=C["gold_glow"], width=3)
        elif uid == "icon_map":
            draw_smooth_poly(c, [(22, 30), (106, 24), (102, 102), (26, 98)], (152, 134, 102), C["ivory"], (96, 82, 60), outline=C["brass_dark"], width=3)
            d.ellipse([48, 48, 80, 80], outline=rgba(C["brass_dark"]), width=3)
            d.line([(64, 40), (64, 88)], fill=rgba(C["crimson_mid"]), width=3); d.line([(40, 64), (88, 64)], fill=rgba(C["crimson_mid"]), width=3)
        elif uid == "icon_equip":
            draw_smooth_poly(c, [(32, 26), (96, 26), (92, 74), (64, 106), (36, 74)], C["steel_mid"], C["steel_hi"], C["steel_dark"], outline=C["brass_hi"], width=4)
            draw_weapon_in_hand(d, c, "wayfarer_longsword", 34, 96, -45, scale=1.15)
        elif uid == "icon_altar":
            draw_glow_disc(c, 64, 56, 46, C["amber_hi"], C["crimson_deep"], alpha=175)
            draw_smooth_poly(c, [(42, 78), (86, 78), (78, 104), (50, 104)], C["iron_mid"], C["brass_hi"], C["iron_dark"], outline=C["obsidian"], width=2)
            draw_smooth_poly(c, [(44, 78), (64, 22), (84, 78)], C["amber_hi"], C["gold_glow"], C["crimson_hi"])
        elif uid == "crest_brass_frame":
            d.rounded_rectangle([8, 8, 120, 120], radius=16, outline=rgba(C["brass_mid"]), width=8)
            d.rounded_rectangle([16, 16, 112, 112], radius=10, outline=rgba(C["brass_hi"]), width=3)
            for cx, cy in [(14, 14), (114, 14), (14, 114), (114, 114)]:
                d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=rgba(C["gold_glow"]), outline=rgba(C["obsidian"]), width=2)
        p = UI_DIR / f"{uid}.png"; save_png(apply_painterly_finish(c.resize((64, 64), Image.Resampling.LANCZOS)), p); out.append((p, 64, 64))

    # Notice Crest Icon (96x96)
    c = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    draw_glow_disc(c, 96, 96, 82, C["brass_mid"], C["obsidian"], alpha=165)
    d = ImageDraw.Draw(c, "RGBA")
    draw_smooth_poly(c, [(42, 32), (150, 32), (160, 154), (96, 174), (32, 154)], C["stone_dark"], C["stone_mid"], C["obsidian"], outline=C["brass_hi"], width=5)
    draw_smooth_poly(c, [(56, 46), (136, 46), (144, 142), (96, 158), (48, 142)], (22, 24, 34), C["stone_dark"], C["obsidian"], outline=C["brass_mid"], width=3)
    d.ellipse([76, 62, 116, 102], outline=rgba(C["gold_glow"]), width=4)
    d.line([(96, 52), (96, 134)], fill=rgba(C["gold_glow"]), width=5)
    d.line([(68, 82), (124, 82)], fill=rgba(C["brass_hi"]), width=4)
    d.ellipse([88, 74, 104, 90], fill=rgba(C["cyan_hi"]), outline=rgba(C["ivory_hi"]), width=2)
    p = UI_DIR / "icon_notice.png"
    save_png(apply_painterly_finish(c.resize((96, 96), Image.Resampling.LANCZOS), seed=901), p)
    out.append((p, 96, 96))

    # 10 Bespoke Rite Icons (96x96)
    rites_dir = UI_DIR / "rites"
    rites_dir.mkdir(parents=True, exist_ok=True)
    rite_ids = (
        "rite_bell_pulse",
        "rite_golden_mend",
        "rite_starlight_lance",
        "rite_veil_shatter",
        "rite_iron_vow",
        "rite_veil_step",
        "rite_cistern_ward",
        "rite_prism_volley",
        "rite_sunburst_cleave",
        "rite_abyssal_choir",
    )
    for ridx, rid in enumerate(rite_ids):
        c = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        d = ImageDraw.Draw(c, "RGBA")
        # Medallion gothic backing
        draw_smooth_poly(c, [(96, 12), (166, 46), (178, 124), (132, 178), (60, 178), (14, 124), (26, 46)], (18, 19, 26), (34, 38, 48), C["obsidian"], outline=C["brass_mid"], width=4)
        if rid == "rite_bell_pulse":
            draw_glow_disc(c, 96, 96, 72, C["gold_glow"], C["amber_deep"], alpha=165)
            for rad_r in (46, 62, 76):
                d.ellipse([96 - rad_r, 96 - rad_r, 96 + rad_r, 96 + rad_r], outline=rgba(C["cyan_hi"] if rad_r == 76 else C["gold_glow"], 190), width=3)
            draw_smooth_poly(c, [(80, 48), (112, 48), (128, 118), (64, 118)], C["brass_mid"], C["gold_glow"], C["brass_dark"], outline=C["ivory_hi"], width=3)
            d.ellipse([88, 118, 104, 134], fill=rgba(C["cyan_hi"]))
        elif rid == "rite_golden_mend":
            draw_glow_disc(c, 96, 96, 76, C["gold_glow"], C["amber_deep"], alpha=195)
            draw_smooth_poly(c, [(64, 58), (128, 58), (112, 104), (80, 104)], C["brass_hi"], C["ivory_hi"], C["brass_dark"], outline=C["obsidian"], width=3)
            d.rectangle([90, 104, 102, 136], fill=rgba(C["brass_mid"]), outline=rgba(C["obsidian"]), width=2)
            draw_smooth_poly(c, [(68, 136), (124, 136), (132, 150), (60, 150)], C["brass_hi"], C["gold_glow"], C["brass_dark"])
            d.line([(96, 26), (96, 72)], fill=rgba(C["ivory_hi"]), width=5)
            d.line([(74, 48), (118, 48)], fill=rgba(C["ivory_hi"]), width=5)
        elif rid == "rite_starlight_lance":
            draw_glow_disc(c, 96, 96, 72, C["cyan_hi"], C["indigo_dark"], alpha=175)
            d.ellipse([48, 48, 144, 144], outline=rgba(C["brass_hi"]), width=4)
            draw_smooth_poly(c, [(32, 156), (138, 46), (160, 32), (146, 54)], C["cyan_hi"], C["ivory_hi"], C["cyan_mid"], outline=C["ivory_hi"], width=2)
            d.ellipse([84, 84, 108, 108], outline=rgba(C["gold_glow"]), width=3)
        elif rid == "rite_veil_shatter":
            draw_glow_disc(c, 96, 96, 76, C["cyan_mid"], C["crimson_deep"], alpha=185)
            draw_smooth_poly(c, [(52, 40), (92, 54), (78, 128), (38, 106)], C["brass_hi"], C["gold_glow"], C["brass_dark"], outline=C["cyan_hi"], width=3)
            draw_smooth_poly(c, [(106, 36), (154, 62), (142, 136), (102, 114)], C["steel_hi"], C["cyan_hi"], C["cyan_deep"], outline=C["ivory_hi"], width=3)
            d.line([(96, 26), (86, 86), (108, 102), (92, 162)], fill=rgba(C["cyan_hi"]), width=5)
        elif rid == "rite_iron_vow":
            draw_glow_disc(c, 96, 110, 68, C["amber_hi"], C["iron_dark"], alpha=165)
            draw_smooth_poly(c, [(38, 136), (154, 136), (142, 158), (50, 158)], C["stone_mid"], C["stone_light"], C["stone_dark"], outline=C["obsidian"], width=3)
            draw_smooth_poly(c, [(88, 46), (104, 46), (102, 140), (90, 140)], C["steel_hi"], C["ivory_hi"], C["steel_dark"], outline=C["obsidian"], width=3)
            d.line([(66, 62), (126, 62)], fill=rgba(C["brass_hi"]), width=8)
            d.line([(96, 28), (96, 56)], fill=rgba(C["leather_mid"]), width=8)
        elif rid == "rite_veil_step":
            draw_glow_disc(c, 96, 96, 70, C["violet_hi"], C["cyan_deep"], alpha=180)
            draw_slash_arc(c, 96, 96, 64, 52, -135, 35, C["cyan_hi"], C["violet_hi"], thickness=14, alpha=235)
            draw_smooth_poly(c, [(50, 136), (92, 54), (134, 128), (96, 114)], C["violet_dark"], C["violet_hi"], C["obsidian"], outline=C["cyan_hi"], width=3)
        elif rid == "rite_cistern_ward":
            draw_glow_disc(c, 96, 96, 72, C["rad_glow"], C["cyan_deep"], alpha=170)
            draw_smooth_poly(c, [(48, 38), (144, 38), (138, 108), (96, 158), (54, 108)], C["steel_mid"], C["steel_hi"], C["iron_dark"], outline=C["brass_hi"], width=5)
            d.ellipse([72, 66, 120, 114], outline=rgba(C["rad_glow"]), width=4)
            d.line([(96, 54), (96, 130)], fill=rgba(C["brass_hi"]), width=4)
        elif rid == "rite_prism_volley":
            draw_glow_disc(c, 96, 96, 72, C["cyan_hi"], C["indigo_mid"], alpha=185)
            draw_smooth_poly(c, [(42, 122), (76, 58), (110, 122)], C["brass_hi"], C["ivory_hi"], C["brass_dark"], outline=C["cyan_hi"], width=3)
            for ty in (44, 88, 134):
                d.line([(82, 92), (160, ty)], fill=rgba(C["cyan_hi"]), width=6)
                d.line([(86, 92), (156, ty)], fill=rgba(C["ivory_hi"]), width=2)
        elif rid == "rite_sunburst_cleave":
            draw_glow_disc(c, 96, 96, 78, C["gold_glow"], C["crimson_mid"], alpha=205)
            draw_slash_arc(c, 96, 98, 68, 60, -165, 25, C["gold_glow"], C["crimson_hi"], thickness=18, alpha=245)
            for k in range(7):
                ang = math.radians(-140 + k * 42)
                d.line([(96 + math.cos(ang) * 26, 96 + math.sin(ang) * 26), (96 + math.cos(ang) * 70, 96 + math.sin(ang) * 70)], fill=rgba(C["ivory_hi"]), width=4)
        elif rid == "rite_abyssal_choir":
            draw_glow_disc(c, 96, 96, 76, C["crimson_hi"], C["violet_dark"], alpha=190)
            draw_smooth_poly(c, [(70, 140), (122, 140), (134, 68), (58, 68)], C["crimson_deep"], C["crimson_mid"], C["obsidian"], outline=C["brass_hi"], width=3)
            for rad_r in (48, 68):
                d.arc([96 - rad_r, 96 - rad_r, 96 + rad_r, 96 + rad_r], 18, 162, fill=rgba(C["crimson_hi"]), width=5)
                d.arc([96 - rad_r, 96 - rad_r, 96 + rad_r, 96 + rad_r], 198, 342, fill=rgba(C["violet_hi"]), width=4)

        # Ornate outer brass corners
        d.rounded_rectangle([14, 14, 178, 178], radius=24, outline=rgba(C["brass_mid"], 210), width=4)
        p_rite = rites_dir / f"{rid}.png"
        save_png(apply_painterly_finish(c.resize((96, 96), Image.Resampling.LANCZOS), seed=1200 + ridx), p_rite)
        out.append((p_rite, 96, 96))

    return out


# ---------------------------------------------------------------------------
# Main Pipeline & PNG Magic Verification
# ---------------------------------------------------------------------------
def verify_png(path: Path, exp_w: int, exp_h: int) -> int:
    data = path.read_bytes()
    if len(data) < 32 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise RuntimeError(f"Invalid PNG magic header: {path}")
    w = int.from_bytes(data[16:20], "big")
    h = int.from_bytes(data[20:24], "big")
    if w != exp_w or h != exp_h:
        raise RuntimeError(f"PNG dimension mismatch on {path}: got {w}x{h}, expected {exp_w}x{exp_h}")
    return len(data)


def main() -> int:
    only: set[str] = set()
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        only = {arg.strip().lower() for arg in sys.argv[idx + 1 :] if not arg.startswith("--")}

    outputs: list[tuple[Path, int, int]] = []
    if not only or "tilesets" in only:
        outputs.extend(generate_all_tilesets())
    if not only or "characters" in only:
        outputs.extend(generate_player_sheets())
    if not only or "weapons" in only:
        outputs.extend(generate_weapon_icons())
    if not only or "enemies" in only:
        outputs.extend(generate_enemy_sheets())
    if not only or "bosses" in only:
        outputs.extend(generate_boss_sheets())
    elif "auriel_warden_04" in only:
        sheet = Image.new("RGBA", (1280, 800), (0, 0, 0, 0))
        norm = Image.new("RGBA", (1280, 800), (128, 128, 255, 0))
        for idx in range(40):
            col, row = idx % 8, idx // 8
            f = draw_boss_frame("auriel_warden_04", idx)
            fn = build_sprite_normal_map(f, strength=2.5, seed=300 + idx)
            sheet.paste(f, (col * 160, row * 160))
            norm.paste(fn, (col * 160, row * 160))
        p = BOSS_DIR / "auriel_warden_04.png"
        pn = BOSS_DIR / "auriel_warden_04_n.png"
        save_png(sheet, p); save_png(norm, pn)
        outputs.extend([(p, 1280, 800), (pn, 1280, 800)])
    if not only or "npcs" in only or "portraits" in only:
        outputs.extend(generate_npcs_and_portraits(emit_portraits=(not only or "portraits" in only)))
    if not only or "backgrounds" in only:
        outputs.extend(generate_zone_parallax())
    if not only or "title" in only:
        outputs.extend(generate_title_and_map_art())
    if not only or "props" in only:
        outputs.extend(generate_props_vfx_ui())

    for path, w, h in outputs:
        size = verify_png(path, w, h)
        print(f"[ART OK] {path.relative_to(ROOT)} ({w}x{h}, {size:,} bytes)")

    print(f"Generated and verified {len(outputs)} V4.0 production gothic PNG assets.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
