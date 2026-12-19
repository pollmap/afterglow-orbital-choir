# 05 — Technical Architecture (Web-native)

## 1. Runtime / build stack

- Phaser 4.3.0: 2D game framework, scene lifecycle, renderer, camera, input, animation, audio, Tilemap, Arcade Physics.
- TypeScript: application and domain logic.
- Vite 8.4: local development server and production bundling.
- Tiled JSON: room maps and gameplay markers.
- Vitest 5.1: domain logic and data validation tests.
- Playwright 1.66.1: browser smoke test, input workflow, screenshot capture.
- GitHub: version control, issues, branches, pull requests.
- Tauri 2: optional desktop wrapper after the browser build is stable.

Node.js baseline: 22.12+ (use a supported current LTS; pin exact runtime in `.nvmrc` / `package.json` when the development laptop is confirmed).

## 2. Why Phaser, not a traditional editor engine?

Phaser is a JavaScript/TypeScript library included in a web page. It is not a full desktop editor and is not a full 3D engine. That aligns with a code-first workflow in Antigravity. Its job is to provide reliable rendering, scenes, camera, keyboard/gamepad input, animation, audio, tilemaps and basic physics. The project owns gameplay rules and data.

## 3. Main code architecture

Use clean boundaries:

```text
src/
├── main.ts
├── app/
│   ├── config.ts
│   └── GameBootstrap.ts
├── scenes/
│   ├── BootScene.ts
│   ├── MenuScene.ts
│   ├── CombatLabScene.ts
│   ├── RoomScene.ts
│   └── UIScene.ts
├── domain/
│   ├── combat/
│   │   ├── AttackTimeline.ts
│   │   ├── HitResolver.ts
│   │   ├── CombatStateMachine.ts
│   │   └── InterferenceSystem.ts
│   ├── entities/
│   ├── progression/
│   ├── quests/
│   └── world/
├── gameplay/
│   ├── player/
│   ├── enemies/
│   ├── bosses/
│   ├── interactables/
│   └── traversal/
├── data/
│   ├── weapons/
│   ├── enemies/
│   ├── runes/
│   ├── quests/
│   └── world/
├── infrastructure/
│   ├── input/
│   ├── save/
│   ├── audio/
│   ├── telemetry/
│   └── asset-loading/
└── ui/
```

Phaser Scene은 라이프사이클·렌더링·객체 배치·입력 연결을 담당하고 핵심 규칙은 `domain/` 또는 `gameplay/`에서 테스트 가능한 TypeScript로 구현한다.

## 4. Physics / combat strategy

### Movement physics

첫 프로토타입은 Phaser Arcade Physics의 사각형 바디와 타일 충돌을 사용한다. 플랫폼 게임과 간단한 AABB 충돌에 적합하고 고급 강체 시뮬레이션을 요구하지 않는다. 중력·가속·점프·경사/플랫폼 문제는 Combat Lab에서 검증한다.

### Combat collision

피해 판정은 물리 바디에 의존하지 않는다. 공격 데이터의 프레임 창과 로컬 히트박스를 기준으로 독립 판정한다. 플레이어 이동 충돌과 공격 판정을 분리해야 공격 도중 스프라이트의 폭이 바뀌어도 지형 충돌이 흔들리지 않는다.

### Fixed-step

전투 시뮬레이션은 60Hz accumulator 기반 업데이트를 사용한다. Phaser Arcade Physics도 fixed-step 업데이트를 지원한다. 게임 규칙의 프레임 카운트는 render delta가 아니라 simulation tick에 연결한다. pause, hit-stop, slow-motion은 게임 시계와 UI 시계를 분리한다.

## 5. Input architecture

`InputMap`에서 논리 액션을 정의한다: MoveLeft, MoveRight, Jump, LightAttack, HeavyAttack, Dodge, Deflect, SignalTool, Heal, Interact, Pause.

- 키보드와 게임패드는 동일한 액션으로 변환.
- 6~8 프레임 입력 버퍼.
- 짧은 패링 입력은 중복 입력 방지.
- UI 포커스 때 게임 조작 차단.
- 재매핑과 접근성은 정식 데모 전 구현.

## 6. World / level data

Tiled에서 각 방을 Orthogonal JSON 맵으로 내보낸다. Phaser Tilemap은 Tiled JSON을 직접 읽을 수 있다. `Ground`, `Back`, `Foreground`, `Collision`, `Hazards`, `Objects` 레이어를 사용한다. 오브젝트는 위 04 레벨 문서의 entity schema를 따른다.

`room-manifest.json`은 방 ID, 맵 URL, 출입구 링크, 기본 spawn, 접지소, 지역 태그를 보관한다. 방 문은 `targetRoomId + targetDoorId`로 연결하며 씬 노드 경로에 의존하지 않는다.

