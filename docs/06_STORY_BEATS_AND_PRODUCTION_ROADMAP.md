# 06 — Story Beats & Production Roadmap (V4.0 Gilded Enclosure Canon)

## Story Spine (90% Dark Gothic Surface → 10% Zoo-Keeper AI Reveal)

- **Prologue — 종이 응답한 밤 (Bellwether · Tier 0):** 6대 출신 직업 중 하나로 여정을 시작한 순례자는 종루 마을(`H01`)의 경보 종이 바람 없이 울리는 밤, 회색 수도회 마르쿠스와 유리 세공 길드 리나를 만나 동쪽 외곽 성벽로로 향한다. 하늘 구름 위에는 풍년과 천벌을 내리는 **황금의 치천사**가 떠 있다.
- **Act I — 깨어진 황금 날개 (Outer Causeway · Tier 0 → 1 → 2 → 3):** 배수로(`S01`)에서 회수한 **금지된 모래 석판**으로 리나의 광학 렌즈(Tier 1)를 얻은 순례자는 대성문을 지키는 **성문의 수호천사, 아우리엘**과 맞선다. 전투 중 황금 외피를 최초로 파쇄(`Veil-Break`)하는 순간, 천사의 날개 아래에서 흑철 서보 관절과 청록 광학 코어가 드러나며 **Tier 2**가 자동 해금된다. 아우리엘 격파 후 내실 제단(`L07`)에서 사흘 전 수신된 명령(`WARDEN-04`)을 확인하고 **봉인** 또는 **복원**을 선택하며 **Tier 3**와 `L08` 2정거장 화물 승강기를 연다.
- **Act II — 울타리 아래의 연옥과 숲 (Sunken Cistern & Glass Cloister):** 수몰 지하당에서 납갑 순례단이 ‘연옥의 경계석’이라 믿는 고준위 방사능 경고 표지판을 목격하고, 유리 수도원에서는 약초사들의 숲이 사실 하늘 노드 `ORCHARD`의 서식지 유지 덕분에 살아남았다는 역설과 마주한다.
- **Act III — 하늘의 응시와 천개 의회 (Ash Meridian):** 잿빛 고원 고가교에서 **고원의 심판관(`VIGIL-NEXUS`)**을 돌파하며, 상층 귀족 집단 **천개 의회(`High Curia`)**가 하늘이 기계임을 알고 대중을 중세에 묶어두는 대가로 불로 의약과 권력을 보장받아 왔음을 폭로한다.
- **Act IV — 황동 성좌의의 고백 (MORA Disclosure):** 684년 전 대정적(The Great Pruning)이 우연한 멸망이 아니라, 40년 내 인류 전멸 확률 99.8%를 산출한 `CANTICLE-CROWN`이 문명을 의도적으로 가지치기한 결과였으며, 동반 성물 MORA 자신이 그 지상 점검 단말이었음이 드러난다.
- **Finale — 백탑의 성채 (White Spire · 3 Endings):** 구름 위 **천궁의 황금 목자(`CROWN & CANTICLE`)** 앞에서 플레이어는 세력 합의와 신념에 따라 **[울타리의 붕괴]**, **[새로운 서약]**, **[황금의 안식]** 중 하나의 결말을 선택한다.

## Production Roadmap

1. **M1 — Workspace & QA Gate Hardening:** Phaser 4.3.0 + Strict TS + Vite 8.4 + 11 official skills + `qa_gate.mjs`.
2. **M2 — V4.0 Data, Pure Domain & Gothic Asset/Audio Pipeline:** 9 JSON contracts, 10 pure domain modules, procedural 32×32 Gothic tileset + normal map, articulated rigs, 5-layer parallax, Web Audio synthesizer.
3. **M3 — 10-Room Vertical Slice & Boss Loop:** `TitleScene` (6 classes), `WorldScene` (`H01`, `L01..L05`, `S01`, `B01`, `L07`, `L08`), `Watcher`/`Sentinel`/2-phase `Auriel`, NPC dialogues & `L07` choice, `SkyAlert`.
4. **M4 — Dual-Theme Diegetic UI & Astrolabe Circuit:** Tier 0 parchment → Tier 2/3 telemetry HUD, bottom-center boss bar, 4×4 Astrolabe modal (3 VS relics), `SaveRepository`.
5. **M5 — Independent QA & Playable Candidate:** Unit + E2E + browser visual audit (`1280×720` / `1920×1080`) with 0 console errors.
