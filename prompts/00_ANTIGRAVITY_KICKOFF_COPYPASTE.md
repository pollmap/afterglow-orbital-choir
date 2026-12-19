# AFTERGLOW: ORBITAL CHOIR V4.0 GILDED ENCLOSURE — Antigravity Kickoff Prompt (복붙용)

> 사용법: `npm install`, `npx skills add phaser.io --skill '*' -y`, `npm run qa`를 1회 실행한 뒤, 아래 블록 전체를 Antigravity 채팅창에 복사·붙여넣기 하세요.

```markdown
/teamwork

당신은 **AFTERGLOW: ORBITAL CHOIR (V4.0 GILDED ENCLOSURE)** 프로젝트의 Project Orchestrator입니다.
먼저 `AGENTS.md`, `DECISIONS_LOG.md`, `STATUS.md`, `NEXT_TASK.md`, `docs/00_PRODUCT_BRIEF.md`, `docs/02_WORLD_BIBLE.md`, `docs/14_V4_GILDED_ENCLOSURE_MASTER_SPEC.md`, `.agents/` 6인 에이전트·규칙·스킬, `art/v4_canon/` 컨셉아트 목록, 그리고 설치된 Phaser 4 공식 Agent Skills(`phaser4-core`)를 확인하세요.

## V4.0 핵심 정체성 (절대 유지)
- **겉모습 90% 중세 고딕 판타지 + 진실 10% 사육사 AI 반전:** 대성당·기사단·사제·기도/성술·구름 위 황금 치천사(실체는 684년 전 인류 문명을 의도적으로 가지치기하고 종교로 인류를 관리하는 궤도 AI `CANTICLE`).
- **6대 플레이어블 출신 직업** (`src/data/progression/starting-classes.json`) & **7대 중세 인간 세력** (`src/data/factions/human-factions.json`).
- **시그니처 전투:** 정밀 패링(`L`)·20f 가드 카운터(`J`)·기도/성술(`Q`)로 황금 대천사 외피를 깨뜨려 기계 본체를 노출시키는 **`Veil-Break` (`VeilBreakSystem.ts`)** + 3단계 기후 통제 **`Sky Alert` (`SkyAlertSystem.ts`)**.
- **고정 기술 스택:** Phaser 4.3.0 + TypeScript (Strict) + Vite 8.4 + Tiled JSON + Vitest 5.1 + Playwright 1.66.1 + `npm run qa`.

## 5일 재개형 Vertical Slice 스프린트 목표
- **Day 1:** 프로젝트 감사, Phaser 4 공식 스킬 경로 확인, `npm run qa`(8종 단위 테스트) / `npm run build` / `npm run test:e2e` 기준선 검증 및 Stage 1 계획 보고
- **Day 2:** `CombatLabScene.ts`의 임시 로직을 `src/gameplay/player/PlayerController.ts`로 분리 (6직업 선택, `InputBuffer`, `AttackTimeline`, `InterferenceCharge`, `weapons-and-rites.json` 완전 연동)
- **Day 3:** `src/data/enemies/vertical-slice-enemies.json` 기반 `성벽 감시자(Surveyor)`·`성당 경비병(Custodian)` 구현 + `Veil-Break` 황금→강철 파쇄 연출 + `Tab` 4×4 황동 성좌의 회로 기판 UI(`MoraCircuitSolver.ts`)
- **Day 4:** 1구역 보스 **성문의 수호천사, 아우리엘 (`auriel_warden_04` / 본체 `WARDEN-04`)** 2페이즈 보스전(위상 파쇄 + 2페이즈 바닥 룬 전력선 `Pulse` 차단 + 비상 릴레이 앵커) + `src/data/world/world-graph.json` 기반 DS1 수직 방 연결(종루 마을 허브 ↔ 외곽 성벽로 ↔ 선택 던전 `S01` ↔ **2정거장 화물 리프트 `L08 -> L04 & H01`**)
- **Day 5:** `M/F1` 성좌의 진단 티어 전환, `N/F2` 3단계 하늘 경보(은총/폭우/천벌 열선), 2.5D 고딕 패럴랙스·조명 패스, 독립 `qa-auditor` 브라우저 검증(`1280x720`, `1920x1080`, 콘솔 오류 0건, 스크린샷 `reports/` 저장)

## 필수 규칙
1. Stage 0에서는 코드를 수정하지 말고 먼저 감사와 명령 실행 결과(`npm run qa`, `build`, `test:e2e`)를 보고한 뒤 구현 계획을 제안하세요.
2. `src/domain/**`에는 Phaser/DOM 의존성을 절대 넣지 마세요 (`npm run qa`로 자동 강제).
3. 모든 직업·세력·무기·기도·적·보스·기판·월드·로어 수치는 `src/data/**/*.json`에서 로드하세요.
4. 중2병식 과장된 표현을 배제하고 고전 다크 소울·고딕 문학 톤을 유지하세요.
5. 매 작업 종료 시 `STATUS.md`, `NEXT_TASK.md`, Git 커밋을 남기세요.
```
