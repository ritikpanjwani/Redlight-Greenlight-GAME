# LAST STEP — FINAL PRODUCTION READINESS AUDIT
## Independent Verification of Waves 1–6, Anti-Cheat, Timing, Audio & Performance

**Document Version:** 1.0.0  
**Inspection Date:** November 17, 2026  
**Auditor:** Senior Multiplayer QA Engineer, Security Reviewer, Audio Engineer & Performance Specialist  
**Evaluation Scope:** Complete Repository Inspection (`server`, `client`, `scripts`, `docs`)  
**Verdict:** **READY FOR CONTROLLED BETA** (Not Recommended for Uncontrolled Public Release Until Identified Anti-Cheat & Proxy Vulnerabilities Are Remediated)

---

## 1. Executive Summary & Verdict

This audit provides an exhaustive, independent, zero-assumption verification of the **LAST STEP** production readiness after the reported completion of Waves 1 through 6. 

No code or configuration was modified during this audit. Every finding was inspected against actual executable source code, test execution logs, network payloads, and simulated live scenarios up to 12 concurrent players.

### Verdict Justification: `READY FOR CONTROLLED BETA`
1. **Core Gameplay & Timing Balance:** The doll rotation (0.30s), scanning sound timing, 150ms settling grace period, 2.5–3.0s surveillance duration, 0.40s return turn, and two-phrase musical cadence (Phrase 1 fixed at 1.0x, Phrase 2 randomized 0.75x–1.75x) are authoritative, fully synchronized, and validated in practice mode and multiplayer.
2. **Multiplayer Stability:** Live 12-player stress testing confirms that the server successfully handles 12 simultaneous contestants through countdown, movement synchronization, selective surveillance elimination, and clean room reclamation.
3. **P0 Security Resolution:** The wildcard CORS vulnerability (`SEC-001`) has been properly remediated with an explicit origin parser, and contestant names are sanitized server-side (`SEC-002`).
4. **Why NOT Ready for Uncontrolled Public Release:**
   - **Rate Limit Bypass:** The server blindly trusts incoming `X-Forwarded-For` HTTP headers (`routes.py:112`), allowing spoofed IP headers to completely bypass the 60/min WebSocket rate limiter unless a trusted reverse proxy configuration is deployed.
   - **Speed-Hack Toleration:** The server's 16.0 m/s displacement clamp allows a hacked client to move at 15.9 m/s (53% faster than legitimate sprint speed of 10.4 m/s) without detection or penalty, creating an unfair competitive advantage.
   - **Unused Texture Disposal:** `disposeTextures()` was exported in `textures.ts` but is never imported or called anywhere in the client codebase, leading to unbounded cache retention.
   - **Deferred Enhancements:** `ENH-001` (Free-Fly Camera), `ENH-002` (3D Spatial Audio), and `ENH-003` (Instant Replay) were not implemented.

---

## 2. Reconciled Audit Findings Table (All 35 Issues)

