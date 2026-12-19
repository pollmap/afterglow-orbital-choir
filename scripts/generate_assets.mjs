#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Master Asset Pipeline Orchestrator:
 *   1) Subsets SIL OFL 1.1 variable fonts -> public/assets/fonts/AfterglowGothic{Serif,Sans}.ttf
 *   2) Generates procedural base tilesets, props, VFX sheets, weapon icons, notice & 10 rite icons
 *   3) Composites 42 committed AI dark-gothic masters (art/ai_masters/) over spritesheets,
 *      portraits, seamless 3-layer parallax backgrounds & painted stone tilesets without clobbering
 *   4) Synthesizes 26 cathedral 22.05kHz mono PCM .wav audio assets (<= 6.5 MB total)
 *   5) Verifies fonts, PNG magic bytes + IHDR dimensions, and WAV RIFF headers + byte budget.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const AUDIO_DIR = path.join(ASSETS_DIR, 'audio');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_AUDIO_BYTES = Math.floor(6.5 * 1024 * 1024);

function walkFiles(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, ext, out);
    else if (entry.name.toLowerCase().endsWith(ext)) out.push(full);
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
  const pngs = walkFiles(ASSETS_DIR, '.png').sort();
  if (pngs.length < 130) {
    throw new Error(`Expected >= 130 generated PNG assets under public/assets/, found ${pngs.length}`);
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
  const noticePath = path.join(ASSETS_DIR, 'ui', 'icon_notice.png');
  if (!fs.existsSync(noticePath)) {
    throw new Error('Missing required UI icon: public/assets/ui/icon_notice.png');
  }
  const riteFiles = walkFiles(path.join(ASSETS_DIR, 'ui', 'rites'), '.png');
  if (riteFiles.length < 10) {
    throw new Error(`Expected 10 rite icons under public/assets/ui/rites/, found ${riteFiles.length}`);
  }
  console.log(`[VERIFY PNG] Verified ${pngs.length} genuine PNG assets under public/assets/ (including icon_notice + ${riteFiles.length} rite icons).`);
}

function verifyAllWavs() {
  const wavs = walkFiles(AUDIO_DIR, '.wav').sort();
  if (wavs.length < 26) {
    throw new Error(`Expected >= 26 WAV audio files under public/assets/audio/, found ${wavs.length}`);
  }
  let totalBytes = 0;
  for (const wavPath of wavs) {
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 44 || buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WAVE') {
      throw new Error(`Invalid WAV RIFF/WAVE header in ${path.relative(ROOT, wavPath)}`);
    }
    const channels = buf.readUInt16LE(22);
    const sampleRate = buf.readUInt32LE(24);
    const bitsPerSample = buf.readUInt16LE(34);
    if (channels !== 1 || sampleRate !== 22050 || bitsPerSample !== 16) {
      throw new Error(`Unexpected WAV format in ${path.relative(ROOT, wavPath)}: ch=${channels}, sr=${sampleRate}, bps=${bitsPerSample}`);
    }
    totalBytes += buf.length;
  }
  if (totalBytes > MAX_AUDIO_BYTES) {
    throw new Error(`Audio assets exceed 6.5 MB cap: ${totalBytes} bytes`);
  }
  console.log(`[VERIFY WAV] Verified ${wavs.length} PCM WAV assets (${(totalBytes / (1024 * 1024)).toFixed(2)} MB / 6.50 MB cap).`);
}

function main() {
  runPythonScript('scripts/generate_fonts.py');
  runPythonScript('scripts/generate_production_art.py');
  runPythonScript('scripts/compose_ai_art.py');
  runPythonScript('scripts/generate_audio.py');
  verifyBundledFonts();
  verifyAllPngs();
  verifyAllWavs();
  console.log('\n[PIPELINE OK] All V4.0 fonts, AI-mastered gothic art, rite/notice icons, and cathedral audio verified.');
}

main();
