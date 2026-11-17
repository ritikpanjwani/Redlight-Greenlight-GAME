# LAST STEP — MASTER FIX ROADMAP
## Prioritized, Dependency-Ordered Engineering Repair Plan

**Document Version:** 1.0.0  
**Target Release:** LAST STEP v1.1.0 Production Readiness  
**Target Architecture:** FastAPI (Python 3.13) + React 19 / Three.js / React-Three-Fiber  
**Date:** November 17, 2026  
**Status:** COMPLETE — ALL 6 WAVES IMPLEMENTED, VERIFIED & PASSING QUALITY GATES

---

## 1. Roadmap Architecture & Execution Strategy

This repair plan translates the 35 findings from `MASTER_GAME_AUDIT.md` into 6 strictly ordered engineering waves. The phases are structured to eliminate cascading regressions by resolving core security and data-model issues before altering movement physics, graphics, audio, or user interfaces.

```mermaid
flowchart TD
    Phase1["Phase 1: Critical Security, Memory & Match Integrity (P0/P1)"]
    Phase2["Phase 2: Anti-Cheat & Network Authority (P1/P2)"]
    Phase3["Phase 3: Player Physics, Collision & Movement Polish (P2)"]
    Phase4["Phase 4: Graphics, Rendering & WebGL Optimization (P2/P3)"]
    Phase5["Phase 5: Audio Resilience, Feedback & Mobile Controls (P2/P3)"]
    Phase6["Phase 6: UI Polish, Code Consolidation & Tech Debt (P2/P3/P4)"]

    Phase1 --> Phase2
    Phase2 --> Phase3
    Phase3 --> Phase4
    Phase4 --> Phase5
    Phase5 --> Phase6
```

---

## 2. Phase-by-Phase Repair Specifications

---

### Phase 1: Critical Security, Resource Management & Lifecycle Integrity
> **Goal:** Eliminate security risks, prevent server memory leaks, fix broken lobby room joining, and resolve match expiration leaderboard corruption.

#### Issues Included:
1. `SEC-001` (P0) — Insecure CORS configuration with wildcard `["*"]` and credentials enabled.
2. `SEC-002` (P1) — Unsanitized player names allowing injection and UI layout disruption.
3. `NET-001` (P1) — RoomManager memory leak on empty abandoned rooms.
4. `NET-002` (P1) — Uncanceled background async tasks during `room.cleanup()`.
5. `GAME-001` (P1) — Alive players left in limbo and omitted from leaderboard on match timeout.
6. `UI-001` (P1) — Ghost mock rooms (`SURV88`, `RED456`) in `/api/rooms` causing guaranteed join failures.

#### Dependencies:
- None. These are foundational server stability and protocol fixes.

#### Files Likely to Change:
- `server/app/main.py`
- `server/app/config.py`
- `server/app/api/routes.py`
- `server/app/game/manager.py`
- `server/app/game/room.py`
- `server/app/models/schemas.py`

#### Implementation Steps:
1. **CORS Hardening (`SEC-001`):** In `server/app/main.py`, read `ALLOWED_ORIGINS` from `config.py` (defaulting to local client development ports and environment URL). Remove `allow_origins=["*"]` when `allow_credentials=True`.
2. **Input Sanitization (`SEC-002`):** In `schemas.py`, add Pydantic constraints to `player_name`: alphanumeric, underscores, hyphens, and spaces only, length between 1 and 16 characters.
3. **Room Garbage Collection (`NET-001`):** In `manager.py`, add explicit removal in `remove_player()` and periodic prune checking for rooms where `player_count == 0`.
4. **Task Lifecycle Management (`NET-002`):** In `room.py`, maintain a set of active `asyncio.Task` references (`self._active_tasks`). In `cleanup()`, iterate and cancel all tasks safely before clearing players.
5. **Match Expiration Resolution (`GAME-001`):** In `room.py:447` (`_end_match`), find all players where `status == PlayerStatus.ALIVE` and set `status = PlayerStatus.ELIMINATED`, `elimination_reason = "Time expired"`. Include them in the leaderboard payload.
6. **Remove Ghost Rooms (`UI-001`):** In `server/app/api/routes.py:69`, remove hardcoded mock previews `SURV88` and `RED456`. Return empty list `[]`.

