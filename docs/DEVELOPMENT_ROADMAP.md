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
| **Phase 2** | Complete Red Light / Green Light Gameplay System & Mechanics | **COMPLETED** |
| **Phase 3** | Multiplayer Networking, Backend Authoritative State Sync & Lobby Matchmaking | Upcoming |
| **Phase 4** | Spectator Mode, Advanced Physics Ragdolls & Global Polish | Planned |

---

## Phase 1 Detail — Implementation Record (COMPLETED)
- Monorepo foundation: `client/` (React 19 + TypeScript + Vite + Tailwind CSS + Three.js + R3F + Drei) and `server/` (FastAPI + Pydantic + Uvicorn + WebSockets).
- Cinematic landing screen with server health/ping badge, room creation/joining preview modals, tactical guide, and settings.
- Enclosed 38m × 92m 3D arena with textured concrete walls, procedural PBR grass, starting line (Z = 36), finish line (Z = -32), corner watchtowers, and outer pine trees.
- Third-person player controller with procedural animations (idle, walk, sprint, jump), ground collision, and mobile virtual joystick controls.

---

## Phase 2 Detail — Implementation Record (COMPLETED)

### Objectives Achieved:
1. **Centralized Game State Machine (`gameEngine.ts`)**:
   - Explicit, predictable game phases:
     - `WAITING` -> Initial state before starting.
     - `COUNTDOWN` -> Pre-game 3, 2, 1 countdown overlay with audio cues.
     - `GREEN_LIGHT` -> Safe to advance; doll turns away; original eerie music box melody plays; duration randomized (5.0s to 10.5s).
     - `RED_LIGHT` -> Danger phase; doll rapidly turns 180° towards contestants with glowing red eyes; singing stops immediately; alarm cue sounds; movement detection active; duration randomized (2.8s to 5.5s).
     - `PLAYER_ELIMINATED` -> Immediate transition upon movement detection during Red Light. Movement controls disabled, collapse animation, elimination modal with detailed violation telemetry.
     - `PLAYER_WON` -> Reached finish line (Z <= -32.0m) alive before time expired. Safe zone celebration modal with run statistics.
     - `TIME_UP` -> Five-minute match timer reached 0:00 without crossing finish line. Timeout modal.
   - Clean lifecycle management: completely eliminates race conditions, duplicate timeouts, and stale animation callbacks on restart.

2. **Surveillance Automaton Doll Upgrades (`Doll.tsx`)**:
   - *Green Light*: Doll rotates 180° away towards the ancient tree (Math.PI). Performs gentle singing/humming head bobs and shoulder tilts; eye sensors dim to calm amber; spotlight dimmed.
   - *Red Light*: Rapid, menacing turn (5.5 rad/s) towards the contestants. Head locks facing the arena with scanning micro-oscillations; eye sensors blaze glaring crimson (`#ef4444`, emissive intensity 3.0); forehead reticle locks on; overhead spotlight focuses high-intensity beam down the track.

3. **High-Precision Movement Detection System (`movementDetector.ts`)**:
   - Tracks actual horizontal velocity and displacement per frame.
   - Ignores camera rotation, mouse look, and floating-point physics jitter (`MOVEMENT_VELOCITY_THRESHOLD = 0.14 m/s`, `MOVEMENT_DISPLACEMENT_THRESHOLD = 0.038 m`).
   - Configurable 220ms post-transition grace period allows physical momentum settling without allowing meaningful travel.
   - Clean modular architecture decoupled from rendering, enabling seamless transition to backend-authoritative validation in Phase 3.

4. **Five-Minute Match Timer**:
   - Authoritative 300.0s countdown timer running at 200ms tick interval using real timestamps.
   - Displayed prominently in HUD formatted as `MM:SS` (e.g. `04:58`).
   - Urgent crimson pulsing when remaining time < 60 seconds.
   - Automatically halts upon victory, elimination, or match restart.

5. **Original Synthesized Audio System (`audioManager.ts`)**:
   - Zero external audio assets, zero copyright risk, using Web Audio API synthesis:
     - *Green Light Melody*: Original haunting music-box lullaby (dual sine/triangle oscillators with detuned chime harmonic).
     - *Red Light Alarm*: Sharp descending sawtooth siren and mechanical servo click.
     - *Countdown Beeps*: 440 Hz low beeps for 3, 2, 1 and 880 Hz high chime for START.
     - *Elimination Shock*: Resonant sub-bass drop (180 Hz -> 30 Hz).
     - *Victory Fanfare*: Harmonic major chord arpeggio (C5 - E5 - G5 - C6).
   - Volume sliders in Settings (Master, Music, SFX) dynamically adjust gain nodes.

6. **Enhanced Game HUD & Feedback (`GameHUD.tsx`)**:
   - Prominent Green Light / Red Light banner at top center.
   - Pre-game countdown overlay with animated numbers.
   - Real-time movement sensor badge (`STATIONARY` vs `MOVING`).
   - Elimination modal with violation reason and run statistics (time survived, distance remaining, peak velocity).
   - Victory modal with completion time, average speed, and sprint metrics.
   - Time Up modal.

7. **Clean Restart & Match Cleanup**:
   - Resetting places contestant cleanly at start pod (`[0, 0, 36]`), restores 100% stamina, cancels all audio and timers, and starts fresh countdown without reload.

---

## Phase 3 Objectives — Multiplayer Networking & Backend Authority (Upcoming)

1. **Authoritative Backend Game Loop**:
   - Move match timer, phase transitions, and Red Light / Green Light triggers to the FastAPI server running at 30Hz tick rate.
   - Authoritative movement detection: Clients send position/velocity packets over WebSockets; server validates movement during Red Light and broadcasts elimination events.

2. **Multiplayer Room State Synchronization**:
   - Room management: Up to 12 contestants per room with room codes.
   - Position & rotation broadcast: Broadcast remote contestant positions with entity interpolation / dead reckoning.
   - Remote player avatars: Render up to 11 remote contestant 3D avatars with synchronized animation states (walk, sprint, jump, eliminated collapse).

3. **Spectator Mode for Eliminated Players**:
   - Eliminated players transition to free-cam or follow-cam observing remaining survivors.
