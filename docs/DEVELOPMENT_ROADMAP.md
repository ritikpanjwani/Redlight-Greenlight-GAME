# LAST STEP — Development Roadmap & Progress Tracker

## Project Overview
**LAST STEP** is a 3D multiplayer survival elimination game inspired by the Red Light, Green Light concept.

Target Platforms:
- Desktop browsers (Chrome, Firefox, Safari, Edge)
- Android browsers (Chrome, Samsung Internet)
- iOS browsers (Mobile Safari, Chrome)
- Match Capacity: Up to 12 initial contestants per lobby

---

## Phase Breakdown & Status Summary

| Phase | Description | Status |
|---|---|---|
| **Phase 1** | Foundation, 3D Arena, Player Controller & Mobile Controls | **COMPLETED** |
| **Phase 2** | Red Light / Green Light Gameplay System & Mechanics | **COMPLETED** |
| **Phase 2.1** | Music Cue, Deliberate Doll Rotation & Fair Movement Detection Polish | **COMPLETED** |
| **Phase 2.2** | Player Stability & Dynamic Music Tempo Randomization | **COMPLETED** |
| **Phase 2.3** | Music Refinement (Two-Phrase Structure) & Extended 140m Arena | **COMPLETED** |
| **Phase 3** | Multiplayer Networking, Backend Authoritative State Sync & Lobby Matchmaking | Upcoming |
| **Phase 4** | Spectator Mode, Advanced Physics Ragdolls & Global Polish | Planned |

---

## Phase 1 Detail — Implementation Record (COMPLETED)
- Monorepo foundation: `client/` (React 19 + TypeScript + Vite + Tailwind CSS + Three.js + R3F + Drei) and `server/` (FastAPI + Pydantic + Uvicorn + WebSockets).
- Cinematic landing screen with server health/ping badge, room creation/joining preview modals, tactical guide, and settings.
- Enclosed 38m × 92m 3D arena with textured concrete walls, procedural PBR grass, starting line (Z = 36), finish line (Z = -32), corner watchtowers, and outer pine trees.
- Third-person player controller with procedural animations (idle, walk, sprint, jump), ground collision, and mobile virtual joystick controls.

---

## Phase 2 & 2.1 Detail — Implementation Record (COMPLETED)

### Objectives Achieved:
1. **Music Cue & Audio Playback System (`audioManager.ts`)**:
   - Built an audio playback system supporting an externally supplied, properly licensed audio recording (`client/public/audio/green_light_chant.mp3`).
   - Created clear asset documentation in `client/public/audio/README.md`.
   - Loops during Green Light and halts immediately upon Red Light transition.
   - Graceful fallback: If no external licensed recording is installed, automatically uses a synthesized music-box chime fallback without pretending it is the series recording.
   - Volume sliders in Settings (Master, Music, SFX) dynamically adjust gain and audio element volume.

2. **Smooth, Deliberate Doll Rotation (`Doll.tsx` & `gameConfig.ts`)**:
   - Replaced instant snap with a deliberate 180° turn lasting 1.35s (within the 1.2–1.5s target).
   - Utilizes smooth cubic easing (`easeInOutCubic`) for natural mechanical deceleration.
   - The doll completes its turn and fully locks eyes with contestants before movement detection begins.
   - Preserves singing head bobs during Green Light, glowing crimson sensor eyes, forehead reticle, and focused spotlight sweep during Red Light.

3. **Fair Movement Detection System (`movementDetector.ts`)**:
   - Music stopping clearly signals contestants to freeze.
   - Detection remains disarmed while the doll executes its 1.35s turn.
   - Added a configurable 150ms post-turn settling grace period after the doll completes its turn before detection arms.
   - Once detection arms, any physical movement (velocity > 0.14 m/s or displacement > 0.038m) causes immediate elimination.
   - Movement that continues from the turn past the detection window is caught immediately.
   - Camera rotation and mouse orbit change only angles, causing zero displacement and zero false eliminations.

4. **Gameplay Timing & Five-Minute Timer (`gameEngine.ts`)**:
   - Authoritative 300.0s (5-minute) countdown timer running at 200ms intervals using real timestamps.
   - Randomized Green Light (5.5s–11.0s) and Red Light (3.5s–6.0s) durations prevent predictable stopping patterns.
   - All timings centrally managed in `gameConfig.ts`.