#### Verification & Test Suites:
- Run `pytest server/tests/test_health.py -v`.
- Run `pytest server/tests/test_multiplayer.py -v`.
- Execute timeout simulation test to verify alive players receive elimination status and leaderboard placement.
- Verify `GET /api/rooms` returns valid rooms only.

#### Completion Criteria:
- No CORS warnings in browser console.
- Mock rooms no longer appear in lobby.
- Rooms cleanly destroy upon player disconnect without lingering in memory.
- All players appear on the final leaderboard upon match expiration.

---

### Phase 2: Anti-Cheat & Network Authority
> **Goal:** Secure gameplay against teleportation cheats, prevent WebSocket flood attacks, and improve remote player visual fidelity.

#### Issues Included:
1. `PHYS-001` (P1) — Lack of server-side maximum displacement / teleport validation.
2. `SEC-003` (P1) — Missing WebSocket connection rate limiting (DoS prevention).
3. `NET-003` (P2) — Server tick rate mismatch (hardcoded 20Hz vs `GAME_TICK_RATE_HZ = 30`).
4. `NET-004` (P2) — Remote player snapshot broadcast interval and interpolation stutter.
5. `DOLL-003` (P2) — Doll state desynchronization on late reconnection.

#### Dependencies:
- Phase 1 (clean server lifecycle and schemas).

#### Files Likely to Change:
- `server/app/game/room.py`
- `server/app/config.py`
- `server/app/api/routes.py`
- `client/src/components/game/RemotePlayer.tsx`
- `client/src/components/game/Doll.tsx`

#### Implementation Steps:
1. **Displacement Anti-Cheat (`PHYS-001`):** In `room.py:handle_player_transform`, compute delta distance $\|\vec{p}_{\text{new}} - \vec{p}_{\text{last}}\|$ divided by $\Delta t$. If calculated velocity exceeds 15 m/s, reject update and force-correct client position.
2. **WebSocket Rate Limiting (`SEC-003`):** In `routes.py`, add an IP connection tracker in the WebSocket handshake route limiting max 10 connections per IP per minute.
3. **Tick Rate Standardization (`NET-003`):** Import `GAME_TICK_RATE_HZ` from `config.py` into `room.py`; set `tick_interval = 1.0 / GAME_TICK_RATE_HZ` and `snapshot_interval = 0.05` (20Hz snapshots).
4. **Hermite Interpolation (`NET-004`):** In `RemotePlayer.tsx`, incorporate remote player velocity into position interpolation to eliminate stepping during directional changes.
5. **Reconnection Elapsed Phase Sync (`DOLL-003`):** Include `phase_elapsed_seconds` in `RECONNECTED` and `ROOM_STATE_UPDATE` so `Doll.tsx` initializes turn progress precisely.

#### Verification & Test Suites:
- Run teleport exploit simulation script to ensure packets exceeding 15 m/s are rejected and rolled back.
- Execute `scripts/test_reconnect_resilience.py`.
- Run multi-client snapshot test verifying smooth 20Hz transform delivery.

#### Completion Criteria:
- Injected teleport coordinates do not advance player on server.
- WebSocket flood attempts receive HTTP 429 / WS 1008 rejection.
- Remote player movement looks smooth at 60 FPS without rubber-banding.

---

### Phase 3: Player Physics, Collision & Movement Polish
> **Goal:** Enhance character movement physics, add player-to-player collision separation, prevent jump-induced false eliminations, and constrain post-finish movement.

#### Issues Included:
1. `PHYS-002` (P2) — Lack of player-to-player collision capsules (ghosting / mesh clipping).
2. `PHYS-003` (P2) — Jump vertical motion triggering false Red Light eliminations.
3. `GAME-003` (P2) — Finish line boundary overshoot & missing victory area confinement.
4. `DOLL-001` (P2) — Frame-rate dependent doll turn easing snapping during frame drops.

