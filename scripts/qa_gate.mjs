#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 FINAL — Deterministic QA Gate
 * Checks:
 *  1) UTF-8 without BOM across root configs/scripts and src/, tests/, docs/, prompts/, .agents/, public/maps/
 *  2) Pure domain boundary: NO Phaser / Three / DOM / browser globals inside src/domain/
 *  3) Phaser 4.3 hygiene: NO deprecated Phaser 3 APIs inside src/scenes/ or src/gameplay/
 *  4) JSON data integrity across src/data/ JSON contracts (expects >=9 files with schemaVersion "4.0", full tier0-tier3 diagnostic entries, vs-dialogues & vs-quests)
 *  5) Antigravity .agents/ roster + YAML frontmatter validation (rules, agents, skills)
 *  6) V4.0 canon art presence + genuine PNG magic bytes (89 50 4E 47 0D 0A 1A 0A)
 *  7) TypeScript strict check + Vitest unit suite (fails if node_modules missing unless --offline)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const ALLOW_OFFLINE = process.argv.includes('--offline');
let failures = 0;

function fail(msg) {
  console.error(`[QA FAIL] ${msg}`);
  failures += 1;
}

function pass(msg) {
  console.log(`[QA OK]   ${msg}`);
}

function runSection(label, fn) {
  const before = failures;
  const detail = fn();
  if (failures === before) {
    pass(typeof detail === 'string' && detail.length > 0 ? detail : label);
  }
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  return match ? match[1] : null;
}

// 1. UTF-8 BOM check (root config/entry files + key directories)
runSection('UTF-8 (no BOM) scan passed', () => {
  const rootFiles = [
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'vitest.config.ts',
    'playwright.config.ts',
    'index.html',
    'AGENTS.md',
    '.nvmrc',
    '.gitignore',
  ]
    .map((f) => path.join(ROOT, f))
    .filter((f) => fs.existsSync(f));

  const dirFiles = ['src', 'tests', 'docs', 'prompts', '.agents', 'scripts', 'public/maps'].flatMap((folder) =>
    walk(path.join(ROOT, folder)),
  );

  const allFiles = [...new Set([...rootFiles, ...dirFiles])];
  for (const file of allFiles) {
    const buf = fs.readFileSync(file);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      fail(`UTF-8 BOM detected: ${path.relative(ROOT, file)}`);
    }
  }
  return `UTF-8 (no BOM) scan passed (${allFiles.length} files)`;
});

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

// 2. Pure domain boundary check
runSection('Pure domain boundary check passed', () => {
  const domainDir = path.join(ROOT, 'src/domain');
  const domainFiles = walk(domainDir).filter((f) => f.endsWith('.ts'));
  if (domainFiles.length === 0) {
    fail('No TypeScript modules found under src/domain/');
    return;
  }
  const forbidden = [
    /['"](?:phaser|three)(?:\/[^'"]*)?['"]/,
    /\bPhaser\./,
    /\bdocument\s*\.\s*[A-Za-z_$]/,
    /\bwindow\s*\.\s*(?:addEventListener|removeEventListener|document|location|history|navigator|localStorage|sessionStorage|indexedDB|innerWidth|innerHeight|outerWidth|outerHeight|devicePixelRatio|requestAnimationFrame|cancelAnimationFrame|setTimeout|setInterval|performance|fetch|alert|confirm|prompt|open|close|dispatchEvent|AudioContext|matchMedia|getComputedStyle|scrollTo)\b/,
    /\bglobalThis\b/,
    /\bHTMLElement\b/,
    /\bHTMLCanvasElement\b/,
    /\bAudioContext\b/,
    /\b(?:localStorage|sessionStorage|indexedDB)\b/,
  ];
  for (const file of domainFiles) {
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    for (const pat of forbidden) {
      if (pat.test(text)) {
        fail(`Domain boundary violation (${pat}) in ${path.relative(ROOT, file)}`);
      }
    }
  }
  return `Pure domain boundary passed (${domainFiles.length} modules, 0 Phaser/DOM deps)`;
});

