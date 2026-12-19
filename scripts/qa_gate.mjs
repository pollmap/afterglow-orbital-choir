#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 FINAL — Deterministic QA Gate
 * Checks:
 *  1) UTF-8 without BOM across src/, tests/, docs/, prompts/, .agents/
 *  2) Pure domain boundary: NO Phaser / Three / DOM APIs inside src/domain/
 *  3) JSON data integrity across src/data/**/*.json (expects >=7 files)
 *  4) 6-agent Antigravity roster & V4.0 canon art presence
 *  5) TypeScript strict check + Vitest 8-suite unit check (if node_modules exists)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
let failures = 0;

function fail(msg) {
  console.error(`[QA FAIL] ${msg}`);
  failures += 1;
}
function pass(msg) {
  console.log(`[QA OK]   ${msg}`);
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

// 1. UTF-8 BOM check
for (const folder of ['src', 'tests', 'docs', 'prompts', '.agents']) {
  for (const file of walk(path.join(ROOT, folder))) {
    const buf = fs.readFileSync(file);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      fail(`UTF-8 BOM detected: ${path.relative(ROOT, file)}`);
    }
  }
}
pass('UTF-8 (no BOM) scan completed');

// 2. Pure domain boundary check
const forbidden = [
  /from\s+['"]phaser['"]/,
  /from\s+['"]three['"]/,
  /document\.(getElementById|querySelector|createElement|body|documentElement)/,
  /window\.(addEventListener|removeEventListener|document|location|innerWidth|innerHeight|requestAnimationFrame)/,
];
for (const file of walk(path.join(ROOT, 'src/domain'))) {
  if (!file.endsWith('.ts')) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const pat of forbidden) {
    if (pat.test(text)) {
      fail(`Domain boundary violation (${pat}) in ${path.relative(ROOT, file)}`);
    }
  }
}
pass('Pure domain boundary check passed (src/domain has zero Phaser/DOM deps)');

// 3. JSON data parse check
const jsonFiles = walk(path.join(ROOT, 'src/data')).filter((f) => f.endsWith('.json'));
if (jsonFiles.length < 7) {
  fail(`Expected at least 7 data JSON files in src/data, found ${jsonFiles.length}`);
}
for (const jf of jsonFiles) {
  try {
    const parsed = JSON.parse(fs.readFileSync(jf, 'utf8'));
    if (!parsed.schemaVersion) fail(`Missing schemaVersion in ${path.relative(ROOT, jf)}`);
  } catch (err) {
    fail(`Invalid JSON in ${path.relative(ROOT, jf)}: ${err.message}`);
  }
}
pass(`Validated ${jsonFiles.length} JSON data contracts in src/data`);

// 4. 6-agent roster & V4 art check
const requiredAgents = [
  'orchestrator.md',
  'combat-engineer.md',
  'level-designer.md',
  'narrative-designer.md',
  'visual-engineer.md',
  'qa-auditor.md',
];
for (const agentFile of requiredAgents) {
  if (!fs.existsSync(path.join(ROOT, '.agents/agents', agentFile))) {
    fail(`Missing agent definition: .agents/agents/${agentFile}`);
  }
}
const v4Arts = walk(path.join(ROOT, 'art/v4_canon')).filter((f) => f.endsWith('.png'));
if (v4Arts.length < 7) {
  fail(`Expected at least 7 V4 canon artworks in art/v4_canon/, found ${v4Arts.length}`);
}
pass(`6-agent roster & ${v4Arts.length} V4 canon artworks verified`);

// 5. Typecheck & Vitest
if (fs.existsSync(path.join(ROOT, 'node_modules'))) {
  try {
    execSync('npm run typecheck', { stdio: 'inherit' });
    pass('TypeScript typecheck passed');
  } catch {
    fail('TypeScript typecheck failed');
  }
  try {
    execSync('npm test', { stdio: 'inherit' });
    pass('Vitest unit suite passed');
  } catch {
    fail('Vitest unit suite failed');
  }
} else {
  console.log('[QA WARN] node_modules not installed yet. Run `npm install` to enable typecheck & vitest.');
}

if (failures > 0) {
  console.error(`
QA GATE FAILED with ${failures} issue(s).`);
  process.exit(1);
}
console.log('
QA GATE PASSED (0 issues).');