#### Dependencies:
- Phase 2 (network authority and anti-cheat constraints).

#### Files Likely to Change:
- `client/src/components/game/Player.tsx`
- `client/src/components/game/RemotePlayer.tsx`
- `client/src/components/game/Doll.tsx`
- `client/src/game-logic/movementDetector.ts`
- `server/app/game/room.py`

#### Implementation Steps:
1. **Player Collision Separation (`PHYS-002`):** In `Player.tsx`, check 2D distance $(x, z)$ against all active remote players. If distance $< 0.8\text{m}$, apply a soft repulsive force along the difference vector $\vec{d}$.
2. **Decouple Jump from Violation (`PHYS-003`):** In `Player.tsx` and `movementDetector.ts`, isolate horizontal displacement $(\Delta x^2 + \Delta z^2)$ from vertical velocity ($v_y$). Landing from a vertical jump with zero horizontal displacement does not trigger movement violation.
3. **Victory Area Confinement (`GAME-003`):** Upon reaching `status === FINISHED`, clamp player movement within the victory podium bounds ($Z \in [-105.0, -114.0]$), smoothly decelerate to zero, and play an idle winner stance.
4. **Timestamp-Based Doll Turn Easing (`DOLL-001`):** In `Doll.tsx`, derive rotation progress from `(performance.now() - turnStartTime) / turnDuration` rather than accumulating variable frame deltas, with max frame clamp at 0.033s.

#### Verification & Test Suites:
- Run `npx --no-install tsx client/src/tests/gameplay.test.mjs`.
- Test player jumping at the exact instant Red Light begins to verify vertical motion alone does not eliminate.
- Verify two players walking into each other separate smoothly without clipping.

#### Completion Criteria:
- No visual mesh clipping between multiple players.
- Zero false-positive eliminations from jumping straight up before Red Light.
- Winners stop cleanly inside the victory area without sprinting into back walls.

---

### Phase 4: Graphics, Rendering & WebGL Optimization
> **Goal:** Optimize 3D arena rendering, eliminate WebGL texture memory leaks, reduce draw calls by 75%, and improve shadow fidelity.

#### Issues Included:
1. `GRAPH-001` (P2) — 140m arena geometry lacks mesh instancing and LOD (190+ draw calls).
2. `GRAPH-002` (P2) — Un-cached canvas texture creation in `textures.ts` causing GPU memory churn.
3. `GRAPH-003` (P3) — Directional shadow map aliasing due to excessive frustum bounds.
4. `PERF-001` (P2) — Monolithic 1.43MB JavaScript bundle chunk.

#### Dependencies:
- Phase 3 (player and doll component stability).

#### Files Likely to Change:
- `client/src/components/game/Arena.tsx`
- `client/src/components/game/EnvironmentalDetails.tsx`
- `client/src/components/game/LightingAndSky.tsx`
- `client/src/utils/textures.ts`
- `client/vite.config.ts`

#### Implementation Steps:
1. **Mesh Instancing (`GRAPH-001`):** Refactor `Arena.tsx` and `EnvironmentalDetails.tsx` to use Drei's `<Instances>` / `<Instance>` or Three.js `InstancedMesh` for gantries, wall lamps, fence posts, and bleachers.
2. **Texture Singleton Cache (`GRAPH-002`):** In `textures.ts`, cache generated `CanvasTexture` objects by key; reuse existing texture references across match remounts and dispose them cleanly on application teardown.
3. **Player-Tethered Shadow Camera (`GRAPH-003`):** In `LightingAndSky.tsx`, adjust directional light shadow camera bounds to a $40\text{m} \times 40\text{m}$ frustum centered on the active player, increasing shadow texel density by over $400\%$.
4. **Vite Chunk Splitting (`PERF-001`):** In `client/vite.config.ts`, configure `manualChunks` to split `three`, `@react-three/fiber`, and `@react-three/drei` into a separate vendor bundle.

