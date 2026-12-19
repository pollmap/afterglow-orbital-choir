# 03 — Combat Specification (V4.0 Gilded Enclosure Canon)

## 1. 전투의 핵심 약속

전투는 적의 예고 동작을 읽고 거리·타이밍을 재며 주도권을 탈환하는 정밀 60Hz 소울라이크 액션이다. **정밀 패링(`L`)**, **20프레임 가드 카운터(`J`)**, **기도·성술·비술(`Q`)**은 일반 공격의 대체물이 아니라 **황금 외피(`Veil`)를 파쇄해 기계 코어를 노출시키는 핵심 전술**이다. 모든 수치는 `src/data/progression/starting-classes.json`, `src/data/combat/weapons-and-rites.json`, `src/data/enemies/vertical-slice-enemies.json`에서 데이터 주도로 로드한다.

## 2. 입력 및 기본 동작

| 동작 | 논리 액션 | 기본 입력 | 규칙 |
|---|---|---|---|
| 좌우 이동 | `MoveLeft/Right` | `A / D` 또는 방향키 | 지상 가속·감속, 공중 제어 |
| 점프 | `Jump` | `Space` / 남쪽 버튼 | 6f 코요테 타임, 8f 점프 버퍼, 최대 점프 고도 `144px` |
| 약공격 / 가드 카운터 | `LightAttack` | `J` / X | 빠른 시작; 가드/패링 직후 20~24f 창 안이면 **가드 카운터** 발동 |
| 강공격 | `HeavyAttack` | `K` / Y | 높은 체간·외피 파괴, 긴 경직 |
| 회피 | `Dodge` | `Shift` / B | 방향 회피, 스태미나 `22`, 무적 `8f` (다이오드 장착 시 `+2f`) |
| 정밀 패링 / 가드 | `Deflect` | `L` / LB | `5~6f` 정밀 패링 창(금사 도선 `+2f`), 이후 일반 가드(스태미나 `14`/타) |
| 기도·성술·비술 | `RiteCast` | `Q` / RB | 신앙 공명(Interference) 소비 + 쿨다운 적용, 직업별 고유 6종 |
| 회복 | `Heal` | `R` / D-pad Up | 접지 제단·릴레이 앵커에서 충전되는 제한 회복 성수(3회, +35 HP) |
| 상호작용 | `Interact` | `E` / A | NPC, 접지 제단, 제단 단자, 승강기 레버, 문 |
| 성좌의 회로 | `AstrolabeMenu` | `Tab` | 접지 제단에서 4×4 성좌의 회로 편집 |
| 출신 전환 (Lab) | `ClassSwap` | `1 ~ 6` | Combat Lab / 허브 제단에서 6대 출신 직업 전환 |

## 3. 상태 머신

Player states:
- `Idle`, `Run`, `Jump`, `Fall`, `Land`
- `LightStartup`, `LightActive`, `LightRecovery`
- `HeavyStartup`, `HeavyActive`, `HeavyRecovery`
- `GuardCounterStartup`, `GuardCounterActive`, `GuardCounterRecovery`
- `Dodge`, `DeflectActive`, `GuardHold`, `RiteCast`, `Heal`, `Interact`
- `Hitstun`, `OverloadStun`, `Death`

모든 전이는 명시적 조건과 8프레임 `InputBuffer`(`currentTick < expiresAtTick`)를 따른다.

## 4. 전투 시뮬레이션과 렌더링 분리

- 렌더링은 모니터 주사율을 따르되 전투 타임라인·타이머·판정은 고정 **60Hz** accumulator(`16.667ms/tick`)로 계산한다.
- 공격 데이터(`AttackTimeline.ts`)는 `startupFrames`, `activeFrames`, `recoveryFrames`와 피해·체간·외피·스태미나·간섭 값을 한 JSON 계약에서 공유한다.
- 이동 충돌(`Arcade.Body`)과 전투 피격 판정(`HitResolver.ts`)을 엄격히 분리한다.

### 6대 무기군 프레임·DPS 밸런스 기준 (`weapons-and-rites.json`)
- **단검 (`curved_twin_daggers`, 60px):** 5/4/9f, 기본 Light DPS 50.0, **치명타(`1.6×`) 시 80.0 DPS** (경직·배후·위상 파쇄 적 특화).
- **세검 (`astral_rapier`, 84px):** 6/4/11f, Light DPS 45.7; 천문 학자의 `veilBreakMultiplier: 1.35`는 **성술·강공격·패링**에만 적용해 약공격 연타 남용을 방지한다.
- **장검 (`wayfarer_longsword`, 76px):** 8/4/14f, Light DPS 50.8, 표준 균형.
- **철퇴 (`cathedral_mace`, 70px):** 9/4/15f, Light DPS 45.0, **최고 체간/초(`53.6/s`)**.
- **미늘창 (`cathedral_halberd`, 102px):** 10/5/16f, Light DPS 50.3, 최장 리치.
- **납갑 대검 (`leaden_greatsword`, 96px):** 15/6/24f, Light DPS 45.3, 단일 타격 최고 경직·체간(`36`), 최고 스태미나 소모(`22/36`).

## 5. 전투 자원 4종 (명확한 역할 분리)