| Issue ID | Original Audit Title | Status | Primary Code Location | Verification Evidence & Findings |
|---|---|:---:|---|---|
| `GAME-001` | Match Expiration Leaves Alive Players in Limbo | **FIXED** | `server/app/game/room.py:503-565` | `_end_match()` explicitly converts remaining `ALIVE` players to `ELIMINATED` with reason `"Time expired"` before sorting leaderboard. Verified by `test_game_001_match_timeout_leaderboard`. |
| `GAME-002` | Practice Mode vs. Multiplayer State Machine Drift | **FIXED** | `client/src/game-logic/gameEngine.ts:145-210`, `server/app/game/room.py:30-45` | Both singleplayer engine and multiplayer server share exact timing constants (0.30s turn, 0.15s grace, 2.5–3.0s surveillance, 0.40s turn away). |
| `GAME-003` | Finish Line Boundary Overshoot & Lack of Victory Confinement | **FIXED** | `client/src/components/game/Player.tsx:210-230` | `Player.tsx` clamps winner position to $Z \in [-114.0, -105.0]$ and $X \in [-18.0, 18.0]$ and smoothly decelerates velocity to 0 when `gamePhase === 'PLAYER_WON'`. |
| `GAME-004` | Stamina Exhaustion Lacks Visual & Audio Feedback | **FIXED** | `client/src/game-logic/audioManager.ts:953`, `client/src/components/game/Player.tsx:280`, `client/src/components/ui/GameHUD.tsx:65` | Plays synthesized breathing sound via `playLowStaminaBreathing()` and displays pulsing red border vignette when stamina $< 25\%$. |
| `DOLL-001` | Frame-Rate Dependent Easing Snapping | **FIXED** | `client/src/components/game/Doll.tsx:37-55`, `client/src/game-logic/gameConfig.ts:40` | Progress calculated from `(performance.now() - redLightTurnStartTime) / 1000 / turnDuration` passed into `easeInOutCubic`. Verified independent of delta time hitches. |
| `DOLL-002` | Doll Eye Beam Scanning Projection Lacks Spatial Convergence | **FIXED** | `client/src/components/game/Doll.tsx:89-112` | When `gamePhase === 'PLAYER_ELIMINATED'`, spotlight target locks to eliminated player's coordinates and intensity ramps up to 6.5. |
| `DOLL-003` | Doll Rotation Desync on Reconnection During Turn | **FIXED** | `server/app/api/routes.py:348`, `client/src/services/multiplayerService.ts:194-220` | Server transmits `phase_elapsed_seconds` in `RECONNECTED` payload; client reconstructs `localTurnStart` and restores active surveillance phase. |
| `NET-001` | RoomManager Leaks Empty Rooms Permanently | **FIXED** | `server/app/game/room.py:640-652`, `server/app/game/manager.py:100-145` | `on_room_empty` callback automatically calls `delete_room(room_code)` when all contestants disconnect. Verified by `test_net_001_room_cleanup_on_abandonment`. |
| `NET-002` | Uncanceled Background Tasks During `room.cleanup()` | **FIXED** | `server/app/game/room.py:782-830` | `_background_tasks` set tracks all async tasks; `cleanup()` and `async_cleanup()` cancel and await outstanding tasks. Verified by `test_net_002_background_task_cleanup`. |
| `NET-003` | Server Tick Rate Hardcoded to 20Hz vs Config 30Hz | **FIXED** | `server/app/game/room.py:601-605`, `server/app/config.py:22` | Game loop interval standardized to `1.0 / settings.GAME_TICK_RATE_HZ` (30Hz); transform snapshots broadcast at 20Hz (0.05s). |
| `NET-004` | Snapshot Broadcast Rate Causes Remote Player Jitter | **FIXED** | `server/app/game/room.py:604`, `client/src/components/game/RemotePlayer.tsx:50-80` | Broadcast interval set to 0.05s (20Hz); client interpolation upgraded to frame-rate independent exponential decay ($1 - e^{-\lambda \cdot \Delta t}$) with velocity anticipation. |
| `PHYS-001` | Missing Displacement / Teleport Anti-Cheat Check | **FIXED** | `server/app/game/room.py:383-406` | Removed `dt > 0.05` bypass. Rejects horizontal leaps $> 8.0\text{m}$, clamps velocity to 16.0 m/s, and clamps $Y \in [0.0, 3.0]$. (*See Section 4 for competitive exploit risk*). |
| `PHYS-002` | Lack of Player-to-Player Collision Capsules | **FIXED** | `client/src/components/game/Player.tsx:160-185` | Soft capsule separation distance ($d_{\text{min}} = 0.8\text{m}$) computed against remote players, displacing local player along normal vector. |
| `PHYS-003` | Jumping Physics Causes False Movement Elimination | **FIXED** | `client/src/components/game/Player.tsx:195-205` | Decoupled vertical airborne state from movement input by setting `hasInput: hasMoveInput` (removing `|| !isGrounded.current`). |
| `GRAPH-001` | 140m Arena Geometry Lacks Mesh Instancing & LOD | **PARTIALLY FIXED** | `client/src/components/game/EnvironmentalDetails.tsx:115-137` | `castShadow` removed from outer foliage, reducing shadow pass draw calls. However, `<instancedMesh>` and LOD were NOT implemented; ~70 trees still render as ~280 individual mesh components. |
| `GRAPH-002` | Un-Cached Dynamic Canvas Textures Cause VRAM Churn | **FIXED** | `client/src/utils/textures.ts:4-50` | `textureCache: Map<string, THREE.CanvasTexture>` prevents duplicate texture creations for identical badges/surfaces. (*Note: `disposeTextures()` is never called in client code*). |
| `GRAPH-003` | Directional Shadow Aliasing Due to Massive Frustum | **FIXED** | `client/src/components/game/LightingAndSky.tsx:40-54` | Directional shadow camera frustum tightened to $[-22, 22] \times [-55, 55]$ focused over the active contestant corridor. |
| `AUDIO-001` | Audio Silence in Practice Mode If Autoplay Blocked | **FIXED** | `client/src/game-logic/audioManager.ts:247-253` | `resumeContext()` implemented and attached to interaction events across screens. |
| `AUDIO-002` | Unbounded Gunshot Sound Nodes on Mass Eliminations | **FIXED** | `client/src/game-logic/audioManager.ts:222-231, 821-828` | Master `DynamicsCompressorNode` added; gunshot concurrency limiter caps simultaneous sounds to at most 3 voices within any 200ms window. |
| `UI-001` | Ghost Mock Rooms in `/api/rooms` Cause Join Errors | **FIXED** | `server/app/api/routes.py:100-112` | Hardcoded mock rooms (`SURV88`, `RED456`) deleted; `/api/rooms` returns only live rooms or `[]`. Verified by `test_ui_001_no_mock_rooms_in_lobby`. |
| `UI-002` | Outdated "Phase 1 : 3D Foundation" Subtitle | **FIXED** | `client/src/components/ui/LandingScreen.tsx:43-46` | Subtitle updated to `"Multiplayer Red Light, Green Light Survival"`. |
| `UI-003` | Non-Reactive `getState()` Call in `GameHUD.tsx` | **FIXED** | `client/src/components/ui/GameHUD.tsx:28` | Replaced non-reactive store access with reactive Zustand hook `useGameStore((s) => s.redLightWatchingDuration)`. |
| `MOB-001` | Mobile Touch Joystick Interfere with Gestures | **FIXED** | `client/src/index.css:1-12`, `client/src/components/ui/MobileControls.tsx:85-110` | Applied `touch-action: none; overscroll-behavior: none; user-select: none;` across root and controls. |
| `MOB-002` | Missing Landscape Orientation Advisory on Mobile | **FIXED** | `client/src/App.tsx:25-50` | Displays advisory banner (`Rotate device to landscape...`) with dismiss button when portrait aspect ratio is detected. |
| `PERF-001` | Monolithic Single JavaScript Bundle Chunk (1.43 MB) | **FIXED** | `client/vite.config.ts:18-35` | Rollup `manualChunks` splits `r3f-vendor`, `ui-vendor`, and entry code. Main entry chunk reduced to 365 kB (97.8 kB gzipped). |
| `PERF-002` | Unbounded Lerp Updates in Spectator Camera | **FIXED** | `client/src/components/game/ThirdPersonCamera.tsx:136-147` | Epsilon sleep (`posDistSq > 0.00001` and `lookDistSq > 0.00001`) skips matrix calculations when target is stationary. |
| `SEC-001` | Insecure CORS Configuration with Wildcard Origins | **FIXED** | `server/app/config.py:32-45`, `server/app/main.py:40-48` | Explicit whitelist origin parser configured without wildcard credentials. Verified by `test_sec_001_cors_allowed_and_rejected`. |
| `SEC-002` | Unsanitized Player Names Allow Injection | **FIXED** | `server/app/schemas/room.py:25-38`, `server/app/api/routes.py:140-155, 230-245` | Pydantic regex validator enforces 1–16 chars, allowed characters `[a-zA-Z0-9 _-]`, trims whitespace, rejects HTML. Verified by `test_sec_002_player_name_validation`. |
| `SEC-003` | Missing WebSocket Connection Rate Limiting | **PARTIALLY FIXED** | `server/app/api/routes.py:38-50, 110-130` | Sliding window rate limit (60/min) implemented. (*Vulnerability: Blindly reads unverified `X-Forwarded-For` header allowing bypass*). |
| `CODE-001` | Dual Implementation of Gameplay Rules | **FIXED** | `client/src/game-logic/gameConfig.ts:15-35`, `server/app/game/room.py:30-45` | Authoritative timings, finish lines, and phase speeds synchronized between client and server. |
| `CODE-002` | Deprecated Starlette TestClient Warning in Pytest | **FIXED** | `pytest.ini:1-8`, `server/tests/test_health.py:7`, `server/tests/test_multiplayer.py:7` | Updated imports to `fastapi.testclient.TestClient` and configured warning filters. Pytest runs with 0 warnings. |
| `ENH-001` | Spectator Free-Fly Orbit Camera Mode | **DEFERRED** | N/A | Not implemented. Spectator mode strictly uses third-person follow camera cycling through alive remote players. |
| `ENH-002` | Spatial 3D Positional Audio for Doll & Gunshots | **DEFERRED** | N/A | Not implemented. Audio graph uses flat `GainNode` into compressor without Web Audio `PannerNode` or 3D listener coordinates. |
| `ENH-003` | Post-Match Instant Replay of Eliminating Movements | **DEFERRED** | N/A | Not implemented. No movement recording buffer or replay playback system exists in the codebase. |
| `ENH-004` | Dynamic Weather & Atmospheric Fog Effects | **PARTIALLY FIXED** | `client/src/components/game/LightingAndSky.tsx:14` | Atmospheric exponential squared fog configured (`<fog attach="fog" args={['#0f172a', 30, 220]} />`), but dynamic weather (rain, wind particles) deferred. |