## 7. Data contracts

무기, 공격, 적, 룬, 퀘스트, 아이템, 월드 플래그는 타입이 정의된 JSON/TS 데이터로 저장한다.

- 런타임 코드는 데이터 ID를 통해 정의를 읽는다.
- 밸런스 값은 데이터 파일에서 수정한다.
- 게임 저장에는 정의 원본을 복사하지 않고 ID와 플레이어 상태만 저장한다.
- JSON schema 또는 런타임 validator로 콘텐츠 오류를 검사한다.

## 8. Save / persistence

브라우저 데모: IndexedDB 기반 저장을 우선하고, 설정처럼 작은 값은 localStorage를 사용한다. 저장 파일은 `schemaVersion`을 포함한다. Tauri 도입 이후에는 로컬 파일 저장 어댑터를 추가하되 `SaveRepository` 인터페이스를 유지한다.

저장 내용:
- 버전 / 세이브 ID / 플레이 시각
- 마지막 접지소 및 spawn ID
- 체력·업그레이드·무기·룬 loadout
- 잔재·부품·인벤토리
- 퀘스트 진행 ID와 선택
- WorldState flags
- 발견한 방·랜드마크

씬 전체를 직렬화하지 않는다.

## 9. Tauri desktop wrapper

Tauri 2는 HTML/JS/CSS 프런트엔드를 OS WebView 안에서 실행하고 필요하면 Rust 기반 시스템 기능을 연결하는 래퍼다. Phaser 게임 로직을 다시 작성하지 않는다.

도입 조건:
- 브라우저 프로덕션 빌드가 안정적.
- Windows 실제 기기에서 WebGL, 입력, 전체화면, 오디오, 저장을 검증.
- OS WebView의 렌더러 차이를 수용할 수 있음.

Electron은 Chromium 일관성이 필요한 경우 대안이지만 번들 크기와 메모리 오버헤드를 검토한다. 초기에는 둘 다 도입하지 않는다.

## 10. 2.5D 기술 검토

### Phase A — 2D 깊이 연출 (기본)
- 3~5개 패럴랙스 레이어.
- 전경 오브젝트 가림과 캐릭터 실루엣 분리.
- 조명·안개·입자·색온도 변화.
- 일부 배경을 큰 고해상도 이미지로 제작.

### Phase B — Phaser World3D experiment
작은 저폴리 세트 피스, 안테나 회전, 기계 내부 공간을 실험한다. World3D는 별도의 depth buffer를 가진 3D 공간을 Phaser Game Object로 그리지만 WebGL only이고 자체 3D physics·모델 로더가 없다. 핵심 전투에는 쓰지 않는다.

### Phase C — Three.js proof of concept (선택)
Three.js + OrthographicCamera + GLTFLoader + AnimationMixer로 3D 캐릭터와 환경을 측면 카메라에서 보여준다. Rapier3D는 실제 물리가 필요한 경우만 추가한다. 캐릭터를 한 평면에 고정하고 이동 축을 제한한다. 최소 한 개 테스트 아레나를 Phaser 버전과 비교해 프레임 성능·에셋 제작 시간·개발 복잡성을 평가한다.

## 11. Performance budgets (초기 목표)

- 1280×720 논리 해상도, 반응형 letterbox.
- 목표 60fps; 최저 사양 기준은 실제 노트북 측정 후 설정.
- 매 프레임 새 객체 생성 금지(파티클·탄환은 pool 검토).
- 대형 배경은 구역별 로딩·해제.
- 2D 조명과 파티클 수 제한.
- 프로파일링 전 성능 최적화 금지.

## 12. Repository layout

```text
AGENTS.md
.agents/
  rules/
  skills/
  agents/
docs/
research/
prompts/
public/
  assets/
    sprites/ backgrounds/ tilesets/ audio/ fonts/
  maps/
src/
  app/ scenes/ domain/ gameplay/ data/ infrastructure/ ui/
tests/
  unit/ e2e/ visual/
package.json
vite.config.ts
tsconfig.json
index.html
```

## 13. Git workflow

- `main`: 마지막으로 검증한 playable build.
- `dev`: 통합 브랜치.
- `feat/<bounded-task>`: 기능 작업.
- `fix/<issue>`: 버그 수정.
- `art/<asset-pack>`: 아트·맵 데이터.

커밋 예시:
- `feat(combat): add frame-authored deflect window`
- `feat(world): add room door graph loader`
- `fix(enemy): prevent attack state from retriggering`
- `docs(lore): add CANTICLE node timeline`

AI 병렬 작업은 각기 격리된 Git worktree/branch를 사용한다. 두 에이전트가 같은 파일을 동시에 수정하지 않는다.
