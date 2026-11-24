import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';

interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

// Arena boundary walls (padded to prevent camera clipping through expanded 68m wall geometry)
const ARENA_INTERIOR = {
  minX: -32.6,
  maxX: 32.6,
  minY: 0.35, // Prevent camera from dipping under the sand ground
  maxY: 13.5,
  minZ: -167.5,
  maxZ: 41.5,
};

// Cottages bounding boxes (flanking central tree plaza)
const OBSTACLE_BOXES: AABB[] = [
  // Left Cottage
  { minX: -23.5, maxX: -16.5, minY: 0, maxY: 6.5, minZ: -166.2, maxZ: -159.8 },
  // Right Cottage
  { minX: 16.5, maxX: 23.5, minY: 0, maxY: 6.5, minZ: -166.2, maxZ: -159.8 },
];

// Giant tree trunk cylinder (X: 0.6, Z: -166.6, radius: 2.8)
const TREE_CYLINDER = {
  x: 0.6,
  z: -166.6,
  radius: 2.8,
  maxY: 14.0,
};

/**
 * Computes ray-obstacle occlusion distance from camera target to prevent wall clipping
 */
function computeCameraObstacleDistance(
  target: THREE.Vector3,
  dir: THREE.Vector3,
  maxDistance: number
): number {
  let allowedDist = maxDistance;

  // 1. Ground Plane collision
  if (dir.y < -0.001) {
    const dGround = (ARENA_INTERIOR.minY - target.y) / dir.y;
    if (dGround > 0 && dGround < allowedDist) {
      allowedDist = Math.max(1.8, dGround - 0.15);
    }
  }

  // 2. Arena Boundary Wall collisions (ray from target outward toward boundaries)
  if (dir.x < -0.001) {
    const d = (ARENA_INTERIOR.minX - target.x) / dir.x;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  } else if (dir.x > 0.001) {
    const d = (ARENA_INTERIOR.maxX - target.x) / dir.x;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  }

  if (dir.z < -0.001) {
    const d = (ARENA_INTERIOR.minZ - target.z) / dir.z;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  } else if (dir.z > 0.001) {
    const d = (ARENA_INTERIOR.maxZ - target.z) / dir.z;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  }

  // 3. Obstacle Boxes (Cottages) - Slab ray intersection
  for (const box of OBSTACLE_BOXES) {
    const invDx = dir.x !== 0 ? 1.0 / dir.x : 1e9;
    const invDy = dir.y !== 0 ? 1.0 / dir.y : 1e9;
    const invDz = dir.z !== 0 ? 1.0 / dir.z : 1e9;

    const t1x = (box.minX - target.x) * invDx;
    const t2x = (box.maxX - target.x) * invDx;
    const tminX = Math.min(t1x, t2x);
    const tmaxX = Math.max(t1x, t2x);

    const t1y = (box.minY - target.y) * invDy;
    const t2y = (box.maxY - target.y) * invDy;
    const tminY = Math.min(t1y, t2y);
    const tmaxY = Math.max(t1y, t2y);

    const t1z = (box.minZ - target.z) * invDz;
    const t2z = (box.maxZ - target.z) * invDz;
    const tminZ = Math.min(t1z, t2z);
    const tmaxZ = Math.max(t1z, t2z);

    const tEnter = Math.max(Math.max(tminX, tminY), tminZ);
    const tExit = Math.min(Math.min(tmaxX, tmaxY), tmaxZ);

    if (tExit >= tEnter && tExit > 0 && tEnter < allowedDist) {
      if (tEnter > 0) {
        allowedDist = Math.max(1.8, tEnter - 0.3);
      }
    }
  }

  // 4. Tree Cylinder collision
  const ox = target.x - TREE_CYLINDER.x;
  const oz = target.z - TREE_CYLINDER.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a > 0.0001) {
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - TREE_CYLINDER.radius * TREE_CYLINDER.radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b - sqrtDisc) / (2 * a);
      if (t1 > 0 && t1 < allowedDist) {
        const hitY = target.y + dir.y * t1;
        if (hitY >= 0 && hitY <= TREE_CYLINDER.maxY) {
          allowedDist = Math.max(1.8, t1 - 0.3);
        }
      }
    }
  }

  return allowedDist;
}

const PODIUM_TARGET = new THREE.Vector3(0, 1.9, -158.2);