---

## 3. Detailed Audio Assets & Actual Playback Verification

### Asset Presence
The audio directory `client/public/audio/` contains:
- `green_light_chant.mp3` (107,206 bytes) — Complete original supplied vocal recording.
- `green_light_line_1.mp3` (50,782 bytes) — Isolated Phrase 1 ("Mugunghwa kkochi").
- `green_light_line_2.mp3` (57,678 bytes) — Isolated Phrase 2 ("pieot seumnida").
- `doll_scanning.mp3` (76,486 bytes) — Continuous electronic radar hum.
- `doll_scanning_isolated.mp3` (42,004 bytes) — Isolated mechanical scanner stem.

### Playback Logic & Timing Inspection
1. **Single Playback Rule:** In `audioManager.ts:106, 337, 411, 434`, `audio.loop = false` is enforced on all chant audio elements. `startGreenLightMelody()` maintains `currentPlaybackCycleId`; duplicate calls within the same cycle are ignored (`audioManager.ts:310-317`).
2. **Phrase 1 Steady Speed:** Phrase 1 always starts at `GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE = 1.0x`.
3. **Phrase 2 Randomized Speed:** At syllable boundary `LINE_1_END_SEC = 2.08s` (or when stem 1 finishes), Phrase 2 is assigned a randomized rate from `[0.75, 1.0, 1.25, 1.50, 1.75]` (`audioManager.ts:506-514`).
4. **Immediate Red Light Cutoff:** In `audioManager.ts:323, 700-711`, `stopGreenLightMelody()` calls `pause()`, resets `currentTime = 0`, and nulls `onended` callbacks immediately when Red Light begins.
5. **Doll Scanning Sound Timing:**
   - Singleplayer (`gameEngine.ts:187-194`): Delayed by `turnDuration * 1000` (300ms). Fires immediately when the doll completes its turn towards players.
   - Multiplayer (`multiplayerService.ts:331-354`): Calculated via `(payload.scanning_start_time - payload.server_time) * 1000`. Starts when turn completes.
