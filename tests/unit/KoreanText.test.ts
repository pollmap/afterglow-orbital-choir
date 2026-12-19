import { describe, expect, it } from 'vitest';
import {
  formatInteractPrompt,
  formatTalkPrompt,
  hasBatchim,
  hasRieulBatchim,
  parseInteractPromptParts,
  stripEnglishSuffix,
  stripKeyPrefix,
  withAnd,
  withEuro,
  withObject,
  withParticle,
  withSubject,
  withTopic,
} from '../../src/domain/narrative/KoreanText';

describe('KoreanText grammar & prompt formatting', () => {
  it('detects Hangul batchim accurately across NPC names and nouns', () => {
    expect(hasBatchim('카시안')).toBe(true);
    expect(hasBatchim('발레리우스')).toBe(false);
    expect(hasBatchim('마르쿠스')).toBe(false);
    expect(hasBatchim('베르트')).toBe(false);
    expect(hasBatchim('벨트')).toBe(false);
    expect(hasBatchim('리나')).toBe(false);
    expect(hasBatchim('엘레나')).toBe(false);
    expect(hasBatchim('오렐리우스')).toBe(false);
    expect(hasBatchim('아우리엘')).toBe(true);
    expect(hasBatchim('접지 제단')).toBe(true);
    expect(hasBatchim('성유')).toBe(false);
    expect(hasBatchim('닭')).toBe(true);
    expect(hasBatchim('')).toBe(false);
  });

  it('handles trailing punctuation, digits, and Latin endings', () => {
    expect(hasBatchim('제단 (L07)')).toBe(true); // '7' -> 칠 -> batchim
    expect(hasBatchim('성좌 Lv.2')).toBe(false); // '2' -> 이 -> no batchim
    expect(hasBatchim('성좌 Lv.3')).toBe(true); // '3' -> 삼 -> batchim
    expect(hasBatchim('WARDEN-04')).toBe(false); // '4' -> 사 -> no batchim
    expect(hasBatchim('성좌의)')).toBe(false);
    expect(hasBatchim('석판!')).toBe(true);
    expect(hasBatchim('Portal')).toBe(true); // 'l'
    expect(hasBatchim('Item')).toBe(true); // 'm'
    expect(hasBatchim('Icon')).toBe(true); // 'n'
    expect(hasBatchim('Ping')).toBe(true); // 'ng'
    expect(hasBatchim('Altar')).toBe(false); // 'r'
    expect(hasBatchim('HUD')).toBe(false); // 'd'
    expect(hasRieulBatchim('아우리엘')).toBe(true);
    expect(hasRieulBatchim('거울')).toBe(true);
    expect(hasRieulBatchim('제단')).toBe(false);
  });

  it('attaches particles (과/와, 을/를, 은/는, 이/가, 으로/로) correctly', () => {
    expect(withParticle('카시안', '과', '와')).toBe('카시안과');
    expect(withParticle('발레리우스', '과', '와')).toBe('발레리우스와');
    expect(withParticle('마르쿠스', '과', '와')).toBe('마르쿠스와');
    expect(withParticle('베르트', '과', '와')).toBe('베르트와');

    expect(withAnd('카시안')).toBe('카시안과');
    expect(withAnd('리나')).toBe('리나와');
    expect(withObject('석판')).toBe('석판을');
    expect(withObject('성유')).toBe('성유를');
    expect(withTopic('성좌의')).toBe('성좌의는');
    expect(withTopic('제단')).toBe('제단은');
    expect(withSubject('수호자')).toBe('수호자가');
    expect(withSubject('유물')).toBe('유물이');

    expect(withEuro('제단')).toBe('제단으로');
    expect(withEuro('종루')).toBe('종루로');
    expect(withEuro('거울')).toBe('거울로'); // ㄹ batchim exception
    expect(withEuro('아우리엘')).toBe('아우리엘로');
  });

  it('formats talk prompts cleanly across kbm, gamepad, and touch devices', () => {
    expect(formatTalkPrompt('카시안', 'kbm', 'E')).toBe('[E] 카시안과 대화');
    expect(formatTalkPrompt('전직 성당 기사 카시안', 'kbm', 'E')).toBe('[E] 전직 성당 기사 카시안과 대화');
    expect(formatTalkPrompt('발레리우스', 'kbm', 'E')).toBe('[E] 발레리우스와 대화');
    expect(formatTalkPrompt('마르쿠스', 'kbm', 'F')).toBe('[F] 마르쿠스와 대화');
    expect(formatTalkPrompt('베르트', 'gamepad', 'RT')).toBe('[RT] 베르트와 대화');
    expect(formatTalkPrompt('벨트', 'gamepad', 'RT')).toBe('[RT] 벨트와 대화');

    // Touch omits keycap brackets
    expect(formatTalkPrompt('카시안', 'touch', 'E')).toBe('카시안과 대화');
    expect(formatTalkPrompt('발레리우스', 'touch', 'RT')).toBe('발레리우스와 대화');
    expect(formatTalkPrompt('수석 렌즈공 리나', 'touch')).toBe('수석 렌즈공 리나와 대화');
  });

  it('formats and parses general interaction prompts idempotently', () => {
    expect(formatInteractPrompt('접지 제단 정비·휴식', 'kbm', 'E')).toBe('[E] 접지 제단 정비·휴식');
    expect(formatInteractPrompt('[E] 접지 제단 정비·휴식', 'kbm', 'F')).toBe('[F] 접지 제단 정비·휴식');
    expect(formatInteractPrompt('[E] 접지 제단 정비·휴식', 'touch', 'E')).toBe('접지 제단 정비·휴식');

    expect(stripKeyPrefix('[RT] 지름길 레버 당기기')).toBe('지름길 레버 당기기');
    expect(parseInteractPromptParts('[F] 검은 모래 석판 회수')).toEqual({
      key: 'F',
      label: '검은 모래 석판 회수',
    });
    expect(parseInteractPromptParts('카시안과 대화', '터치')).toEqual({
      key: '터치',
      label: '카시안과 대화',
    });
  });

  it('strips raw English parenthetical suffixes from tier-2 HUD labels', () => {
    expect(stripEnglishSuffix('단거리 EMI 공명 펄스 (Pulse)')).toBe('단거리 EMI 공명 펄스');
    expect(stripEnglishSuffix('고탄소강 접지 장검 (Standard Blade)')).toBe('고탄소강 접지 장검');
    expect(stripEnglishSuffix('종소리의 파동')).toBe('종소리의 파동');
  });
});
