# 04 — Level & Quest Design

## 1. 월드 구조

**구조:** 중심 거점 + 지역별 연결 구역 + 지역 안의 방 네트워크.

거대한 오픈월드가 아니라, 서로 연결되는 2D 구역을 촘촘하게 설계한다. 각 지역은 랜드마크, 주요 경로, 선택 경로, 보스 접근, 지름길 회귀를 포함한다.

## 2. 첫 지역 그래프

```text
[Bellwether Gate]
       |
[Low Ring / Outer Road] ---- [Optional Service Tunnel]
       |
[Surveyor Alcove]
       |
[Grounding Station]
       |
[Relay Yard] ---- [Locked Magline Route]
       |
[WARDEN-04 Arena]
       |
[Relay Control Room]
       |
[Shortcut Lift]
       |
[Grounding Station]
```

## 3. 방 역할

- **Traversal Room:** 점프 거리·낙하·이동 장치를 가르친다.
- **Combat Room:** 한 가지 적 조합을 학습시킨다.
- **Pressure Room:** 좁은 공간에서 원거리와 근접 위협을 조합한다.
- **Observation Room:** 랜드마크와 환경 단서를 보여준다.
- **Puzzle Room:** 전력·신호·수압 중 하나의 규칙을 가르친다.
- **Boss Arena:** 보스의 패턴과 약점이 공간 구조와 연결된다.
- **Shortcut Room:** 기존 경로로 돌아가는 보상을 준다.

한 방에서 새로운 적·환경 위험·이동 능력·퍼즐 규칙을 동시에 가르치지 않는다. 새로운 규칙 하나를 보여주고, 다음 방에서 응용하게 한다.

## 4. 레벨 디자인 원칙

1. 랜드마크를 먼저 보여주고 나중에 도달하게 한다.
2. 지름길은 실제 이동 시간을 줄이거나 두 구역을 연결한다.
3. 되돌아가기는 새 능력·새 월드 상태·새 NPC 반응이 있을 때만 시킨다.
4. 비밀 통로는 무기·룬·이동 모듈·기록·지역 변화 등 의미 있는 보상을 준다.
5. 보스 아레나는 지역 기능을 반영한다. WARDEN은 중계 시설을, DRAINER는 수위 제어를, VIGIL은 궤도 잔해 관측을 전투 규칙에 활용한다.
6. 플레이어가 길을 잃었을 때 화면 속 랜드마크와 방 연결로 스스로 복구할 수 있어야 한다.

## 5. 지역 설계

### A. 낮은 고리(The Low Ring)
- 과거 용도: 도시 순환도로·철도 서비스 통로.
- 시각: 차선·교통 카메라·깨진 승강장·나트륨등·덩굴.
- 플레이: 기본 전투, 시야, 첫 지름길, 첫 신호 장치.
- 적: Surveyor, Custodian.
- 보스: WARDEN-04.

### B. 잠긴 중계구(Flooded Relay)
- 과거 용도: 통신 다운링크와 배수 제어.
- 시각: 케이블 트렌치·펌프실·수면 반사·경고 표식.
- 플레이: 전기 위험, 수위 변화, 이동 플랫폼.
- 후속 보스: DRAINER.

### C. 유리 과수원(Glass Orchard)
- 과거 용도: 온실·종자 보관·환경 센서.
- 시각: 깨진 유리 지붕·관개선·희미한 식물·센서 폴.
- 플레이: 생태 퍼즐, 중립 기계와 적대 기계의 차이.
- 선택: 정착지 물 공급과 온실 보존 사이의 배분.

### D. 잿빛 자오선(Ash Meridian)
- 과거 용도: 위성 추적·통신 관측소·태양광 시설.
- 시각: 안테나 들판·부서진 태양광 패널·넓은 하늘.
- 플레이: 원거리 적, 신호 추적, 야외 이동.
- 보스: VIGIL Ground Interface.

### E. 관좌 하강국(Crown Downlink)
- 과거 용도: 정책 중재와 데이터 라우팅 시설.
- 시각: 서버 통로·대형 추적 안테나·케이블 브리지·비상등.
- 플레이: 기존 적 유형 조합, 환경 상태 전환, 최종 의사결정.
- 최종전: CROWN Interface.

