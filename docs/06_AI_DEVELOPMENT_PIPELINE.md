# 06 — Antigravity AI Development Pipeline

## 1. 운영 모델

사람(프로젝트 오너)이 게임의 재미·설계·최종 병합을 책임진다. Antigravity는 계획·구현·리서치·브라우저 테스트를 수행하는 개발팀으로 사용한다. 에이전트가 많을수록 자동으로 품질이 올라가는 것은 아니다. 작업 경계, 파일 소유권, 검증 기준이 먼저다.

## 2. 필수 기초 설정

프로젝트 루트의 `AGENTS.md`는 프로젝트의 변하지 않는 원칙과 현재 기준 문서를 가리킨다. `.agents/rules/`에는 전역 규칙을 둔다. `.agents/skills/<skill-name>/SKILL.md`에는 반복 가능한 업무 절차를 둔다. `.agents/agents/*.md`에는 역할별 커스텀 에이전트를 정의한다.

Phaser 공식 Agent Skills 설치:

```bash
npx skills add phaser.io --skill '*' -y
```

설치 후 `phaser4-core`부터 읽고 실제 작업에 필요한 Scenes, Arcade Physics, Tilemaps, Cameras, Input, Animations, Audio, World3D 기술 스킬을 확인한다. Phaser 공식 문서는 모델이 Phaser 3 API를 섞어 쓰는 문제를 줄이기 위해 릴리스별 33개 Agent Skills를 제공한다고 안내한다. 패키지 설치만으로 끝내지 말고 `node_modules/phaser/skills` 또는 설치된 skill 경로를 실제 확인한다.

## 3. Antigravity 작업 모드 선택

| 모드 | 언제 사용 | 이 프로젝트의 예 |
|---|---|---|
| 기본 단일 에이전트 | 작고 한 파일 중심인 작업 | 텍스트 수정, 작은 버그 |
| `@research` / research subagent | 코드베이스 구조·API 조사 | Phaser 4 API 조사, 레벨 포맷 조사 |
| `@browser` / browser subagent | 실제 브라우저 동작·스크린샷·콘솔 확인 | Combat Lab 플레이, UI 겹침 검사 |
| `/swarm` | 파일·질문·테스트가 분리 가능한 넓은 작업 | 전투 밸런스 조사, 퀘스트 JSON 검사, 아트 파이프라인 조사 병렬 수행 |
| `/boost` | 깊게 얽힌 문제 | hit-stop과 fixed-step 사이의 타이밍 버그 |
| `/teamwork` | 여러 마일스톤이 있는 프로젝트 | Vertical Slice 전체 구현과 독립 감사 |

기능·명령어·사용 가능 플랜은 Antigravity 앱/CLI 버전에 따라 다를 수 있다. 명령이 노출되지 않으면 앱의 현재 도움말과 계정 기능을 확인한다.

## 4. 5일짜리 연속 작업을 기대할 때의 현실적 운영

Antigravity 문서는 Teamwork의 일반 작업 범위를 수 시간~수 일로 설명하고, Sentinel / Project Orchestrator / 감사 역할을 통한 마일스톤·핸드오프 운영을 설명한다. 그러나 특정 에이전트가 5일간 중단 없이 실행된다는 보장은 없다. 모델 할당량, 승인 요청, 터미널 종료, 네트워크, 실패한 테스트, 작업 범위, 앱 세션 등의 영향을 받는다.

따라서 “5일 동안 알아서 만들기”가 아니라 “5일짜리 프로젝트를 재개 가능한 마일스톤으로 운영”한다.
- 각 마일스톤은 독립 브랜치/커밋과 완료 문서를 남긴다.
- 멈춰도 README의 현재 상태에서 다시 시작할 수 있어야 한다.
- 하루 종료 시 `STATUS.md`, `NEXT_TASK.md`, 테스트 결과, diff 요약을 갱신한다.
- 데이터 삭제·대량 파일 변경·외부 배포는 명시적 승인 전 실행하지 않는다.
- 에이전트 출력만 믿지 않고 빌드 로그와 브라우저 증거를 확인한다.

## 5. 병렬 에이전트 파일 소유권

권장 역할과 파일 경계:

| 역할 | 소유 범위 | 금지 범위 |
|---|---|---|
| Orchestrator | 티켓, 일정, 통합, STATUS | 도메인 코드 무단 수정 |
| Combat Engineer | `src/domain/combat`, `src/gameplay/player`, combat tests | Tiled room 데이터 |
| Enemy Engineer | `src/gameplay/enemies`, `src/gameplay/bosses`, enemy data | Player controller |
| Level Engineer | `public/maps`, map loader, room manifest | combat rules |
| Narrative Designer | `docs/02*`, `src/data/quests`, dialogue data | core physics |
| QA / Browser | `tests/e2e`, test reports, screenshots | 구현 코드 변경(버그는 티켓으로 보고) |

실제 프로젝트에서는 하나의 파일을 두 에이전트가 함께 소유하지 않는다.

## 6. Git worktree 전략

- 독립적인 파일 묶음은 별도 worktree/branch에 할당한다.
- 통합 에이전트만 `dev`에 cherry-pick 또는 PR merge한다.
- 공통 타입이나 API가 바뀌면 먼저 계약 문서를 갱신하고 작업자에게 알린다.
- worktree를 만들 수 없는 경우 공유 workspace 병렬 편집을 피하고 순차 실행한다.

## 7. 권장 5일 스프린트 예시

### Day 1 — 구조 조사와 전투 설계
- Phaser 공식 skill 설치 및 문서 확인.
- 기존 프로젝트 분석, 빌드 및 테스트 실행.
- 전투 상태 머신·입력 액션·공격 데이터 계약 확정.
- 산출물: 설계 노트, 아키텍처 변경 승인.

### Day 2 — 플레이어 / Physics
- 이동·점프·착지·카메라·테스트 룸.
- 입력 버퍼와 상태 디버그 HUD.
- 산출물: 브라우저에서 움직이는 캐릭터.

### Day 3 — 전투 / 적 AI
- 근접 공격, 회피, 패링, 히트박스, 적 1종.
- unit test와 브라우저 시나리오.
- 산출물: 1분 전투 루프.

### Day 4 — 보스 / 레벨
- WARDEN-04 1페이즈, 방 연결, 접지소, 지름길.
- browser agent가 스크린샷·콘솔·입력 확인.
- 산출물: 보스 접근까지 가능한 구간.

### Day 5 — 통합 / 검증
- 통합, 밸런스 조정, 오류 수정, README와 CHANGELOG.
- 독립 QA 에이전트가 결함을 찾고 성공 감사.
- 산출물: 데모 빌드 후보와 알려진 문제 목록.

이 일정은 에이전트의 무인 연속 실행 약속이 아니라, 사람이 검토하는 5일 작업 계획이다.

## 8. 완료 보고 형식

모든 에이전트는 다음을 보고한다.
1. 바뀐 파일 목록.
2. 구현한 동작.
3. 실행한 명령과 실제 결과.
4. 테스트 통과/실패 수.
5. 브라우저 스크린샷 또는 재현 절차.
6. 미해결 문제와 위험.
7. 다음 작업에서 필요한 결정.

“완료했습니다”만으로는 티켓을 닫지 않는다.
