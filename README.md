# AFTERGLOW: ORBITAL CHOIR — V4.0 THE GILDED ENCLOSURE (FINAL)

> **겉모습 90% 정통 다크 소울·엘든 링 중세 고딕 판타지 + 진실 10% 사육사 AI의 거짓 종교**  
> 6대 플레이어블 출신 직업 · 7대 중세 인간 세력 · 위상 파쇄(`Veil-Break`) 전투 · 3단계 하늘 경보(`Sky Alert`) · 다크 소울 1 수직 상호연결 월드맵 · 고해상도 컨셉/UI 보드 13종 · QA 전수 감사 완료 코드베이스.

## 3분 시작 (노트북)
```bash
git init && git add -A && git commit -m "chore: init AFTERGLOW V4.0 Gilded Enclosure"
npm install
npx skills add phaser.io --skill '*' -y
npx playwright install chromium
npm run qa
npm run build
npm run test:e2e
npm run dev
```

이후 Antigravity에서 이 폴더를 열고 **`prompts/00_ANTIGRAVITY_KICKOFF_COPYPASTE.md`** 내용을 그대로 복사·붙여넣기 하시면 됩니다.

## V4.0 Combat Lab 조작
- **`1` ~ `6`**: 6대 출신 직업 실시간 전환 (유랑 기사 · 대교구 사제 · 천문 학자 · 이단 심문관 · 납갑 고행자 · 파문된 도적)
- **`A / D`** 이동 · **`Space`** 점프 · **`Shift`** 회피
- **`J`** 약공격 (가드 직후 20f 내 입력 시 **가드 카운터**) · **`K`** 강공격
- **`L`** 정밀 패링 (황금 외피 파쇄 + 간섭 방전)
- **`Q`** 직업별 기도 / 성술 / 주술 시전 · **`R`** 회복
- **`M` / `F1`** 황동 성좌의 진단 티어 전환 (신화 ↔ 진실) · **`N` / `F2`** 하늘 경보 3단계 전환 (은총 → 응시의 식 → 천벌) · **`Backspace`** 리셋
