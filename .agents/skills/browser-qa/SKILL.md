---
name: browser-qa
description: Verify the running game in a real browser and capture objective evidence.
---
# Browser QA Skill

1. Start the Vite server using the project script.
2. Open the actual game page with Antigravity browser tooling or Playwright.
3. Check viewport, canvas dimensions, console errors, input, and the assigned interaction.
4. Capture screenshots at the target viewport and a narrow viewport if responsive UI is involved.
5. Save logs and screenshots under `reports/`.
6. Separate visual defects, gameplay defects, browser errors and untested assumptions.
7. Do not report success when the page failed to load or browser interaction was not performed.
