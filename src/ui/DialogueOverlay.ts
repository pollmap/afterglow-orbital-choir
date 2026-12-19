import './styles/gothic-hud.css';
import dialoguesData from '../data/dialogue/vs-dialogues.json';
import factionsData from '../data/factions/human-factions.json';
import { selectTieredText, type AstrolabeTier, type StoryState } from '../domain/quests/StoryState';

export type DialogueNpcId = 'marcus_ash_friar' | 'lina_glasswright' | 'cassian_unbound';
export type L07BranchChoice = 'seal' | 'restore';

export interface DialogueOpenCallbacks {
  readonly onDeliverTablet?: () => StoryState | void;
  readonly onSpokeNpc?: (npcId: DialogueNpcId) => void;
  readonly onClose?: () => void;
}

export interface L07ChoiceCallbacks {
  readonly onL07Choice: (choice: L07BranchChoice) => StoryState | void;
  readonly onClose?: () => void;
}

export interface DialogueOverlayOptions {
  readonly container?: HTMLElement | string;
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

interface FactionSummaryRecord {
  readonly id: string;
  readonly nameKo: string;
}

const NPC_MAP = new Map<string, NpcDialogueRecord>(
  (dialoguesData.npcs as readonly NpcDialogueRecord[]).map((npc) => [npc.id, npc]),
);

const L07_SPEC = dialoguesData.l07AltarChoice as L07AltarSpec;

const FACTION_NAME_MAP = new Map<string, string>(
  (factionsData.factions as readonly FactionSummaryRecord[]).map((f) => [f.id, f.nameKo]),
);

/**
 * Reads canonical `src/data/quests/vs-quests.json` flags directly from typed `StoryState.flags`.
 */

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
    default:
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 20,12 12,21 4,12"/><circle cx="12" cy="12" r="2.5"/></svg>';
  }
}

type ActiveMode = 'closed' | 'npc' | 'l07_prompt' | 'l07_result' | 'notice';

/**
 * Interactive Gothic NPC Dialogue & L07 Control Altar Branching Choice Overlay.
 * Reads `src/data/dialogue/vs-dialogues.json` and adapts lines to `StoryState`
 * (`astrolabeTier` 0..3 and canonical `vs-quests.json` flags).
 */
export class DialogueOverlay {
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly layerEl: HTMLDivElement;
  private readonly boxEl: HTMLDivElement;
  private readonly crestEl: HTMLDivElement;
  private readonly speakerEl: HTMLDivElement;
  private readonly factionEl: HTMLDivElement;
  private readonly pageEl: HTMLSpanElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly footerHintEl: HTMLSpanElement;
  private readonly nextBtnEl: HTMLButtonElement;
  private readonly closeBtnEl: HTMLButtonElement;

