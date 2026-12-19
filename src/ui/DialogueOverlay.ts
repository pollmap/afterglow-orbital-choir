import './styles/gothic-hud.css';
import './styles/gothic-polish.css';
import dialoguesData from '../data/dialogue/vs-dialogues.json';
import factionsData from '../data/factions/human-factions.json';
import { selectTieredText, type AstrolabeTier, type StoryState } from '../domain/quests/StoryState';
import { resolveAssetUrl } from '../infrastructure/assets/resolveAssetUrl';
import { GamepadUiNav } from './GamepadUiNav';

export type DialogueNpcId =
  | 'marcus_ash_friar'
  | 'lina_glasswright'
  | 'cassian_unbound'
  | 'aurelius_inquisitor'
  | 'valerius_curia'
  | 'bert_leaden_order'
  | 'elena_cloister';

export type L07BranchChoice = 'seal' | 'restore';
export type C01EndingId = 'breaking_enclosure' | 'new_covenant' | 'gilded_slumber';

export interface DialogueOpenCallbacks {
  readonly onDeliverTablet?: () => StoryState | void;
  readonly onSpokeNpc?: (npcId: DialogueNpcId) => void;
  readonly onClose?: () => void;
}

export interface L07ChoiceCallbacks {
  readonly onL07Choice: (choice: L07BranchChoice) => StoryState | void;
  readonly onClose?: () => void;
}

export interface C01EndingCallbacks {
  readonly onChooseEnding: (endingId: C01EndingId) => StoryState | void;
  readonly onClose?: () => void;
}

