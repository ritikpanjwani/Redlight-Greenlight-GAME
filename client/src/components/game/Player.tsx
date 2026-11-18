import React, { useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GAME_CONFIG } from '../../game-logic/gameConfig';
import { movementDetector } from '../../game-logic/movementDetector';
import { gameEngine } from '../../game-logic/gameEngine';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import {
  resolveObstacleCollision,
  evaluatePlayerVisibility,
  intersectSegmentAABB,
  STATIC_OBSTACLES,
} from '../../game-logic/coverSystem';
import { Text } from '@react-three/drei';

export const Player: React.FC = () => {
  // Store state & selectors
  const input = useGameStore((state) => state.input);
  const cameraYaw = useGameStore((state) => state.cameraYaw);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const screen = useGameStore((state) => state.screen);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const gameMode = useGameStore((state) => state.gameMode);
  const playerName = useGameStore((state) => state.playerName);
  const storePlayerPosition = useGameStore((state) => state.playerPosition);
  const setPlayerPosition = useGameStore((state) => state.setPlayerPosition);
  const setPlayerRotation = useGameStore((state) => state.setPlayerRotation);
  const setIsMoving = useGameStore((state) => state.setIsMoving);
  const setIsRunning = useGameStore((state) => state.setIsRunning);
  const setIsJumping = useGameStore((state) => state.setIsJumping);
  const setStamina = useGameStore((state) => state.setStamina);
  const setSpeed = useGameStore((state) => state.setSpeed);
  const setDistanceToFinish = useGameStore((state) => state.setDistanceToFinish);
  const setPlayerMovingAlert = useGameStore((state) => state.setPlayerMovingAlert);
  const setPlayerVisibility = useGameStore((state) => state.setPlayerVisibility);
  const activeInteraction = useGameStore((state) => state.activeInteraction);
  const canGrabTarget = useGameStore((state) => state.canGrabTarget);
  const setCanGrabTarget = useGameStore((state) => state.setCanGrabTarget);
  const grabCooldownUntil = useGameStore((state) => state.grabCooldownUntil);
  const stumbleUntil = useGameStore((state) => state.stumbleUntil);

  // Character hierarchy refs for procedural animations
  const playerRootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Physics simulation variables
  const position = useRef(new THREE.Vector3(0, 0, GAME_CONFIG.START_Z));
  const velocityY = useRef(0);
  const isGrounded = useRef(true);
  const currentRotation = useRef(Math.PI);
  const targetRotation = useRef(Math.PI);
  const animTime = useRef(0);
  const currentSpeed = useRef(0);
  const frameCount = useRef(0);
  const cachedVisibilityResult = useRef<ReturnType<typeof evaluatePlayerVisibility> | null>(null);

  // Sync internal ref when store player position resets (e.g. restart)
  useEffect(() => {
    if (gamePhase === 'COUNTDOWN' || gamePhase === 'WAITING') {
      position.current.set(storePlayerPosition[0], storePlayerPosition[1], storePlayerPosition[2]);
      velocityY.current = 0;
      isGrounded.current = true;
      currentSpeed.current = 0;
      currentRotation.current = Math.PI;
      targetRotation.current = Math.PI;

      // Complete reset of body and visual limb hierarchy to eradicate residual tilt
      if (bodyRef.current) {
        bodyRef.current.position.set(0, 0, 0);
        bodyRef.current.rotation.set(0, Math.PI, 0);
      }
      if (torsoRef.current) {
        torsoRef.current.position.set(0, 1.05, 0);
        torsoRef.current.rotation.set(0, 0, 0);
      }
      if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);
      if (leftArmRef.current) leftArmRef.current.rotation.set(0, 0, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0, 0, 0);
      if (headRef.current) headRef.current.rotation.set(0, 0, 0);
    }
  }, [gamePhase, storePlayerPosition]);

  useFrame(({ clock }, delta) => {
    if (screen !== 'playing') return;

    const dt = Math.min(delta, 0.05);

    // 1. Check if movement controls are allowed (Phase 3 & 4: Restraint and Stumble)
    const isTargetRestrained = activeInteraction?.role === 'target';
    const isStumbling = performance.now() < stumbleUntil;
    const canAcceptMovementInput =
      (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT') &&
      !isTargetRestrained &&
      !isStumbling;

    // Handle target player being physically restrained by attacker
    if (isTargetRestrained && activeInteraction) {
      const remotePlayersObj = useGameStore.getState().remotePlayers;
      const attacker = remotePlayersObj?.[activeInteraction.otherPlayerId];
      if (attacker) {
        const attRot = attacker.rotation;
        const targetAnchorX = attacker.position[0] + Math.sin(attRot) * 0.9;
        const targetAnchorZ = attacker.position[2] + Math.cos(attRot) * 0.9;
        position.current.x = THREE.MathUtils.lerp(position.current.x, targetAnchorX, 16 * dt);
        position.current.z = THREE.MathUtils.lerp(position.current.z, targetAnchorZ, 16 * dt);
        currentRotation.current = attRot;
        targetRotation.current = attRot;
        currentSpeed.current = 0;
      }
    }

    // Handle thrown stumble momentum
    if (isStumbling) {
      const rem = Math.max(0, (stumbleUntil - performance.now()) / 800);
      const fwdX = Math.sin(currentRotation.current);
      const fwdZ = Math.cos(currentRotation.current);
      position.current.x += fwdX * 5.5 * rem * dt;
      position.current.z += fwdZ * 5.5 * rem * dt;
      currentSpeed.current = 5.5 * rem;
    }

    // 2. Calculate direction vector from Keyboard and Mobile inputs
    let moveForward = 0;
    let moveRight = 0;

    if (canAcceptMovementInput) {
      if (input.forward) moveForward += 1;
      if (input.backward) moveForward -= 1;
      if (input.right) moveRight += 1;
      if (input.left) moveRight -= 1;

      // Add mobile virtual joystick input
      if (input.joystickY !== 0 || input.joystickX !== 0) {
        moveForward += input.joystickY;
        moveRight += input.joystickX;
      }
    }

    const inputLength = Math.hypot(moveForward, moveRight);
    const hasMoveInput = inputLength > 0.1;

    // 3. Sprint and Stamina System
    const currentStamina = useGameStore.getState().stamina;
    const canSprint = input.sprint && currentStamina > 5 && hasMoveInput && canAcceptMovementInput;
    let targetMoveSpeed = 0;

    if (hasMoveInput && canAcceptMovementInput) {
      if (canSprint) {
        targetMoveSpeed = GAME_CONFIG.SPRINT_SPEED;
        setStamina((prev) => Math.max(0, prev - GAME_CONFIG.STAMINA_DRAIN_PER_SEC * dt));
      } else {
        targetMoveSpeed = GAME_CONFIG.WALK_SPEED;
        setStamina((prev) => Math.min(100, prev + GAME_CONFIG.STAMINA_RECOVER_PER_SEC * dt));
      }

      // Low stamina audible breathing feedback cue (GAME-004)
      if (currentStamina < 25) {
        soundManager.playLowStaminaBreathing();
      }
    } else {
      // Regenerate stamina when standing still (only if not eliminated)
      if (gamePhase !== 'PLAYER_ELIMINATED' && gamePhase !== 'TIME_UP') {
        setStamina((prev) => Math.min(100, prev + (GAME_CONFIG.STAMINA_RECOVER_PER_SEC * 1.5) * dt));
      }
    }

    // Smooth speed acceleration / deceleration
    currentSpeed.current = THREE.MathUtils.lerp(currentSpeed.current, targetMoveSpeed, 14 * dt);
    setSpeed(currentSpeed.current);
    setIsMoving(currentSpeed.current > 0.2);
    setIsRunning(canSprint && currentSpeed.current > 6.0);

    // 4. World Movement Vector Calculation relative to Camera Yaw
    if (hasMoveInput && canAcceptMovementInput) {
      const normForward = moveForward / inputLength;
      const normRight = moveRight / inputLength;

      // Forward vector based on camera yaw
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      // Right vector
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      const dirX = forwardX * normForward + rightX * normRight;
      const dirZ = forwardZ * normForward + rightZ * normRight;

      position.current.x += dirX * currentSpeed.current * dt;
      position.current.z += dirZ * currentSpeed.current * dt;

      // Compute facing rotation towards movement direction
      targetRotation.current = Math.atan2(dirX, dirZ);
    }

    // Smooth character rotation slerp
    if (gamePhase !== 'PLAYER_ELIMINATED') {
      let diff = targetRotation.current - currentRotation.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      currentRotation.current += diff * Math.min(1, 14 * dt);
    }

    // 5. Jump & Gravity Simulation
    if (input.jump && isGrounded.current && canAcceptMovementInput) {
      velocityY.current = GAME_CONFIG.JUMP_IMPULSE;
      isGrounded.current = false;
      setIsJumping(true);
    }

    if (!isGrounded.current) {
      velocityY.current -= GAME_CONFIG.GRAVITY * dt;
      position.current.y += velocityY.current * dt;

      if (position.current.y <= 0) {
        position.current.y = 0;
        velocityY.current = 0;
        isGrounded.current = true;
        setIsJumping(false);
      }
    }

    // 6. Arena Boundary Collisions & Player Collision Separation (PHYS-002, GAME-003)
    if (gameMode === 'multiplayer') {
      const remotePlayers = useGameStore.getState().remotePlayers;
      if (remotePlayers) {
        for (const remote of Object.values(remotePlayers)) {
          if (remote.status === 'eliminated') continue;
          const rdx = position.current.x - remote.position[0];
          const rdz = position.current.z - remote.position[2];
          const distSq = rdx * rdx + rdz * rdz;
          const minSep = 0.8; // 0.8m capsule separation radius
          if (distSq < minSep * minSep && distSq > 0.0001) {
            const rDist = Math.sqrt(distSq);
            const push = (minSep - rDist) * 0.5;
            position.current.x += (rdx / rDist) * push;
            position.current.z += (rdz / rDist) * push;
          }
        }
      }
    }

    // Victory Area Confinement (GAME-003)
    if (gamePhase === 'PLAYER_WON' || (gameMode === 'multiplayer' && useGameStore.getState().hasFinished)) {
      position.current.z = THREE.MathUtils.clamp(position.current.z, -114.0, -105.0);
      currentSpeed.current = THREE.MathUtils.lerp(currentSpeed.current, 0, 10 * dt);
    }

    // Environmental Tactical Cover Obstacle Collisions
    const obstacleCollision = resolveObstacleCollision(
      position.current.x,
      position.current.z,
      0.45
    );
    position.current.x = obstacleCollision.x;
    position.current.z = obstacleCollision.z;

    position.current.x = THREE.MathUtils.clamp(
      position.current.x,
      GAME_CONFIG.ARENA_MIN_X,
      GAME_CONFIG.ARENA_MAX_X
    );
    position.current.z = THREE.MathUtils.clamp(
      position.current.z,
      GAME_CONFIG.ARENA_MIN_Z,
      GAME_CONFIG.ARENA_MAX_Z
    );

    // Grab & Throw Targeting and Input Handling (Phase 3 & 4)
    if (gameMode === 'multiplayer' && gamePhase === 'GREEN_LIGHT') {
      // Scan for grab target when free
      if (!activeInteraction && !isStumbling && performance.now() >= grabCooldownUntil) {
        const remotePlayersObj = useGameStore.getState().remotePlayers;
        let bestTarget: { targetId: string; targetName: string; dist: number } | null = null;
        const myPos: [number, number, number] = [position.current.x, position.current.y, position.current.z];

        if (remotePlayersObj) {
          const attFwdX = Math.sin(currentRotation.current);
          const attFwdZ = Math.cos(currentRotation.current);

          for (const remote of Object.values(remotePlayersObj)) {
            if (remote.status !== 'alive') continue;

            const toX = remote.position[0] - position.current.x;
            const toZ = remote.position[2] - position.current.z;
            const dist = Math.hypot(toX, toZ);

            if (dist >= 0.8 && dist <= 1.8) {
              const dotAttacker = (toX * attFwdX + toZ * attFwdZ) / dist;
              const tarFwdX = Math.sin(remote.rotation);
              const tarFwdZ = Math.cos(remote.rotation);
              const dotTarget = (toX * tarFwdX + toZ * tarFwdZ) / dist;

              // Must be facing target from behind
              if (dotAttacker > 0.40 && dotTarget > 0.20) {
                const hasObstacle = STATIC_OBSTACLES.some((obs) =>
                  intersectSegmentAABB(myPos, remote.position, obs)
                );
                if (!hasObstacle) {
                  if (!bestTarget || dist < bestTarget.dist) {
                    bestTarget = { targetId: remote.id, targetName: remote.name, dist };
                  }
                }
              }
            }
          }
        }

        if (bestTarget) {
          if (canGrabTarget?.targetId !== bestTarget.targetId) {
            setCanGrabTarget({ targetId: bestTarget.targetId, targetName: bestTarget.targetName });
          }
        } else if (canGrabTarget) {
          setCanGrabTarget(null);
        }
      } else if (canGrabTarget) {
        setCanGrabTarget(null);
      }

      // Execute Grab or Throw action inputs
      if (input.grab || input.throw) {
        if (activeInteraction?.role === 'attacker') {
          // Attacker holding contestant: Trigger Throw
          multiplayerService.sendThrowRequest(activeInteraction.id);
          useGameStore.getState().setInput({ grab: false, throw: false });
        } else if (input.grab && canGrabTarget && performance.now() >= grabCooldownUntil && !isStumbling) {
          // Free attacker in range: Initiate Grab
          multiplayerService.sendGrabRequest(canGrabTarget.targetId);
          useGameStore.getState().setInput({ grab: false });
        }
      }
    }

    // Evaluate Environmental Visibility & Shadow Occlusion (Throttled for Performance - Phase 5)
    frameCount.current += 1;
    const remotePlayersObj = useGameStore.getState().remotePlayers;
    const remoteList = remotePlayersObj
      ? Object.entries(remotePlayersObj)
          .filter(([_, rp]) => rp.status !== 'eliminated')
          .map(([id, rp]) => ({ id, pos: rp.position }))
      : [];

    const shouldEvaluateVisibility =
      frameCount.current % 4 === 0 || !cachedVisibilityResult.current || gamePhase === 'RED_LIGHT';

    let visibilityResult = cachedVisibilityResult.current;
    if (shouldEvaluateVisibility) {
      const isDollFacing = gamePhase === 'RED_LIGHT';
      visibilityResult = evaluatePlayerVisibility(
        [position.current.x, position.current.y, position.current.z],
        remoteList,
        isDollFacing
      );
      cachedVisibilityResult.current = visibilityResult;
      setPlayerVisibility(visibilityResult.visibility);
    }

    // 7. Movement Detection during RED LIGHT
    // Track both horizontal locomotion and vertical jumping/airborne physics
    const isJumpingActive = !isGrounded.current || (input.jump && canAcceptMovementInput);
    const hasAnyActionInput = hasMoveInput || (input.jump && canAcceptMovementInput) || input.grab || input.throw;

    const detectionSample = {
      x: position.current.x,
      y: position.current.y,
      z: position.current.z,
      speed: currentSpeed.current,
      velocityY: velocityY.current,
      hasInput: hasAnyActionInput,
      isJumping: isJumpingActive,
      isGrounded: isGrounded.current,
      timestamp: performance.now(),
      visibilityResult: visibilityResult!,
      otherPlayers: remoteList,
    };

    const detectionResult = movementDetector.evaluate(detectionSample);
    setPlayerMovingAlert(detectionResult.isMoving);

    if (gameMode === 'singleplayer') {
      if (detectionResult.violation) {
        gameEngine.eliminatePlayer(
          detectionResult.reason || 'Movement detected during active surveillance phase'
        );
      }

      // 8. Finish Line Check (Z <= FINISH_LINE_Z)
      if (position.current.z <= GAME_CONFIG.FINISH_LINE_Z) {
        if (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT') {
          gameEngine.winMatch();
        }
      }
    }

    // Distance to finish line
    const dist = Math.max(0, position.current.z - GAME_CONFIG.FINISH_LINE_Z);
    setDistanceToFinish(dist);

    // 9. Update Transform & Sync to Store
    if (playerRootRef.current) {
      playerRootRef.current.position.copy(position.current);
      // Strictly prevent root physics group from acquiring any X or Z tilt
      playerRootRef.current.rotation.set(0, 0, 0);
    }
    if (bodyRef.current && gamePhase !== 'PLAYER_ELIMINATED') {
      // Body stays upright on X and Z; turns strictly on Y (yaw)
      bodyRef.current.position.set(0, 0, 0);
      bodyRef.current.rotation.set(0, currentRotation.current, 0);
    }

    setPlayerPosition([position.current.x, position.current.y, position.current.z]);
    setPlayerRotation(currentRotation.current);

    // In multiplayer mode, broadcast player transform to server
    if (gameMode === 'multiplayer' && (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT' || gamePhase === 'COUNTDOWN')) {
      const isAirborneOrJumping = !isGrounded.current || (input.jump && canAcceptMovementInput);
      multiplayerService.sendTransform(
        [position.current.x, position.current.y, position.current.z],
        currentRotation.current,
        currentSpeed.current,
        currentSpeed.current > 0.2 || isAirborneOrJumping,
        canSprint && currentSpeed.current > 6.0,
        isAirborneOrJumping,
        isGrounded.current
      );
    }

    // 10. Procedural Animations based on Game State
    if (gamePhase === 'PLAYER_ELIMINATED') {
      // Rapid sniper elimination crumple collapse to the floor
      if (bodyRef.current) {
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.22, 18 * dt);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -Math.PI / 2 + 0.15, 18 * dt);
        bodyRef.current.rotation.z = THREE.MathUtils.lerp(bodyRef.current.rotation.z, 0.35, 16 * dt);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.x = 1.2;
      if (rightArmRef.current) rightArmRef.current.rotation.x = 0.9;
      if (leftLegRef.current) leftLegRef.current.rotation.x = -0.3;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0.4;
    } else if (gamePhase === 'PLAYER_WON') {
      // Victorious celebration posture
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(clock.getElapsedTime() * 4) * 0.05;
        torsoRef.current.rotation.set(0, 0, 0);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.set(2.4, 0, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(2.4, 0, 0);
      if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);
    } else if (activeInteraction?.role === 'attacker') {
      // Attacker holding contestant forward posture (Phase 4)
      if (leftArmRef.current) leftArmRef.current.rotation.set(-1.4, 0.2, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(-1.4, -0.2, 0);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.28, 14 * dt);
        torsoRef.current.rotation.y = 0;
        torsoRef.current.rotation.z = 0;
      }
    } else if (isTargetRestrained) {
      // Restrained target posture (Phase 4)
      const struggle = Math.sin(clock.getElapsedTime() * 16) * 0.05;
      if (leftArmRef.current) leftArmRef.current.rotation.set(0.65, 0.25, -0.2);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.65, -0.25, 0.2);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, -0.15 + struggle, 14 * dt);
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 12) * 0.2;
      }
    } else if (isStumbling) {
      // Stumble off-balance posture after being thrown (Phase 4)
      const rem = Math.max(0, (stumbleUntil - performance.now()) / 800);
      const t = clock.getElapsedTime();
      if (leftArmRef.current) leftArmRef.current.rotation.set(-1.1 + Math.sin(t * 22) * 0.6, 0.4, 0.3);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.5 + Math.cos(t * 22) * 0.6, -0.4, -0.3);
      if (leftLegRef.current) leftLegRef.current.rotation.set(Math.sin(t * 25) * 0.7, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-Math.sin(t * 25) * 0.7, 0, 0);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.42 * rem, 16 * dt);
      }
    } else if (isGrounded.current) {
      if (currentSpeed.current > 0.2) {
        // Moving animation cycle (Walk / Sprint)
        const strideFrequency = canSprint ? 18.0 : 10.0;
        animTime.current += dt * strideFrequency;

        const legSwing = Math.sin(animTime.current);
        const maxLegAngle = canSprint ? 0.85 : 0.55;
        const maxArmAngle = canSprint ? 0.9 : 0.55;

        // Alternating leg swing: ONLY on X axis, Y/Z remain 0 so feet stay flat and ground-aligned
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(legSwing * maxLegAngle, 0, 0);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(-legSwing * maxLegAngle, 0, 0);
        }

        // Opposing arm swing: ONLY on X axis
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(-legSwing * maxArmAngle, 0, 0);
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(legSwing * maxArmAngle, 0, 0);
        }

        // Forward torso lean into motion, with subtle turn banking on torso ONLY (not root/body/legs)
        if (torsoRef.current) {
          const targetForwardLean = canSprint ? 0.22 : 0.10;
          torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetForwardLean, 10 * dt);
          torsoRef.current.rotation.y = 0;

          // Subtle upper-body banking into sharp turns
          let turnDiff = targetRotation.current - currentRotation.current;
          while (turnDiff > Math.PI) turnDiff -= Math.PI * 2;
          while (turnDiff < -Math.PI) turnDiff += Math.PI * 2;
          const targetBank = THREE.MathUtils.clamp(-turnDiff * 0.12, -0.08, 0.08);
          torsoRef.current.rotation.z = THREE.MathUtils.lerp(torsoRef.current.rotation.z, targetBank, 10 * dt);

          torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(animTime.current)) * 0.08;
        }
      } else {
        // Idle animation: breathing bob & subtle arm sway
        animTime.current += dt * 3.0;
        const breathBob = Math.sin(animTime.current) * 0.03;

        // Feet strictly aligned flat to ground
        if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
        if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);

        // Subtle gentle idle arm swaying
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(Math.sin(animTime.current * 0.5) * 0.08, 0, 0);
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(-Math.sin(animTime.current * 0.5) * 0.08, 0, 0);
        }

        // Fully upright torso with breathing bob; X and Z lean decay cleanly to 0
        if (torsoRef.current) {
          torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0, 14 * dt);
          torsoRef.current.rotation.y = 0;
          torsoRef.current.rotation.z = THREE.MathUtils.lerp(torsoRef.current.rotation.z, 0, 14 * dt);
          torsoRef.current.position.y = 1.05 + breathBob;
        }
      }
    } else {
      // In-air jump pose (tucked legs, flared arms)
      if (leftLegRef.current) leftLegRef.current.rotation.set(-0.45, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-0.55, 0, 0);
      if (leftArmRef.current) leftArmRef.current.rotation.set(-0.7, 0, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(-0.7, 0, 0);
      if (torsoRef.current) {
        torsoRef.current.rotation.set(-0.15, 0, 0);
        torsoRef.current.position.y = 1.05;
      }
    }
  });

  if (gamePhase === 'MATCH_OVER') {
    return null;
  }

  return (
    <group ref={playerRootRef} position={[0, 0, GAME_CONFIG.START_Z]}>
      {/* Overhead Floating Nametag in Multiplayer */}
      {gameMode === 'multiplayer' && (
        <group position={[0, 2.15, 0]}>
          <Text
            fontSize={0.2}
            color={gamePhase === 'PLAYER_ELIMINATED' ? '#ef4444' : gamePhase === 'PLAYER_WON' ? '#10b981' : '#38bdf8'}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.02}
            outlineColor="#000000"
          >
            {`${playerName} [#${String(playerNumber).padStart(3, '0')}] (YOU)`}
          </Text>
        </group>
      )}

      {/* Dynamic Player Shadow Disk on Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.42} transparent />
      </mesh>

      {/* Elimination Blood Pool on Sand (Panel 8 Reference) */}
      {gamePhase === 'PLAYER_ELIMINATED' && (
        <group position={[0, 0.025, 0]}>
          {/* Main irregular dark crimson blood pool */}
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.85, 28]} />
            <meshBasicMaterial color="#7f1d1d" transparent opacity={0.88} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.2, 0, 0.15]}>
            <circleGeometry args={[0.55, 20]} />
            <meshBasicMaterial color="#991b1b" transparent opacity={0.75} />
          </mesh>
          {/* Blood droplet splatters */}
          {[-0.6, 0.7, -0.4, 0.5].map((bx, i) => (
            <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[bx, 0, (i % 2 === 0 ? 0.6 : -0.6)]}>
              <circleGeometry args={[0.12, 12]} />
              <meshBasicMaterial color="#7f1d1d" transparent opacity={0.75} />
            </mesh>
          ))}
        </group>
      )}

      {/* Rotating Body Wrapper */}
      <group ref={bodyRef}>
        {/* 1. Torso & Upper Body */}
        <group ref={torsoRef} position={[0, 1.05, 0]}>
          {/* Authentic Contestant Tracksuit Jacket (Deep Teal-Green) */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.65, 0.36]} />
            <meshStandardMaterial color="#115243" roughness={0.68} metalness={0.08} />
          </mesh>

          {/* White Center Zipper Stripe */}
          <mesh position={[0, 0, 0.185]}>
            <planeGeometry args={[0.05, 0.64]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>

          {/* White Shoulder Trim Stripes */}
          <mesh position={[-0.315, 0.05, 0]}>
            <boxGeometry args={[0.02, 0.55, 0.12]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0.315, 0.05, 0]}>
            <boxGeometry args={[0.02, 0.55, 0.12]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>

          {/* Front Contestant Number Badge (Left Chest) */}
          <mesh position={[0.15, 0.12, 0.186]}>
            <planeGeometry args={[0.20, 0.13]} />
            <meshStandardMaterial color="#ffffff" roughness={0.3} />
          </mesh>
          <Text
            position={[0.15, 0.12, 0.188]}
            fontSize={0.075}
            color="#0f172a"
            anchorX="center"
            anchorY="middle"
            letterSpacing={0.05}
          >
            {String(playerNumber).padStart(3, '0')}
          </Text>

          {/* Back Contestant Number Badge (Panel 5 Reference: Bold Black Numbers on White) */}
          <mesh position={[0, 0.1, -0.186]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.36, 0.24]} />
            <meshStandardMaterial color="#ffffff" roughness={0.3} />
          </mesh>
          <Text
            position={[0, 0.1, -0.188]}
            rotation={[0, Math.PI, 0]}
            fontSize={0.14}
            color="#09090b"
            anchorX="center"
            anchorY="middle"
            letterSpacing={0.08}
          >
            {String(playerNumber).padStart(3, '0')}
          </Text>

          {/* Neck Collar */}
          <mesh position={[0, 0.36, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.16, 0.12, 14]} />
            <meshStandardMaterial color="#eec8a3" roughness={0.55} />
          </mesh>

          {/* Head & Natural Hair Style */}
          <group ref={headRef} position={[0, 0.54, 0]}>
            {/* Natural Skin Head */}
            <mesh castShadow>
              <sphereGeometry args={[0.22, 20, 20]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} metalness={0.02} />
            </mesh>
            {/* Sculpted Dark Hair with Natural Hairline */}
            <mesh position={[0, 0.08, -0.04]} castShadow>
              <sphereGeometry args={[0.23, 20, 20]} />
              <meshStandardMaterial color="#18181b" roughness={0.65} />
            </mesh>
            {/* Ear Contours (Left & Right) */}
            <mesh position={[-0.22, -0.02, 0]} rotation={[0, 0, 0.2]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.6} />
            </mesh>
            <mesh position={[0.22, -0.02, 0]} rotation={[0, 0, -0.2]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.6} />
            </mesh>
          </group>

          {/* Left Arm with White Sleeve Stripe */}
          <group ref={leftArmRef} position={[-0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial color="#115243" roughness={0.68} />
            </mesh>
            {/* White Arm Stripe */}
            <mesh position={[-0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            {/* Hand */}
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>

          {/* Right Arm with White Sleeve Stripe */}
          <group ref={rightArmRef} position={[0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial color="#115243" roughness={0.68} />
            </mesh>
            {/* White Arm Stripe */}
            <mesh position={[0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            {/* Hand */}
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>
        </group>

        {/* 2. Pelvis / Tracksuit Pants Hips */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[0.54, 0.22, 0.32]} />
          <meshStandardMaterial color="#0d4639" roughness={0.7} />
        </mesh>

        {/* 3. Left Leg with White Outer Stripe & White Canvas Shoes */}
        <group ref={leftLegRef} position={[-0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial color="#115243" roughness={0.7} />
          </mesh>
          {/* White Outer Leg Stripe */}
          <mesh position={[-0.10, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.55]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          {/* White Canvas Slip-On Shoe (Vans style) */}
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
          </mesh>
          {/* Dark Rubber Sole Trim */}
          <mesh position={[0, -0.65, 0.06]}>
            <boxGeometry args={[0.145, 0.02, 0.305]} />
            <meshStandardMaterial color="#27272a" roughness={0.6} />
          </mesh>
        </group>

        {/* 4. Right Leg with White Outer Stripe & White Canvas Shoes */}
        <group ref={rightLegRef} position={[0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial color="#115243" roughness={0.7} />
          </mesh>
          {/* White Outer Leg Stripe */}
          <mesh position={[0.10, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.55]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          {/* White Canvas Slip-On Shoe */}
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
          </mesh>
          {/* Dark Rubber Sole Trim */}
          <mesh position={[0, -0.65, 0.06]}>
            <boxGeometry args={[0.145, 0.02, 0.305]} />
            <meshStandardMaterial color="#27272a" roughness={0.6} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