5. **Enhanced HUD & Telemetry (`GameHUD.tsx`)**:
   - Transitional banner: "DOLL TURNING... FREEZE!" during the 1.35s turn, transitioning to "RED LIGHT — SURVEILLANCE ACTIVE" once locked on.
   - Live physical movement badge (`STATIONARY` vs `MOVING`).
   - Modals for Elimination (with velocity violation details), Victory, and Time Up.

---

## Verification & Test Results (Phase 2.1)

| Test Suite | Scope | Result |
|---|---|---|
| `npx tsx client/src/tests/gameplay.test.mjs` | Config values, easing, green light movement, turn duration disarm, 150ms grace period, armed detection elimination, continuing motion detection, camera independence, reset | **9 / 9 passed (100%)** |
| `pytest server/tests` | Root endpoint, `/api/health`, `/api/info`, `/api/rooms`, WebSockets | **5 / 5 passed (100%)** |
| `tsc -b && vite build` | Frontend TypeScript and production bundle | **0 errors (1.69s)** |

---

## Phase 2.2 Detail — Implementation Record (COMPLETED)

### 1. Player Body Tilting Investigation & Resolution (`Player.tsx`)
* **Root Cause Identified**:
  1. **Elimination Roll Angle Retention**: In `Player.tsx`, when a player was eliminated, `bodyRef.current.rotation.z` was lerped to `0.35` (approx 20° roll) and `position.y` was lerped to `0.22` for the floor collapse animation.
  2. **Incomplete Reset Handler**: When the user restarted via "Retry Trial" (`useEffect` on `COUNTDOWN`/`WAITING`), `bodyRef.current.rotation.x` and `rotation.y` were set, but `rotation.z` was completely omitted! Consequently, `rotation.z` remained frozen at `0.35` across all subsequent matches.
  3. **Euler Angle Compounding**: In the per-frame `useFrame` loop, only `rotation.y` was assigned. Because Three.js uses `'XYZ'` Euler order, rotating `y` (yaw) while `z` (roll) was non-zero resulted in compound rotation, causing the character to lean severely to one side and wobble when turning.
* **Fix Implemented**:
  1. **Explicit Full Reset**: In `useEffect` on reset, `bodyRef.current.position.set(0, 0, 0)` and `bodyRef.current.rotation.set(0, Math.PI, 0)` are explicitly called, along with full resets for `torsoRef`, legs, arms, and head.
  2. **Frame-Level Lock**: During active gameplay (`gamePhase !== 'PLAYER_ELIMINATED'`), `bodyRef.current.rotation.set(0, currentRotation.current, 0)` and `bodyRef.current.position.set(0, 0, 0)` are strictly enforced, locking roll (Z) and pitch (X) to 0.
  3. **Visual Lean Isolation**: Movement lean is applied strictly to upper torso (`torsoRef.current.rotation.x = 0.10–0.22`) and subtle turning banking is confined to torso Z (`torsoRef.current.rotation.z = clamp(-diff * 0.12, -0.08, 0.08)`). The base body, pelvis, and legs remain strictly upright and perpendicular to the ground.
  4. **Ground Foot Alignment**: Leg swinging is constrained strictly to the X axis (`rotation.set(angle, 0, 0)`), ensuring sneakers stay completely flat against the turf with zero lateral roll.

### 2. Random Dynamic Music Tempo (`gameConfig.ts` & `audioManager.ts`)
* **Objective**: Prevent players from timing or predicting Red Light transitions based on a static tune duration.
* **Implementation**:
  1. **Decoupled Randomization**: Green Light melody playback speed varies dynamically at randomized intervals between 2.0s and 5.0s, completely independent of the Red Light countdown.
  2. **Configurable Tempo Presets**:
     - Slow: `0.75x`
     - Normal: `1.00x` (default)
     - Fast: `1.25x`
     - Very fast: `1.50x`
  3. **Smooth Sinusoidal Ramping**: Avoids jarring instantaneous speed steps by interpolating playback rate over `0.35s` (`RAMP_DURATION_SECONDS`).
  4. **Pitch Preservation**:
     - `HTMLAudioElement`: Configured with `preservesPitch = true`, `mozPreservesPitch = true`, and `webkitPreservesPitch = true`.
     - Synthesized Fallback: Scales note duration inversely (`effectiveDur = dur / playbackRate`), leaving note frequencies (`freq`) untouched so pitch remains 100% constant.
  5. **Immediate Stop & Reset on Red Light**: When Red Light triggers or match resets, all tempo timers and ramp intervals are cleared instantly, and speed returns cleanly to `1.0x`.

