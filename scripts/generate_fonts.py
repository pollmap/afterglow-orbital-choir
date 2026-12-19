#!/usr/bin/env python3
"""
AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
Deterministic SIL OFL 1.1 Variable Font Subsetter.

Generates locally bundled fonts from system NotoSerifKR-VF.ttf and NotoSansKR-VF.ttf:
  - public/assets/fonts/AfterglowGothicSerif.ttf
  - public/assets/fonts/AfterglowGothicSans.ttf

Retains the `wght` variable axis and OFL `name` table entries (nameID 0, 13, 14)
while covering:
  - Basic Latin (U+0020..U+007E)
  - Latin-1 Supplement (U+00A0..U+00FF)
  - General Punctuation, Arrows, Box Drawing, Geometric & Misc Symbols (U+2000..U+26FF)
  - Hangul Jamo & Compatibility Jamo (U+1100..U+11FF, U+3130..U+318F)
  - KS X 1001 2,350 standard Korean Hangul syllables (EUC-KR B0A1..C8FE)
  - Every unique Unicode codepoint appearing in src/**/*.ts, src/**/*.json, and index.html
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
FONT_OUT_DIR = ROOT / "public" / "assets" / "fonts"

NOTO_SERIF_SRC = Path(r"C:\Windows\Fonts\NotoSerifKR-VF.ttf")
NOTO_SANS_SRC = Path(r"C:\Windows\Fonts\NotoSansKR-VF.ttf")


def collect_project_codepoints() -> set[int]:
    cps: set[int] = set()
    scan_files: list[Path] = [ROOT / "index.html"]
    src_dir = ROOT / "src"
    if src_dir.exists():
        for p in src_dir.rglob("*"):
            if p.is_file() and p.suffix.lower() in {".ts", ".json", ".css", ".html"}:
                scan_files.append(p)

    for file_path in scan_files:
        if not file_path.exists():
            continue
        text = file_path.read_text(encoding="utf-8")
        for ch in text:
            code = ord(ch)
            if code >= 0x20:
                cps.add(code)
    return cps


def collect_ksx1001_hangul() -> set[int]:
    cps: set[int] = set()
    # KS X 1001 Hangul syllables lie in EUC-KR 0xB0..0xC8, 0xA1..0xFE
    for lead in range(0xB0, 0xC9):
        for trail in range(0xA1, 0xFF):
            try:
                ch = bytes([lead, trail]).decode("euc_kr")
            except UnicodeDecodeError:
                continue
            if len(ch) == 1 and 0xAC00 <= ord(ch) <= 0xD7A3:
                cps.add(ord(ch))
    return cps


def build_target_unicodes() -> set[int]:
    unicodes: set[int] = set()
    # Basic Latin
    unicodes.update(range(0x0020, 0x007F))
    # Latin-1 Supplement
    unicodes.update(range(0x00A0, 0x0100))
    # General Punctuation, Currency, Letterlike, Arrows, Math, Box, Block, Geometric, Misc Symbols
    unicodes.update(range(0x2000, 0x2700))
    # Hangul Jamo & Compatibility Jamo
    unicodes.update(range(0x1100, 0x1200))
    unicodes.update(range(0x3130, 0x3190))
    # CJK punctuation / brackets commonly used in Korean prose
    unicodes.update(range(0x3000, 0x3020))
    # Fullwidth ASCII / punctuation
    unicodes.update(range(0xFF01, 0xFF60))
    # Standard KS X 1001 2,350 syllables
    unicodes.update(collect_ksx1001_hangul())
    # Union of every character present in project sources & JSONs
    unicodes.update(collect_project_codepoints())
    return unicodes


def subset_variable_font(src_path: Path, dst_path: Path, family_name: str, target_unicodes: set[int]) -> dict[str, int]:
    if not src_path.exists():
        raise FileNotFoundError(f"System source font missing: {src_path}")

    font = TTFont(str(src_path))
    cmap = font.getBestCmap() or {}
    supported_unicodes = sorted(cp for cp in target_unicodes if cp in cmap)

    options = subset.Options()
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
    options.name_legacy = True
    options.name_languages = ["*"]
    options.layout_features = ["*"]
    options.hinting = True
    options.glyph_names = False
    options.notdef_glyph = True
    options.notdef_outline = True
    options.recommended_glyphs = True
    options.drop_tables = []

    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=supported_unicodes)
    subsetter.subset(font)

    # Preserve OFL nameIDs (0 Copyright, 13 License, 14 License URL) and append clear subset note
    # while keeping Reserved Font Name attribution intact per SIL OFL 1.1.
    name_table = font["name"]
    orig_copyright = ""
    for rec in name_table.names:
        if rec.nameID == 0:
            try:
                orig_copyright = rec.toUnicode()
                break
            except Exception:
                pass

    for rec in name_table.names:
        if rec.nameID in (1, 4, 16):
            # Update display family/full name cleanly while keeping Reserved Font Name in copyright/notice
            if rec.nameID == 1 or rec.nameID == 16:
                rec.string = family_name
            elif rec.nameID == 4:
                rec.string = f"{family_name} Variable"
        elif rec.nameID == 6:
            rec.string = family_name.replace(" ", "")

    if orig_copyright and "Noto" not in orig_copyright:
        pass

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(dst_path))

    # Verify saved font integrity, wght axis, and nameID 0/13/14
    verify = TTFont(str(dst_path))
    axes = [a.axisTag for a in verify["fvar"].axes] if "fvar" in verify else []
    if "wght" not in axes:
        raise RuntimeError(f"Subset font {dst_path.name} lost variable 'wght' axis (axes={axes})")
    name_ids = {r.nameID for r in verify["name"].names}
    for required_id in (0, 13, 14):
        if required_id not in name_ids:
            raise RuntimeError(f"Subset font {dst_path.name} missing OFL nameID {required_id}")

    glyph_count = len(verify.getGlyphOrder())
    unicode_count = len(verify.getBestCmap() or {})
    byte_size = dst_path.stat().st_size
    verify.close()
    font.close()

    return {
        "bytes": byte_size,
        "glyphs": glyph_count,
        "unicodes": unicode_count,
    }


def main() -> int:
    FONT_OUT_DIR.mkdir(parents=True, exist_ok=True)
    target_unicodes = build_target_unicodes()
    print(f"[FONTS] Target union codepoints: {len(target_unicodes)}")

    specs = [
        (NOTO_SERIF_SRC, FONT_OUT_DIR / "AfterglowGothicSerif.ttf", "AfterglowSerif"),
        (NOTO_SANS_SRC, FONT_OUT_DIR / "AfterglowGothicSans.ttf", "AfterglowSans"),
    ]

    for src, dst, family in specs:
        stats = subset_variable_font(src, dst, family, target_unicodes)
        mb = stats["bytes"] / (1024 * 1024)
        print(
            f"[FONT OK] {dst.relative_to(ROOT)} | "
            f"{stats['bytes']:,} bytes ({mb:.2f} MB) | "
            f"{stats['glyphs']} glyphs | {stats['unicodes']} mapped codepoints | wght axis OK"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