// 3. Phaser 3 deprecated API guard in src/scenes/ and src/gameplay/
runSection('Phaser 4.3 API hygiene check passed', () => {
  const phaserFiles = ['src/scenes', 'src/gameplay']
    .flatMap((dir) => walk(path.join(ROOT, dir)))
    .filter((f) => f.endsWith('.ts'));
  const bannedV3 = [
    /\.setPipeline\(/,
    /\.preFX\b/,
    /\.postFX\b/,
    /\.setTintFill\(/,
    /\bBitmapMask\b/,
    /Geom\.Point\b/,
    /Math\.PI2\b/,
    /tweens\.timeline\(/,
  ];
  for (const file of phaserFiles) {
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    for (const pat of bannedV3) {
      if (pat.test(text)) {
        fail(`Deprecated Phaser 3 API (${pat}) in ${path.relative(ROOT, file)}`);
      }
    }
  }
  return `Phaser 4.3 API hygiene passed (${phaserFiles.length} scene/gameplay files)`;
});

// 4. JSON data parse, schemaVersion "4.0", Astrolabe tier0-tier3 & narrative contracts check
runSection('JSON data contracts passed', () => {
  const jsonFiles = walk(path.join(ROOT, 'src/data')).filter((f) => f.endsWith('.json'));
  if (jsonFiles.length < 9) {
    fail(`Expected at least 9 data JSON files in src/data, found ${jsonFiles.length}`);
  }
  for (const jf of jsonFiles) {
    try {
      const parsed = JSON.parse(fs.readFileSync(jf, 'utf8'));
      if (parsed.schemaVersion !== '4.0') {
        fail(`Expected schemaVersion "4.0" in ${path.relative(ROOT, jf)}, found ${JSON.stringify(parsed.schemaVersion)}`);
      }
    } catch (err) {
      fail(`Invalid JSON in ${path.relative(ROOT, jf)}: ${err.message}`);
    }
  }

  // Verify Astrolabe diagnostic tiers have tier0, tier1, tier2, and tier3 on every entry
  const tiersPath = path.join(ROOT, 'src/data/lore/astrolabe-diagnostic-tiers.json');
  if (!fs.existsSync(tiersPath)) {
    fail('Missing src/data/lore/astrolabe-diagnostic-tiers.json');
  } else {
    try {
      const tiersData = JSON.parse(fs.readFileSync(tiersPath, 'utf8'));
      if (!Array.isArray(tiersData.entries) || tiersData.entries.length === 0) {
        fail('astrolabe-diagnostic-tiers.json must contain a non-empty entries array');
      } else {
        for (const entry of tiersData.entries) {
          for (const tk of ['tier0', 'tier1', 'tier2', 'tier3']) {
            const tierObj = entry?.[tk];
            if (!tierObj || typeof tierObj.title !== 'string' || !tierObj.title.trim() || typeof tierObj.desc !== 'string' || !tierObj.desc.trim()) {
              fail(`astrolabe-diagnostic-tiers.json entry "${entry?.id ?? 'unknown'}" missing valid ${tk} (title/desc)`);
            }
          }
        }
      }
    } catch (err) {
      fail(`Failed validating astrolabe-diagnostic-tiers.json: ${err.message}`);
    }
  }

  // Verify V4 narrative contracts exist and parse cleanly
  const dialoguesPath = path.join(ROOT, 'src/data/dialogue/vs-dialogues.json');
  if (!fs.existsSync(dialoguesPath)) {
    fail('Missing src/data/dialogue/vs-dialogues.json');
  } else {
    try {
      const d = JSON.parse(fs.readFileSync(dialoguesPath, 'utf8'));
      if (!Array.isArray(d.npcs) || d.npcs.length < 7 || !d.l07AltarChoice || !d.c01Endings) {
        fail('src/data/dialogue/vs-dialogues.json missing required 7 npcs, l07AltarChoice, or c01Endings');
      }
    } catch (err) {
      fail(`Invalid src/data/dialogue/vs-dialogues.json: ${err.message}`);
    }
  }

  const questsPath = path.join(ROOT, 'src/data/quests/vs-quests.json');
  if (!fs.existsSync(questsPath)) {
    fail('Missing src/data/quests/vs-quests.json');
  } else {
    try {
      const q = JSON.parse(fs.readFileSync(questsPath, 'utf8'));
      if (!Array.isArray(q.quests) || q.quests.length < 6 || !Array.isArray(q.diegeticTierProgression) || !Array.isArray(q.endings) || q.endings.length !== 3) {
        fail('src/data/quests/vs-quests.json missing required quests, diegeticTierProgression, or 3 endings');
      }
    } catch (err) {
      fail(`Invalid src/data/quests/vs-quests.json: ${err.message}`);
    }
  }

  return `Validated ${jsonFiles.length} JSON data contracts (schemaVersion 4.0, tier0-tier3, vs-dialogues, vs-quests)`;
});

// 5. Antigravity .agents/ roster & YAML frontmatter validation
runSection('Antigravity .agents/ frontmatter & 6-agent roster verified', () => {
  const requiredAgents = [
    'orchestrator.md',
    'combat-engineer.md',
    'level-designer.md',
    'narrative-designer.md',
    'visual-engineer.md',
    'qa-auditor.md',
  ];
  for (const agentFile of requiredAgents) {
    const full = path.join(ROOT, '.agents/agents', agentFile);
    if (!fs.existsSync(full)) {
      fail(`Missing agent definition: .agents/agents/${agentFile}`);
      continue;
    }
    const fm = parseFrontmatter(fs.readFileSync(full, 'utf8'));
    if (!fm) {
      fail(`Missing YAML frontmatter in .agents/agents/${agentFile}`);
      continue;
    }
    for (const key of ['name:', 'description:', 'subagent:']) {
      if (!new RegExp(`^${key}`, 'm').test(fm)) {
        fail(`Missing '${key}' in frontmatter of .agents/agents/${agentFile}`);
      }
    }
  }

  const ruleFiles = walk(path.join(ROOT, '.agents/rules')).filter((f) => f.endsWith('.md'));
  if (ruleFiles.length === 0) {
    fail('No rule files found under .agents/rules/');
  }
  for (const rf of ruleFiles) {
    const rel = path.relative(ROOT, rf);
    const fm = parseFrontmatter(fs.readFileSync(rf, 'utf8'));
    if (!fm) {
      fail(`Missing YAML frontmatter in ${rel}`);
      continue;
    }
    const trigMatch = fm.match(/^trigger:\s*(\S+)/m);
    if (!trigMatch || !['always_on', 'model_decision', 'glob', 'manual'].includes(trigMatch[1])) {
      fail(`Missing or invalid 'trigger:' in ${rel}`);
    } else if (trigMatch[1] === 'glob' && !/^globs?:/m.test(fm)) {
      fail(`Rule with trigger: glob is missing 'globs:' in ${rel}`);
    }
  }

  const skillFiles = walk(path.join(ROOT, '.agents/skills')).filter((f) => path.basename(f) === 'SKILL.md');
  for (const sf of skillFiles) {
    const rel = path.relative(ROOT, sf);
    const fm = parseFrontmatter(fs.readFileSync(sf, 'utf8'));
    if (!fm || !/^name:/m.test(fm) || !/^description:/m.test(fm)) {
      fail(`Invalid SKILL.md frontmatter in ${rel}`);
    }
  }
  return `Verified 6 agents, ${ruleFiles.length} rules, and ${skillFiles.length} skills frontmatter`;
});

// 6. V4 canon art & ALL public/assets/**/*.png genuine PNG magic bytes + bundled fonts + 17 Tiled maps check
runSection('V4 canon & production PNG assets verified', () => {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const v4Arts = walk(path.join(ROOT, 'art/v4_canon')).filter((f) => f.endsWith('.png'));
  if (v4Arts.length < 7) {
    fail(`Expected at least 7 V4 canon artworks in art/v4_canon/, found ${v4Arts.length}`);
  }
  for (const art of v4Arts) {
    const buf = fs.readFileSync(art);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngMagic)) {
      fail(`Invalid or non-PNG file (bad magic bytes): ${path.relative(ROOT, art)}`);
    }
  }

  const publicPngs = walk(path.join(ROOT, 'public/assets')).filter((f) => f.endsWith('.png'));
  if (publicPngs.length < 80) {
    fail(`Expected >= 80 generated PNG assets under public/assets/, found ${publicPngs.length}`);
  }
  for (const pngFile of publicPngs) {
    const buf = fs.readFileSync(pngFile);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngMagic)) {
      fail(`Invalid or non-PNG file (bad magic bytes): ${path.relative(ROOT, pngFile)}`);
    }
  }
  return `Verified ${v4Arts.length} canon PNGs + ${publicPngs.length} public/assets PNGs (valid PNG magic bytes)`;
});

