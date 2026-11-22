import React, { useRef, useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GAME_CONFIG } from '../../game-logic/gameConfig';
import { movementDetector } from '../../game-logic/movementDetector';
import { gameEngine } from '../../game-logic/gameEngine';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import {
  evaluatePlayerVisibility,
} from '../../game-logic/coverSystem';
import {
  createTracksuitTexture,
  releaseTracksuitTexture,
  createBloodSplatterTexture,
  releaseBloodSplatterTexture,
} from '../../utils/textures';
import { Text } from '@react-three/drei';

export const Player: React.FC = () => {
  // Store state & selectors
  const input = useGameStore((state) => state.input);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const screen = useGameStore((state) => state.screen);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const gameMode = useGameStore((state) => state.gameMode);
  const playerName = useGameStore((state) => state.playerName);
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
  const isGhost = useGameStore((state) => state.isGhost);
  const isFrozen = useGameStore((state) => state.isFrozen);
  const freezeCooldownUntil = useGameStore((state) => state.freezeCooldownUntil);
  const stumbleUntil = useGameStore((state) => state.stumbleUntil || 0);
  const canFreezeTarget = useGameStore((state) => state.canFreezeTarget);
  const setCanFreezeTarget = useGameStore((state) => state.setCanFreezeTarget);
  const cameraMode = useGameStore((state) => state.cameraMode);

  // Procedural PBR Textures with robust lifecycle and re-acquisition
  const [tracksuitTexture, setTracksuitTexture] = useState<THREE.CanvasTexture>(() => createTracksuitTexture());
  const [bloodSplatterTexture, setBloodSplatterTexture] = useState<THREE.CanvasTexture>(() => createBloodSplatterTexture());

  useEffect(() => {
    const tex = createTracksuitTexture();
    const bTex = createBloodSplatterTexture();
    setTracksuitTexture(tex);
    setBloodSplatterTexture(bTex);

    return () => {
      releaseTracksuitTexture();
      releaseBloodSplatterTexture();
    };
  }, []);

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

  // Ground dust particles for running on sand (Panel 4)
  const dustMeshesRef = useRef<(THREE.Mesh | null)[]>([]);
  const dustPoolRef = useRef(
    Array.from({ length: 6 }, () => ({ active: false, worldX: 0, worldZ: 0, life: 0 }))
  );
  const dustTimerRef = useRef(0);
  const dustNextIdxRef = useRef(0);
  const eliminationPos = useRef<[number, number, number] | null>(null);
  const eliminationTimeRef = useRef<number | null>(null);
  const bloodPoolGroupRef = useRef<THREE.Group>(null);

  // Sync internal ref when store player position resets (e.g. restart)
  useEffect(() => {
    if (gamePhase === 'COUNTDOWN' || gamePhase === 'WAITING') {
      const store = useGameStore.getState();
      if (store.isGhost) store.setIsGhost(false);
      if (store.isSpectating) store.setIsSpectating(false);
      if (store.ghostNotification) store.setGhostNotification(null);

      eliminationPos.current = null;
      eliminationTimeRef.current = null;
      if (bloodPoolGroupRef.current) {
        bloodPoolGroupRef.current.visible = false;
      }
      const initPos = useGameStore.getState().playerPosition;
      position.current.set(initPos[0], initPos[1], initPos[2]);
      velocityY.current = 0;
      isGrounded.current = true;
      currentSpeed.current = 0;
      currentRotation.current = Math.PI;
      targetRotation.current = Math.PI;

      // Complete reset of body and visual limb hierarchy to eradicate residual tilt
      if (bodyRef.current) {
        bodyRef.current.position.set(0, 0, 0);
        bodyRef.current.rotation.set(0, Math.PI, 0);
        bodyRef.current.scale.set(1, 1, 1);
        bodyRef.current.visible = true;
      }
      if (torsoRef.current) {
        torsoRef.current.position.set(0, 1.05, 0);
        torsoRef.current.rotation.set(0, 0, 0);
        torsoRef.current.scale.set(1, 1, 1);
        torsoRef.current.visible = true;
      }
      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(0, 0, 0);
        leftLegRef.current.scale.set(1, 1, 1);
        leftLegRef.current.visible = true;
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(0, 0, 0);
        rightLegRef.current.scale.set(1, 1, 1);
        rightLegRef.current.visible = true;
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(0, 0, 0);
        leftArmRef.current.scale.set(1, 1, 1);
        leftArmRef.current.visible = true;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(0, 0, 0);
        rightArmRef.current.scale.set(1, 1, 1);
        rightArmRef.current.visible = true;
      }
      if (headRef.current) {
        headRef.current.rotation.set(0, 0, 0);
        headRef.current.scale.set(1, 1, 1);
        headRef.current.visible = cameraMode !== 'first-person';
      }
    }
  }, [gamePhase, cameraMode]);

  useFrame(({ clock }, delta) => {
    if (screen !== 'playing') return;

    const dt = Math.min(delta, 0.05);
    const cameraYaw = useGameStore.getState().cameraYaw;

    // Ghost Mode: Free 3D Spectator Flight (Spectator-only, zero gameplay impact)
    if (isGhost) {
      if (!eliminationPos.current) {
        eliminationPos.current = [position.current.x, 0.025, position.current.z];
        if (bloodPoolGroupRef.current) {
          bloodPoolGroupRef.current.position.set(position.current.x, 0.025, position.current.z);
          bloodPoolGroupRef.current.visible = true;
        }
      }

      animTime.current += dt * 3.0;

      let moveForward = 0;
      let moveRight = 0;
      if (input.joystickY !== 0 || input.joystickX !== 0) {
        moveForward = input.joystickY;
        moveRight = input.joystickX;
      } else {
        if (input.forward) moveForward += 1;
        if (input.backward) moveForward -= 1;
        if (input.right) moveRight += 1;
        if (input.left) moveRight -= 1;
      }

      const inputLen = Math.hypot(moveForward, moveRight);
      const isSprinting = input.sprint;
      const flySpeed = isSprinting ? 14.0 : 7.0;

      if (inputLen > 0.1) {
        const normForward = moveForward / inputLen;
        const normRight = moveRight / inputLen;
        const forwardX = -Math.sin(cameraYaw);
        const forwardZ = -Math.cos(cameraYaw);
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);

        const dirX = forwardX * normForward + rightX * normRight;
        const dirZ = forwardZ * normForward + rightZ * normRight;

        position.current.x += dirX * flySpeed * dt;
        position.current.z += dirZ * flySpeed * dt;
        targetRotation.current = Math.atan2(dirX, dirZ);
      }

      // Vertical 3D flight controls (Space / flyUp to ascend, Ctrl/C / flyDown to descend)
      let moveY = 0;
      if (input.flyUp || input.jump) moveY += 1;
      if (input.flyDown) moveY -= 1;
      const vSpeed = isSprinting ? 10.0 : 5.5;
      position.current.y += moveY * vSpeed * dt;

      // Smooth initial float elevation if near ground
      if (position.current.y < 2.5 && !input.flyDown) {
        position.current.y = THREE.MathUtils.lerp(position.current.y, 2.5, 4.0 * dt);
      }

      // Confinement to playable arena boundaries & altitude bounds [0.5, 20.0]
      position.current.x = THREE.MathUtils.clamp(position.current.x, GAME_CONFIG.ARENA_MIN_X, GAME_CONFIG.ARENA_MAX_X);
      position.current.z = THREE.MathUtils.clamp(position.current.z, GAME_CONFIG.ARENA_MIN_Z, GAME_CONFIG.ARENA_MAX_Z);
      position.current.y = THREE.MathUtils.clamp(position.current.y, 0.5, 20.0);

      // Character rotation slerp
      let diff = targetRotation.current - currentRotation.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      currentRotation.current += diff * Math.min(1, 14 * dt);

      // Update root and body transform
      if (playerRootRef.current) {
        playerRootRef.current.position.copy(position.current);
        playerRootRef.current.rotation.set(0, 0, 0);
      }
      if (bodyRef.current) {
        bodyRef.current.position.set(0, 0, 0);
        bodyRef.current.rotation.set(0, currentRotation.current, 0);
      }

      setPlayerPosition([position.current.x, position.current.y, position.current.z]);
      setPlayerRotation(currentRotation.current);
      setSpeed(inputLen > 0.1 || moveY !== 0 ? flySpeed : 0);
      setIsMoving(inputLen > 0.1 || moveY !== 0);
      setIsRunning(isSprinting);

      // Procedural ghost hovering animation
      const ghostBob = Math.sin(clock.getElapsedTime() * 2.8) * 0.12;
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + ghostBob;
        torsoRef.current.rotation.set(0.08, 0, 0);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.set(0.35, 0.1, -0.25);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.35, -0.1, 0.25);
      if (leftLegRef.current) leftLegRef.current.rotation.set(-0.15 + Math.sin(clock.getElapsedTime() * 2.0) * 0.05, 0, 0.05);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-0.25 - Math.sin(clock.getElapsedTime() * 2.0) * 0.05, 0, -0.05);

      // Send spectator transform to server
      if (gameMode === 'multiplayer') {
        multiplayerService.sendTransform(
          [position.current.x, position.current.y, position.current.z],
          currentRotation.current,
          flySpeed,
          inputLen > 0.1 || moveY !== 0,
          isSprinting,
          false,
          false
        );
      }
      return;
    }

    // 1. Check if movement controls are allowed (Phase 3 & 4: Restraint, Stumble, and Freeze)
    const isTargetRestrained = activeInteraction?.role === 'target';
    const isStumbling = performance.now() < stumbleUntil;
    const canAcceptMovementInput =
      (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT') &&
      !isTargetRestrained &&
      !isStumbling &&
      !isFrozen;

    // Handle frozen immobilization (Rule 6: target cannot move or sprint)
    if (isFrozen) {
      const frozenUntil = useGameStore.getState().frozenUntil;
      const nowSec = Date.now() / 1000;
      if (frozenUntil > 0 && nowSec >= frozenUntil) {
        useGameStore.getState().setIsFrozen(false, 0);
      } else {
        currentSpeed.current = 0;
        velocityY.current = 0;
      }
    }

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
      if (input.joystickY !== 0 || input.joystickX !== 0) {
        moveForward = input.joystickY;
        moveRight = input.joystickX;
      } else {
        if (input.forward) moveForward += 1;
        if (input.backward) moveForward -= 1;
        if (input.right) moveRight += 1;
        if (input.left) moveRight -= 1;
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
    // Sharp snap to zero when stopping to prevent lingering speed telemetry from causing false Red Light eliminations
    if (!hasMoveInput && currentSpeed.current < 0.15) {
      currentSpeed.current = 0;
    }
    setSpeed(currentSpeed.current);
    setIsMoving(currentSpeed.current > 0.2);
    setIsRunning(canSprint && currentSpeed.current > 4.6);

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
    if (gamePhase !== 'PLAYER_ELIMINATED' && gamePhase !== 'TIME_UP') {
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
    // Only apply capsule separation during active movement or when not in Red Light.
    // Stationary players during Red Light are strictly locked in place against accidental nudges.
    if (gameMode === 'multiplayer') {
      const isRedLightStationary = gamePhase === 'RED_LIGHT' && !hasMoveInput;
      if (!isRedLightStationary) {
        const remotes = useGameStore.getState().remotePlayers;
        if (remotes) {
          for (const remote of Object.values(remotes)) {
            if (remote.status === 'eliminated' || remote.status === 'ghost') continue;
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
    }

    // Victory Area Confinement (GAME-003)
    if (gamePhase === 'PLAYER_WON' || (gameMode === 'multiplayer' && useGameStore.getState().hasFinished)) {
      position.current.z = THREE.MathUtils.clamp(position.current.z, GAME_CONFIG.DOLL_Z, GAME_CONFIG.FINISH_LINE_Z - 1.0);
      currentSpeed.current = THREE.MathUtils.lerp(currentSpeed.current, 0, 10 * dt);
    }

    // Arena Boundary Constraints (Unobstructed clear track)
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

    // Evaluate Environmental Visibility & Shadow Occlusion (Throttled for Performance - Phase 5)
    frameCount.current += 1;
    const remotePlayersObj = useGameStore.getState().remotePlayers;
    const remoteList = remotePlayersObj
      ? Object.entries(remotePlayersObj)
          .filter(([_, rp]) => rp.status !== 'eliminated' && rp.status !== 'ghost')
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
    if (bodyRef.current && gamePhase !== 'PLAYER_ELIMINATED' && gamePhase !== 'TIME_UP') {
      // Body stays upright on X and Z; turns strictly on Y (yaw)
      bodyRef.current.position.set(0, 0, 0);
      bodyRef.current.rotation.set(0, currentRotation.current, 0);
      bodyRef.current.scale.set(1, 1, 1);
      bodyRef.current.visible = true;
    }

    setPlayerPosition([position.current.x, position.current.y, position.current.z]);
    setPlayerRotation(currentRotation.current);

    // In multiplayer mode, broadcast player transform to server
    if (gameMode === 'multiplayer' && (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT' || gamePhase === 'COUNTDOWN')) {
      const isAirborneOrJumping = !isGrounded.current || (input.jump && canAcceptMovementInput);
      multiplayerService.sendTransform(
        position.current.x,
        position.current.y,
        position.current.z,
        currentRotation.current,
        currentSpeed.current,
        currentSpeed.current > 0.2 || isAirborneOrJumping,
        canSprint && currentSpeed.current > 4.6,
        isAirborneOrJumping,
        isGrounded.current
      );
    }

    // 10. Procedural Animations based on Game State
    if ((gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP') && !isGhost) {
      if (eliminationTimeRef.current === null) {
        eliminationTimeRef.current = performance.now();
        if (!eliminationPos.current) {
          eliminationPos.current = [position.current.x, 0.025, position.current.z];
          if (bloodPoolGroupRef.current) {
            bloodPoolGroupRef.current.position.set(position.current.x, 0.025, position.current.z);
            bloodPoolGroupRef.current.visible = true;
          }
        }
      }

      const elapsed = (performance.now() - eliminationTimeRef.current) / 1000;

      if (elapsed < 0.22) {
        // Phase A: Bullet in flight (0.0s to 0.22s) - frozen in motion
        if (bodyRef.current) {
          bodyRef.current.position.set(0, 0, 0);
        }
      } else if (elapsed < 0.45) {
        // Phase B: Bullet Impact Hit Reaction (0.22s to 0.45s) - violent backward recoil
        const recoilIntensity = Math.sin(((elapsed - 0.22) / 0.23) * Math.PI);
        if (bodyRef.current) {
          bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.08 * recoilIntensity, 24 * dt);
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -0.42 * recoilIntensity, 24 * dt);
        }
        if (torsoRef.current) {
          torsoRef.current.rotation.x = -0.35 * recoilIntensity;
        }
        if (headRef.current) {
          headRef.current.rotation.x = -0.30 * recoilIntensity;
        }
        if (leftArmRef.current) leftArmRef.current.rotation.set(0.6 * recoilIntensity, 0.2, 0.4);
        if (rightArmRef.current) rightArmRef.current.rotation.set(0.6 * recoilIntensity, -0.2, -0.4);
      } else {
        // Phase C: Natural Collapse Crumple to Ground (0.45s to 1.40s)
        const collapseProg = Math.min(1.0, (elapsed - 0.45) / 0.85);
        const fallEase = collapseProg * collapseProg;

        if (bodyRef.current) {
          bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.16, 16 * dt);
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -Math.PI / 2 + 0.12, 16 * dt);
          bodyRef.current.rotation.z = THREE.MathUtils.lerp(bodyRef.current.rotation.z, 0.32, 14 * dt);
        }
        if (torsoRef.current) torsoRef.current.rotation.set(0, 0, 0);
        if (headRef.current) headRef.current.rotation.set(0.2, 0.1, 0);
        if (leftArmRef.current) leftArmRef.current.rotation.set(1.1 * fallEase, 0, 0.2);
        if (rightArmRef.current) rightArmRef.current.rotation.set(0.9 * fallEase, 0, -0.2);
        if (leftLegRef.current) leftLegRef.current.rotation.set(-0.25 * fallEase, 0, 0.1);
        if (rightLegRef.current) rightLegRef.current.rotation.set(0.35 * fallEase, 0, -0.1);
      }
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
        // Continuous speed-normalized biomechanical gait cycle
        const speedNorm = Math.min(1.0, currentSpeed.current / GAME_CONFIG.SPRINT_SPEED);
        const strideFrequency = 8.5 + speedNorm * 9.5;
        animTime.current += dt * strideFrequency;

        const legSwing = Math.sin(animTime.current);
        const maxLegAngle = 0.52 + speedNorm * 0.42;
        const maxArmAngle = 0.50 + speedNorm * 0.48;

        // Alternating leg swing: ONLY on X axis, Y/Z remain 0 so feet stay flat and ground-aligned
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(legSwing * maxLegAngle, 0, 0);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(-legSwing * maxLegAngle, 0, 0);
        }

        // Natural athletic arm counter-swing with bent elbows & inward hand angle
        const armFlex = 0.32 + speedNorm * 0.40;
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(-legSwing * maxArmAngle + 0.15, 0.08, -armFlex);
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(legSwing * maxArmAngle + 0.15, -0.08, armFlex);
        }

        // Forward torso lean into motion, with dynamic turn banking & shoulder counter-yaw
        if (torsoRef.current) {
          const targetForwardLean = 0.12 + speedNorm * 0.22;
          torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetForwardLean, 12 * dt);
          torsoRef.current.rotation.y = Math.sin(animTime.current) * (0.02 + speedNorm * 0.04);

          // Upper-body banking into sharp turns
          let turnDiff = targetRotation.current - currentRotation.current;
          while (turnDiff > Math.PI) turnDiff -= Math.PI * 2;
          while (turnDiff < -Math.PI) turnDiff += Math.PI * 2;
          const targetBank = THREE.MathUtils.clamp(-turnDiff * 0.22, -0.16, 0.16);
          torsoRef.current.rotation.z = THREE.MathUtils.lerp(torsoRef.current.rotation.z, targetBank, 10 * dt);

          // Dynamic running vertical bounce
          torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(animTime.current)) * (0.04 + speedNorm * 0.06);
        }
      } else {
        // Natural resting idle: breathing cycle, athletic ready posture, and relaxed bent elbows
        animTime.current += dt * 2.4;
        const breathCycle = Math.sin(animTime.current * 2.2);
        const breathBob = breathCycle * 0.018;

        // Feet strictly aligned flat to ground
        if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
        if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);

        // Relaxed resting arms: elbows bent ~10° forward, hands rotated inward toward thighs
        const armSway = Math.sin(animTime.current * 1.6) * 0.03;
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(0.14 + armSway, 0.08, -0.16);
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(0.14 - armSway, -0.08, 0.16);
        }

        // Alert upright torso with subtle chest expansion breathing
        if (torsoRef.current) {
          const targetChestLean = 0.04 + breathCycle * 0.012;
          torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetChestLean, 10 * dt);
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

    // Update ground dust puffs when running or sprinting on sand
    if (currentSpeed.current > 3.8 && isGrounded.current && gamePhase === 'GREEN_LIGHT') {
      dustTimerRef.current += dt;
      if (dustTimerRef.current >= 0.12) {
        dustTimerRef.current = 0;
        const idx = dustNextIdxRef.current;
        dustNextIdxRef.current = (idx + 1) % dustPoolRef.current.length;
        const p = dustPoolRef.current[idx];
        p.active = true;
        p.life = 0;
        p.worldX = position.current.x + (Math.random() - 0.5) * 0.22;
        p.worldZ = position.current.z + (Math.random() - 0.5) * 0.18;
      }
    }

    dustPoolRef.current.forEach((p, idx) => {
      const mesh = dustMeshesRef.current[idx];
      if (!mesh) return;
      if (p.active) {
        p.life += dt * 3.2;
        if (p.life >= 1.0) {
          p.active = false;
          mesh.visible = false;
        } else {
          mesh.visible = true;
          mesh.position.set(p.worldX - position.current.x, 0.03, p.worldZ - position.current.z);
          const sc = 0.2 + p.life * 0.5;
          mesh.scale.set(sc, sc, sc);
          const mat = mesh.material as THREE.MeshBasicMaterial;
          mat.opacity = (1.0 - p.life) * 0.38;
        }
      } else {
        mesh.visible = false;
      }
    });

    // In first-person mode, hide local player head to prevent internal clipping
    if (headRef.current) {
      headRef.current.visible = cameraMode !== 'first-person';
    }

    // Authoritative Proximity Freeze candidate evaluation (rear-facing, <= 2.8m radius)
    if (
      gameMode === 'multiplayer' &&
      (gamePhase === 'GREEN_LIGHT' || gamePhase === 'RED_LIGHT') &&
      !isGhost &&
      !isFrozen
    ) {
      const myX = position.current.x;
      const myZ = position.current.z;
      let bestTarget: { targetId: string; targetName: string } | null = null;
      let bestDist = 2.8;

      const remotes = useGameStore.getState().remotePlayers;
      for (const remote of Object.values(remotes || {})) {
        if (remote.status !== 'alive' || remote.is_frozen) continue;
        const dx = remote.position[0] - myX;
        const dz = remote.position[2] - myZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= bestDist) {
          // Target forward vector in Three.js coordinate system
          const tgtRot = remote.rotation;
          const tgtFwdX = Math.sin(tgtRot);
          const tgtFwdZ = Math.cos(tgtRot);
          const toAttX = myX - remote.position[0];
          const toAttZ = myZ - remote.position[2];
          const toAttLen = Math.hypot(toAttX, toAttZ);
          if (toAttLen > 0.05) {
            const dot = tgtFwdX * (toAttX / toAttLen) + tgtFwdZ * (toAttZ / toAttLen);
            // Behind target: dot <= 0.35
            if (dot <= 0.35) {
              bestTarget = { targetId: remote.id, targetName: remote.name };
              bestDist = dist;
            }
          }
        }
      }
      setCanFreezeTarget(bestTarget);

      // Trigger freeze when input.freeze is dispatched (e.g. from mobile button or keyboard)
      if (input.freeze && bestTarget && performance.now() >= freezeCooldownUntil && !isFrozen) {
        multiplayerService.sendFreezeRequest(bestTarget.targetId);
        useGameStore.getState().setInput({ freeze: false });
      }
    } else if (canFreezeTarget) {
      setCanFreezeTarget(null);
    }
  });

  if (gamePhase === 'MATCH_OVER') {
    return null;
  }

  const ghostMatProps = isGhost
    ? { transparent: true, opacity: 0.52, emissive: '#38bdf8', emissiveIntensity: 0.45, depthWrite: false }
    : { transparent: true, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };
  const ghostSkinProps = isGhost
    ? { transparent: true, opacity: 0.52, emissive: '#38bdf8', emissiveIntensity: 0.35, depthWrite: false }
    : { transparent: true, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };
  const ghostWhiteProps = isGhost
    ? { transparent: true, opacity: 0.55, emissive: '#38bdf8', emissiveIntensity: 0.5, depthWrite: false }
    : { transparent: true, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };

  return (
    <>
      {/* Elimination Blood Pool on Sand pinned to ground at elimination coordinate (Pre-mounted for 0ms hitch) */}
      <group
        ref={bloodPoolGroupRef}
        position={eliminationPos.current || [0, -100, 0]}
        visible={Boolean((gamePhase === 'PLAYER_ELIMINATED' || isGhost) && eliminationPos.current)}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.5, 2.5]} />
          <meshStandardMaterial
            map={bloodSplatterTexture}
            transparent
            opacity={0.94}
            roughness={0.12}
            metalness={0.08}
            depthWrite={false}
          />
        </mesh>
      </group>

      <group ref={playerRootRef} position={[0, 0, GAME_CONFIG.START_Z]}>
        {/* Overhead Floating Nametag in Multiplayer */}
        {gameMode === 'multiplayer' && (
          <group position={[0, 2.15, 0]}>
            <Text
              fontSize={0.2}
              color={isGhost ? '#38bdf8' : gamePhase === 'PLAYER_ELIMINATED' ? '#ef4444' : gamePhase === 'PLAYER_WON' ? '#10b981' : '#38bdf8'}
              anchorX="center"
              anchorY="middle"
              outlineWidth={0.02}
              outlineColor="#000000"
            >
              {isGhost
                ? `👻 ${playerName} [#${String(playerNumber).padStart(3, '0')}] [GHOST]`
                : `${playerName} [#${String(playerNumber).padStart(3, '0')}] (YOU)`}
            </Text>
          </group>
        )}

        {/* Ghost Mode Altitude Indicator (Only when airborne in Ghost Mode) */}
        {isGhost && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -position.current.y + 0.02, 0]}>
            <circleGeometry args={[Math.max(0.15, 0.55 - position.current.y * 0.02), 20]} />
            <meshBasicMaterial
              color="#0284c7"
              opacity={Math.max(0, 0.22 - position.current.y * 0.010)}
              transparent
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Outer Translucent Spectral Aura Shell for Ghost */}
        {isGhost && (
          <group position={[0, 1.0, 0]}>
            <mesh>
              <capsuleGeometry args={[0.42, 0.95, 14, 14]} />
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={0.16}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            {/* Orbiting spectral particles */}
            {[0, 1, 2, 3, 4, 5].map((idx) => {
              const angle = (idx / 6) * Math.PI * 2;
              const r = 0.55 + (idx % 2) * 0.15;
              const y = -0.3 + (idx * 0.18);
              return (
                <mesh
                  key={idx}
                  position={[
                    Math.cos(angle + animTime.current * 1.8) * r,
                    y + Math.sin(animTime.current * 2.2 + idx) * 0.08,
                    Math.sin(angle + animTime.current * 1.8) * r,
                  ]}
                >
                  <sphereGeometry args={[0.03, 8, 8]} />
                  <meshBasicMaterial
                    color="#67e8f9"
                    transparent
                    opacity={0.75}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              );
            })}
          </group>
        )}

        {/* Authoritative Icy Frost Shell when Frozen */}
        {isFrozen && (
          <group position={[0, 0.95, 0]}>
            <mesh>
              <capsuleGeometry args={[0.44, 1.1, 14, 14]} />
              <meshStandardMaterial
                color="#67e8f9"
                emissive="#0891b2"
                emissiveIntensity={0.55}
                roughness={0.1}
                metalness={0.25}
                transparent
                opacity={0.65}
                depthWrite={false}
              />
            </mesh>
            {/* Ice crystal spikes */}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const ang = (i / 6) * Math.PI * 2;
              return (
                <mesh
                  key={i}
                  position={[Math.cos(ang) * 0.42, -0.2 + (i % 3) * 0.35, Math.sin(ang) * 0.42]}
                  rotation={[0.2, ang, 0.3]}
                >
                  <coneGeometry args={[0.08, 0.45, 4]} />
                  <meshStandardMaterial color="#cffafe" roughness={0.1} transparent opacity={0.75} />
                </mesh>
              );
            })}
          </group>
        )}

        {/* Dynamic Sprinting Sand Dust Puffs (only when living on ground) */}
        {!isGhost && (
          <group>
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <mesh
                key={idx}
                ref={(el) => { dustMeshesRef.current[idx] = el; }}
                rotation={[-Math.PI / 2, 0, 0]}
                visible={false}
              >
                <circleGeometry args={[0.3, 10]} />
                <meshBasicMaterial color="#d4b483" transparent opacity={0.35} depthWrite={false} />
              </mesh>
            ))}
          </group>
        )}

        {/* Rotating Body Wrapper */}
        <group ref={bodyRef}>
          {/* 1. Torso & Upper Body */}
          <group ref={torsoRef} position={[0, 1.05, 0]}>
            {/* Athletic Upper Chest & Sloping Shoulders (Authentic Squid Game Dark Teal Tracksuit) */}
            <mesh position={[0, 0.12, 0]} castShadow={!isGhost} receiveShadow={!isGhost}>
              <boxGeometry args={[0.62, 0.42, 0.36]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color="#145d4d"
                roughness={0.55}
                metalness={0.06}
                {...ghostMatProps}
              />
            </mesh>

            {/* Tapered Midsection & Waist */}
            <mesh position={[0, -0.16, 0]} castShadow={!isGhost} receiveShadow={!isGhost}>
              <boxGeometry args={[0.56, 0.28, 0.32]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color="#125445"
                roughness={0.58}
                metalness={0.06}
                {...ghostMatProps}
              />
            </mesh>

            {/* Natural Rounded Shoulder Caps (Left & Right Deltoids) */}
            <mesh position={[-0.32, 0.24, 0]} castShadow={!isGhost}>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshStandardMaterial color="#145d4d" roughness={0.55} {...ghostMatProps} />
            </mesh>
            <mesh position={[0.32, 0.24, 0]} castShadow={!isGhost}>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshStandardMaterial color="#145d4d" roughness={0.55} {...ghostMatProps} />
            </mesh>

            {/* White Center Zipper Stripe */}
            <mesh position={[0, -0.02, 0.185]}>
              <planeGeometry args={[0.045, 0.62]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} {...ghostWhiteProps} />
            </mesh>

            {/* White Shoulder Trim Stripes */}
            <mesh position={[-0.315, 0.12, 0]}>
              <boxGeometry args={[0.02, 0.46, 0.12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>
            <mesh position={[0.315, 0.12, 0]}>
              <boxGeometry args={[0.02, 0.46, 0.12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>

            {/* Front Contestant Number Badge (Left Chest) */}
            <mesh position={[0.15, 0.15, 0.186]}>
              <planeGeometry args={[0.20, 0.13]} />
              <meshStandardMaterial color="#ffffff" roughness={0.3} {...ghostWhiteProps} />
            </mesh>
            <Text
              position={[0.15, 0.15, 0.188]}
              fontSize={0.075}
              color={isGhost ? '#38bdf8' : '#0f172a'}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.05}
            >
              {String(playerNumber).padStart(3, '0')}
            </Text>

            {/* Back Contestant Number Badge (Panel 5 Reference: Bold Black Numbers on White) */}
            <mesh position={[0, 0.14, -0.186]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.36, 0.24]} />
              <meshStandardMaterial color="#ffffff" roughness={0.3} {...ghostWhiteProps} />
            </mesh>
            <Text
              position={[0, 0.14, -0.188]}
              rotation={[0, Math.PI, 0]}
              fontSize={0.14}
              color={isGhost ? '#38bdf8' : '#09090b'}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.08}
            >
              {String(playerNumber).padStart(3, '0')}
            </Text>

            {/* Tracksuit Ribbed Neck Collar */}
            <mesh position={[0, 0.35, 0]} castShadow={!isGhost}>
              <cylinderGeometry args={[0.135, 0.145, 0.08, 16]} />
              <meshStandardMaterial color="#0b382e" roughness={0.65} {...ghostMatProps} />
            </mesh>

            {/* Anatomical Human Neck */}
            <mesh position={[0, 0.43, 0]} castShadow={!isGhost}>
              <cylinderGeometry args={[0.105, 0.12, 0.16, 16]} />
              <meshStandardMaterial color="#f0cbab" roughness={0.55} {...ghostSkinProps} />
            </mesh>

            {/* Head & Natural Hair Style */}
            <group ref={headRef} position={[0, 0.59, 0]}>
              {/* Natural Human Cranium & Face */}
              <mesh scale={[0.92, 1.10, 1.0]} castShadow={!isGhost}>
                <sphereGeometry args={[0.19, 24, 24]} />
                <meshStandardMaterial color="#f0cbab" roughness={0.55} metalness={0.02} {...ghostSkinProps} />
              </mesh>

              {/* Natural Sculpted Hair Cap (Crown & Back of Head) */}
              <mesh position={[0, 0.06, -0.02]} scale={[0.96, 1.08, 1.04]} castShadow={!isGhost}>
                <sphereGeometry args={[0.195, 24, 24]} />
                <meshStandardMaterial color="#1a1a1e" roughness={0.7} {...ghostMatProps} />
              </mesh>

              {/* Front Fringe / Natural Bangs with Subtle Parting */}
              <mesh position={[0, 0.12, 0.11]} rotation={[0.25, 0.05, 0]} castShadow={!isGhost}>
                <boxGeometry args={[0.26, 0.10, 0.12]} />
                <meshStandardMaterial color="#1a1a1e" roughness={0.7} {...ghostMatProps} />
              </mesh>

              {/* Left & Right Tapered Sideburns */}
              <mesh position={[-0.18, 0.01, 0.04]} rotation={[0, 0, 0.15]} castShadow={!isGhost}>
                <boxGeometry args={[0.03, 0.11, 0.08]} />
                <meshStandardMaterial color="#1a1a1e" roughness={0.7} {...ghostMatProps} />
              </mesh>
              <mesh position={[0.18, 0.01, 0.04]} rotation={[0, 0, -0.15]} castShadow={!isGhost}>
                <boxGeometry args={[0.03, 0.11, 0.08]} />
                <meshStandardMaterial color="#1a1a1e" roughness={0.7} {...ghostMatProps} />
              </mesh>

              {/* Anatomical Ears (Left & Right) */}
              <mesh position={[-0.19, -0.01, -0.01]} rotation={[0, -0.15, 0.2]}>
                <sphereGeometry args={[0.045, 12, 12]} />
                <meshStandardMaterial color="#f0cbab" roughness={0.6} {...ghostSkinProps} />
              </mesh>
              <mesh position={[0.19, -0.01, -0.01]} rotation={[0, 0.15, -0.2]}>
                <sphereGeometry args={[0.045, 12, 12]} />
                <meshStandardMaterial color="#f0cbab" roughness={0.6} {...ghostSkinProps} />
              </mesh>
            </group>

            {/* Left Arm with White Sleeve Stripe & Cuff */}
            <group ref={leftArmRef} position={[-0.38, 0.20, 0]}>
              <mesh position={[0, -0.20, 0]} castShadow={!isGhost}>
                <capsuleGeometry args={[0.095, 0.36, 12, 12]} />
                <meshStandardMaterial
                  map={tracksuitTexture}
                  color="#145d4d"
                  roughness={0.58}
                  {...ghostMatProps}
                />
              </mesh>
              {/* White Arm Stripe */}
              <mesh position={[-0.09, -0.20, 0]}>
                <planeGeometry args={[0.03, 0.42]} />
                <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
              </mesh>
              {/* White Wrist Cuff */}
              <mesh position={[0, -0.42, 0]}>
                <cylinderGeometry args={[0.075, 0.08, 0.04, 12]} />
                <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
              </mesh>
              {/* Natural Relaxed Hand */}
              <mesh position={[0, -0.49, 0.01]} castShadow={!isGhost}>
                <boxGeometry args={[0.09, 0.11, 0.07]} />
                <meshStandardMaterial color="#f0cbab" roughness={0.55} {...ghostSkinProps} />
              </mesh>
            </group>

            {/* Right Arm with White Sleeve Stripe & Cuff */}
            <group ref={rightArmRef} position={[0.38, 0.20, 0]}>
              <mesh position={[0, -0.20, 0]} castShadow={!isGhost}>
                <capsuleGeometry args={[0.095, 0.36, 12, 12]} />
                <meshStandardMaterial
                  map={tracksuitTexture}
                  color="#145d4d"
                  roughness={0.58}
                  {...ghostMatProps}
                />
              </mesh>
              {/* White Arm Stripe */}
              <mesh position={[0.09, -0.20, 0]}>
                <planeGeometry args={[0.03, 0.42]} />
                <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
              </mesh>
              {/* White Wrist Cuff */}
              <mesh position={[0, -0.42, 0]}>
                <cylinderGeometry args={[0.075, 0.08, 0.04, 12]} />
                <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
              </mesh>
              {/* Natural Relaxed Hand */}
              <mesh position={[0, -0.49, 0.01]} castShadow={!isGhost}>
                <boxGeometry args={[0.09, 0.11, 0.07]} />
                <meshStandardMaterial color="#f0cbab" roughness={0.55} {...ghostSkinProps} />
              </mesh>
            </group>
          </group>

          {/* 2. Pelvis / Tracksuit Pants Hips */}
          <mesh position={[0, 0.72, 0]} castShadow={!isGhost}>
            <boxGeometry args={[0.54, 0.22, 0.32]} />
            <meshStandardMaterial
              map={tracksuitTexture}
              color="#115243"
              roughness={0.60}
              {...ghostMatProps}
            />
          </mesh>

          {/* 3. Left Leg with White Outer Stripe & Authentic Canvas Slip-On Shoes */}
          <group ref={leftLegRef} position={[-0.17, 0.65, 0]}>
            <mesh position={[0, -0.3, 0]} castShadow={!isGhost}>
              <cylinderGeometry args={[0.105, 0.09, 0.58, 14]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color="#145d4d"
                roughness={0.60}
                {...ghostMatProps}
              />
            </mesh>
            {/* White Outer Leg Stripe */}
            <mesh position={[-0.095, -0.3, 0]}>
              <planeGeometry args={[0.03, 0.55]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>
            {/* White Canvas Slip-On Upper (Squid Game Vans Style) */}
            <mesh position={[0, -0.61, 0.05]} castShadow={!isGhost}>
              <boxGeometry args={[0.13, 0.09, 0.28]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.45} {...ghostWhiteProps} />
            </mesh>
            {/* White Vulcanized Rubber Midsole Trim */}
            <mesh position={[0, -0.66, 0.05]}>
              <boxGeometry args={[0.14, 0.035, 0.29]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>
            {/* Dark Foxing Stripe on Sole */}
            <mesh position={[0, -0.655, 0.05]}>
              <boxGeometry args={[0.142, 0.008, 0.292]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} {...ghostMatProps} />
            </mesh>
          </group>

          {/* 4. Right Leg with White Outer Stripe & Authentic Canvas Slip-On Shoes */}
          <group ref={rightLegRef} position={[0.17, 0.65, 0]}>
            <mesh position={[0, -0.3, 0]} castShadow={!isGhost}>
              <cylinderGeometry args={[0.105, 0.09, 0.58, 14]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color="#145d4d"
                roughness={0.60}
                {...ghostMatProps}
              />
            </mesh>
            {/* White Outer Leg Stripe */}
            <mesh position={[0.095, -0.3, 0]}>
              <planeGeometry args={[0.03, 0.55]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>
            {/* White Canvas Slip-On Upper */}
            <mesh position={[0, -0.61, 0.05]} castShadow={!isGhost}>
              <boxGeometry args={[0.13, 0.09, 0.28]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.45} {...ghostWhiteProps} />
            </mesh>
            {/* White Vulcanized Rubber Midsole Trim */}
            <mesh position={[0, -0.66, 0.05]}>
              <boxGeometry args={[0.14, 0.035, 0.29]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} {...ghostWhiteProps} />
            </mesh>
            {/* Dark Foxing Stripe on Sole */}
            <mesh position={[0, -0.655, 0.05]}>
              <boxGeometry args={[0.142, 0.008, 0.292]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} {...ghostMatProps} />
            </mesh>
          </group>
        </group>
      </group>
    </>
  );
};