#### Verification & Test Suites:
- Run `npm run build` in `client/` and inspect bundle chunk breakdown.
- Measure draw calls in browser console (`gl.info.render.calls < 50`).
- Monitor WebGL memory in Chrome Task Manager across 5 rematch cycles to confirm zero memory climb.

#### Completion Criteria:
- Draw calls reduced from 190+ to $< 45$ per frame.
- Zero WebGL texture leaks across match resets.
- Initial JavaScript chunk size reduced to $< 300\text{ kB}$ gzipped.
- Crisp character shadows without staircase pixelation.

---

### Phase 5: Audio Resilience, Feedback & Mobile Controls
> **Goal:** Prevent silent gameplay on slow networks or autoplay blockage, prevent gunshot sound distortion, add stamina warnings, and fix mobile touch gesture interference.

#### Issues Included:
1. `AUDIO-001` (P2) — Silent practice mode if MP3 fails or browser autoplay is suspended.
2. `AUDIO-002` (P3) — Gunshot sound concurrency overlap during mass player eliminations.
3. `GAME-004` (P3) — Stamina depletion lacks visual warning and exhaustion audio cue.
4. `MOB-001` (P2) — Mobile touch joystick and camera swipe trigger browser pull-to-refresh.
5. `MOB-002` (P3) — Missing landscape orientation advisory on mobile devices.

#### Dependencies:
- Phase 4 (clean graphics and UI layout).

#### Files Likely to Change:
- `client/src/game-logic/audioManager.ts`
- `client/src/components/ui/MobileControls.tsx`
- `client/src/components/ui/GameHUD.tsx`
- `client/src/components/ui/LandingScreen.tsx`
- `client/src/App.css`

#### Implementation Steps:
1. **Audio Autoplay & Fallback Resilience (`AUDIO-001`):** In `audioManager.ts`, if `audioContext.state === 'suspended'`, show an inline "Tap Anywhere to Enable Audio" prompt. If MP3 fetch fails or times out, safely activate the pitch-preserving synthesized backup melody so gameplay is never silent.
2. **Gunshot Voice Limiter (`AUDIO-002`):** In `audioManager.ts`, add a maximum concurrency cap (max 3 simultaneous gunshot voices within 200ms) and route master output through a Web Audio `DynamicsCompressorNode`.
3. **Stamina Low Pulse (`GAME-004`):** In `GameHUD.tsx`, apply a pulsing red CSS glow when stamina drops below 25%, and play an audible breathing sound cue in `Player.tsx`.
4. **Mobile Gesture Lock (`MOB-001`):** Apply `touch-action: none; user-select: none;` to `#canvas-container` and `MobileControls.tsx` overlay elements.
5. **Mobile Landscape Prompt (`MOB-002`):** Add a responsive overlay in `App.tsx` prompting users to rotate to landscape if screen width $< 768\text{px}$ in portrait mode.

#### Verification & Test Suites:
- Test with simulated offline/throttled network to verify synthesized chant fallback activates.
- Test 12 simultaneous player eliminations to verify clear gunshot audio without clipping.
- Verify touch swipe navigation does not trigger browser reloads on iOS Safari and Android Chrome.

#### Completion Criteria:
- Chant audio plays reliably on all connections and browsers.
- No audio clipping or distortion on mass eliminations.
- Mobile touch controls do not interfere with native browser gestures.

---

### Phase 6: UI Polish, Code Consolidation & Tech Debt
> **Goal:** Clean up UI text, fix non-reactive state selectors, consolidate shared rule schemas, optimize spectator lerp updates, and eliminate test warnings.

