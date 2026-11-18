# LAST STEP — CONTROLLED BETA HARDENING REPORT
## Production Hardening Across Security, Anti-Cheat, Rendering & Lifecycle

**Document Version:** 1.0.0  
**Completion Date:** November 18, 2026  
**Auditing & Engineering Disciplines:** Multiplayer Systems, Anti-Cheat Engineering, WebGL Graphics & Lifecycle Architecture  
**Repository Working Directory:** `D:\Mygame`  
**Target Verdict:** **APPROVED FOR CONTROLLED BETA RELEASE**  

---

## 1. Executive Summary

Following the comprehensive audit documented in `FINAL_PRODUCTION_READINESS_AUDIT.md` and `FINAL_VERIFICATION_MATRIX.md`, four targeted hardening requirements were identified to transition the project from pre-beta to a hardened, tamper-resistant controlled beta release:
1. **SEC-003 (P1 — Trusted Proxy Handling & Anti-Spoofing)**: Eliminate connection rate-limiter bypass via client-forged `X-Forwarded-For` headers.
2. **PHYS-001 (P1 — Server-Authoritative Speed & Stamina Validation)**: Replace the overly generous 16.0 m/s allowance with a defensible, server-authoritative speed and stamina tracking model with jitter burst credit absorption and extreme teleportation rejection.
3. **GRAPH-001 (P2 — Outer Environmental Foliage Instancing)**: Convert 72 perimeter trees (288 individual Three.js meshes) into 4 `<instancedMesh>` draw calls.
4. **GRAPH-002 (P2 — Safe Texture Lifecycle Management)**: Implement reference-counted texture lifecycle management in `textures.ts`, `Arena.tsx`, and `App.tsx` to eliminate GPU memory leaks across match sessions while preventing premature texture disposal.

All four hardening requirements have been fully implemented, integrated, and verified with 100% passing test suites across backend unit/integration tests, frontend build and test suites, live WebSocket multiplayer simulations, and stress tests.

---

## 2. Hardening Details by Finding

### 2.1 SEC-003: Trusted Proxy Validation & Anti-Spoofing
- **Files Modified:**
  - `server/app/config.py`
  - `server/app/api/routes.py`
  - `server/tests/test_wave2_anticheat_networking.py`
- **Architectural Implementation:**
  1. **Configurable Proxy Whitelist:** Introduced `TRUSTED_PROXIES` in `server/app/config.py` (defaults to `"127.0.0.1,::1,testclient"` in development, configurable via environment variable in production) with a parsed list property `trusted_proxy_list: List[str]`.
  2. **Safe IP Extraction (`extract_client_ip`):**
     - Peer IP extraction defaults strictly to `websocket.client.host`.
     - `websocket.headers.get("x-forwarded-for")` is **only** inspected if the immediate connecting peer is in `settings.trusted_proxy_list`. Direct connections from untrusted clients can never trigger forwarded header inspection.
     - If the peer is trusted, candidate IPs in the forwarded chain are validated using Python's standard `ipaddress.ip_address(clean_ip)` parser. Malformed, injected, or script strings are dropped safely.
  3. **Preserved Sliding Window Rate Limiter:** The 60 connections per minute sliding-window rate limiter now operates on authenticated client identities.
- **Verification Evidence:**
  - `test_sec_003_untrusted_client_cannot_spoof_forwarded_for`: Proved that direct client connections sending forged `X-Forwarded-For` headers are mapped strictly to their real peer host (`127.0.0.1`), preventing identity rotation. (PASSED)
  - `test_sec_003_trusted_proxy_forwarded_for_extraction`: Proved that connections passing through an explicitly configured trusted proxy (`testclient`) correctly resolve the forwarded client IP (`203.0.113.195`). (PASSED)

---

### 2.2 PHYS-001: Server-Authoritative Speed & Stamina Validation
- **Files Modified:**
  - `server/app/game/room.py`
  - `server/app/game/manager.py`
  - `server/tests/test_wave2_anticheat_networking.py`
