# Changelog — V3.2 FINAL (QA Hardened Master Release)

## V3.1 -> V3.2 FINAL 버그 수정 및 개선 내역 (전수 감사 완료)
1. **TypeScript `strict: true` 컴파일 버그 수정 (`src/scenes/CombatLabScene.ts`):**
   - `Sprite.body`가 `Body | StaticBody | null` 유니온 타입이어서 `tsc --noEmit`에서 실패하던 문제를 `getPlayerBody()` 타입 가드로 해결.
2. **전투 수치 하드코딩 제거 (`src/scenes/CombatLabScene.ts`):**
   - `src/data/combat/weapons-and-arts.json`에서 기본 무기(`grounding_rod_blade`) 및 `Pulse` 비용을 직접 로드하도록 데이터 주도 아키텍처 완결.
3. **8프레임 입력 버퍼 정식 구현 + 브라우저 `F1` 충돌 해결:**
   - 순수 도메인 모듈 `src/domain/combat/InputBuffer.ts` 및 단위 테스트(`InputBuffer.test.ts`) 신설·연동.
   - `F1`(브라우저 도움말)·`Space`·`Tab` 키 캡처 추가 및 `M` 보조 단축키 지원.
4. **`MoraCircuitSolver.ts` 출력 노드 역류(Backflow) 알고리즘 버그 수정:**
   - 인접 출력 노드 `(3,0)`↔`(3,1)` 사이로 전류가 역류하던 결함을 출력 노드 단방향 종단(Sink) 분리 및 고정 노드 덮어쓰기 차단으로 해결하고 회귀 테스트 추가.
5. **숏컷 동선 모순 해소 (`D-009`):**
   - `L08_SHORTCUT_LIFT`를 **2정거장 수직 화물 리프트(`L07 제어실 ↔ L04 접지소 ↔ H01 종울터 허브`)**로 통합해 `docs/04`·`07`과 `docs/14`의 다크 소울 1 제사장 엘리베이터 구조를 완벽히 일치시킴.
6. **적·보스 데이터 계약 추가 (`src/data/enemies/vertical-slice-enemies.json`):**
   - `Surveyor`, `Custodian`, 2페이즈 `WARDEN-04` 스펙 JSON 및 `tests/unit/DataContracts.test.ts` 추가.
7. **프롬프트·문서·E2E 테스트·폴더 구조 전수 최신화:**
   - `prompts/00_ANTIGRAVITY_KICKOFF_COPYPASTE.md` 신설, `prompts/01~02`, `DECISIONS_LOG.md`, `SETUP_AND_FIRST_7_DAYS.md`, `docs/14` 제목 번호(`# 14`), `PACKAGE_MANIFEST.txt` 일괄 갱신.
   - `tests/e2e/game.spec.ts`에 콘솔 오류(`console.error`/`pageerror`) 0건 검증 및 실제 키 입력 시나리오 추가.
   - `public/maps`, `public/assets/*`, `reports/*` 디렉토리 `.gitkeep` 보존.