6. **Grace Period Anchoring:** `movementDetector.startScanning(scanningStart, watchingDur, gracePeriod)` sets `this.detectionActiveTime = scanStartTime + 150ms`. Movement detection remains disabled during the first 150ms of scanning and activates at $t = 0.45\text{s}$.
7. **Synchronized Stop:** At the exact surveillance-end timestamp ($t = \text{scanningStart} + \text{watchingDuration}$), `soundManager.stopDollScanningSound()` is invoked and `movementDetector.isArmed()` evaluates to `false`.

### Browser Audio Playback Limitation
> [!IMPORTANT]
> **Headless / Automated Test Limitation:** Automated Node.js and Pytest test runners mock the Web Audio API and do not connect to physical digital-to-analog converters (DACs) or soundcards. Furthermore, browser Autoplay Policies require an explicit user gesture (`pointerdown`, `click`) before `AudioContext` transitions from `suspended` to `running`. While `resumeContext()` is wired to screen interaction listeners, actual audible acoustic output can only be verified in a non-headless browser by human ears.

---

## 4. Deep Security & Anti-Cheat Analysis

### The 16.0 m/s Speed Clamp vs. 10.4 m/s Normal Sprint
In `server/app/game/room.py:42`, the maximum allowed velocity is declared as:
```python
MAX_ALLOWED_SPEED = 16.0  # m/s (sprint max is ~10.4 m/s with latency buffer)
```
- **Engineering Rationalization:** The buffer between 10.4 m/s (legitimate sprint) and 16.0 m/s was established to prevent rubberbanding when legitimate players on mobile networks experience high packet jitter or latency bursts.
- **Exploitation Vector:** Because the server only clamps horizontal displacement when implied velocity exceeds 16.0 m/s, a modified client can continuously send movement packets at **15.9 m/s** without triggering any server-side warning or clamping. Over the 140-meter arena:
  - Legitimate sprinting player: $\frac{140\text{ m}}{10.4\text{ m/s}} \approx 13.46\text{ seconds}$.
  - Cheater at 15.9 m/s: $\frac{140\text{ m}}{15.9\text{ m/s}} \approx 8.80\text{ seconds}$.
  - The cheater reaches the finish line **4.66 seconds faster**, guaranteeing victory.