- **Architectural Implementation:**
  1. **Strict Authoritative Speed Thresholds:**
     - Maximum legitimate sprint speed is calibrated at 10.4–10.5 m/s. The server caps maximum allowable sustained sprint speed at `MAX_SPRINT_SPEED = 10.8 m/s` (providing a strict 3% margin for float integration/sub-step math, completely eliminating the previous 16.0 m/s exploit window).
     - Standard walk speed: `WALK_SPEED = 5.2 m/s`.
     - Exhausted jog speed: `EXHAUSTED_SPEED = 6.0 m/s`.
  2. **Jitter Burst Credit Accumulator:**
     - Each player maintains a burst credit pool (`burst_credit`, capped at `MAX_BURST_CREDIT = 1.6 m`, equivalent to ~150ms of movement).
     - When network jitter, minor packet grouping, or variable frame rates cause temporary displacement spikes, excess distance is absorbed by the burst credit without rubberbanding.
     - When moving below speed limits, burst credit regenerates at up to `4.0 * dt` m/s until full.
     - If burst credit is depleted, displacement is clamped strictly to `(max_sustained * dt) + remaining_credit`.
  3. **Server-Authoritative Stamina Tracking:**
     - The server tracks player stamina independently (`server_stamina = 100.0`).
     - Sustained movement exceeding `(WALK_SPEED + 0.6) * dt` drains server stamina at `STAMINA_DRAIN_PER_SEC = 24.0`/s (exhausting full stamina in ~4.16 seconds).
     - When moving at walk pace or resting, server stamina recovers at `STAMINA_RECOVER_PER_SEC = 16.0`/s.
     - If `server_stamina == 0.0`, allowable sustained speed immediately throttles to `EXHAUSTED_SPEED = 6.0 m/s`.
  4. **Extreme Teleportation Rejection:**
     - Any single-step horizontal displacement exceeding `MAX_TELEPORT_DISTANCE = 8.0 m` is rejected outright: player position remains locked at `prev_pos`, `burst_credit` is wiped to 0.0, and a security warning is logged.
  5. **Timestamp & Receipt Integrity:**
     - Displacements are measured strictly using server receipt timestamp elapsed time (`dt = max(0.001, now - player.last_update_server_time)`). Client-reported timestamps or speeds are never trusted.
     - Upon player reconnection (`reconnect_player`), `last_update_server_time` is refreshed to `time.time()` and `burst_credit = MAX_BURST_CREDIT` to prevent stale `dt` calculations or false clamping.
  6. **Multiplayer Stale Socket Guard:**
     - In `manager.py:handle_disconnect()`, verified that stale socket closures do not inadvertently mark a player disconnected if they have already reconnected on a newer WebSocket.
- **Verification Evidence:**
  - `test_phys_001_legitimate_walking_and_sprinting`: Proved that normal walk (5.2 m/s) and sprint (10.5 m/s) movements pass without clamping. (PASSED)
  - `test_phys_001_jitter_burst_absorption_and_sustained_speed_hack`: Proved that legitimate packet jitter bursts are absorbed by credit, while sustained speed hacking (15.0 m/s) exhausts credit within ~0.3s and is clamped strictly to 10.8 m/s. (PASSED)
  - `test_phys_001_teleportation_and_displacement_anti_cheat`: Proved that extreme leaps (>8.0m) are rejected. (PASSED)

---

### 2.3 GRAPH-001: Outer Environmental Foliage Instancing
- **Files Modified:**
  - `client/src/components/game/EnvironmentalDetails.tsx`