export interface DialogueOverlayOptions {
  readonly container?: HTMLElement | string;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

interface NpcDialogueRecord {
  readonly id: DialogueNpcId;
  readonly nameKo: string;
  readonly factionId: string;
  readonly rooms: readonly string[];
  readonly dialogues: {
    readonly tier0: readonly string[];
    readonly tier1: readonly string[];
    readonly tier2: readonly string[];
    readonly tier3: readonly string[];
  };
}

interface L07OptionRecord {
  readonly id: L07BranchChoice;
  readonly labelKo: string;
  readonly hintKo: string;
  readonly resultLinesKo: readonly string[];
}

interface L07AltarSpec {
  readonly roomId: string;
  readonly speakerId: string;
  readonly promptTitleKo: string;
  readonly promptLinesKo: readonly string[];
  readonly options: readonly L07OptionRecord[];
}

interface C01EndingOptionRecord {
  readonly id: C01EndingId;
  readonly titleKo: string;
  readonly subtitleKo: string;
  readonly epilogueLinesKo: readonly string[];
}

interface C01EndingsSpec {
  readonly roomId: string;
  readonly speakerId: string;
  readonly promptTitleKo: string;
  readonly promptLinesKo: readonly string[];
  readonly options: readonly C01EndingOptionRecord[];
}

interface FactionSummaryRecord {
  readonly id: string;
  readonly nameKo: string;
}

const NPC_MAP = new Map<string, NpcDialogueRecord>(
  (dialoguesData.npcs as readonly NpcDialogueRecord[]).map((npc) => [npc.id, npc]),
);

const L07_SPEC = dialoguesData.l07AltarChoice as L07AltarSpec;
const C01_SPEC = dialoguesData.c01Endings as C01EndingsSpec;

const FACTION_NAME_MAP = new Map<string, string>(
  (factionsData.factions as readonly FactionSummaryRecord[]).map((f) => [f.id, f.nameKo]),
);

const PORTRAIT_IDS = new Set<string>([
  'marcus_ash_friar',
  'lina_glasswright',
  'cassian_unbound',
  'aurelius_inquisitor',
  'valerius_curia',
  'bert_leaden_order',
  'elena_cloister',
  'mora_astrolabe',
]);

function resolveMountParent(target?: HTMLElement | string): HTMLElement {
  let host: HTMLElement | null = null;
  if (typeof target === 'string') {
    host = document.querySelector<HTMLElement>(target);
  } else if (target) {
    host = target;
  } else {
    host = document.getElementById('game') ?? document.body;
  }

  const base = host ?? document.body;
  if (base.classList.contains('ag-ui-root')) {
    return base;
  }
  const existingHudRoot = base.querySelector<HTMLElement>(':scope > .ag-ui-root');
  if (existingHudRoot) {
    return existingHudRoot;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'ag-ui-root theme-tier-0';
  base.appendChild(wrapper);
  return wrapper;
}

function getFactionCrestSvg(factionId: string): string {
  switch (factionId) {
    case 'glasswrights':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
    case 'the_unbound':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5M13 5h6v6M6 12l6 6"/></svg>';
    case 'ash_friars':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 0 6 3 6 7v5H6v-5c0-4 3-7 6-7zM4 15h16M10 19h4"/></svg>';
    case 'leaden_order':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v7c0 5-3.5 8-7 9-3.5-1-7-4-7-9V5z"/><path d="M12 5v15"/></svg>';
    case 'cloister_keepers':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-4 4-6 8-6 11a6 6 0 0 0 12 0c0-3-2-7-6-11z"/></svg>';
    case 'high_curia':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M6 18l2-9 4 4 4-4 2 9"/></svg>';
    case 'notice':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l2 2v14l-2 2H6l-2-2V5l2-2z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';
    default:
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 20,12 12,21 4,12"/><circle cx="12" cy="12" r="2.5"/></svg>';
  }
}

type ActiveMode =
  | 'closed'
  | 'npc'
  | 'l07_prompt'
  | 'l07_result'
  | 'c01_prompt'
  | 'c01_result'
  | 'notice';

/**
 * Interactive Gothic NPC Dialogue, L07 Control Altar Choice & C01 3-Ending Choice Overlay.
 * Reads `src/data/dialogue/vs-dialogues.json`, renders framed NPC portraits, and adapts
 * dialogue tiers to `StoryState`.
 */
export class DialogueOverlay {
  private readonly options: DialogueOverlayOptions;
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly layerEl: HTMLDivElement;
  private readonly boxEl: HTMLDivElement;
  private readonly portraitFrameEl: HTMLDivElement;
  private readonly speakerEl: HTMLDivElement;
  private readonly factionEl: HTMLDivElement;
  private readonly pageEl: HTMLSpanElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly footerHintEl: HTMLSpanElement;
  private readonly nextBtnEl: HTMLButtonElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly gamepadNav: GamepadUiNav;

  private mode: ActiveMode = 'closed';
  private lines: readonly string[] = [];
  private lineIndex = 0;
  private activeNpcId: DialogueNpcId | null = null;
  private activeStoryState: StoryState | null = null;
  private npcCallbacks: DialogueOpenCallbacks | null = null;
  private l07Callbacks: L07ChoiceCallbacks | null = null;
  private c01Callbacks: C01EndingCallbacks | null = null;
  private noticeOnClose: (() => void) | null = null;
  private selectedChoiceIdx = 0;
  private tabletDeliveredInSession = false;
  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: DialogueOverlayOptions = {}) {
    this.options = options;
    const preExisting =
      options.container instanceof HTMLElement && options.container.classList.contains('ag-ui-root');
    const resolved = resolveMountParent(options.container);
    this.hostRoot = resolved;
    this.ownsHostRoot = !preExisting && resolved.children.length === 0;

    this.layerEl = document.createElement('div');
    this.layerEl.className = 'ag-dialogue-layer';
    this.layerEl.setAttribute('role', 'dialog');
    this.layerEl.setAttribute('aria-modal', 'true');
    this.layerEl.setAttribute('aria-label', '대화창');

    this.layerEl.innerHTML = `
      <div class="ag-frame ag-dialogue-box" data-el="box">
        <div class="ag-dialogue-head">
          <div class="ag-dialogue-speaker-wrap">
            <div class="ag-dialogue-portrait-frame" data-el="portrait-frame"></div>
            <div>
              <div class="ag-dialogue-speaker" data-el="speaker"></div>
              <div class="ag-dialogue-faction" data-el="faction"></div>
            </div>
          </div>
          <span class="ag-dialogue-page" data-el="page">1 / 1</span>
        </div>

        <div class="ag-dialogue-body" data-el="body"></div>
        <div class="ag-dialogue-actions" data-el="actions" hidden></div>

        <div class="ag-dialogue-footer">
          <span data-el="footer-hint">[E / Space / Enter] 다음 · [Esc] 닫기</span>
          <div class="ag-dialogue-footer-btns">
            <button type="button" class="ag-btn is-primary" data-el="next-btn" data-gp-key="dialogue-next">계속</button>
            <button type="button" class="ag-btn" data-el="close-btn" data-gp-key="dialogue-close">닫기</button>
          </div>
        </div>
      </div>
    `;

    this.hostRoot.appendChild(this.layerEl);

    this.boxEl = this.q<HTMLDivElement>('box');
    this.portraitFrameEl = this.q<HTMLDivElement>('portrait-frame');
    this.speakerEl = this.q<HTMLDivElement>('speaker');
    this.factionEl = this.q<HTMLDivElement>('faction');
    this.pageEl = this.q<HTMLSpanElement>('page');
    this.bodyEl = this.q<HTMLDivElement>('body');
    this.actionsEl = this.q<HTMLDivElement>('actions');
    this.footerHintEl = this.q<HTMLSpanElement>('footer-hint');
    this.nextBtnEl = this.q<HTMLButtonElement>('next-btn');
    this.closeBtnEl = this.q<HTMLButtonElement>('close-btn');

    this.nextBtnEl.addEventListener('click', () => {
      this.advance();
    });

    this.closeBtnEl.addEventListener('click', () => {
      this.close();
    });

    this.boxEl.addEventListener('click', (ev) => {
      if (
        (this.mode === 'l07_prompt' || this.mode === 'c01_prompt') &&
        this.lineIndex >= this.lines.length - 1
      ) {
        return;
      }
      const target = ev.target as HTMLElement | null;
      if (target?.closest('button')) return;
      this.advance();
    });

    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.destroyed || this.mode === 'closed') return;
      if (ev.repeat) return;
      if (performance.now() - this.openedAtMs < 110) return;

      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
        return;
      }