- **HP:** 생존력 (`90 ~ 130`, 납갑 고행자 최고).
- **Stamina (`StaminaSystem.ts`):** 공격·회피(`22`)·가드(`14`)에 소비. `36f` 지연 후 초당 `32` 회복(고갈 시 초당 `18`). 무한 회피와 대검 난사를 억제한다.
- **신앙 공명 / 간섭 (`InterferenceCharge.ts`):**
  - **Tier 0 표기:** `신앙 공명 (Faith Resonance)` / **Tier 2+ 표기:** `전자기 간섭 (Interference)`.
  - **획득 원칙:** 일반 약공격은 매우 적게(`2~4`) 축적해 약공격 연타로 무한 치유나 자가 과부하가 일어나지 않도록 한다. 핵심 획득 수단은 **정밀 패링 성공(`+18`)**, **가드 카운터(`+8~12`)**, **강공격(`+5~8`)**이다.
  - **과부하(Overload):** 상한 초과 시 `42f(0.7s)` 과부하 경직 + 최대 HP `15%` 자가 피해(`도기 절연석`으로 `0.4×` 경감).
  - **패링 방전:** 공명이 `50%` 이상일 때 정밀 패링 성공 시 누적 에너지를 일괄 방전해 대형 체간·외피 피해를 가한다.
- **적 외피(`Veil`) & 체간(`Posture`):**
  - **체간(`Posture`):** 0 도달 시 짧은 경직·치명타 기회 부여(일반 적 및 보스 공통).
  - **황금 외피(`VeilBreakSystem.ts`):** 0 도달 시 **3.0초(180f) `VEIL BROKEN`** 발동 — 황금빛 천사 외피가 유리처럼 산산이 흩어지며 흑철 기계 코어 노출, **모든 피해 `1.5×` 증폭**, 아우리엘의 경우 최초 발동 시 **성좌의 진단 Lv.2 자동 해금**! 회복 후 `4.0초(240f)` 간섭 저항 쿨다운이 적용된다.

## 6. 6대 고유 기도·성술·비술 (`weapons-and-rites.json`)

모든 시전 기술은 `castFrames`, `recoveryFrames`, `cooldownFrames`, `rangePx`, `aoeRadiusPx`, `hpDamage`, `postureDamage`, `veilDamage`, `healHp`, `poiseFrames`, `tier0DescKo`, `tier2DescKo`를 가진다.

| ID | Tier 0 명칭 | 유형(`kind`) | 소모 / 쿨다운 | 전술 역할 |
| :--- | :--- | :--- | :---: | :--- |
| `rite_bell_pulse` | 종소리의 파동 | `pulse` | 30 / 180f | 근중거리(`140px`) 펄스, 아우리엘 P2 바닥 룬 전력선 차단 |
| `rite_golden_mend` | 은총의 치유 | `heal` | 40 / 360f | HP `+32` 회복(6초 쿨다운으로 무한 치유 차단) |
| `rite_starlight_lance` | 별빛의 창 | `projectile` | 30 / 210f | 원거리(`420px`) 투사체, 높은 외피 피해(`46`) |
| `rite_veil_shatter` | 장막 파열 | `aoe_shatter` | 45 / 240f | 전방 광역(`145px / r120`) 대형 외피 파괴(`58`) |
| `rite_iron_vow` | 철의 서약 | `poise_buff` | 25 / 420f | 3초(`180f`) 슈퍼아머(강인도) + HP `+15` + 방열 |
| `rite_veil_step` | 성막의 틈 | `blink_slash` | 25 / 180f | 고속 도약 베기(`160px`), 사각 돌파·치명타 연계 |

## 7. 적 상태 모델 (`vertical-slice-enemies.json`)

- **성벽의 돌눈 감시자 (`causeway_watcher`, HP 55 / Posture 40 / Veil 35):** 원거리 조준(`starlight_mark_bolt`, 패링·펄스 차단 가능), `Dormant → Scan → Alert → Telegraph → Attack → Recovery → VeilBroken → Disabled`.
- **성당 수문 기사 (`cathedral_sentinel`, HP 95 / Posture 65 / Veil 50):** 근접 방패 후려치기 & 미늘창 내려찍기, 패링·가드 카운터 교본 역할.

## 8. 첫 보스 — 성문의 수호천사, 아우리엘 (`auriel_warden_04` / 본체 `WARDEN-04`)

- **스펙:** `HP 1100`, `Posture 180`, `Veil 100`, `VeilBroken 3.0s`, `Phase 2 @ 40% HP(440 HP)`, 저항 쿨다운 `4.0s`, 이동속도 `155 px/s`.
- **페이즈 1 (`100% ~ 40%`):**
  - `judgment_gate_slam` (성문의 심판 내려찍기, 패링 불가, 수직 예고 → 횡회피)
  - `seraph_wing_sweep` (치천사의 날개 횡베기, 패링 가능 → 외피 대량 파쇄)
  - `sanctified_thrust` (축성된 대창 찌르기, 패링·펄스 차단 가능)
- **페이즈 2 (`40% 이하`):**
  - `hallowed_rail_surge` (성당 바닥 룬 방전, `activeFrames: 90`, `tickIntervalFrames: 18`): 바닥 황동 도관에 순차적으로 전격 방전이 켜진다. **`rite_bell_pulse` 또는 공명 비술로 차단 시 `150f(2.5s)` 대형 경직 + 기계 코어 노출**.
- **보상:** `relay_spool` (유리 수도원 교량 권한) + `record_current_packet_01` + `flag_auriel_defeated`.

## 9. 피드백과 가독성

- 모든 공격 예고는 실루엣·음향(`GothicAudioEngine`)·빛 중 최소 두 가지 채널을 동시 사용한다.
- 패링 성공 시 짧은 `hit-stop(4~6f)`, 금속 공명음, 스파크 버스트; `Veil-Break` 시 `7f` 정지, 황금 유리 파편 폭발, 청록 코어 발광, 서보 감속음을 조합한다.
- 화면 흔들림·플래시는 접근성 설정에서 경감/해제할 수 있다.