- **Architectural Implementation:**
  1. **Consolidated Draw Calls:**
     - The 72 outer perimeter trees (which previously generated 72 groups $\times$ 4 meshes = 288 individual mesh components and draw calls) are now rendered using **4 `<instancedMesh>` components**:
       - Trunk: `cylinderGeometry args={[0.35, 0.55, 5, 6]}`
       - Canopy Tier 1: `coneGeometry args={[2.4, 4.5, 7]}`
       - Canopy Tier 2: `coneGeometry args={[1.9, 3.8, 7]}`
       - Canopy Tier 3: `coneGeometry args={[1.3, 3.0, 7]}`
     - Each instanced mesh has `count={outsideTrees.length}` (72 instances).
  2. **Single Pass Matrix Calculation:**
     - An Object3D dummy helper in `useLayoutEffect` calculates and sets the 4x4 instance transformation matrix for each tree position (`x, y * scale, z`) and uniform scale (`t.scale`).
     - `instanceMatrix.needsUpdate = true` is flagged once per buffer during layout effect execution.
  3. **Draw Call Metric Comparison:**
     - **Before:** 288 draw calls for outer trees (72 $\times$ 4 individual meshes).
     - **After:** 4 draw calls for outer trees (4 `<instancedMesh>` components).
     - **Reduction:** **98.6% decrease** in foliage draw calls, significantly lowering CPU draw-call submission overhead on low-end and mobile GPUs.

---

### 2.4 GRAPH-002: Safe Texture Lifecycle Management & Reference Counting
- **Files Modified:**
  - `client/src/utils/textures.ts`
  - `client/src/components/game/Arena.tsx`
  - `client/src/App.tsx`
  - `client/src/tests/textures.test.mjs` (New test suite)
- **Architectural Implementation:**
  1. **Reference Counting Cache:**
     - Added `refCounts = new Map<string, number>()` in `client/src/utils/textures.ts`.
     - `acquireTexture(key, factory)` increments the reference counter and either returns the cached `CanvasTexture` or creates and caches a new one.
     - `releaseTexture(key)` decrements the reference counter. When references reach 0, it invokes `texture.dispose()` on the Three.js texture and removes it from both `textureCache` and `refCounts`.
     - `disposeTextures()` performs a complete forced wipe, disposing all textures and clearing all references.
  2. **Component Lifecycle Binding:**
     - In `client/src/components/game/Arena.tsx`, textures (`grass`, `concrete`, `hazard`, `finishLine`) are acquired on component mount via `useMemo` and cleanly released in the `useEffect` unmount cleanup handler. Remounting `<Arena />` during match resets or scene switches re-acquires textures safely without leaking GPU memory.
     - In `client/src/App.tsx`, `disposeTextures()` is hooked to application unmount / session teardown to ensure zero residual GPU memory leaks when leaving the application.
- **Verification Evidence:**
  - `client/src/tests/textures.test.mjs`:
    - Subtest 1: `acquireTexture increments refCount and caches instance` (PASSED)
    - Subtest 2: `releaseTexture decrements refCount without early disposal` (PASSED)
    - Subtest 3: `Re-acquiring after complete release generates a fresh texture instance` (PASSED)
    - Subtest 4: `disposeTextures forces complete cache wipe and ref reset` (PASSED)

---

## 3. Verified Architecture & Invariant Guarantees

The following authoritative invariants were maintained with zero regressions:
- **Doll Gameplay & Surveillance Timing:**
  - Doll turn towards players: strictly **0.30 seconds** (300ms) with cubic easing.
  - Grace period: strictly **0.15 seconds** (150ms) beginning when scanning audio starts.
  - Surveillance watching duration: randomized strictly between **2.5 and 3.0 seconds**.
  - Doll turn away towards tree: strictly **0.40 seconds** (400ms).
- **Chant Audio Structure:**
  - Supplied original chant plays strictly **once** per Green Light cycle.
  - Phrase 1 ("Mugunghwa kkochi") fixed at **1.0x**.
  - Phrase 2 ("pieot seumnida") randomly selects tempo among `[0.75, 1.0, 1.25, 1.50, 1.75]`.
- **Match Lifecycle:**
  - Empty rooms are completely cleaned up and unreferenced.
  - Background async tasks are tracked and cancelled cleanly upon match end or room deletion.
