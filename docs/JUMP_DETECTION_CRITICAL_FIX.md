# CRITICAL BUG FIX REPORT — JUMP DETECTION DURING RED LIGHT SURVEILLANCE

## Executive Summary

A critical gameplay exploit was identified where players could jump during active Red Light surveillance without triggering movement detection or elimination. This exploit allowed players to bypass Red Light rules simply by jumping vertically or moving while airborne.

This issue has been thoroughly diagnosed and fixed across both frontend (singleplayer and client-side alerts) and backend (server-authoritative multiplayer validation and anti-cheat).

---

## 1. Exact Root Cause Investigation

The root cause was traced to a regression introduced in the prior `PHYS-003` implementation:

1. **Client-Side Horizontal Coupling (`client/src/components/game/Player.tsx`)**:
   - `detectionSample` computed `speed: currentSpeed.current`. However, `currentSpeed.current` was solely the horizontal locomotion speed ($v_x, v_z$). When jumping vertically, `currentSpeed.current` remained `0.0`.
   - `hasInput` was set to `hasMoveInput`, which evaluated `Math.hypot(moveForward, moveRight) > 0.1`, completely omitting `input.jump`.
   - Vertical velocity `velocityY.current` and airborne state `!isGrounded.current` were omitted from `detectionSample`.

2. **Omission of Vertical Axis in `MovementDetector` (`client/src/game-logic/movementDetector.ts`)**:
   - `lastPosition` was typed and stored as `{ x: number; z: number }`, discarding the `y` coordinate entirely.
   - Displacement was calculated exclusively as `Math.hypot(dx, dz)`. Vertical displacement `dy` was ignored.
   - The condition `if (hasVelocity || (hasDisplacement && sample.hasInput))` failed when jumping vertically because horizontal speed was `0.0` and `sample.hasInput` was `false`.

3. **Backend Authoritative Blind Spot (`server/app/game/room.py`)**:
   - During active surveillance, the server calculated displacement strictly on horizontal coordinates:
     ```python
     disp_from_arm = math.hypot(
         clamped_x - player.red_armed_position[0],
         clamped_z - player.red_armed_position[2],
     )
     ```
   - It only checked `disp_from_arm > 0.04` or `payload.speed > 0.15`.
   - Vertical displacement `abs(clamped_y - player.red_armed_position[1])` and step delta `abs(clamped_y - prev_y)` were never calculated.
   - `payload.is_jumping` was never checked in the elimination condition.
   - A client jumping vertically sent horizontal `speed: 0.0` and zero horizontal displacement, resulting in complete evasion of server-side Red Light elimination.

---

## 2. Implementation & Architectural Fix

The fix separates two distinct physics domains:
- **Physics movement validation**: Allows vertical velocity, gravity, jumping, and normal character physics without falsely triggering speed-hack anti-cheat (`PHYS-001`).
- **Red Light movement violation detection**: Detects intentional player movement, including jumping, takeoff, and remaining airborne during armed surveillance.

### Files Changed

| File | Changes Made |
|---|---|
| `client/src/game-logic/movementDetector.ts` | Added `velocityY`, `isJumping`, `isGrounded` to `MovementSample`. Extended `lastPosition` and `armedPosition` to 3D `{ x, y, z }`. Added jump takeoff detection, vertical velocity tracking, and airborne displacement evaluation. |
| `client/src/components/game/Player.tsx` | Updated `detectionSample` to pass `velocityY.current`, `isJumping: !isGrounded.current \|\| input.jump`, and `hasInput: hasMoveInput \|\| input.jump`. Updated `sendTransform` to correctly propagate `is_moving` and `is_jumping` to the multiplayer backend. |
| `server/app/game/room.py` | Implemented server-authoritative vertical displacement (`v_disp_from_arm`) and step velocity (`implied_v_speed`). Detects `payload.is_jumping`, takeoff displacement, and remaining airborne. Validates jump independently of client-reported flags to prevent spoofing. |
| `client/src/tests/gameplay.test.mjs` | Added subtests 28–33 covering standing still, walking/running/sprinting, vertical jumping (speed=0), jump while moving, grace period disarm/arm, and ground gravity physics. |
| `server/tests/test_jump_detection.py` | Added comprehensive automated test suite covering all 13 required test scenarios. |
| `scripts/test_complete_multiplayer_match.py` | Synchronized pacing and message queue draining. |

---

## 3. How Intentional Jumps Are Detected

1. **Takeoff & Vertical Velocity**:
   - A character jump imparts an upward impulse of $7.8\text{ m/s}$. Within 50ms, the character moves upward by $\sim 0.35\text{m}$ (35 cm).
   - The detector checks for vertical speed exceeding `MOVEMENT_VELOCITY_THRESHOLD` ($0.14\text{ m/s}$) and vertical displacement exceeding `MOVEMENT_DISPLACEMENT_THRESHOLD` ($0.038\text{m}$).
