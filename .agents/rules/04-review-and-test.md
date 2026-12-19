---
trigger: always_on
description: Mandatory verification gates, test evidence, browser smoke checks, and asset license rules before merge.
---

# Review and Test Requirements

- Do not claim a test passed unless its command was actually run and output inspected.
- Before merge: typecheck, unit tests, production build.
- UI/gameplay changes also require browser smoke test and screenshot.
- Review asset license and attribution before committing a third-party asset.
- For bug fixes, add a regression test where feasible.
- Save a test report under `reports/` for milestone work.