### 3. Centralized Configuration Values (`gameConfig.ts`)
```ts
AUDIO: {
  LICENSED_CHANT_PATH: '/audio/green_light_chant.mp3',
  FALLBACK_SYNTHESIZER_ENABLED: true,
  TEMPO: {
    MIN_RATE: 0.75, // Slow playback speed
    MAX_RATE: 1.50, // Very fast playback speed
    DEFAULT_RATE: 1.0, // Normal playback speed
    PRESETS: [0.75, 1.0, 1.25, 1.50], // Configurable speed levels
    INTERVAL_MIN_SECONDS: 2.0, // Minimum tempo change interval
    INTERVAL_MAX_SECONDS: 5.0, // Maximum tempo change interval
    RAMP_DURATION_SECONDS: 0.35, // Smooth playback-rate transition time
  },
}
```

---

## Verification & Test Results (Phase 2.2)

| Test Suite | Scope | Result |
|---|---|---|
| `npx tsx client/src/tests/gameplay.test.mjs` | Config values, easing, movement detection, grace period, camera orbit immunity, reset, player idle upright posture, turning yaw stability, sprint lean isolation, match reset roll eradication, dynamic tempo config, smooth tempo ramping & clamping, synth duration scaling with pitch preservation, timer cleanup | **17 / 17 passed (100%)** |
| `pytest server/tests` | Root endpoint, `/api/health`, `/api/info`, `/api/rooms`, WebSockets | **5 / 5 passed (100%)** |
| `tsc -b && vite build` | Frontend TypeScript and production bundle | **0 errors (886ms)** |
| **Browser Visual Verification** | Subagent inspection: before move, during move, post-elimination restart screenshot comparison | **Verified: 100% upright player** |

---

## Phase 2.3 Detail — Implementation Record (COMPLETED)

### 1. Removal of Other Musical Tracks (`audioManager.ts` & `gameEngine.ts`)
* **Core Rule**: The game features strictly **ONE** musical track: our designated Green Light / Red Light tune.
* **Changes**:
  - Removed secondary musical fanfare (`playVictoryFanfare()`) entirely.
  - Eliminated extra musical countdown melodies and victory/defeat tunes.
  - Preserved essential non-musical tactical sound effects:
    - Mechanical doll servo / tracking alarm (sweep sounds during turning/scanning).
    - Heavy low-frequency bass impact shock on contestant elimination.
    - Digital countdown ticks/beeps for pre-match countdown.
  - Ensured volume settings in Settings Modal continue to govern all channels without duplicate audio playback instances.

### 2. Two-Phrase Musical Structure (`audioManager.ts` & `gameConfig.ts`)
* **Musical Phrasing Requirements**:
  - **First Line (Phrase 1)**: Always plays at the original, familiar slow tempo (`1.0x`). Never randomized. Consistent across every Green Light phase and match.
  - **Second Line (Phrase 2)**: Randomly changes playback speed across successive repetitions, selecting from `[0.75, 1.0, 1.25, 1.50]`. Smooth sinusoidal ramping (`0.25s`) with pitch preservation.
* **Audio Implementation**:
  - **Single Audio File with Phrase Boundaries**: Configured in `gameConfig.ts` with explicit phrase timestamps:
    ```ts
    PHRASE_BOUNDARIES: {
      LINE_1_START_SEC: 0.0,
      LINE_1_END_SEC: 2.55,
      LINE_2_START_SEC: 2.55,
      LINE_2_END_SEC: 5.15,
    }
    ```
    An active phrase tracker monitors `audio.currentTime`. When reaching Line 2, it triggers a randomized tempo shift; upon looping back to 0.0s, it instantly resets to Line 1 rate (`1.0x`).
  - **Dual Audio Files Option**: Configured asset paths for separate stems (`/audio/line_1.mp3` and `/audio/line_2.mp3`), documented in `client/public/audio/README.md`.
  - **Synthesized Fallback**: Notes 0..5 represent Line 1 (locked at `1.0x`), notes 6..11 represent Line 2 (randomly selecting from `[0.75, 1.0, 1.25, 1.50]`).
  - **Pitch Preservation**: Configured across HTML5 audio elements (`preservesPitch = true`) and synthesizer oscillators (pitch invariant, duration scaled).