## 6. 첫 퀘스트 — 종이 응답한 밤

목표:
1. 종울터 신호지기와 대화한다.
2. 경보 종과 승강장 아래의 신호 흔적을 조사한다.
3. 낮은 고리에서 Surveyor를 관찰하거나 처치한다.
4. MORA의 유지보수 포트를 활성화한다.
5. WARDEN-04를 격파한다.
6. 중계 제어실에서 최근 명령 패킷을 확인한다.
7. 마을로 돌아와 주민에게 사실을 설명한다.

선택:
- 지역 신호 복구: 향후 메시지·경로가 열리지만 인근 기계 순찰이 강화된다.
- 신호 격리: 당장 순찰은 줄지만 특정 기록과 경로가 잠긴다.

보상: Relay Spool, 첫 MORA 진단 기록, 접지소 지름길.

## 7. 사이드 퀘스트 — 비가 오지 않는 정원

초록 협약의 물지기는 정착지 정원에 물을 공급하려 한다. 오래된 관개 컨트롤러는 보존 온실에 유량을 몰아준다.

플레이어는 수로 지도를 복구하고 유지보수 통로를 통과해 컨트롤러에 도달한다. 온실이 단지 장식이 아니라 종자·곤충·식물 복원에 실제 역할을 한다는 사실을 발견한다.

선택:
- 정착지 우선: 즉시 농업 수확량이 증가하지만 온실 상태 저하.
- 균등 배분: 당장 이득은 작지만 온실을 유지. 조절기 부품이 필요.
- 현상 유지: 생태 경로와 일부 세력 신뢰를 유지하지만 정착지의 식량 압박이 커짐.

결과는 정원 아트, NPC 대사, 이후 아이템/경로 일부에 반영한다. 전체 캠페인을 세 갈래로 나누지 않는다.

## 8. 사이드 퀘스트 — 9번 승강장의 목소리

코일 조합의 회수꾼이 전력 없는 역에서 사람의 목소리를 들었다고 한다. 실제로는 승객을 대피시키려던 자동 방송이 센서 오류로 반복되는 것이다.

선택:
- 방송 기록 보존: ARCHIVE 조각과 대피 기록 획득.
- 방송 중지: 스피커 부품 획득, 인근 기계의 오인 호출 제거.
- 경보 재배선: 마을에 기계 순찰 경고를 제공.

## 9. 방 연결 데이터

Tiled 맵의 Object Layer를 통해 다음 엔티티를 정의한다.
- `SpawnPoint`: entityId, spawnKind
- `DoorLink`: doorId, targetRoomId, targetDoorId, lockedByFlag
- `Checkpoint`: checkpointId
- `EnemySpawn`: enemyId, variantId
- `BossTrigger`: bossId, arenaLockId
- `Interactable`: interactableId, interactionType
- `CameraBounds`: 지역 카메라 제한
- `LorePickup`: recordId
- `Hazard`: hazardId, hazardType

각 맵의 ID와 링크는 `world/room-manifest.json`에 기록한다. 런타임에서 맵 순서나 좌표를 하드코딩하지 않는다.

## 10. 퀘스트 데이터 계약

각 퀘스트는 고유 ID, 전제 플래그, 단계 ID, 목표 유형, 대상 ID, 완료 조건, 보상 ID, 월드 상태 변경, 후속 퀘스트 ID를 가진다. 퀘스트 데이터와 실행 코드를 분리하고, 상태 변경은 하나의 WorldState 서비스에서 처리한다.

## 11. Vertical Slice 방별 체크리스트

- Gate: 조작 학습, 시야 랜드마크.
- Outer Road: 낮은 위협 1회.
- Surveyor Alcove: 감지·경보 패턴 학습.
- Optional Tunnel: 기록 또는 무기 재료 보상.
- Grounding Station: 휴식과 리셋.
- Relay Yard: 근접+원거리 조합.
- WARDEN Arena: 패턴 학습과 간섭 사용.
- Control Room: 세계 상태 선택.
- Shortcut Lift: 즉각적인 회귀 보상.