runSection('UI notice & 10 rite PNG icons verified', () => {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const noticePath = path.join(ROOT, 'public/assets/ui/icon_notice.png');
  if (!fs.existsSync(noticePath)) {
    fail('Missing UI icon: public/assets/ui/icon_notice.png');
  } else {
    const buf = fs.readFileSync(noticePath);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngMagic)) {
      fail('Invalid PNG magic bytes in public/assets/ui/icon_notice.png');
    }
  }

  const wrPath = path.join(ROOT, 'src/data/combat/weapons-and-rites.json');
  const wrData = JSON.parse(fs.readFileSync(wrPath, 'utf8'));
  const rites = Array.isArray(wrData.ritesAndMiracles) ? wrData.ritesAndMiracles : [];
  if (rites.length !== 10) {
    fail(`Expected 10 rites in weapons-and-rites.json, found ${rites.length}`);
  }
  for (const rite of rites) {
    const riteIconRel = `public/assets/ui/rites/${rite.id}.png`;
    const riteIconPath = path.join(ROOT, riteIconRel);
    if (!fs.existsSync(riteIconPath)) {
      fail(`Missing rite icon: ${riteIconRel}`);
      continue;
    }
    const buf = fs.readFileSync(riteIconPath);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngMagic)) {
      fail(`Invalid PNG magic bytes in ${riteIconRel}`);
    }
  }
  return `Verified icon_notice.png + ${rites.length} rite PNG icons matching weapons-and-rites.json`;
});