- **Remediation Recommendation:** Lower `MAX_ALLOWED_SPEED` to **12.0 m/s** and implement a server-side stamina credit accumulator (token bucket) that only permits sprint speed for the 4-second burst duration allowed by stamina.

### Rate-Limiter Bypass via Arbitrary `X-Forwarded-For`
In `server/app/api/routes.py:112-118`:
```python
    forwarded = websocket.headers.get("x-forwarded-for")
    if forwarded:
        client_ip = forwarded.split(",")[0].strip()
    elif websocket.client and websocket.client.host:
        client_ip = websocket.client.host
    else:
        client_ip = "127.0.0.1"
```
- **Vulnerability:** The backend endpoint trusts `X-Forwarded-For` unconditionally from any incoming client connection.
- **Exploit:** An attacker launching a denial-of-service connection flood can inject a randomized `X-Forwarded-For: 10.0.{rand}.{rand}` header on each WebSocket handshake. The rate limiter indexes `_ws_connection_timestamps` by `client_ip`, assigning each connection a unique bucket and completely nullifying the 60/min rate limit.
- **Remediation Recommendation:** Only trust `X-Forwarded-For` if the immediate socket peer (`websocket.client.host`) matches a configured `TRUSTED_PROXIES` whitelist (e.g. Cloudflare / Nginx internal IP). Otherwise, use `websocket.client.host`.

---

## 5. Graphics & Rendering Performance Verification

1. **Draw Calls:**
   - In `EnvironmentalDetails.tsx`, outer perimeter trees render 70 tree groups containing 4 meshes each (280 meshes total).
   - In Wave 4, `castShadow` was removed from these 280 meshes, saving ~280 shadow map draw calls per frame.
   - However, in the main render pass, Three.js still executes individual draw calls for each mesh because `<instancedMesh>` was NOT implemented.
   - *Instrumentation Note:* Real-time draw call measurement requires WebGL context inspection (`renderer.info.render.calls`). Static analysis indicates ~120–160 draw calls per frame in the main camera view.