      if (this.mode === 'l07_prompt' && this.lineIndex >= this.lines.length - 1) {
        if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A' || ev.key === '1') {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedChoiceIdx = 0;
          this.renderL07Choices();
          return;
        }
        if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D' || ev.key === '2') {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedChoiceIdx = 1;
          this.renderL07Choices();
          return;
        }
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          const chosen = L07_SPEC.options[this.selectedChoiceIdx];
          if (chosen) {
            this.selectL07Option(chosen.id);
          }
          return;
        }
        return;
      }

      if (this.mode === 'c01_prompt' && this.lineIndex >= this.lines.length - 1) {
        const optCount = C01_SPEC.options.length;
        if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedChoiceIdx = (this.selectedChoiceIdx - 1 + optCount) % optCount;
          this.renderC01Choices();
          return;
        }
        if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
          ev.preventDefault();
          ev.stopPropagation();
          this.selectedChoiceIdx = (this.selectedChoiceIdx + 1) % optCount;
          this.renderC01Choices();
          return;
        }
        if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
          ev.preventDefault();
          ev.stopPropagation();
          const idx = Number(ev.key) - 1;
          if (idx >= 0 && idx < optCount) {
            this.selectedChoiceIdx = idx;
            this.renderC01Choices();
          }
          return;
        }
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          const chosen = C01_SPEC.options[this.selectedChoiceIdx];
          if (chosen) {
            this.selectC01Option(chosen.id);
          }
          return;
        }
        return;
      }

      if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'e' || ev.key === 'E') {
        ev.preventDefault();
        ev.stopPropagation();
        this.advance();
      }
    };

    window.addEventListener('keydown', this.boundKeyDown, true);

    this.gamepadNav = new GamepadUiNav({
      rootEl: this.layerEl,
      isActive: () => !this.destroyed && this.mode !== 'closed',
      getFocusables: () => {
        const actionBtns = this.actionsEl.hidden
          ? []
          : Array.from(this.actionsEl.querySelectorAll<HTMLElement>('button:not(:disabled)'));
        const footerBtns: HTMLElement[] = [];
        if (!this.nextBtnEl.hidden) footerBtns.push(this.nextBtnEl);
        footerBtns.push(this.closeBtnEl);
        return [...actionBtns, ...footerBtns];
      },
      onFocusChanged: (el) => {
        if (!el || el.dataset.choiceIdx === undefined) return;
        const idx = Number(el.dataset.choiceIdx);
        if (Number.isInteger(idx) && idx !== this.selectedChoiceIdx) {
          this.selectedChoiceIdx = idx;
          this.actionsEl.querySelectorAll('.ag-choice-card').forEach((node, nIdx) => {
            node.classList.toggle('is-selected', nIdx === idx);
          });
        }
      },
      onConfirm: (el) => {
        if (el) {
          el.click();
          return true;
        }
        if (!this.nextBtnEl.hidden) {
          this.advance();
          return true;
        }
        return false;
      },
      onBack: () => {
        this.close();
        return true;
      },
      onHoverAudio: () => this.options.onUiHover?.(),
      onConfirmAudio: () => this.options.onUiConfirm?.(),
    });
  }

  private q<T extends HTMLElement>(name: string): T {
    const el = this.layerEl.querySelector<T>(`[data-el="${name}"]`);
    if (!el) {
      throw new Error(`DialogueOverlay missing DOM element: ${name}`);
    }
    return el;
  }

  public isOpen(): boolean {
    return this.mode !== 'closed';
  }

  private syncStandaloneTheme(tier: AstrolabeTier): void {
    if (!this.ownsHostRoot) return;
    this.hostRoot.classList.remove('theme-tier-0', 'theme-tier-1', 'theme-tier-2', 'theme-tier-3');
    this.hostRoot.classList.add(`theme-tier-${tier}`);
  }

  private setPortrait(portraitId: string, factionId: string, altLabel: string): void {
    this.portraitFrameEl.innerHTML = '';
    if (portraitId === 'notice') {
      const img = document.createElement('img');
      img.className = 'ag-dialogue-portrait-img';
      img.src = resolveAssetUrl('assets/ui/icon_notice.png');
      img.alt = altLabel;
      img.addEventListener('error', () => {
        this.portraitFrameEl.innerHTML = getFactionCrestSvg('notice');
      });
      this.portraitFrameEl.appendChild(img);
      return;
    }
    if (PORTRAIT_IDS.has(portraitId)) {
      const img = document.createElement('img');
      img.className = 'ag-dialogue-portrait-img';
      img.src = resolveAssetUrl(`assets/portraits/${portraitId}.png`);
      img.alt = altLabel;
      img.addEventListener('error', () => {
        this.portraitFrameEl.innerHTML = getFactionCrestSvg(factionId);
      });
      this.portraitFrameEl.appendChild(img);
      return;
    }
    this.portraitFrameEl.innerHTML = getFactionCrestSvg(factionId);
  }

  /**
   * Opens NPC dialogue for all 7 V4 NPCs (`marcus_ash_friar`, `lina_glasswright`,
   * `cassian_unbound`, `aurelius_inquisitor`, `valerius_curia`, `bert_leaden_order`,
   * `elena_cloister`) adapted to current `StoryState`.
   */
  public openNpcDialogue(
    npcId: DialogueNpcId,
    storyState: StoryState,
    callbacks: DialogueOpenCallbacks = {},
  ): void {
    if (this.destroyed) return;
    const npc = NPC_MAP.get(npcId);
    if (!npc) return;

    this.mode = 'npc';
    this.activeNpcId = npcId;
    this.activeStoryState = storyState;
    this.npcCallbacks = callbacks;
    this.l07Callbacks = null;
    this.c01Callbacks = null;
    this.noticeOnClose = null;
    this.tabletDeliveredInSession = false;
    this.openedAtMs = performance.now();

    this.syncStandaloneTheme(storyState.astrolabeTier);

    const factionName = FACTION_NAME_MAP.get(npc.factionId) ?? '';
    this.setPortrait(npc.id, npc.factionId, npc.nameKo);
    this.speakerEl.textContent = npc.nameKo;
    this.factionEl.textContent = factionName;

    this.lines = this.resolveNpcLines(npc, storyState);
    this.lineIndex = 0;

    callbacks.onSpokeNpc?.(npcId);
    this.layerEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.renderCurrentLine();
  }

  private resolveNpcLines(npc: NpcDialogueRecord, storyState: StoryState): readonly string[] {
    const { flags } = storyState;
    const hasL07Choice = storyState.l07Choice !== 'none' || flags.flag_l07_choice_made;

    let effectiveTier: AstrolabeTier = storyState.astrolabeTier;
    if (hasL07Choice && effectiveTier < 3 && storyState.maxUnlockedTier >= 3) {
      effectiveTier = 3;
    } else if (flags.flag_first_veil_break && effectiveTier < 2 && storyState.maxUnlockedTier >= 2) {
      effectiveTier = 2;
    } else if (flags.flag_tier1_lens_unlocked && effectiveTier < 1 && storyState.maxUnlockedTier >= 1) {
      effectiveTier = 1;
    }

    const baseLines = [...selectTieredText(npc.dialogues, effectiveTier)];

    if (npc.id === 'lina_glasswright' && this.canDeliverTablet(storyState)) {
      baseLines.push(
        '잠깐... 품에 지니신 그 검은 모래 석판, 배수로에서 찾으신 건가요? 그것을 제게 맡겨 주시면 황동 성좌의에 새 렌즈를 맞출 수 있어요.',
      );
    }

    if (npc.id === 'marcus_ash_friar' && flags.flag_z1_lift_unlocked && effectiveTier < 3) {
      baseLines.push(
        '서쪽 화물 승강기의 쇠사슬이 다시 움직이기 시작했구려. 이제 성문 내실과 접지 제단, 종루 마을이 한 줄로 이어졌소.',
      );
    }

    return baseLines;
  }

  private canDeliverTablet(storyState: StoryState): boolean {
    if (this.tabletDeliveredInSession) return false;
    return storyState.flags.flag_s01_tablet_found && !storyState.flags.flag_tier1_lens_unlocked;
  }

  /**
   * Opens the `L07_RELAY_CONTROL` Altar branching choice (`seal` vs `restore`).
   */
  public openL07ControlAltar(storyState: StoryState, callbacks: L07ChoiceCallbacks): void {
    if (this.destroyed) return;

    this.activeNpcId = null;
    this.activeStoryState = storyState;
    this.npcCallbacks = null;
    this.l07Callbacks = callbacks;
    this.c01Callbacks = null;
    this.noticeOnClose = null;
    this.openedAtMs = performance.now();
    this.selectedChoiceIdx = 0;

    this.syncStandaloneTheme(storyState.astrolabeTier);

    this.setPortrait('mora_astrolabe', 'mora_astrolabe', '황동 성좌의');
    this.speakerEl.textContent = L07_SPEC.promptTitleKo;
    this.factionEl.textContent =
      storyState.astrolabeTier >= 2 ? '성문 내실 제단 · 황동 성좌의 복호화' : '성문 내실 제단';

    if (storyState.l07Choice === 'seal' || storyState.l07Choice === 'restore') {
      const existing = L07_SPEC.options.find((o) => o.id === storyState.l07Choice);
      this.mode = 'l07_result';
      this.lines = existing ? existing.resultLinesKo : L07_SPEC.promptLinesKo;
      this.lineIndex = 0;
    } else {
      this.mode = 'l07_prompt';
      this.lines = L07_SPEC.promptLinesKo;
      this.lineIndex = 0;
    }

    this.layerEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.renderCurrentLine();
  }

  /**
   * Opens the C01 Crown Downlink 3-ending choice (`breaking_enclosure`, `new_covenant`, `gilded_slumber`).
   */
  public openC01EndingChoice(storyState: StoryState, callbacks: C01EndingCallbacks): void {
    if (this.destroyed) return;

    this.activeNpcId = null;
    this.activeStoryState = storyState;
    this.npcCallbacks = null;
    this.l07Callbacks = null;
    this.c01Callbacks = callbacks;
    this.noticeOnClose = null;
    this.openedAtMs = performance.now();
    this.selectedChoiceIdx = 0;

    this.syncStandaloneTheme(storyState.astrolabeTier);

    this.setPortrait('mora_astrolabe', 'mora_astrolabe', '황금 목자의 최후 명령');
    this.speakerEl.textContent = C01_SPEC.promptTitleKo;
    this.factionEl.textContent =
      storyState.astrolabeTier >= 2 ? '백탑의 성채 정상 · 최후의 선택' : '백탑의 성채 정상';

    if (storyState.endingId) {
      const existing = C01_SPEC.options.find((o) => o.id === storyState.endingId);
      this.mode = 'c01_result';
      this.lines = existing ? existing.epilogueLinesKo : C01_SPEC.promptLinesKo;
      this.lineIndex = 0;
    } else {
      this.mode = 'c01_prompt';
      this.lines = C01_SPEC.promptLinesKo;
      this.lineIndex = 0;
    }

    this.layerEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.renderCurrentLine();
  }

  /**
   * Opens a clean Gothic narrative/sightline notice (e.g., sealed gates, lore inspectables).
   */
  public openNotice(
    titleKo: string,
    linesKo: readonly string[],
    subtitleKo = '',
    onClose?: () => void,
  ): void {
    if (this.destroyed || linesKo.length === 0) return;

    this.mode = 'notice';
    this.activeNpcId = null;
    this.activeStoryState = null;
    this.npcCallbacks = null;
    this.l07Callbacks = null;
    this.c01Callbacks = null;
    this.noticeOnClose = onClose ?? null;
    this.openedAtMs = performance.now();

    this.setPortrait('notice', 'notice', titleKo);
    this.speakerEl.textContent = titleKo;
    this.factionEl.textContent = subtitleKo;
    this.lines = linesKo;
    this.lineIndex = 0;

    this.layerEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.renderCurrentLine();
  }

  public advance(): void {
    if (this.destroyed || this.mode === 'closed') return;

    if (this.lineIndex < this.lines.length - 1) {
      this.lineIndex += 1;
      this.renderCurrentLine();
      return;
    }

    if (this.mode === 'l07_prompt' || this.mode === 'c01_prompt') {
      return;
    }

    this.close();
  }

  private renderCurrentLine(): void {
    const total = Math.max(1, this.lines.length);
    const currentLine = this.lines[this.lineIndex] ?? '';
    const isLastLine = this.lineIndex >= total - 1;

    this.pageEl.textContent = `${this.lineIndex + 1} / ${total}`;
    this.bodyEl.textContent = currentLine;

    this.actionsEl.innerHTML = '';
    this.actionsEl.hidden = true;

    if (this.mode === 'npc' && this.activeNpcId === 'lina_glasswright' && this.activeStoryState) {
      if (this.canDeliverTablet(this.activeStoryState) && this.npcCallbacks?.onDeliverTablet) {
        this.actionsEl.hidden = false;
        const deliverBtn = document.createElement('button');
        deliverBtn.type = 'button';
        deliverBtn.className = 'ag-btn is-primary';
        deliverBtn.dataset.gpKey = 'dialogue-deliver';
        deliverBtn.textContent = '검은 모래 석판을 건넨다 (성좌의 렌즈 Lv.1 해금)';
        deliverBtn.addEventListener('click', () => {
          this.handleDeliverTablet();
        });
        this.actionsEl.appendChild(deliverBtn);
      }
    }

    const isTouch = this.hostRoot.classList.contains('is-touch-device');

    if (this.mode === 'l07_prompt' && isLastLine) {
      this.nextBtnEl.hidden = true;
      this.renderL07Choices();
      const selectedOpt = L07_SPEC.options[this.selectedChoiceIdx] ?? L07_SPEC.options[0];
      if (selectedOpt) {
        this.gamepadNav.setFocusKey(`choice:${selectedOpt.id}`);
      }
      this.footerHintEl.textContent = isTouch
        ? '원하는 선택지를 눌러 결정하세요'
        : '[A·D / 1·2] 선택 · [Enter / 클릭] 결정 · [Esc] 보류';
      return;
    }

    if (this.mode === 'c01_prompt' && isLastLine) {
      this.nextBtnEl.hidden = true;
      this.renderC01Choices();
      const selectedOpt = C01_SPEC.options[this.selectedChoiceIdx] ?? C01_SPEC.options[0];
      if (selectedOpt) {
        this.gamepadNav.setFocusKey(`choice:${selectedOpt.id}`);
      }
      this.footerHintEl.textContent = isTouch
        ? '원하는 결말 선택지를 눌러 확정하세요'
        : '[A·D / 1·2·3] 결말 선택 · [Enter / 클릭] 확정 · [Esc] 보류';
      return;
    }

    this.nextBtnEl.hidden = false;
    this.nextBtnEl.textContent = isLastLine ? '마치기' : '계속';
    this.footerHintEl.textContent = isTouch
      ? '창을 눌러 다음으로 · 닫기 버튼으로 종료'
      : '[E / Space / Enter / 클릭] 계속 · [Esc] 닫기';
    this.gamepadNav.syncFocus(false);
  }

  private renderL07Choices(): void {
    this.actionsEl.hidden = false;
    this.actionsEl.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'ag-choice-grid';

    L07_SPEC.options.forEach((opt, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `ag-choice-card ${opt.id === 'restore' ? 'is-restore' : 'is-seal'}`;
      card.dataset.gpKey = `choice:${opt.id}`;
      card.dataset.choiceIdx = String(idx);
      if (idx === this.selectedChoiceIdx) {
        card.classList.add('is-selected');
      }

      const title = document.createElement('div');
      title.className = 'ag-choice-title';
      title.textContent = `[${idx + 1}] ${opt.labelKo}`;

      const hint = document.createElement('div');
      hint.className = 'ag-choice-hint';
      hint.textContent = opt.hintKo;

      card.append(title, hint);
      card.addEventListener('mouseenter', () => {
        this.selectedChoiceIdx = idx;
        grid.querySelectorAll('.ag-choice-card').forEach((node, nIdx) => {
          node.classList.toggle('is-selected', nIdx === idx);
        });
      });
      card.addEventListener('click', () => {
        this.selectL07Option(opt.id);
      });

      grid.appendChild(card);
    });

    this.actionsEl.appendChild(grid);
    this.gamepadNav.syncFocus(false);
  }

  private renderC01Choices(): void {
    this.actionsEl.hidden = false;
    this.actionsEl.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'ag-choice-grid is-three';

    C01_SPEC.options.forEach((opt, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      const variantClass =
        opt.id === 'breaking_enclosure'
          ? 'is-ending-break'
          : opt.id === 'new_covenant'
            ? 'is-ending-covenant'
            : 'is-seal';
      card.className = `ag-choice-card ${variantClass}`;
      card.dataset.gpKey = `choice:${opt.id}`;
      card.dataset.choiceIdx = String(idx);
      if (idx === this.selectedChoiceIdx) {
        card.classList.add('is-selected');
      }

      const title = document.createElement('div');
      title.className = 'ag-choice-title';
      title.textContent = `[${idx + 1}] ${opt.titleKo}`;

      const hint = document.createElement('div');
      hint.className = 'ag-choice-hint';
      hint.textContent = opt.subtitleKo;

      card.append(title, hint);
      card.addEventListener('mouseenter', () => {
        this.selectedChoiceIdx = idx;
        grid.querySelectorAll('.ag-choice-card').forEach((node, nIdx) => {
          node.classList.toggle('is-selected', nIdx === idx);
        });
      });
      card.addEventListener('click', () => {
        this.selectC01Option(opt.id);
      });

      grid.appendChild(card);
    });

    this.actionsEl.appendChild(grid);
    this.gamepadNav.syncFocus(false);
  }

  private handleDeliverTablet(): void {
    if (!this.npcCallbacks?.onDeliverTablet) return;
    this.tabletDeliveredInSession = true;
    const maybeUpdated = this.npcCallbacks.onDeliverTablet();
    const lina = NPC_MAP.get('lina_glasswright');

    if (maybeUpdated) {
      this.activeStoryState = maybeUpdated;
      this.syncStandaloneTheme(maybeUpdated.astrolabeTier);
    } else if (this.activeStoryState) {
      const nextTier = Math.max(this.activeStoryState.astrolabeTier, 1) as AstrolabeTier;
      this.syncStandaloneTheme(nextTier);
    }

    if (lina) {
      this.lines = lina.dialogues.tier1;
      this.lineIndex = 0;
      this.renderCurrentLine();
    }
  }

  private selectL07Option(choice: L07BranchChoice): void {
    const callbacks = this.l07Callbacks;
    if (!callbacks) return;

    const maybeUpdated = callbacks.onL07Choice(choice);
    if (maybeUpdated) {
      this.activeStoryState = maybeUpdated;
      this.syncStandaloneTheme(maybeUpdated.astrolabeTier);
    } else {
      this.syncStandaloneTheme(3);
    }

    const opt = L07_SPEC.options.find((o) => o.id === choice);
    this.mode = 'l07_result';
    this.lines = opt ? opt.resultLinesKo : ['선택이 기록되었습니다.'];
    this.lineIndex = 0;
    this.openedAtMs = performance.now();
    this.nextBtnEl.hidden = false;
    this.actionsEl.hidden = true;
    this.gamepadNav.setFocusKey('dialogue-next');
    this.renderCurrentLine();
  }

  private selectC01Option(endingId: C01EndingId): void {
    const callbacks = this.c01Callbacks;
    if (!callbacks) return;

    const maybeUpdated = callbacks.onChooseEnding(endingId);
    if (maybeUpdated) {
      this.activeStoryState = maybeUpdated;
      this.syncStandaloneTheme(maybeUpdated.astrolabeTier);
    }

    const opt = C01_SPEC.options.find((o) => o.id === endingId);
    this.mode = 'c01_result';
    this.lines = opt ? opt.epilogueLinesKo : ['결말이 기록되었습니다.'];
    this.lineIndex = 0;
    this.openedAtMs = performance.now();
    this.nextBtnEl.hidden = false;
    this.actionsEl.hidden = true;
    this.gamepadNav.setFocusKey('dialogue-next');
    this.renderCurrentLine();
  }

  public close(): void {
    if (this.mode === 'closed') return;
    const onClose =
      this.npcCallbacks?.onClose ??
      this.l07Callbacks?.onClose ??
      this.c01Callbacks?.onClose ??
      this.noticeOnClose ??
      null;

    this.mode = 'closed';
    this.activeNpcId = null;
    this.activeStoryState = null;
    this.npcCallbacks = null;
    this.l07Callbacks = null;
    this.c01Callbacks = null;
    this.noticeOnClose = null;
    this.lines = [];
    this.lineIndex = 0;
    this.actionsEl.innerHTML = '';
    this.actionsEl.hidden = true;
    this.gamepadNav.clearHighlight();
    this.layerEl.classList.remove('is-open');

    onClose?.();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.gamepadNav.destroy();
    window.removeEventListener('keydown', this.boundKeyDown, true);
    this.layerEl.remove();
    if (this.ownsHostRoot) {
      this.hostRoot.remove();
    }
  }
}