  private mode: ActiveMode = 'closed';
  private lines: readonly string[] = [];
  private lineIndex = 0;
  private activeNpcId: DialogueNpcId | null = null;
  private activeStoryState: StoryState | null = null;
  private npcCallbacks: DialogueOpenCallbacks | null = null;
  private l07Callbacks: L07ChoiceCallbacks | null = null;
  private noticeOnClose: (() => void) | null = null;
  private selectedChoiceIdx = 0;
  private tabletDeliveredInSession = false;
  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: DialogueOverlayOptions = {}) {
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
            <div class="ag-dialogue-crest" data-el="crest"></div>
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
          <div style="display:flex;gap:8px;">
            <button type="button" class="ag-btn is-primary" data-el="next-btn">계속</button>
            <button type="button" class="ag-btn" data-el="close-btn">닫기</button>
          </div>
        </div>
      </div>
    `;

    this.hostRoot.appendChild(this.layerEl);

    this.boxEl = this.q<HTMLDivElement>('box');
    this.crestEl = this.q<HTMLDivElement>('crest');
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
      if (this.mode === 'l07_prompt' && this.lineIndex >= this.lines.length - 1) return;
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

      if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'e' || ev.key === 'E') {
        ev.preventDefault();
        ev.stopPropagation();
        this.advance();
      }
    };

    window.addEventListener('keydown', this.boundKeyDown, true);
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

  /**
   * Opens NPC dialogue (`marcus_ash_friar`, `lina_glasswright`, `cassian_unbound`)
   * adapted to current `StoryState` (`astrolabeTier` + canonical `vs-quests.json` flags).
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
    this.noticeOnClose = null;
    this.tabletDeliveredInSession = false;
    this.openedAtMs = performance.now();

    this.syncStandaloneTheme(storyState.astrolabeTier);

    const factionName = FACTION_NAME_MAP.get(npc.factionId) ?? '';
    this.crestEl.innerHTML = getFactionCrestSvg(npc.factionId);
    this.speakerEl.textContent = npc.nameKo;
    this.factionEl.textContent = factionName;

    this.lines = this.resolveNpcLines(npc, storyState);
    this.lineIndex = 0;

    callbacks.onSpokeNpc?.(npcId);
    this.layerEl.classList.add('is-open');
    this.renderCurrentLine();
  }

  private resolveNpcLines(npc: NpcDialogueRecord, storyState: StoryState): readonly string[] {
    // Select effective tier respecting canonical vs-quests.json flags and active diagnostic lens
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

    // Contextual S01 tablet cue for Lina when player found the tablet but hasn't handed it in yet
    if (npc.id === 'lina_glasswright' && this.canDeliverTablet(storyState)) {
      baseLines.push(
        '잠깐... 품에 지니신 그 검은 모래 석판, 배수로에서 찾으신 건가요? 그것을 제게 맡겨 주시면 황동 성좌의에 새 렌즈를 맞출 수 있어요.',
      );
    }

    // Contextual post-victory / lift hint for Marcus once lift is unlocked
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
    this.noticeOnClose = null;
    this.openedAtMs = performance.now();
    this.selectedChoiceIdx = 0;

    this.syncStandaloneTheme(storyState.astrolabeTier);

    this.crestEl.innerHTML = getFactionCrestSvg('mora_astrolabe');
    this.speakerEl.textContent = L07_SPEC.promptTitleKo;
    this.factionEl.textContent =
      storyState.astrolabeTier >= 2 ? 'L07_RELAY_CONTROL · 황동 성좌의 복호화' : '성문 내실 제단';

    // If L07 choice was already made, show epilogue reminder cleanly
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
    this.noticeOnClose = onClose ?? null;
    this.openedAtMs = performance.now();

    this.crestEl.innerHTML = getFactionCrestSvg('notice');
    this.speakerEl.textContent = titleKo;
    this.factionEl.textContent = subtitleKo;
    this.lines = linesKo;
    this.lineIndex = 0;

    this.layerEl.classList.add('is-open');
    this.renderCurrentLine();
  }

  public advance(): void {
    if (this.destroyed || this.mode === 'closed') return;

    if (this.lineIndex < this.lines.length - 1) {
      this.lineIndex += 1;
      this.renderCurrentLine();
      return;
    }

    // Do not auto-close on L07 decision step — player must choose or press Esc
    if (this.mode === 'l07_prompt') {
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
        deliverBtn.textContent = '검은 모래 석판을 건넨다 (성좌의 렌즈 Lv.1 해금)';
        deliverBtn.addEventListener('click', () => {
          this.handleDeliverTablet();
        });
        this.actionsEl.appendChild(deliverBtn);
      }
    }

    if (this.mode === 'l07_prompt' && isLastLine) {
      this.renderL07Choices();
      this.nextBtnEl.hidden = true;
      this.footerHintEl.textContent = '[A·D / 1·2] 선택 · [Enter / 클릭] 결정 · [Esc] 보류';
      return;
    }

    this.nextBtnEl.hidden = false;
    this.nextBtnEl.textContent = isLastLine ? '마치기' : '계속';
    this.footerHintEl.textContent = '[E / Space / Enter / 클릭] 계속 · [Esc] 닫기';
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
    this.renderCurrentLine();
  }

  public close(): void {
    if (this.mode === 'closed') return;
    const onClose =
      this.npcCallbacks?.onClose ?? this.l07Callbacks?.onClose ?? this.noticeOnClose ?? null;

    this.mode = 'closed';
    this.activeNpcId = null;
    this.activeStoryState = null;
    this.npcCallbacks = null;
    this.l07Callbacks = null;
    this.noticeOnClose = null;
    this.lines = [];
    this.lineIndex = 0;
    this.actionsEl.innerHTML = '';
    this.actionsEl.hidden = true;
    this.layerEl.classList.remove('is-open');

    onClose?.();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('keydown', this.boundKeyDown, true);
    this.layerEl.remove();
    if (this.ownsHostRoot) {
      this.hostRoot.remove();
    }
  }
}