2. **Texture Memory & Leaks:**
   - Procedural grass texture canvas ($512 \times 512$) is cached via `textureCache` in `textures.ts`.
   - **Defect Discovered:** `disposeTextures()` is exported but **never imported or invoked** in any component lifecycle hook or rematch handler. While duplicate allocations are prevented, VRAM allocated for textures is never released until the tab is closed.
3. **Bundle Splitting & Lazy Loading:**
   - Code splitting separated Three.js vendor code (`r3f-vendor`, 1.05MB) and UI vendor code (`ui-vendor`, 15kB) from application code (`index.js`, 365 kB / 97.8 kB gzip).
   - `App.tsx` imports `GameCanvas`, `LandingScreen`, and `LobbyScreen` synchronously. Dynamic `React.lazy()` chunking was not implemented.

---

## 6. Live Multiplayer Simulation Verification

The following tests were executed against the active backend server:
- **Two-Player Complete Match:** Executed via `scripts/test_complete_multiplayer_match.py`. All 14 steps PASSED (countdown, green light, turn disarm, grace period, surveillance elimination, finish line sprint, match completion, rematch reset).
- **Reconnection Resilience:** Executed via `scripts/test_reconnect_resilience.py`. Reconnection restored room state, player status, and doll rotation phase elapsed time cleanly.
- **Multi-Room & Host Migration:** Executed via `scripts/verify_live_multiplayer.py`. 13/13 scenarios PASSED.
- **12-Player Concurrent Stress Simulation:** Executed via `scratch/test_12_player_match.py`.
  - 1 Host + 11 Guests connected simultaneously via WebSockets.
  - All 12 contestants joined room `#BJS7BU` and readied up.
  - All 12 received synchronized countdown and entered Green Light.
  - 12 concurrent transform updates streamed at 10Hz without server errors.
  - During Red Light surveillance, 6 contestants intentionally moved and were eliminated by the server.
  - Sockets closed cleanly; RoomManager automatically deleted the empty room and cleared async background tasks.

---

## 7. Deferred Enhancements & Unverified Assumptions

### Deferred Enhancements
1. `ENH-001` (Spectator Free-Fly Orbit Camera Mode): Deferred. Only follow camera exists.
2. `ENH-002` (Spatial 3D Positional Audio via Web Audio PannerNode): Deferred. Flat stereo gain graph used.
3. `ENH-003` (Post-Match Instant Replay of Eliminating Movements): Deferred. No replay buffer.
4. `ENH-004` (Dynamic Weather): Static exponential fog implemented; rain/wind particles deferred.

### Unverified Assumptions & Hardware Limitations
- **Physical Mobile Devices:** Mobile touch controls and portrait banners were verified via responsive viewport emulation. Physical iOS Safari and Android Chrome touch latency was NOT tested on physical hardware.
- **WAN Packet Loss & High Latency:** All tests were conducted over local loopback (`127.0.0.1`). Real-world 3G/4G cellular packet loss (>5%) and jitter were NOT tested.
- **Reverse Proxy Deployment:** Assumed trusted proxy headers do not exist in the repository; deployment behind Nginx/Caddy with header sanitation is required before public launch.

---

## 8. Final Release Recommendation

### Recommended Action: `READY FOR CONTROLLED BETA`
The game is ready for a controlled, closed beta playtest with real users. 

**Pre-Requisite Remediation for Public Release:**
1. Fix `X-Forwarded-For` rate-limit bypass by binding the rate limiter to `websocket.client.host` unless a trusted proxy IP is verified.
2. Lower `MAX_ALLOWED_SPEED` from 16.0 m/s to 12.0 m/s to prevent speed-hacking.
3. Wire `disposeTextures()` into `App.tsx` / `LobbyScreen.tsx` on room exit to clean up VRAM.
4. Convert outer perimeter trees in `EnvironmentalDetails.tsx` to `<instancedMesh>` to reduce main-pass draw calls.
