# 09 — QA, Performance & Release Plan

## 1. 테스트 피라미드

### Unit tests (Vitest)
- attack window 활성 프레임 계산
- 입력 버퍼 만료와 우선순위
- stamina 비용 / 부족 처리
- 패링 성공·실패 판단
- Interference 증가·소비·상한
- 퀘스트 전제와 월드 플래그 전이
- room graph의 유효성
- 저장 데이터 schemaVersion / migration

### Integration tests
- Player + enemy hit resolver
- 보스 페이즈 전환
- 접지 제단 저장 및 재로드
- door link 이동 / target spawn ID
- 위상 파쇄(`Veil-Break`)·공명 간섭 후 적 상태 전이
- 단계적 진실 해금(Tier 0→1→2→3) 및 `Sky Alert` 상태 전이

### Browser tests (Playwright)
- 페이지 로딩, Canvas 존재, 게임 크기
- 키 입력 후 플레이어 위치 변화
- 공격 입력 후 적 HP 변화
- 브라우저 콘솔 오류 없음
- 메뉴·일시정지·전체화면
- 16:9와 비표준 창 크기 스크린샷

## 2. Debug overlay

개발 빌드에서만 표시:
- FPS, frame delta, fixed simulation tick
- player state / facing / velocity
- current attack ID and frame
- active hitbox / hurtbox
- enemy state / telegraph ID
- HP / stamina / interference
- room ID / door ID / world flags

## 3. QA 증거

AI 에이전트의 보고는 다음 파일로 남긴다.
- `reports/test-run-YYYYMMDD.md`
- `reports/screenshots/*.png`
- `reports/console/*.txt`

테스트 명령이 실행되지 않았다면 통과했다고 표시하지 않는다. 브라우저 화면을 열지 못했으면 “시각 테스트 미실행”이라고 기록한다.

## 4. 성능 측정

목표 노트북 사양이 확정되지 않았으므로 특정 FPS를 보장하지 않는다. 먼저 다음을 측정한다.
- 개발 빌드와 프로덕션 빌드
- 평균 FPS, 1% low, 프레임 타임
- 씬별 GPU/CPU 부하
- 텍스처 메모리
- 최다 파티클·적 수 상황
- 브라우저와 Tauri WebView 간 차이

## 5. 접근성·조작

- 키 재매핑
- 게임패드 감지 및 버튼 프롬프트
- 화면 흔들림 강도
- 플래시 효과 감소
- UI 크기 및 명암 가독성
- 패링 타이밍 보조 옵션은 게임 밸런스와 분리된 접근성 보조로 검토

## 6. 릴리스 단계

1. Local Combat Lab
2. Internal Vertical Slice
3. External Playtest Build
4. Demo Candidate
5. Desktop wrapper validation
6. Public Demo / storefront preparation

스토어 제출과 콘솔 배포는 별도 사업·기술 검토가 필요하다. Phaser 공식 안내도 콘솔을 직접 타깃하는 프로젝트에서는 적합성 한계를 명시한다.
