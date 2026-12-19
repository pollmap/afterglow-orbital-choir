# AFTERGLOW: ORBITAL CHOIR — V4.0 THE GILDED ENCLOSURE (FINAL)

> **겉모습 90% 정통 다크 소울·엘든 링 중세 고딕 판타지 + 진실 10% 사육사 AI의 거짓 종교**  
> 6대 플레이어블 출신 직업 · 6종 고유 무기·비술 · 7대 중세 인간 세력 · 위상 파쇄(`Veil-Break`) 전투 · 단계적 진실 해금(Tier 0→1→2→3) · 3단계 하늘 경보(`Sky Alert`) · 다크 소울 1 수직 상호연결 10방 Vertical Slice (`L08` 2정거장 화물 승강기) · 절차적 고딕 타일셋·Lights2D·Web Audio 합성기 · 결정론적 QA 게이트 완비.

## 빠른 시작 (Node `22.20+` LTS)

### Windows PowerShell 5.1
```powershell
npm install; npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y; npx playwright install chromium
npm run qa; npm run build; npm run test:e2e
npm run dev
```

### Bash / macOS / Linux
```bash
npm install
npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y
npx playwright install chromium
npm run qa && npm run build && npm run test:e2e
npm run dev
```

Antigravity에서 워크스페이스 신뢰(Trust)를 활성화한 뒤 **`prompts/00_ANTIGRAVITY_KICKOFF_COPYPASTE.md`** 를 사용해 마일스톤을 이어갈 수 있습니다.

## V4.0 조작 안내
- **`A / D` (또는 ←/→)** 이동 · **`Space`** 점프 (`144px` 고도, 코요테 6f) · **`Shift`** 회피
- **`J`** 약공격 (가드·패링 직후 20f 내 입력 시 **가드 카운터**) · **`K`** 강공격
- **`L`** 정밀 패링 / 가드 (황금 외피 파쇄 + 50% 이상 공명 방전)
- **`Q`** 직업별 고유 기도 / 성술 / 비술 시전 (6종: 종소리의 파동 · 은총의 치유 · 별빛의 창 · 장막 파열 · 철의 서약 · 성막의 틈)
- **`R`** 회복 성수 · **`E`** 상호작용 (NPC · 접지 제단 · 비상 앵커 · 승강기 · 내실 제단) · **`Tab`** 4×4 황동 성좌의 회로
- **`1` ~ `6`** 출신 직업 전환 (Combat Lab) · **`M` / `F1`** 성좌의 진단 티어 전환 (해금 후 / Lab) · **`N` / `F2`** 하늘 경보 전환 (Lab) · **`Backspace`** 리셋 (Lab)
