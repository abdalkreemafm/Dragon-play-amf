# Five Currencies and Cloud-Only Save Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make DRAGON × AMF expose exactly five currencies—`corn`, `stars`, `AMF`, `allianceCoins`, and `medals`—and remove browser storage as a game-state persistence mechanism.

**Architecture:** Keep non-currency inventory items such as eggs and speedups, but remove deprecated currency fields and convert deprecated currency rewards/costs to an explicitly chosen supported currency. Supabase `player_saves` is the sole durable save source; unauthenticated or unavailable-cloud states remain in memory only. Supabase auth persistence is disabled so the client does not create browser storage.

**Tech Stack:** TypeScript, React, Vite, Supabase JS, Node test runner via `tsx`.

**Spec:** `/tmp/amf-currency-storage-spec.md`

## Global Constraints

- Supported currencies are exactly `corn`, `stars`, `AMF`, `allianceCoins`, and `medals`.
- No `localStorage` or `sessionStorage` in application source.
- Do not silently retain `duckGold`, `honorLetters`, `coinsOfChange`, `gram`, `goldCost`, or `goldShare` as runtime fields.
- Cloud save is the only durable game-state save; no local fallback.
- Work only on `feat/five-currencies-cloud-only`, then push and open a PR to `main` after fresh verification.

## Review Focus

- Legacy cloud saves: normalize old fields at the cloud boundary without returning deprecated fields to runtime.
- Missing Supabase/player: start an in-memory state and show cloud-save status, never write browser storage.
- Telegram preview identity and notification preferences: keep transient in memory or server-backed; never persist in browser storage.
- Auction/alliance data: do not silently persist local copies; leave server-backed paths or in-memory defaults explicit.
- AMF naming: preserve existing AMF/DMD gameplay semantics while exposing one supported AMF balance field.

### Task 1: Red tests and currency policy

**Files:** Create `tests/currencyStoragePolicy.test.ts`; modify `package.json` only if a test script is needed.

- [ ] Add a failing test asserting the supported currency key set is exactly the five required keys.
- [ ] Add a failing source-policy test that scans `src` and rejects `localStorage`, `sessionStorage`, and deprecated currency identifiers.
- [ ] Run the new tests and record the expected failures before production edits.

### Task 2: Runtime currency model

**Files:** Modify `src/types/game.ts`, `src/data/gameData.ts`, `src/utils/economyEngine.ts`, and all engine/UI references identified by the source scan.

- [ ] Replace deprecated wallet/stat/reward fields with supported currency fields; use `AMF` as the runtime/user-facing field for the existing AMF/DMD balance.
- [ ] Remove old currency rewards and costs from data and replace each gameplay action with a deliberate supported currency, preserving cost meaning in its UI copy.
- [ ] Remove `goldCost`/`goldShare` as standalone currency fields and update alliance dividend/reward calculations to supported currencies.
- [ ] Update UI labels and calculations to show only the five currencies.
- [ ] Run typecheck after each coherent engine group.

### Task 3: Cloud-only persistence

**Files:** Modify `src/engine/storage.ts`, `src/hooks/useGameController.ts`, `src/services/supabaseClient.ts`, `src/utils/localNotifications.ts`, `src/utils/telegram.ts`, `src/services/adsgramService.ts`, and relevant tests.

- [ ] Replace local load/write functions with in-memory initialization and cloud hydration through `playerSaveService`.
- [ ] Remove local auction/alliance persistence and local notification/preview-ID persistence; retain transient values only in React memory or use existing server-backed paths.
- [ ] Set Supabase auth `persistSession: false` and retain no browser storage adapter.
- [ ] Ensure cloud load hydrates state directly; never write cloud data to a browser cache before reading it back.
- [ ] Add/adjust tests for cloud load/save and unavailable-cloud behavior.

### Task 4: Verification and delivery

- [ ] Run the source-policy test, all Node tests, `npm run lint`, and `npm run build`.
- [ ] Run final grep for every forbidden identifier and inspect the full diff.
- [ ] Commit, push the feature branch, open a PR to `main`, and merge only after checks are green.
- [ ] Verify `origin/main` and production after merge.