runSection('Bundled WAV audio assets verified (26 files, RIFF/WAVE)', () => {
  const audioDir = path.join(ROOT, 'public/assets/audio');
  const expectedBgm = [
    'bgm_title.wav',
    'bgm_bellwether.wav',
    'bgm_causeway.wav',
    'bgm_cistern.wav',
    'bgm_cloister.wav',
    'bgm_meridian.wav',
    'bgm_spire.wav',
    'bgm_boss_p1.wav',
    'bgm_boss_p2_veil_break.wav',
    'bgm_victory.wav',
  ];
  const expectedSfx = [
    'sfx_bell_toll.wav',
    'sfx_sword_swing.wav',
    'sfx_sword_heavy.wav',
    'sfx_plunge_impact.wav',
    'sfx_riposte_boom.wav',
    'sfx_stagger_boom.wav',
    'sfx_hit_flesh.wav',
    'sfx_parry_clang.wav',
    'sfx_guard_block.wav',
    'sfx_dodge_whoosh.wav',
    'sfx_float_chime.wav',
    'sfx_footstep.wav',
    'sfx_heal.wav',
    'sfx_veil_break.wav',
    'sfx_rite_pulse.wav',
    'sfx_ui_confirm.wav',
  ];
  const expectedAll = [...expectedBgm, ...expectedSfx];
  const wavFiles = walk(audioDir).filter((f) => f.endsWith('.wav'));
  if (wavFiles.length < expectedAll.length) {
    fail(`Expected at least ${expectedAll.length} WAV files in public/assets/audio/, found ${wavFiles.length}`);
  }
  for (const name of expectedAll) {
    const full = path.join(audioDir, name);
    if (!fs.existsSync(full)) {
      fail(`Missing expected audio asset: public/assets/audio/${name}`);
    }
  }
  let totalBytes = 0;
  for (const wavFile of wavFiles) {
    const rel = path.relative(ROOT, wavFile);
    const buf = fs.readFileSync(wavFile);
    totalBytes += buf.length;
    if (buf.length <= 44) {
      fail(`Empty or truncated WAV file (${buf.length} bytes): ${rel}`);
      continue;
    }
    const riff = buf.subarray(0, 4).toString('ascii');
    const wave = buf.subarray(8, 12).toString('ascii');
    if (riff !== 'RIFF' || wave !== 'WAVE') {
      fail(`Invalid RIFF/WAVE header in ${rel} (got "${riff}" / "${wave}")`);
    }
  }
  const maxBudgetBytes = Math.round(6.5 * 1024 * 1024);
  if (totalBytes > maxBudgetBytes) {
    fail(`Audio WAV total size (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) exceeds 6.50 MB budget`);
  }
  return `Verified ${wavFiles.length} WAV files (10 BGM + 16 SFX, RIFF/WAVE, ${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`;
});

