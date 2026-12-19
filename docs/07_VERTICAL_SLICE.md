# 07 — Vertical Slice Production Spec

## 1. 목표

처음 플레이하는 사람이 20~30분 안에 이동, 탐험, 전투, 접지소, 첫 보스, 신호 교란, 선택의 결과를 경험하는 데모.

## 2. 플레이어 기능

- 좌우 이동·가속·감속
- 점프·낙하·착지
- 약공격·강공격 중 최소 약공격 1종 우선
- 회피·패링
- 신호 도구 Pulse
- HP / Stamina / Interference HUD
- 상호작용
- 사망·재시작·접지소

## 3. 적과 보스

### Surveyor
탐지형. 플레이어의 움직임을 포착하고 경보를 발생시킨다. 직접 공격보다 전투를 시작시키는 역할.

### Custodian
근접 경비형. 짧은 전조 후 공격하고 긴 회복 창을 준다.

### WARDEN-04
중계 시설 방어 장치. 근접 패턴 + 전력선 환경 공격 + 유지보수 패널 노출.

## 4. 지도

```text
BELLWETHER_GATE
   -> LOW_RING_OUTER
      -> SURVEYOR_ALCOVE
      -> OPTIONAL_SERVICE_TUNNEL
      -> GROUNDING_STATION
         -> RELAY_YARD
            -> WARDEN_ARENA
               -> RELAY_CONTROL
                  -> SHORTCUT_LIFT -> GROUNDING_STATION
```

## 5. 완료 조건

- 메인 메뉴에서 데모 시작.
- 브라우저 전체화면·스케일링 정상.
- 캐릭터 이동과 지형 충돌 정상.
- 공격·회피·패링의 프레임 창이 분리됨.
- 적이 전조 후 공격함.
- 신호 간섭으로 적의 특정 상태를 중단함.
- 보스의 전투 패턴 2종과 2페이즈 진입.
- 접지소에서 진행 상태 저장.
- 사망 후 접지소에서 재시작.
- 지름길이 열린 뒤 왕복 동선이 실제로 줄어듦.
- 브라우저 콘솔 오류 0건.
- Playwright smoke test 통과.

## 6. 순서

1. 빈 방 + 조작.
2. 지형 충돌과 카메라.
3. Dummy enemy + 타격 판정.
4. 공격 상태 + 입력 버퍼.
5. 회피와 패링.
6. Surveyor/Custodian.
7. Interference Pulse.
8. Grounding Station.
9. WARDEN-04.
10. Tiled 맵과 방 전환.
11. 퀘스트 플래그와 결과.
12. 아트 교체와 사운드.

각 단계는 플레이 가능한 커밋으로 남긴다.
