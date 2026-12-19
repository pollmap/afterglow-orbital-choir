# 04 — Level & Quest Design (V4.0 Gilded Enclosure Canon)

## 1. 월드 구조

**구조:** 중앙 수직 허브(**종루 마을 `H01`**) + 5개 상호연결 고딕 구역 + 방 단위 Tiled JSON 네트워크(`src/data/world/world-graph.json`).

거대한 오픈월드가 아니라, 다크 소울 1처럼 수직으로 포개진 6개 구역(총 17개 방, 5개 순환 루프, 3개 선택형 소형 던전, 4개 비상 릴레이 앵커)을 촘촘하게 설계한다.

## 2. Vertical Slice 구역 그래프 (10개 활성 방 + 봉인 시야선)

```text
                       [A04 잿빛 고원 고가교] (Post-VS 사다리 지름길)
                                | (locked)
[L08 화물 승강 수직갱] ==(2정거장)== [H01 종루 마을 (고도 0)] ===(sealed)===> [F01 수몰 지하당]
   |           |                        |
   |           |                 [L01 성벽 관문]
   |           |                        |
   |           |                 [L02 외곽 성벽로] ---- [S01 성벽 하부 배수로 (선택)]
   |           |                        |
   |           |                 [L03 돌눈 회랑] ---- (sealed) [S03 수몰된 순례길]
   |           |                        |
   |      (중간 정거장)          [L04 접지 제단 (휴식/회로)] ---- (sealed) [S02 침수된 지하 경당]
   |                                    |
   |                             [L05 성문 앞 안뜰 (비상 릴레이 앵커)]
   |                                    |
   |                             [B01 대성문 안뜰 — 아우리엘]
   |                                    | (flag_auriel_defeated)
   +-----------------------------[L07 성문 내실 제단] ---(relay_spool)---> [G01 유리 수도원]
```

- **진행 무결성 규칙:** `B01 → L07`은 `flag_auriel_defeated`로 잠기고, `L07 ↔ G01` 양방향은 `relay_spool`(아우리엘 보상)로 잠겨 아우리엘을 우회해 `L07`/`L08`에 도달하는 시퀀스 브레이크를 원천 차단한다(`WorldGraphValidator.ts` 자동 검증).

## 3. 공간·플랫포밍 수치 계약 (`world-graph.json`)

- **타일 규격:** `32×32px` Orthogonal Tiled JSON (`public/maps/<ROOM>.json`), 타일셋 `gothic_stone_32.png` + 노멀맵 `gothic_stone_32_n.png`.
- **점프·물리 규격:** 중력 `1250 px/s²`, 점프 초속 `-600 px/s` → **최대 점프 고도 `144px`(4.5타일)**, 최대 수평 점프 `240px`(7.5타일), 코요테 타임 `6f`, 점프 버퍼 `8f`. 모든 필수 단차는 `≤ 112px`(3.5타일)로 설계한다.
- **승강 수직갱(`L08`):** 단일 고층 수직 방(`1280×1920px`)으로 구성해 상단(`L07`) → 중단(`L04`) → 하단(`H01`)을 승강기 케이지로 직접 내려다보며 이동하는 1차 제사장 엘리베이터 감동을 구현한다.

## 4. 방 역할 원칙

- **Hub (`H01`):** 랜드마크 3종 시야선(백탑 치천사, 바닥 수몰당 불빛, 좌측 잠긴 리프트), NPC 2명(마르쿠스·리나), 접지 제단.
- **Traversal (`L01`):** 조작·점프·분위기 학습, 위협 없음.
- **Observation (`L02`):** 원거리 돌눈 감시자 예고 학습 + 바닥 철창 아래 `S01` 선택 던전 암시.
- **Optional Dungeon (`S01`):** 호기심 보상 — 수문 기사 1체, 카시안 조우, `금지된 모래 석판`(Tier 1 단서) + `황동 축전구` 획득.
- **Combat (`L03`):** 원거리+근접 조합 전투, `금사 도선` 획득.
- **Checkpoint (`L04`):** 접지 제단 휴식·저장·성좌의 회로 편집·마르쿠스 순례 대화 + `L08` 중간 정거장 잠긴 문 시야 노출.
- **Pressure (`L05`):** 보스 앞 안뜰 조합전, `공명 구리 고리` 획득, **비상 릴레이 앵커** 배치(보스 재도전 단축).
- **Boss Arena (`B01`):** 2페이즈 **성문의 수호천사, 아우리엘 (`WARDEN-04`)** — 최초 위상 파쇄 시 Tier 2 자동 해금.
- **Narrative Choice (`L07`):** 사흘 전 명령 패킷 복호화 + 봉인/복원 분기 선택 → Tier 3 해금 + `Sky Alert` 및 세력 우호도 반영.
- **Shortcut (`L08`):** 2정거장 화물 승강기로 `L04`와 `H01` 잠긴 리프트 개방.