runSection('Bundled gothic fonts verified', () => {
  const requiredFonts = [
    'public/assets/fonts/AfterglowGothicSerif.ttf',
    'public/assets/fonts/AfterglowGothicSans.ttf',
  ];
  for (const relFont of requiredFonts) {
    const full = path.join(ROOT, relFont);
    if (!fs.existsSync(full)) {
      fail(`Missing bundled font: ${relFont}`);
      continue;
    }
    const buf = fs.readFileSync(full);
    if (buf.length < 1024) {
      fail(`Bundled font looks truncated or empty: ${relFont}`);
      continue;
    }
    const sfnt = buf.subarray(0, 4).toString('hex');
    const tag = buf.subarray(0, 4).toString('ascii');
    if (sfnt !== '00010000' && tag !== 'OTTO' && tag !== 'true') {
      fail(`Invalid SFNT font header in ${relFont}`);
    }
  }
  return `Verified ${requiredFonts.length} locally bundled variable gothic fonts`;
});

runSection('All 17 Tiled Orthogonal campaign maps verified', () => {
  const expectedMaps = [
    'H01.json',
    'L01.json',
    'L02.json',
    'S01.json',
    'S02.json',
    'S03.json',
    'L03.json',
    'L04.json',
    'L05.json',
    'B01.json',
    'L07.json',
    'L08.json',
    'F01.json',
    'F03.json',
    'G01.json',
    'A04.json',
    'C01.json',
  ];
  for (const mapFile of expectedMaps) {
    const full = path.join(ROOT, 'public/maps', mapFile);
    if (!fs.existsSync(full)) {
      fail(`Missing campaign map: public/maps/${mapFile}`);
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (parsed.orientation !== 'orthogonal') {
        fail(`public/maps/${mapFile} orientation must be 'orthogonal'`);
      }
      if (parsed.tilesets?.[0]?.name !== 'gothic_stone_32') {
        fail(`public/maps/${mapFile} tilesets[0].name must be 'gothic_stone_32'`);
      }
    } catch (err) {
      fail(`Invalid JSON in public/maps/${mapFile}: ${err.message}`);
    }
  }
  return `Verified all ${expectedMaps.length} Tiled Orthogonal campaign maps in public/maps/`;
});

// 7. Typecheck & Vitest
if (fs.existsSync(path.join(ROOT, 'node_modules'))) {
  runSection('TypeScript typecheck passed', () => {
    try {
      execSync('npm run typecheck', { stdio: 'inherit', cwd: ROOT });
    } catch {
      fail('TypeScript typecheck failed');
    }
  });
  runSection('Vitest unit suite passed', () => {
    try {
      execSync('npm test', { stdio: 'inherit', cwd: ROOT });
    } catch {
      fail('Vitest unit suite failed');
    }
  });
} else if (ALLOW_OFFLINE) {
  console.log('[QA WARN] --offline enabled: skipping typecheck & vitest (node_modules missing).');
} else {
  fail('node_modules not installed. Run `npm install` (or pass `--offline` to skip typecheck & vitest).');
}

if (failures > 0) {
  console.error(`\nQA GATE FAILED with ${failures} issue(s).`);
  process.exit(1);
}
console.log('\nQA GATE PASSED (0 issues).');
