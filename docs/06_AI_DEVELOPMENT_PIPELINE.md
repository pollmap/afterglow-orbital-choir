# 06 — Antigravity AI Development Pipeline (V4.0 Gilded Enclosure)

## 1. 운영 모델

프로젝트 오너가 게임의 재미·방향·최종 병합을 결정하고, Antigravity 에이전트 팀이 설계 감사·구현·에셋 생성·브라우저 QA를 수행한다. 작업 품질은 에이전트 수가 아니라 **명확한 파일 소유권 경계, 순수 도메인 테스트, 브라우저 실증 증거**로 확보한다.

## 2. 기초 설정 & Phaser 4.3 공식 스킬

- `AGENTS.md`: 프로젝트 불변 규칙과 기준 문서.
- `.agents/rules/*.md` (4종, YAML 프론트매터 완비): 코드 스타일, Phaser 4.3, 전투 데이터, 리뷰/테스트 규칙.
- `.agents/agents/*.md` (6종, YAML 프론트매터 완비): 역할별 커스텀 에이전트.
- `.agents/skills/` (프로젝트 스킬 3종 + Phaser 4.3 공식 핵심 스킬 **11종** 선택 설치):
  ```powershell
  npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y
  ```
  *(33개 전체 설치 시 커스터마이징 토큰 예산을 과도하게 점유하므로 핵심 11종만 설치한다.)*

## 3. Antigravity 작업 모드 선택

| 모드 | 플랜 지원 | 언제 사용 | 이 프로젝트의 예 |
|---|---|---|---|
| 기본 단일 에이전트 | 전체 | 단일 파일·소규모 수정 | 밸런스 수치 조정, 문구 수정 |
| `/plan` · `/grill-me` | 전체 | 착수 전 아키텍처·스코프 동결 | Vertical Slice 설계 합의 |
| `/swarm` | **전체 플랜** | 파일 소유권이 분리되는 병렬 작업 | 데이터·도메인·비주얼·레벨 병렬 구현 + 독립 QA |
| `/browser` (Browser Subagent) | 전체 | 실구동 렌더링·입력·콘솔 검증 | `1280×720`·`1920×1080` 플레이테스트 증거 |
| `/teamwork` | 유료 플랜 | 다일 장기 마일스톤 오케스트레이션 | 마일스톤 핸드오프 운영 |
| `/boost` | 유료 플랜 | 깊게 얽힌 단일 버그 | 60Hz fixed-step + hit-stop·패링 경계 버그 |

## 4. 6인 에이전트 로스터 및 파일 소유권 (`.agents/agents/`)

| 역할 | 파일 | 소유 범위 | 금지 범위 |
|---|---|---|---|
| Orchestrator | `orchestrator.md` | `STATUS.md`, `NEXT_TASK.md`, `DECISIONS_LOG.md`, 통합 순서 | 도메인/전투 수치 무단 수정 |
| Combat Engineer | `combat-engineer.md` | `src/domain/combat/**`, `src/gameplay/player/**`, `src/gameplay/enemies/**` | Tiled 맵, 서사 캐논 |
| Level Designer | `level-designer.md` | `public/maps/**`, `src/gameplay/world/**`, `src/data/world/**` | 전투 프레임 판정 |
| Narrative Designer | `narrative-designer.md` | `docs/02*`, `docs/12*`, `src/data/{dialogue,quests,factions,lore}/**` | 물리·렌더링 코드 |
| Visual & UI Engineer | `visual-engineer.md` | `src/ui/**`, `src/gameplay/vfx/**`, `src/infrastructure/audio/**`, `public/assets/**` | 전투 데미지 규칙, 저장 로직 |
| QA Auditor (Read-Only) | `qa-auditor.md` | `tests/**`, `reports/**` | 구현 코드 수정 금지 |

두 에이전트가 같은 파일을 동시에 수정하지 않는다.

## 5. 재개 가능한 마일스톤 운영 (M1 ~ M5)

- **M1 (부트스트랩 & 게이트):** 워크스페이스 추출, `qa_gate.mjs` 수리, `.agents/` 프론트매터 완비, Phaser 4.3 핵심 11스킬 설치, 기준선 통과.
- **M2 (데이터·도메인·고딕 비주얼/오디오 파이프라인):** 9종 V4 JSON 확정, 순수 도메인 10모듈 및 단위 테스트 완비, 절차적 고딕 타일셋·노멀맵·패럴랙스·캐릭터/보스 리그·Web Audio 합성기 구축.
- **M3 (플레이어·적·2페이즈 아우리엘 & 10방 Vertical Slice):** `TitleScene` + `WorldScene` + 10개 Tiled JSON 방 + `Watcher`/`Sentinel`/`Auriel(WARDEN-04)` + `L08` 2정거장 승강기 + NPC 대화 & `L07` 분기 선택.
- **M4 (듀얼 테마 UI & 성좌의 회로 모달):** Tier 0 양피지 ↔ Tier 2/3 청록 텔레메트리 HUD, 보스 바, 4×4 성좌의 회로 모달, `SaveRepository` 저장/불러오기.
- **M5 (독립 QA 감사 & 릴리스 후보):** `npm run qa`, `npm run build`, `npm run test:e2e`, `1280×720`/`1920×1080` 브라우저 플레이테스트 및 스크린샷(`reports/`).

## 6. 완료 보고 형식

모든 작업 완료 시 변경 파일 목록, 구현 동작, 실행 명령과 실제 출력, 테스트 통과/실패 수, 브라우저 스크린샷/콘솔 오류 여부, 미해결 위험을 명시하고 `STATUS.md`·`NEXT_TASK.md`·Git 커밋을 갱신한다.