### 3. Double Arena Length (140-Meter Playable Track)
* **Spatial & Coordinate Geometry**:
  - **Start Line**: $Z = 36.0\text{ m}$.
  - **Playable Distance**: Doubled from $68.0\text{ m}$ to **$140.0\text{ m}$**.
  - **Finish Line**: Positioned at $Z = 36.0 - 140.0 = \mathbf{-104.0\text{ m}}$.
  - **Safe Zone Pad**: Spans $Z = -104.0\text{ m}$ to $Z = -118.0\text{ m}$ ($14\text{m}$ deep safe territory behind the finish line).
  - **Surveillance Doll**: Stationed at $Z = -114.0\text{ m}$ ($10\text{m}$ deep into safe zone, elevated on pedestal in front of tree).
  - **Boundary Enclosure**:
    - North Wall: $Z = -119.0\text{ m}$.
    - South Wall: $Z = +43.0\text{ m}$.
    - East / West Walls: Length $163.0\text{ m}$, centered at $Z = -38.0\text{ m}$.
    - Ground Turf Mesh: $38\text{ m} \times 164\text{ m}$, centered at $Z = -38.0\text{ m}$.
* **Visual & Environmental Scaling**:
  - **Texture Density**: Scaled turf texture repeats to `(16, 64)` to preserve grass blade resolution and prevent texture stretching across the extended $164\text{m}$ surface.
  - **Distance Markers**: 13 distance markers spaced every $10\text{m}$ from $10\text{m}$ ($Z = 26$) through $130\text{m}$ ($Z = -94$), plus the Finish Line arch at $Z = -104$.
  - **Surveillance Watchtowers**: Placed at North perimeter ($Z = -119$), mid-field ($Z = -38$), and South perimeter ($Z = 43$).
  - **Wall Cameras**: Distributed along walls at $Z \in [-95, -70, -45, -20, 5, 25]$.
  - **Atmospheric Lighting & Fog**: Adjusted fog range to `[45, 230]` so the doll and finish line remain clearly visible downfield. Expanded directional shadow frustum (`far: 280`, `top: 100`, `bottom: -100`) for seamless shadows along the entire 140m length.
  - **Doll Sensor Sweep**: Increased spotlight scanning radius to $175\text{m}$ reaching $Z = +75$.

### 4. Gameplay Balance Verification
- Total match duration: $300\text{s}$ (5 minutes).
- Average cumulative Green Light time: $> 160\text{s}$ across a match.
- Movement speeds: Walk = $5.2\text{ m/s}$, Sprint = $10.4\text{ m/s}$.
- Time to traverse $140\text{m}$ uninterrupted: Walking $\approx 26.9\text{s}$, Sprinting $\approx 13.5\text{s}$.
- Result: Players have more than $5\times$ the required active sprint time, ensuring balanced, suspenseful, and fair gameplay over the doubled distance.

---

## Verification & Test Results (Phase 2.3)

| Test Suite | Scope | Result |
|---|---|---|
| `npx tsx client/src/tests/gameplay.test.mjs` | Config values, easing, movement detection, grace period, camera immunity, upright posture, roll reset, dynamic tempo, Line 1 locked at 1.0x, Line 2 dynamic randomized speeds, single musical track enforcement (no victory fanfare), 140m arena geometry ($Z = 36 \to -104$), distance markers, balance calculation | **21 / 21 passed (100%)** |
| `pytest server/tests` | Root endpoint, `/api/health`, `/api/info`, `/api/rooms`, WebSockets | **5 / 5 passed (100%)** |
| `tsc -b && vite build` | Frontend TypeScript and production bundle | **0 errors (898ms)** |
| **Browser Visual Verification** | Headless Chrome inspection of live game HUD ("Distance to Goal: 140.0 M"), 140m corridor, wall markers, watchtowers, upright player posture | **Verified: 100% operational** |

---

## Phase 3 Scope (Upcoming — Ready for Implementation Upon User Request)
1. **Authoritative Backend Game Loop**:
   - Move match timer, phase transitions, and Red Light / Green Light triggers to the FastAPI server running at 30Hz tick rate.
   - Authoritative movement detection: Clients send position/velocity packets over WebSockets; server validates movement during Red Light and broadcasts elimination events.

2. **Multiplayer Room State Synchronization**:
   - Room management: Up to 12 contestants per room with room codes.
   - Position & rotation broadcast: Broadcast remote contestant positions with entity interpolation / dead reckoning.
   - Remote player avatars: Render up to 11 remote contestant 3D avatars with synchronized animation states (walk, sprint, jump, eliminated collapse).

3. **Spectator Mode for Eliminated Players**:
   - Eliminated players transition to free-cam or follow-cam observing remaining survivors.