2. **Airborne State**:
   - If a player is airborne ($y > 0.08\text{m}$ or `isGrounded == false`) and moving vertically during active surveillance, elimination triggers immediately.
3. **Grace Period Consistency**:
   - Jumping during the initial 0.15-second grace period does not eliminate the player *during* the grace period.
   - However, jumping does not extend the grace period. When the grace period ends ($t = 0.45\text{s}$), if the player is still in the air or landing, their ongoing airborne movement is detected, triggering elimination.
4. **Anti-Spoofing & Server Authority**:
   - If a modified client sends `is_jumping = false`, `is_grounded = true`, and `speed = 0.0`, the server independently calculates `v_disp_from_arm = abs(clamped_y - armed_y)` and `implied_v_speed = abs(clamped_y - prev_y) / dt`. If $y > 0.06\text{m}$ with upward/downward displacement, the server eliminates the player regardless of client flags.

---

## 4. How False Positives Are Avoided

- **Normal Ground Gravity**: Standing stationary on the floor ($y = 0.0$) produces zero vertical displacement and zero vertical velocity.
- **Physics Settling & Ground Contact**: Micro-settling ($\le 0.02\text{m}$) from floating point drift or landing from tiny physics bumps remains below the $0.05\text{m}$ vertical jump threshold.
- **Network Positional Jitter**: Network packet jitter ($\le 0.02\text{m}$) is filtered out by displacement thresholds ($0.04\text{m}$ horizontal, $0.05\text{m}$ vertical).
- **Collision Separation**: Character capsule separation nudges ($< 0.03\text{m}$) do not trigger false violations.
- **Camera Orbit**: Rotating the camera or orbiting the mouse does not alter the player's world position ($x, y, z$) or velocity.

---

## 5. Automated Regression Test Verification

### Backend Pytest Suite (`server/tests/test_jump_detection.py`)
All 13 specification scenarios verified:

| Test Name | Description | Status |
|---|---|:---:|
| `test_1_standing_still_during_red_light_no_elimination` | Stationary player during Red Light is not eliminated | **PASSED** |
| `test_2_3_4_horizontal_locomotion_eliminations` | Walking, running, and sprinting during Red Light are eliminated | **PASSED** |
| `test_5_vertical_jump_during_red_light_elimination` | Jumping vertically (horizontal speed = 0.0) is eliminated | **PASSED** |
| `test_6_jump_while_moving_horizontally_elimination` | Jumping while moving horizontally is eliminated | **PASSED** |
| `test_7_jump_initiated_during_grace_period` | Jump in 0.15s grace period is safe; eliminated once armed | **PASSED** |
| `test_8_jump_initiated_after_grace_period` | Jump initiated after grace period is eliminated immediately | **PASSED** |
| `test_9_normal_gravity_and_ground_landing_physics_no_elimination` | Ground gravity contact produces no false elimination | **PASSED** |
| `test_10_small_network_position_jitter_no_elimination` | Network jitter (< 0.02m) produces no false elimination | **PASSED** |
| `test_11_spoofed_is_jumping_false_client_still_eliminated` | Server detects jump even if client spoofs `is_jumping=false` | **PASSED** |
| `test_12_multiplayer_jump_detection_all_clients_receive_event` | All room clients receive synchronized elimination broadcast | **PASSED** |
| `test_13_reconnection_during_surveillance_synchronized` | Reconnected client's armed detection state remains in sync | **PASSED** |

### Complete Test Summary
- **Backend Pytest**: `38 / 38 passed` (100%)
- **Gameplay Test Suite**: `33 / 33 passed` (Subtests 28–33 covering jump detection)
- **Multiplayer Store Suite**: `5 / 5 passed`
- **Guest Name Validator Suite**: `6 / 6 passed`
- **Texture Cache Suite**: `4 / 4 passed`
- **Client Production Build**: `tsc -b && vite build` completed with `0 errors`.
- **Live Multiplayer Script**: `13 / 13 passed`.
- **Complete Match Simulation**: `100% successful`.

---

## 6. Confirmation of Dual-Mode Consistency

- **Singleplayer**: Verified via `client/src/tests/gameplay.test.mjs` Subtests 28–33. Jumping vertically during Red Light surveillance triggers immediate singleplayer elimination via `gameEngine.eliminatePlayer()`.
- **Multiplayer**: Verified via `server/tests/test_jump_detection.py` and `scripts/test_complete_multiplayer_match.py`. Jumping vertically triggers authoritative server-side elimination with real-time broadcast to all room clients.
