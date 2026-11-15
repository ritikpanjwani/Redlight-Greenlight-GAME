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
| **Phase 2** | Red Light / Green Light Mechanics & Multi-Client State Sync | Upcoming |
| **Phase 3** | Elimination FX, Audio Ambiance & Surveillance Doll Logic | Planned |
| **Phase 4** | Match Orchestration, Spectator Mode & Polish | Planned |

---

## Phase 1 Detail — Implementation Record (COMPLETED)

### Objectives Achieved:
1. **Monorepo & Foundation**:
   - Clean decoupled structure: `client/` (React 19 + TypeScript + Vite + Tailwind CSS + Three.js + R3F + Drei) and `server/` (FastAPI + Pydantic + Uvicorn + WebSockets).
   - Root project configuration (`package.json`, `.gitignore`).
   - Environment configurations (`.env.example` in client and server).
   - Automated testing suite with pytest covering health, room preview, and WebSocket gateways.

2. **Main Game Landing Interface**:
   - Original Game Title: **LAST STEP**.
   - Cinematic survival-game aesthetics with high-contrast hazard styling, dark slate themes, and scanlines.
   - Live backend health & latency monitor (HTTP + WebSocket ping/pong).
   - Interactive modals:
     - **Create Room** modal: Player nickname, 2–12 contestant capacity selector, dynamic room code generation, clipboard copy.
     - **Join Room** modal: 6-character room access input, validation, and real-time active lobby browser.
     - **How to Play** manual: Full survival rules, stamina dynamics, and keyboard/touch reference.
     - **Settings** modal: Quality presets (Low, Medium, High), dynamic shadow toggle, mouse sensitivity slider, volume sliders, FPS counter toggle, and virtual touch controls toggle.

3. **3D Playable Arena**:
   - 38m wide by 92m long outdoor arena enclosed with 14m high textured concrete walls.
   - High-contrast starting line (Z = 38) with hazard stripes and 12 contestant starting positions (#001 to #012).
   - Checkered neon green finish line (Z = -32) with overhead finish gantry and safe zone detection.
   - Six intermediate track distance markers (10m, 20m, 30m, 40m, 50m, 60m).
   - Realistic sky dome with atmospheric Rayleigh scattering, warm directional sunlight, and cinematic depth fog (`#a8c0d8`).
   - Environmental details: 4 corner observation watchtowers with searchlights, side-wall surveillance cameras with blinking red LEDs, and dense perimeter pine trees.

4. **Surveillance Doll & Tree**:
   - Positioned at Z = -42 on an elevated octagonal stone and brass pedestal.
   - Massive stylized dead ancient tree behind the pedestal with spreading branches.
   - Articulated surveillance automaton: Porcelain/metallic head with dual glowing crimson sensor eyes and oscillating head scan rotation.
   - Overhead scanning spotlight sweeping down the arena.

5. **Third-Person Player Controller**:
   - Contestant character in teal-green jumpsuit with front and back number tags (#456).
   - Smooth WASD movement mapped to horizontal camera yaw.
   - Procedural animation state machine:
     - *Idle*: Breathing bob and gentle arm sway.
     - *Walk*: Sinusoidal leg swings and counter-balancing arm movement.
     - *Sprint*: 15–20° forward lean, accelerated limb pumping, FOV dynamics.
     - *Jump*: Airborne tucked posture and landing impact absorption.
   - Ground collision (`Y = 0`) and arena wall boundary clamping.
   - Stamina system: Sprinting drains stamina; walking or idling recharges it.
   - Smooth spherical follow camera with mouse orbit, drag look, and pitch clamping.

6. **Mobile Touch Controls**:
   - On-screen virtual joystick with normalized 2D direction vectors.
   - Touch drag camera look on upper-right screen quadrant.
   - Dedicated Sprint and Jump action buttons with haptic visual feedback.
   - Fully responsive, preventing unwanted browser gestures or zooming on mobile Safari and Chrome.

7. **Telemetry & HUD**:
   - Live distance to finish countdown meter (e.g. 68.0m to 0.0m).
   - Speedometer (m/s).
   - Dynamic stamina bar.
   - FPS & latency ping pill.
   - Safe zone arrival celebration alert upon crossing the finish line.

---

## Phase 2 Objectives — Mechanics & Multi-Client State Sync

1. **Red Light / Green Light State Machine**:
   - Backend authoritative game loop running at 30Hz tick rate.
   - Phases: `LOBBY_WAITING` -> `COUNTDOWN` -> `GREEN_LIGHT` -> `TURNING` -> `RED_LIGHT` -> `ROUND_END`.
   - Audio vocal cues ("Mugunghwa kkochi pieot seumnida" variant or original mechanical chime countdown).
   - Variable rotation speed (quick turns, deceptive pacing).

2. **Movement Detection & Elimination**:
   - Client velocity and position delta verification during `RED_LIGHT`.
   - Server-side elimination validation.
   - Client elimination state: ragdoll / collapse animation and camera lock.

3. **Multiplayer Lobby & Room System**:
   - Room state synchronization over WebSockets for up to 12 contestants.
   - Broadcast of opponent positions, rotations, and animation states.
   - Interpolated remote player avatars.

4. **Timer & Match Flow**:
   - Round timer (e.g. 60–90 seconds).
   - Contestants remaining counter.
   - Elimination feed / kill log.