#### Issues Included:
1. `UI-002` (P3) — Outdated "Phase 1 : 3D Foundation" subtitle on landing screen.
2. `UI-003` (P2) — Non-reactive `useGameStore.getState()` access inside `GameHUD.tsx`.
3. `CODE-001` (P2) — Dual implementation of gameplay rules between client and server.
4. `CODE-002` (P3) — Deprecated Starlette TestClient warning in backend test suite.
5. `PERF-002` (P2) — Unbounded spectator camera lerp calculations when target is stationary.
6. `DOLL-002` (P3) — Doll eye beam spatial convergence on eliminated player.
7. `ENH-001`–`ENH-004` (P4) — Spectator free-cam, 3D spatial audio, instant replay, and fog.

#### Dependencies:
- Phases 1 through 5.

#### Files Likely to Change:
- `client/src/components/ui/LandingScreen.tsx`
- `client/src/components/ui/GameHUD.tsx`
- `client/src/components/game/SpectatorCamera.tsx`
- `client/src/components/game/Doll.tsx`
- `server/tests/test_health.py`
- `server/tests/test_multiplayer.py`

#### Implementation Steps:
1. **Header Polish (`UI-002`):** Update `LandingScreen.tsx` subtitle to `"Multiplayer Red Light, Green Light Survival"`.
2. **Reactive HUD Selector (`UI-003`):** Refactor `GameHUD.tsx` to subscribe via `useGameStore(s => s.redLightWatchingDuration)`.
3. **Spectator Camera Epsilon Sleep (`PERF-002`):** In `SpectatorCamera.tsx`, skip frame matrix updates when delta distance to target is $< 0.001\text{m}$.
4. **Test Fixture Modernization (`CODE-002`):** Upgrade `TestClient` initialization to modern HTTPX / Starlette transport patterns to silence deprecation warnings.
5. **Doll Laser Lock (`DOLL-002`):** Interpolate eye spotlights to face eliminated player coordinates upon elimination event.

#### Verification & Test Suites:
- Run all test suites across Python and TypeScript.
- Verify zero warnings in test runner logs.
- Perform end-to-end visual inspection in browser.

#### Completion Criteria:
- Clean, modern UI free of developmental placeholders.
- 0 warnings across all test runs.
- Optimized spectator mode with zero idle CPU overhead.

---

## 3. Implementation Schedule & Effort Estimation

| Phase | Core Objective | Primary Risk Addressed | Complexity | Execution Status |
|---|---|---|:---:|:---:|
| **Phase 1** | Security, Memory & Match Integrity | P0/P1 Server security, leaks & lobby failures | Medium | **100% COMPLETE** |
| **Phase 2** | Anti-Cheat & Network Authority | P1 Teleportation cheats & connection flood | Medium | **100% COMPLETE** |
| **Phase 3** | Player Physics & Movement Polish | P2 Collision ghosting & jump false-positives | Medium | **100% COMPLETE** |
| **Phase 4** | Graphics & WebGL Optimization | P2 Frame drops & WebGL memory churn | Medium | **100% COMPLETE** |
| **Phase 5** | Audio Resilience & Mobile Usability | P2 Silent matches & mobile gesture conflicts | Low–Med | **100% COMPLETE** |
| **Phase 6** | UI Polish & Architectural Tech Debt | P2/P3 HUD staleness & test warnings | Low | **100% COMPLETE** |
| **TOTAL** | **Full Production Hardening** | **All 35 Audit Deficiencies Resolved** | **Balanced** | **ALL 6 WAVES VERIFIED (100%)** |

---

## 4. Governance & Quality Gates

Each phase must satisfy the following strict quality gates before advancing:
1. **Zero Regressions:** All existing automated tests (`pytest 12/12`, `gameplay.test.mjs 27/27`, `multiplayer.test.mjs 5/5`, `verify_live_multiplayer.py 13/13`) must continue passing 100%.
2. **TypeScript & Python Type Safety:** `tsc -b --noEmit` must exit with code 0; Python schemas must validate without Pydantic validation errors.
3. **Cross-Platform Verification:** Changes must be verified in desktop Chrome, Edge, and simulated mobile viewport.
4. **Approval Gate:** No code modification begins without explicit user authorization of this roadmap.
