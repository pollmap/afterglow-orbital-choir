#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Master Asset Pipeline Orchestrator:
 *   1) Subsets SIL OFL 1.1 variable fonts -> public/assets/fonts/AfterglowGothic{Serif,Sans}.ttf
 *   2) Generates all 121 production Dark Gothic PNG sprites, normal maps, tilesets,
 *      parallax backgrounds, portraits, props, VFX sheets & UI icons.
 *   3) Verifies PNG magic bytes (`89 50 4E 47 0D 0A 1A 0A`), IHDR dimensions, and font files.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function walkPngs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkPngs(full, out);
    else if (entry.name.toLowerCase().endsWith('.png')) out.push(full);
  }
  return out;
}

function runPythonScript(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing generator script: ${relPath}`);
  }
  console.log(`\n[PIPELINE] Running python -X utf8 ${relPath} ...`);
  execFileSync('python', ['-X', 'utf8', full], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function verifyBundledFonts() {
  const requiredFonts = [
    'public/assets/fonts/AfterglowGothicSerif.ttf',
    'public/assets/fonts/AfterglowGothicSans.ttf',
  ];
  for (const rel of requiredFonts) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing bundled font: ${rel}`);
    }
    const stat = fs.statSync(full);
    if (stat.size < 100_000) {
      throw new Error(`Bundled font suspiciously small (${stat.size} bytes): ${rel}`);
    }
    const header = fs.readFileSync(full).subarray(0, 4);
    const isSfnt =
      (header[0] === 0x00 && header[1] === 0x01 && header[2] === 0x00 && header[3] === 0x00) ||
      header.toString('ascii') === 'OTTO';
    if (!isSfnt) {
      throw new Error(`Invalid SFNT/TTF header for ${rel}`);
    }
    console.log(`[VERIFY FONT] ${rel} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
  }
}

function verifyAllPngs() {
  const pngs = walkPngs(ASSETS_DIR).sort();
  if (pngs.length < 100) {
    throw new Error(`Expected >= 100 generated PNG assets under public/assets/, found ${pngs.length}`);
  }
  for (const pngPath of pngs) {
    const buf = fs.readFileSync(pngPath);
    if (buf.length < 32 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new Error(`Invalid PNG magic bytes in ${path.relative(ROOT, pngPath)}`);
    }
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    if (w <= 0 || h <= 0) {
      throw new Error(`Invalid PNG IHDR dimensions (${w}x${h}) in ${path.relative(ROOT, pngPath)}`);
    }
  }
  console.log(`[VERIFY PNG] Verified ${pngs.length} genuine PNG assets under public/assets/.`);
}

function main() {
  runPythonScript('scripts/generate_fonts.py');
  runPythonScript('scripts/generate_production_art.py');
  verifyBundledFonts();
  verifyAllPngs();
  console.log('\n[PIPELINE OK] All V4.0 fonts and production dark gothic art assets generated and verified.');
}

main();
