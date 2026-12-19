export type PromptInputDevice = 'kbm' | 'gamepad' | 'touch';

export interface ParsedPromptParts {
  readonly key: string;
  readonly label: string;
}

const TRAILING_IGNORED_CHARS = /[\s)\]}'".,!?·…—\-:;]+$/;

function getEffectiveLastChar(word: string): string {
  const cleaned = word.trim().replace(TRAILING_IGNORED_CHARS, '');
  if (!cleaned) return '';
  return cleaned[cleaned.length - 1] ?? '';
}

function getEffectiveTailLower(word: string): string {
  return word.trim().replace(TRAILING_IGNORED_CHARS, '').toLowerCase();
}

/**
 * Returns true if the final effective syllable/character of `word` carries a Hangul batchim (final consonant).
 */
export function hasBatchim(word: string): boolean {
  const ch = getEffectiveLastChar(word);
  if (!ch) return false;

  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0;
  }

  // Hangul compatibility jamo consonants (ㄱ..ㅎ) vs vowels (ㅏ..ㅣ)
  if (code >= 0x3131 && code <= 0x314e) {
    return true;
  }
  if (code >= 0x314f && code <= 0x3163) {
    return false;
  }

  // Digits read in Sino-Korean: 0(영), 1(일), 3(삼), 6(육), 7(칠), 8(팔) have batchim
  if (ch >= '0' && ch <= '9') {
    return ch === '0' || ch === '1' || ch === '3' || ch === '6' || ch === '7' || ch === '8';
  }

  // Common Latin endings pronounced with Korean batchim (l, m, n, ng)
  const tail = getEffectiveTailLower(word);
  if (tail.endsWith('ng')) return true;
  const lower = ch.toLowerCase();
  if (lower === 'l' || lower === 'm' || lower === 'n') {
    return true;
  }

  return false;
}

/**
 * Returns true if the final effective syllable carries the `ㄹ` batchim (used for `으로`/`로`).
 */
export function hasRieulBatchim(word: string): boolean {
  const ch = getEffectiveLastChar(word);
  if (!ch) return false;

  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 === 8;
  }

  if (ch === 'ㄹ') return true;
  if (ch === '1' || ch === '7' || ch === '8') return true;
  if (ch.toLowerCase() === 'l') return true;
  return false;
}

/**
 * Attaches the grammatically appropriate Korean postposition (`withBatchimParticle` vs `withoutBatchimParticle`).
 */
export function withParticle(
  noun: string,
  withBatchimParticle: string,
  withoutBatchimParticle: string,
): string {
  const trimmed = noun.trim();
  if (!trimmed) return '';
  return `${trimmed}${hasBatchim(trimmed) ? withBatchimParticle : withoutBatchimParticle}`;
}

export function withAnd(noun: string): string {
  return withParticle(noun, '과', '와');
}

export function withObject(noun: string): string {
  return withParticle(noun, '을', '를');
}

export function withTopic(noun: string): string {
  return withParticle(noun, '은', '는');
}

export function withSubject(noun: string): string {
  return withParticle(noun, '이', '가');
}

export function withEuro(noun: string): string {
  const trimmed = noun.trim();
  if (!trimmed) return '';
  const particle = !hasBatchim(trimmed) || hasRieulBatchim(trimmed) ? '로' : '으로';
  return `${trimmed}${particle}`;
}

/**
 * Strips any leading `[KEY] ` bracket prefix from an interaction prompt.
 */
export function stripKeyPrefix(rawPrompt: string): string {
  return rawPrompt.trim().replace(/^\[[^\]]+\]\s*/, '');
}

/**
 * Parses `[KEY] Label` into `{ key, label }`, falling back cleanly when no bracket prefix exists.
 */
export function parseInteractPromptParts(rawPrompt: string, fallbackKey = 'E'): ParsedPromptParts {
  const trimmed = rawPrompt.trim();
  const match = /^\[([^\]]+)\]\s*(.+)$/.exec(trimmed);
  if (match) {
    return { key: match[1]!.trim(), label: match[2]!.trim() };
  }
  return { key: fallbackKey, label: trimmed };
}

/**
 * Formats an interact prompt according to active input device.
 * - `'kbm'` / `'gamepad'`: `[E] 행동` (or `[customKey] 행동`)
 * - `'touch'`: `행동` (omits keycap brackets)
 */
export function formatInteractPrompt(
  actionText: string,
  inputDevice: PromptInputDevice = 'kbm',
  interactKey = 'E',
): string {
  const cleanAction = stripKeyPrefix(actionText);
  if (!cleanAction) return '';
  if (inputDevice === 'touch') {
    return cleanAction;
  }
  const cleanKey = interactKey.trim() || 'E';
  return `[${cleanKey}] ${cleanAction}`;
}

/**
 * Formats an NPC talk prompt with grammatically correct `과/와` particle and device-aware keycap formatting.
 * Examples:
 * - `formatTalkPrompt('카시안')` -> `'[E] 카시안과 대화'`
 * - `formatTalkPrompt('발레리우스')` -> `'[E] 발레리우스와 대화'`
 * - `formatTalkPrompt('카시안', 'touch')` -> `'카시안과 대화'`
 */
export function formatTalkPrompt(
  npcName: string,
  inputDevice: PromptInputDevice = 'kbm',
  interactKey = 'E',
): string {
  const trimmed = npcName.trim();
  const phrase = trimmed ? `${withParticle(trimmed, '과', '와')} 대화` : '대화';
  return formatInteractPrompt(phrase, inputDevice, interactKey);
}

/**
 * Strips trailing ASCII parenthetical tags like ` (Pulse)` or ` (Mend Spray)` for clean HUD labels.
 */
export function stripEnglishSuffix(label: string): string {
  return label.replace(/\s*\([A-Za-z0-9\s\-/]+\)\s*$/, '').trim();
}
