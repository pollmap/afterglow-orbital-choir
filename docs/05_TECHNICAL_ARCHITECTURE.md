# 05 — Technical Architecture (Web-native · V4.0 Gilded Enclosure)

## 1. Runtime / build stack

- **Phaser 4.3.0:** 2D 게임 프레임워크 (Beam WebGL 렌더러, Scenes, Cameras, Input, Animations, Lights2D, Tilemap, Arcade Physics).
- **TypeScript 5.9 (`strict: true`, `verbatimModuleSyntax: true`):** 순수 도메인 규칙, 전투 상태 머신, 데이터 계약, 퀘스트·월드 상태.
- **Vite 8.4:** 개발 서버 및 프로덕션 번들링.
- **Tiled Orthogonal JSON (`32×32px`):** 방 단위 맵·충돌·오브젝트 레이어(`public/maps/*.json`).
- **Vitest 5.1:** 순수 도메인 규칙 및 9종 JSON 데이터 계약 단위 테스트.
- **Playwright 1.66.1:** SwiftShader WebGL Chromium 자동 실행·입력·스크린샷·콘솔 0오류 검증.
- **Node.js 기준선:** `22.20+` (`.nvmrc` 및 `package.json` `engines.node` 동기화).
- **Tauri 2:** 브라우저 Vertical Slice 검증 완료 이후 선택적 데스크톱 패키징.

## 2. Main code architecture

```text
src/
├── main.ts
├── scenes/
│   ├── TitleScene.ts         # 타이틀 + 6대 출신 직업 선택
│   ├── CombatLabScene.ts     # 60Hz 전투·Veil-Break·SkyAlert 검증 샌드박스
│   ├── WorldScene.ts         # 10방 Tiled Vertical Slice 탐험·보스·승강기 씬
│   └── UIScene.ts            # (또는 HTML/CSS 오버레이 연동 HUD/대화/회로)
├── domain/                   # 순수 TypeScript (Phaser / Three / DOM import 금지)
│   ├── combat/
│   │   ├── AttackTimeline.ts
│   │   ├── InputBuffer.ts
│   │   ├── InterferenceCharge.ts
│   │   ├── VeilBreakSystem.ts
│   │   ├── StaminaSystem.ts
│   │   └── HitResolver.ts
│   ├── progression/
│   │   └── MoraCircuitSolver.ts
│   ├── quests/
│   │   └── StoryState.ts
│   └── world/
│       ├── SkyAlertSystem.ts
│       └── WorldGraphValidator.ts
├── gameplay/
│   ├── player/               # PlayerController
│   ├── enemies/              # Watcher, Sentinel, Auriel Boss AI
│   ├── world/                # TiledRoomLoader, DoorTransition, LiftController
│   └── vfx/                  # GothicTileIndices, ParallaxLighting, GothicVfx
├── data/                     # 9종 V4.0 SSOT JSON 데이터 계약 (schemaVersion: "4.0")
│   ├── combat/weapons-and-rites.json
│   ├── dialogue/vs-dialogues.json
│   ├── enemies/vertical-slice-enemies.json
│   ├── factions/human-factions.json
│   ├── lore/astrolabe-diagnostic-tiers.json
│   ├── progression/astrolabe-circuit-nodes.json
│   ├── progression/starting-classes.json
│   ├── quests/vs-quests.json
│   └── world/world-graph.json
├── infrastructure/
│   ├── audio/GothicAudioEngine.ts
│   └── save/SaveRepository.ts
└── ui/                       # 듀얼 테마(고딕 양피지 ↔ 청록 텔레메트리) 오버레이
```

## 3. Physics & Combat Boundaries

- **이동 물리:** Phaser Arcade Physics 사각형 바디 + `32×32` Tiled 충돌 레이어. 중력 `1250 px/s²`, 점프 `-600 px/s`(최대 고도 `144px`), 6f 코요테 타임.
- **전투 판정 분리:** 피해·체간·외피·치명타·간섭 계산은 물리 바디 겹침이 아닌 `AttackTimeline` + 로컬 히트박스 + 단일 `HitResolver.ts` 경로로 처리한다.
- **고정 60Hz 시뮬레이션:** 전투 판정·버퍼·쿨다운·외피·하늘 경보 타이머는 모두 60Hz accumulator 틱으로 진행한다.

## 4. Input architecture

논리 액션(`MoveLeft`, `MoveRight`, `Jump`, `LightAttack`, `HeavyAttack`, `Dodge`, `Deflect`, `RiteCast`, `Heal`, `Interact`, `AstrolabeMenu`, `Pause`)을 `InputBuffer(8f)`로 처리한다. UI 모달(대화, 성좌의 회로, 일시정지)이 열리면 전투 입력을 차단한다.

## 5. World & Level Data

- 마스터 연결 그래프는 `src/data/world/world-graph.json`이며, `WorldGraphValidator.ts`가 대칭성·도달성·순환 루프·보스 우회 시퀀스 브레이크 차단을 자동 검증한다.
- 각 활성 방(`verticalSliceActive: true`)은 `public/maps/<mapFile>`(`H01.json`..`L08.json`)을 로드한다.

## 6. Data Contracts & Save Persistence

- 모든 수치·대사·퀘스트·로어는 `src/data/**/*.json`에 두며 `scripts/qa_gate.mjs` + `tests/unit/DataContracts.test.ts`가 무결성을 검증한다.
- `SaveRepository.ts`는 `schemaVersion: "4.0"` 기반으로 `localStorage`에 출신 직업, 현재 방/체크포인트/릴레이 앵커, 해금 티어(`maxUnlockedTier`), `L07` 선택, 월드 플래그, 세력 우호도, 장착 성좌의 부품, 드롭 잔재를 안전하게 저장·복원한다.

## 7. 2.5D 전략 및 Phaser 4.3 규칙

- Vertical Slice의 2.5D 깊이는 **5레이어 패럴랙스 + Phaser 4 Lights2D (`setLighting(true)` + 노멀맵) + 전경 실루엣 + 동적 날씨(`SkyAlert`)**로 구현한다.
- Phaser 3 폐기 API(`setPipeline`, `preFX`, `postFX`, `setTintFill`, `BitmapMask`, `Geom.Point`, `Math.PI2`, `tweens.timeline`) 사용을 `scripts/qa_gate.mjs`에서 자동 금지한다.
- Phaser `World3D`는 Vertical Slice 안정화 이후 선택적 세트피스(거대 백탑 첨탑 등)에서만 검토한다.

## 8. Performance & Verification Gate

- 논리 해상도 `1280×720` (`Phaser.Scale.FIT`, CSS `!important` 덮어쓰기 금지).
- 모든 머지 전 필수 게이트: `npm run qa` → `npm run build` → `npm run test:e2e` → 브라우저 시각 검증(`reports/screenshots/`).
