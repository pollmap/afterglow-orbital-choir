# 14 — V4.0 통합 마스터 명세: 중세 고딕 위장 · 6대 직업 · 위상 파쇄 · 다크 소울 1 수직 월드

본 문서는 V4.0 최종 캐논(중세 고딕 판타지 90% + 사육사 AI 10% 반전)을 9종 JSON 데이터 계약, 10개 순수 도메인 모듈, 10방 Vertical Slice 레벨로 연결하는 마스터 설계서다.

---

## 1. 6대 플레이어블 출신 직업 (`starting-classes.json` & `weapons-and-rites.json`)

6대 출신 직업은 각기 고유 무기 6종과 고유 기도·성술·비술 6종을 가지며, 일반 약공격의 간섭 축적량을 낮게(`2~4`) 제한해 패링·가드 카운터·강공격 중심의 전술 전투를 유도한다.

| 키 | 직업명 | 시작 무기 | 시작 기도 / 성술 / 비술 (`Q`) | 전투 정체성 |
| :-: | :--- | :--- | :--- | :--- |
| `1` | **유랑 기사** (Wayfarer Knight) | `wayfarer_longsword` (장검, 76px) | `rite_bell_pulse` **종소리의 파동** | HP 110 · 균형 DPS 50.8 · 패링 & 가드 카운터 표준 |
| `2` | **대교구 사제** (Choir Cleric) | `cathedral_mace` (성당 철퇴, 70px) | `rite_golden_mend` **은총의 치유** | 최고 체간/초(`53.6/s`) · 간섭 120 · 치유(`+32 HP`, 6s 쿨다운) |
| `3` | **천문 학자** (Star-Reader) | `astral_rapier` (천문가의 세검, 84px) | `rite_starlight_lance` **별빛의 창** | 성술·강공격·패링 외피 효율 **1.35×** · 원거리(`420px`) 투사체 |
| `4` | **이단 심문관** (Inquisitor) | `cathedral_halberd` (성당 미늘창, 102px) | `rite_veil_shatter` **장막 파열** | 최장 102px 리치 · 금단 광역 외피 파쇄(`58 Veil`) |
| `5` | **납갑 고행자** (Leaden Penitent) | `leaden_greatsword` (납갑 대검, 96px) | `rite_iron_vow` **철의 서약** | HP 130 · 방사능 저항 55% · 최고 단타 체간(`36`) · 3초 슈퍼아머 |
| `6` | **파문된 도적** (Excommunicated Blade) | `curved_twin_daggers` (쌍단도, 60px) | `rite_veil_step` **성막의 틈** | 5f 초고속 · 스태미나 120 · **치명타 `1.6×`** · 고속 도약 베기 |

---

## 2. 시그니처 전투 시스템: 위상 파쇄 (`VeilBreakSystem.ts`)

- 보스 **성문의 수호천사, 아우리엘 (`auriel_warden_04`, HP 1100, P2 @ 40%)**과 성당 수호병은 황금 갑주와 빛의 날개 외피(`maxVeil: 100`)로 등장한다.
- 정밀 패링(`L`), 20f 가드 카운터(`J`), 강공격(`K`), 기도·성술·비술(`Q`)로 외피를 0으로 깨뜨리면 **3.0초(180f) 동안 `VEIL BROKEN`** 발동:
  - 황금빛 외피가 유리 파편처럼 폭발하며 내부의 **흑철 서보 관절과 청록 광학 코어**가 노출된다.
  - 노출 시간 동안 모든 피해가 **1.5×** 증폭되며, 아우리엘의 최초 파쇄 시 **성좌의 진단 Lv.2가 자동 해금**된다.
  - 외피 회복 직후 `4.0초(240f)` 간섭 저항 쿨다운이 적용된다.

---

## 3. 단계적 진실 해금 (Diegetic Tier 0 → 1 → 2 → 3 · `StoryState.ts`)

`astrolabe-diagnostic-tiers.json`의 6종 항목(`auriel_warden_04`, `causeway_watcher`, `cathedral_sentinel`, `LANDMARK_GOLDEN_SERAPH`, `damaged_soc_wafer`, `cistern_monolith`) 모두 `tier0`~`tier3` 4단계를 완비하며 실제 플레이로 해금된다:
- **Tier 0 (`gothic_parchment`):** 초기 상태. 100% 중세 경전 명칭·양피지 UI(스포일러 0건).
- **Tier 1 (`astrolabe_blueprint`):** `S01` 검은 모래 석판 회수 → `H01` 리나 전달.
- **Tier 2 (`telemetry_cyan`):** `B01` 아우리엘 최초 `Veil-Break` 시 자동 해금.
- **Tier 3 (`oscilloscope_terminal`):** `L07` 내실 제단 선택(`seal` / `restore`) 후 영구 해금 및 `M/F1` 자유 전환.

---

## 4. 월드 동적 기믹: 하늘의 경보 (`SkyAlertSystem.ts`)

1. **은총 (`grace`, heat 0–34):** 맑은 황금빛 황혼 하늘, 잔잔한 불티.
2. **응시의 식 (`gaze`, heat 35–69):** `L07` 중계 복원(`restore`) 시 즉시 격화. 구름 속 치천사 센서 링 개방, 인공 폭우 및 야외 물웅덩이 감전 활성화.
3. **가지치기의 천벌 (`pruning`, heat 70–100):** 4초(240f) 주기로 궤도 조준 레이저와 열선 기둥이 야외를 훑고 지나가며 석조 아치 아래로 엄폐 필요(임계 히스테리시스 적용).

---

## 5. 다크 소울 1 수직 상호연결 월드맵 (`world-graph.json`)

- **전체 그래프:** 17개 방 · 5개 순환 루프 · 3개 선택형 소형 던전 · 4개 비상 릴레이 앵커 · 0 대칭 오류 · **보스 우회 시퀀스 브레이크 원천 차단**(`B01→L07` `flag_auriel_defeated` + `L07↔G01` 양방향 `relay_spool` 잠금).
- **Vertical Slice 활성 10방 (`verticalSliceActive: true`):** `H01`, `L01`, `L02`, `S01`, `L03`, `L04`, `L05`, `B01`, `L07`, `L08`(`1280×1920` 2정거장 수직 화물 승강기 → `L04` & `H01`).
- **타일·점프 계약:** `32×32px` 고딕 석재 타일셋 + 노멀맵, 중력 `1250`, 점프 `-600`(최대 고도 `144px`).

---

## 6. 4×4 황동 성좌의 회로 기판 (`astrolabe-circuit-nodes.json` & `MoraCircuitSolver.ts`)

- 전원 코어 `(0,1)`에서 근접 `(3,0)`·공명 `(3,1)`·기동 `(3,3)` 3개 출력 노드로 연결.
- **진정한 빌드 트레이드오프:** 6종 부품 총 면적 `15셀 > 빈 공간 12셀` 및 초기 도선 예산 **`wireBudgetInitial: 6`** 강제로 모든 부품을 동시에 장착할 수 없다.
- **Vertical Slice 획득 3종 부품:** `hv_capacitor`(`S01`), `gold_bus_bar`(`L03`), `signal_amp_coil`(`L05`).