export const ThirdPersonCamera: React.FC = () => {
  const { camera, gl } = useThree();
  const input = useGameStore((state) => state.input);
  const setInput = useGameStore((state) => state.setInput);
  const mouseSensitivity = useGameStore((state) => state.settings.mouseSensitivity);
  const invertY = useGameStore((state) => state.settings.invertY);
  const cameraSmoothing = useGameStore((state) => state.settings.cameraSmoothing);
  const settingCameraDist = useGameStore((state) => state.settings.cameraDistance);
  const setCameraRotation = useGameStore((state) => state.setCameraRotation);
  const setIsPointerLocked = useGameStore((state) => state.setIsPointerLocked);
  const screen = useGameStore((state) => state.screen);
  const activeModal = useGameStore((state) => state.activeModal);
  const gameMode = useGameStore((state) => state.gameMode);
  const isSpectating = useGameStore((state) => state.isSpectating);
  const isGhost = useGameStore((state) => state.isGhost);
  const spectateTargetId = useGameStore((state) => state.spectateTargetId);
  const cameraMode = useGameStore((state) => state.cameraMode);

  // Persistent Vector3 scratch refs to eliminate per-frame GC allocations (PERF-003)
  const targetLookAtRef = useRef(new THREE.Vector3());
  const camDirRef = useRef(new THREE.Vector3());
  const desiredPosRef = useRef(new THREE.Vector3());
  const lookTargetRef = useRef(new THREE.Vector3());
  const targetPosRef = useRef(new THREE.Vector3());

  // Current camera angles (smoothed)
  const currentYaw = useRef(0); // 0 = looking North (-Z)
  const currentPitch = useRef(0.22); // Looking slightly down from above

  // Target camera angles (accumulated raw input)
  const targetYaw = useRef(0);
  const targetPitch = useRef(0.22);

  // Zoom distance state
  const targetDistance = useRef(settingCameraDist || 4.6);
  const currentDistance = useRef(settingCameraDist || 4.6);

  // Camera Trauma / Screen Shake state for impactful events
  const cameraTrauma = useRef(0);

  // Trigger camera trauma on intense gameplay events (Red Light snap & Sniper elimination)
  useEffect(() => {
    let prevPhase = useGameStore.getState().gamePhase;
    return useGameStore.subscribe((state) => {
      const phase = state.gamePhase;
      if (phase !== prevPhase) {
        prevPhase = phase;
        if (phase === 'PLAYER_ELIMINATED') {
          cameraTrauma.current = Math.max(cameraTrauma.current, 0.70);
        } else if (phase === 'RED_LIGHT') {
          cameraTrauma.current = Math.max(cameraTrauma.current, 0.25);
        } else if (phase === 'COUNTDOWN' || phase === 'WAITING') {
          const pos = state.playerPosition || [0, 0, 40];
          currentYaw.current = Math.PI;
          targetYaw.current = Math.PI;
          currentPitch.current = 0.22;
          targetPitch.current = 0.22;
          targetDistance.current = 4.2;
          currentDistance.current = 4.2;
          cameraTrauma.current = 0;
          currentCameraPos.current.set(pos[0], pos[1] + 1.8, pos[2] + 4.2);
          currentLookAt.current.set(pos[0], pos[1] + 1.2, pos[2]);
          camera.position.copy(currentCameraPos.current);
          camera.lookAt(currentLookAt.current);
        }
      }
    });
  }, [camera]);

  // Desktop touchpad & mouse camera interaction state machine
  // Normal mode: Cursor remains visible and freely movable at all times
  // First click: Primes camera interaction without locking the cursor (~650ms window)
  // Second click and hold: Immediately rotates camera through touchpad/mouse delta movement
  // Release hold: Instantly stops camera rotation and restores free cursor
  // Right-click drag: Instant camera rotation while held
  const isRotating = useRef(false);
  const isPrimed = useRef(false);
  const lastClickTime = useRef(0);
  const primeTimer = useRef<number | null>(null);
  const lastPointerPos = useRef({ x: 0, y: 0 });

  // Camera follow vectors
  const currentCameraPos = useRef(new THREE.Vector3(0, 3, 41));
  const currentLookAt = useRef(new THREE.Vector3(0, 1.35, 36));

  // Sync setting camera distance when changed in settings modal
  useEffect(() => {
    if (settingCameraDist && Math.abs(settingCameraDist - targetDistance.current) > 0.05) {
      targetDistance.current = THREE.MathUtils.clamp(settingCameraDist, 2.0, 8.5);
    }
  }, [settingCameraDist]);

  // Pointer event state machine (desktop mouse & laptop touchpad)
  useEffect(() => {
    const domElement = gl.domElement;

    // Ensure cursor is always free and visible; never permanently lock
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setIsPointerLocked(false);

    const handlePointerDown = (e: PointerEvent) => {
      // Keep mobile touch swipe controls independent
      if (e.pointerType === 'touch') return;
      if (screen !== 'playing' || activeModal !== 'none') return;

      // Prevent accidental camera rotation when clicking UI buttons
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target !== domElement &&
        (target.closest('button') ||
          target.closest('a') ||
          target.closest('input') ||
          target.closest('select') ||
          target.closest('[data-interactive]'))
      ) {
        return;
      }

      const now = performance.now();

      // Right-click drag: instantaneous camera rotation while held
      if (e.button === 2) {
        isRotating.current = true;
        isPrimed.current = false;
        lastPointerPos.current = { x: e.clientX, y: e.clientY };
        try {
          domElement.setPointerCapture(e.pointerId);
        } catch (_) {}
        return;
      }

      // Primary click (button 0): exact 2-click desktop touchpad / mouse interaction
      if (e.button === 0) {
        const timeSinceFirst = now - lastClickTime.current;
        // Second click condition:
        // 1) Already primed by first click
        // 2) Elapsed time within 650ms double-click window
        // 3) Native browser double-click (e.detail >= 2)
        const isSecondClick =
          isPrimed.current ||
          (lastClickTime.current > 0 && timeSinceFirst > 0 && timeSinceFirst < 650) ||
          e.detail >= 2;

        if (isSecondClick) {
          // Second click + hold: Immediately activate camera rotation
          isRotating.current = true;
          isPrimed.current = false;
          lastClickTime.current = 0;
          lastPointerPos.current = { x: e.clientX, y: e.clientY };
          if (primeTimer.current) {
            clearTimeout(primeTimer.current);
            primeTimer.current = null;
          }
          try {
            domElement.setPointerCapture(e.pointerId);
          } catch (_) {}
        } else {
          // First click: Prepare camera rotation without locking cursor
          isPrimed.current = true;
          lastClickTime.current = now;
          if (primeTimer.current) clearTimeout(primeTimer.current);
          primeTimer.current = window.setTimeout(() => {
            isPrimed.current = false;
            lastClickTime.current = 0;
            primeTimer.current = null;
          }, 650);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;

      // Normal mode: cursor remains visible and freely movable without rotating camera
      if (!isRotating.current) return;
      if (activeModal !== 'none' || screen !== 'playing') return;

      const deltaX = e.clientX - lastPointerPos.current.x;
      const deltaY = e.clientY - lastPointerPos.current.y;
      lastPointerPos.current = { x: e.clientX, y: e.clientY };

      // Filter extreme delta spikes (e.g. window re-entry)
      if (Math.abs(deltaX) > 300 || Math.abs(deltaY) > 300) return;

      const sens = 0.0022 * mouseSensitivity;
      targetYaw.current += deltaX * sens;
      targetPitch.current += (invertY ? -deltaY : deltaY) * sens;

      // Clamp pitch to safe vertical limits: prevents ground dip and upside down flipping
      targetPitch.current = THREE.MathUtils.clamp(targetPitch.current, -0.22, 1.15);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (isRotating.current) {
        isRotating.current = false;
        isPrimed.current = false;
        try {
          domElement.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (isRotating.current) {
        isRotating.current = false;
        isPrimed.current = false;
        try {
          domElement.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    const handleWindowBlur = () => {
      isRotating.current = false;
      isPrimed.current = false;
      lastClickTime.current = 0;
      if (primeTimer.current) {
        clearTimeout(primeTimer.current);
        primeTimer.current = null;
      }
    };

    // Smooth scroll wheel zoom
    const handleWheel = (e: WheelEvent) => {
      if (screen !== 'playing' || activeModal !== 'none') return;
      const zoomStep = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) * 0.004, 0.4);
      targetDistance.current = THREE.MathUtils.clamp(targetDistance.current + zoomStep, 2.0, 8.5);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (screen === 'playing') e.preventDefault();
    };

    domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('blur', handleWindowBlur);
    domElement.addEventListener('wheel', handleWheel, { passive: true });
    domElement.addEventListener('contextmenu', handleContextMenu);

    return () => {
      if (primeTimer.current) {
        clearTimeout(primeTimer.current);
      }
      domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('blur', handleWindowBlur);
      domElement.removeEventListener('wheel', handleWheel);
      domElement.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [gl, mouseSensitivity, invertY, screen, activeModal, setIsPointerLocked]);

  // Never allow permanent pointer lock
  useEffect(() => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setIsPointerLocked(false);
  }, [screen, activeModal, setIsPointerLocked]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    // Mobile camera swipe deltas
    if (input.cameraDeltaX !== 0 || input.cameraDeltaY !== 0) {
      const mobileSens = 0.0035 * mouseSensitivity;
      targetYaw.current += input.cameraDeltaX * mobileSens;
      targetPitch.current += (invertY ? -input.cameraDeltaY : input.cameraDeltaY) * mobileSens;
      targetPitch.current = THREE.MathUtils.clamp(targetPitch.current, -0.22, 1.15);

      setInput({ cameraDeltaX: 0, cameraDeltaY: 0 });
    }

    // Angle interpolation with damping (silky smooth micro-jitter suppression)
    const isSmoothing = cameraSmoothing !== false;
    if (isSmoothing) {
      // Shortest-arc diff for yaw wrap-around
      let yawDiff = targetYaw.current - currentYaw.current;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const yawBlend = 1.0 - Math.exp(-28.0 * dt);
      currentYaw.current += yawDiff * yawBlend;

      const pitchBlend = 1.0 - Math.exp(-28.0 * dt);
      currentPitch.current = THREE.MathUtils.lerp(currentPitch.current, targetPitch.current, pitchBlend);
    } else {
      currentYaw.current = targetYaw.current;
      currentPitch.current = targetPitch.current;
    }

    // Keep store updated with current authoritative camera orientation
    setCameraRotation(currentYaw.current, currentPitch.current);

    // Dynamic FOV Zoom during sprinting (supports both keyboard and mobile touch joystick)
    const isMoving =
      input.forward ||
      input.backward ||
      input.left ||
      input.right ||
      Math.abs(input.joystickX) > 0.1 ||
      Math.abs(input.joystickY) > 0.1;
    const targetFov = input.sprint && isMoving ? 62 : 56;
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 6.0 * dt);
      camera.updateProjectionMatrix();
    }

    // 0. Cinematic Winners' Stage Camera on Match Completion
    const currentPhase = useGameStore.getState().gamePhase;
    const isCinematicPodiumActive =
      currentPhase === 'MATCH_OVER' ||
      currentPhase === 'TIME_UP' ||
      (gameMode === 'singleplayer' && currentPhase === 'PLAYER_WON');

    if (isCinematicPodiumActive) {
      const time = performance.now() * 0.0006;
      // Gentle cinematic sweeping arc, responding smoothly to user yaw interaction
      const sweepAngle = Math.sin(time) * 0.18 + currentYaw.current;
      const camDist = 8.6;
      const camHeight = 3.2 + Math.sin(time * 0.6) * 0.2;

      const camX = PODIUM_TARGET.x + Math.sin(sweepAngle) * camDist;
      const camY = Math.max(1.2, camHeight + currentPitch.current * 3.0);
      const camZ = PODIUM_TARGET.z + Math.cos(sweepAngle) * camDist;

      desiredPosRef.current.set(camX, camY, camZ);
      currentCameraPos.current.lerp(desiredPosRef.current, 4.0 * dt);
      camera.position.copy(currentCameraPos.current);

      currentLookAt.current.lerp(PODIUM_TARGET, 5.0 * dt);
      camera.lookAt(currentLookAt.current);
      return;
    }

    // Determine focus target (local player or spectated contestant) without triggering React re-renders
    const storeState = useGameStore.getState();
    const safePlayerPos = Array.isArray(storeState.playerPosition) && storeState.playerPosition.length >= 3
      ? storeState.playerPosition
      : [0, 0, 40];
    let focusX = safePlayerPos[0];
    let focusY = safePlayerPos[1];
    let focusZ = safePlayerPos[2];

    if (isSpectating && !isGhost && gameMode === 'multiplayer') {
      const remotes = storeState.remotePlayers;
      if (remotes) {
        const aliveRemotes = Object.values(remotes).filter((p) => p.status === 'alive');
        const target = aliveRemotes.find((p) => p.id === spectateTargetId) || aliveRemotes[0];
        if (target && Array.isArray(target.position) && target.position.length >= 3) {
          focusX = target.position[0];
          focusY = target.position[1];
          focusZ = target.position[2];
        }
      }
    }

    // Linear trauma decay
    if (cameraTrauma.current > 0) {
      cameraTrauma.current = Math.max(0, cameraTrauma.current - 1.8 * dt);
    }

    // Quadratic falloff shake offsets for punchy impact and smooth decay
    const shakeMag = cameraTrauma.current * cameraTrauma.current;
    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;

    if (shakeMag > 0.001) {
      const shakeTime = performance.now() * 0.032;
      shakeX = (Math.sin(shakeTime * 1.3) + Math.cos(shakeTime * 2.1) * 0.5) * 0.12 * shakeMag;
      shakeY = (Math.cos(shakeTime * 1.5) + Math.sin(shakeTime * 2.4) * 0.5) * 0.14 * shakeMag;
      shakeRoll = Math.sin(shakeTime * 1.8) * 0.040 * shakeMag;
    }

    // First-Person Camera Perspective Mode
    if (cameraMode === 'first-person') {
      if (camera instanceof THREE.PerspectiveCamera && camera.near !== 0.05) {
        camera.near = 0.05;
        camera.updateProjectionMatrix();
      }

      const cosPitch = Math.cos(currentPitch.current);
      const sinPitch = Math.sin(currentPitch.current);
      const sinYaw = Math.sin(currentYaw.current);
      const cosYaw = Math.cos(currentYaw.current);

      // Forward unit vector in view direction
      const fwdX = -sinYaw * cosPitch;
      const fwdY = -sinPitch;
      const fwdZ = -cosYaw * cosPitch;

      // Position camera directly at player eye level (~1.60m) slightly forward to prevent torso clipping
      const eyeX = focusX + fwdX * 0.12;
      const eyeY = focusY + 1.58 + fwdY * 0.06;
      const eyeZ = focusZ + fwdZ * 0.12;

      targetPosRef.current.set(eyeX, eyeY, eyeZ);
      currentCameraPos.current.lerp(targetPosRef.current, 1.0 - Math.exp(-40.0 * dt));
      camera.position.copy(currentCameraPos.current);
      camera.position.x += shakeX;
      camera.position.y += shakeY;

      lookTargetRef.current.set(
        eyeX + fwdX * 25.0,
        eyeY + fwdY * 25.0,
        eyeZ + fwdZ * 25.0
      );
      camera.lookAt(lookTargetRef.current);
      camera.rotation.z += shakeRoll;
      return;
    }

    if (camera instanceof THREE.PerspectiveCamera && camera.near !== 0.2) {
      camera.near = 0.2;
      camera.updateProjectionMatrix();
    }

    // Target look-at point: character chest/head (natural center slightly below eye level)
    targetLookAtRef.current.set(focusX, focusY + 1.35, focusZ);

    // Compute normalized camera direction from target in spherical coordinates
    camDirRef.current.set(
      Math.sin(currentYaw.current) * Math.cos(currentPitch.current),
      Math.sin(currentPitch.current),
      Math.cos(currentYaw.current) * Math.cos(currentPitch.current)
    ).normalize();

    // Collision check against boundary walls, cottages, and tree
    const preferredDist = targetDistance.current;
    const allowedDist = computeCameraObstacleDistance(targetLookAtRef.current, camDirRef.current, preferredDist);
    const targetDist = Math.min(preferredDist, allowedDist);

    // Fast contraction on obstacle contact, smooth relaxed expansion when cleared
    const distBlendSpeed = targetDist < currentDistance.current ? 26.0 : 12.0;
    const distBlend = 1.0 - Math.exp(-distBlendSpeed * dt);
    currentDistance.current = THREE.MathUtils.lerp(currentDistance.current, targetDist, distBlend);

    // Damped follow for look-at target
    const lookAtBlend = 1.0 - Math.exp(-22.0 * dt);
    currentLookAt.current.lerp(targetLookAtRef.current, lookAtBlend);

    // Desired camera position relative to smoothed look-at
    const horizontalDist = Math.cos(currentPitch.current) * currentDistance.current;
    const verticalDist = Math.sin(currentPitch.current) * currentDistance.current;

    const desiredCamX = currentLookAt.current.x + Math.sin(currentYaw.current) * horizontalDist;
    const desiredCamY = Math.max(0.35, currentLookAt.current.y + verticalDist);
    const desiredCamZ = currentLookAt.current.z + Math.cos(currentYaw.current) * horizontalDist;

    desiredPosRef.current.set(desiredCamX, desiredCamY, desiredCamZ);

    // Position follow damping
    const posBlend = 1.0 - Math.exp(-22.0 * dt);
    currentCameraPos.current.lerp(desiredPosRef.current, posBlend);

    // Apply to camera with trauma shake impulse
    camera.position.copy(currentCameraPos.current);
    camera.position.x += shakeX;
    camera.position.y += shakeY;
    camera.lookAt(currentLookAt.current);
    camera.rotation.z += shakeRoll;
  });

  return null;
};
