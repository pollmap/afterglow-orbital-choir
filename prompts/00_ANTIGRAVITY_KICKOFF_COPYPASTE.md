# AFTERGLOW: ORBITAL CHOIR V4.0 GILDED ENCLOSURE — Antigravity Kickoff Prompt (복붙용)

> 사용법: `npm install`, Phaser 4.3 공식 핵심 11스킬 설치, `npm run qa`를 1회 실행한 뒤, 아래 블록 전체를 Antigravity 채팅창에 복사·붙여넣기 하세요. (무료/전체 플랜은 `/swarm`, 유료 플랜 장기 오케스트레이션은 `/teamwork` 사용)

```markdown
/swarm

당신은 **AFTERGLOW: ORBITAL CHOIR (V4.0 GILDED ENCLOSURE)** 프로젝트의 Project Orchestrator입니다.
먼저 `AGENTS.md`, `DECISIONS_LOG.md`, `STATUS.md`, `NEXT_TASK.md`, `docs/00_PRODUCT_BRIEF.md`, `docs/02_WORLD_BIBLE.md`, `docs/12_STORY_AND_GAMEPLAY_SCRIPT.md`, `docs/14_V4_GILDED_ENCLOSURE_MASTER_SPEC.md`, `.agents/` 6인 에이전트·규칙·스킬, `art/v4_canon/` 컨셉아트 목록, 그리고 설치된 Phaser 4.3 공식 Agent Skills(`phaser4-core` 포함 11종)를 확인하세요.

## V4.0 핵심 정체성 (절대 유지)
- **겉모습 90% 중세 고딕 판타지 + 진실 10% 사육사 AI 반전:** 대성당·기사단·사제·기도/성술·구름 위 황금 치천사(실체는 684년 전 인류 문명을 의도적으로 가지치기하고 종교로 인류를 관리하는 궤도 AI `CANTICLE`). Tier 0 UI/대사에서는 공학/AI 스포일러를 절대 노출하지 않는다.
- **6대 플레이어블 출신 직업 & 6종 고유 무기·비술** (`starting-classes.json`, `weapons-and-rites.json`) & **7대 중세 인간 세력** (`human-factions.json`, VS 활성 3세력: 회색 수도회 마르쿠스 · 유리 세공 길드 리나 · 파문 기사단 카시안).
- **시그니처 전투:** 정밀 패링(`L`)·20f 가드 카운터(`J`)·강공격(`K`)·기도/성술/비술(`Q`)로 황금 대천사 외피를 깨뜨려 기계 본체를 노출시키는 **`Veil-Break` (`VeilBreakSystem.ts`)** + 3단계 기후 통제 **`Sky Alert` (`SkyAlertSystem.ts`)** + **단계적 진실 해금(Tier 0→1→2→3 · `StoryState.ts`)**.
- **고정 기술 스택:** Phaser 4.3.0 + TypeScript (Strict) + Vite 8.4 + Tiled JSON (`32×32`) + Vitest 5.1 + Playwright 1.66.1 + `npm run qa`.

## 5단계 재개형 Vertical Slice 마일스톤
- **M1:** 프로젝트 감사, Phaser 4.3 공식 핵심 11스킬 및 `.agents/` 프론트매터 검증, `npm run qa` / `build` / `test:e2e` 기준선 확보.
- **M2:** 9종 V4.0 JSON 계약 확정 + 순수 도메인 10모듈 및 엣지케이스 단위 테스트 + 절차적 `32×32` 고딕 타일셋·노멀맵·5레이어 패럴랙스·관절형 캐릭터/보스 리그·Web Audio 합성기·저장소 구축.
- **M3:** `TitleScene` (6대 직업 선택) + `WorldScene` (`H01`, `L01..L05`, `S01`, `B01`, `L07`, `L08` 10개 Tiled 방) + `PlayerController` + `성벽의 돌눈 감시자`·`성당 수문 기사`·2페이즈 보스 **성문의 수호천사, 아우리엘 (`auriel_warden_04`, 1100 HP, P2 @ 40%)** + `Relay Anchor` + NPC 대화 & `L07` 선택(`seal` vs `restore`) + `L08` 2정거장 화물 승강기(`L07 → L04 & H01`).
- **M4:** 듀얼 테마 HTML/CSS HUD (Tier 0 고딕 양피지 ↔ Tier 2/3 청록 텔레메트리), 하단 중앙 보스 바, `Tab` 4×4 성좌의 회로 모달(`wireBudgetInitial: 6`, VS 부품 3종), `SaveRepository`.
- **M5:** 독립 `qa-auditor` 브라우저 검증(`1280×720`, `1920×1080`, 콘솔 오류 0건, 스크린샷 `reports/` 저장).

## 필수 규칙
1. `src/domain/**`에는 Phaser/Three/DOM 의존성을 절대 넣지 마세요 (`npm run qa`로 자동 강제).
2. Phaser 3 폐기 API(`setPipeline`, `preFX`, `postFX`, `setTintFill`, `BitmapMask`, `Geom.Point`, `Math.PI2`, `tweens.timeline`) 사용 금지.
3. 모든 직업·세력·무기·비술·적·보스·기판·월드·대화·퀘스트 수치는 `src/data/**/*.json`에서 로드하세요.
4. 중2병식 과장된 표현을 배제하고 고전 다크 소울·고딕 문학 톤을 유지하세요.
5. 매 마일스톤 종료 시 `STATUS.md`, `NEXT_TASK.md`, Git 커밋을 남기세요.
```