## 5. 6대 구역 설계 (전체 캐논)

1. **종루 마을 (`BELLWETHER` · 고도 0):** 회색 수도회와 유리 세공 길드 지하 공방이 공존하는 순례자 거점.
2. **외곽 성벽로 (`OUTER_CAUSEWAY` · 고도 0~+2):** 대성당 외벽 회랑, 부서진 석조 아치, 돌눈 성상과 성당 수문 기사가 순찰하는 Vertical Slice 주 무대. 보스: **성문의 수호천사, 아우리엘 (`WARDEN-04`)**.
3. **수몰 지하당 (`SUNKEN_CISTERN` · 고도 -2):** 납갑 순례단이 ‘연옥의 경계석’을 지키며 봉인한 침수 지하 수도당. 보스: **지하당의 세례자 (`DRAINER-02`)**.
4. **유리 수도원 (`GLASS_CLOISTER` · 고도 +1):** 깨진 스테인드글라스 온실 회랑과 약초사들의 숲. 보스: **유리 성당의 성녀 (`ORCHARD-PRIME`)**.
5. **잿빛 고원 (`ASH_MERIDIAN` · 고도 +3):** 석조 고가교와 천문 관측 첨탑이 솟은 고지대. 보스: **고원의 심판관 (`VIGIL-NEXUS`)**.
6. **백탑의 성채 (`WHITE_SPIRE` · 고도 +4):** 성좌 대교구 본산과 천개 의회 상층 성채, 구름 위 황금 치천사의 투영 중심. 최종 보스: **천궁의 황금 목자 (`CROWN & CANTICLE`)**.

## 6. Vertical Slice 퀘스트 계약 (`src/data/quests/vs-quests.json` & `src/data/dialogue/vs-dialogues.json`)

### 메인 퀘스트 — `q_bell_that_answered` (종이 응답한 밤)
1. `H01`에서 **종지기 수도사 마르쿠스**와 대화해 동쪽 성벽로의 경보 종 울림을 조사한다.
2. `L01~L03`을 돌파해 `L04` 접지 제단에 불을 밝힌다.
3. `L05` 비상 릴레이 앵커를 지나 `B01`에서 **아우리엘**을 격파한다(최초 위상 파쇄 시 **Tier 2 자동 해금**).
4. `L07` 성문 내실 제단에서 사흘 전 명령을 복호화하고 분기 선택(**Tier 3 해금** + `flag_z1_lift_unlocked`):
   - **제단 봉인 (`seal`):** `SkyAlert` `grace` 유지(`heat -15`), `회색 수도회 +20 / 성좌 대교구 +15 / 유리 세공 길드 -5 / 파문 기사단 -15`.
   - **중계 복원 (`restore`):** `SkyAlert` `gaze` 격화(`heat +45`, 폭우·물웅덩이 감전), `유리 세공 길드 +20 / 파문 기사단 +20 / 회색 수도회 -10 / 성좌 대교구 -20`.
5. `L08` 2정거장 화물 승강기로 `L04`와 `H01` 종루 마을에 귀환해 달라진 NPC 반응과 하늘 날씨를 확인한다.

### 선택 퀘스트 — `q_forbidden_tablet` (갈아 만든 유리 너머)
1. `L02` 바닥 철창 아래 `S01 성벽 하부 배수로`에서 **파문 기사단 카시안**과 조우하고 **금지된 모래 석판(`flag_s01_tablet_found`)** + `황동 축전구`를 회수한다.
2. `H01` 지하 공방의 **수석 렌즈공 리나**에게 석판을 전달하면 **황동 성좌의 진단 Lv.1(`flag_tier1_lens_unlocked`)**이 해금된다.

## 7. Tiled 오브젝트 레이어 규약

각 Tiled JSON 맵(`public/maps/H01.json` .. `L08.json`)은 `Back`, `Ground`, `Hazards`, `Objects` 레이어를 가지며 `Objects`에 아래 타입을 정의한다.
- `SpawnPoint` (`doorId`, `isDefault`)
- `DoorLink` (`doorId`, `targetRoomId`, `targetDoorId`, `lockedByFlag`, `requiredAbility`)
- `Checkpoint` (`checkpointKind`: `grounding_station | relay_anchor`)
- `EnemySpawn` (`enemyId`, `patrolRadiusPx`, `isBoss`)
- `NpcSpawn` (`npcId`)
- `Pickup` (`itemId`, `flagOnPickup`, `componentId`)
- `Interactable` (`interactableId`, `kind`: `l07_altar | lift_lever | lore_monolith`)
- `Hazard` (`hazardKind`: `puddle | rail_lane | radiation_grate`)
- `LightSource` (`colorHex`, `radiusPx`, `intensity`)
