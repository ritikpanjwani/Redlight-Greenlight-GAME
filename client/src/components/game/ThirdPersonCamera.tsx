import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';

export const ThirdPersonCamera: React.FC = () => {
  const { camera, gl } = useThree();
  const playerPosition = useGameStore((state) => state.playerPosition);
  const input = useGameStore((state) => state.input);
  const setInput = useGameStore((state) => state.setInput);
  const mouseSensitivity = useGameStore((state) => state.settings.mouseSensitivity);
  const invertY = useGameStore((state) => state.settings.invertY);
  const setCameraRotation = useGameStore((state) => state.setCameraRotation);
  const screen = useGameStore((state) => state.screen);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const isSpectating = useGameStore((state) => state.isSpectating);
  const isGhost = useGameStore((state) => state.isGhost);
  const spectateTargetId = useGameStore((state) => state.spectateTargetId);
  const remotePlayers = useGameStore((state) => state.remotePlayers);

  // Camera angles
  const yaw = useRef(0); // 0 = looking North (-Z)
  const pitch = useRef(0.22); // Slightly looking down from above

  // Mouse drag tracking
  const isMouseDown = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  // Camera follow vectors
  const currentCameraPos = useRef(new THREE.Vector3(0, 3, 41));
  const currentLookAt = useRef(new THREE.Vector3(0, 1.4, 36));

  // Mouse & Touch listeners on the canvas
  useEffect(() => {
    const domElement = gl.domElement;

    const handleMouseDown = (e: MouseEvent) => {
      // Allow drag with Left (0) or Right (2) mouse button
      if (e.button === 0 || e.button === 2) {
        isMouseDown.current = true;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isMouseDown.current && document.pointerLockElement !== domElement) {
        return;
      }

      let deltaX = 0;
      let deltaY = 0;

      if (document.pointerLockElement === domElement) {
        deltaX = e.movementX;
        deltaY = e.movementY;
      } else {
        deltaX = e.clientX - lastMousePos.current.x;
        deltaY = e.clientY - lastMousePos.current.y;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
      }

      const sens = 0.003 * mouseSensitivity;
      yaw.current += deltaX * sens;
      pitch.current += (invertY ? -deltaY : deltaY) * sens;

      // Clamp pitch to prevent flipping
      pitch.current = THREE.MathUtils.clamp(pitch.current, -0.15, 0.95);
    };

    const handleMouseUp = () => {
      isMouseDown.current = false;
    };

    // Right click menu prevention during gameplay
    const handleContextMenu = (e: MouseEvent) => {
      if (screen === 'playing') e.preventDefault();
    };

    domElement.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    domElement.addEventListener('contextmenu', handleContextMenu);

    return () => {
      domElement.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      domElement.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [gl, mouseSensitivity, screen]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    // Incorporate mobile camera swipe deltas from store
    if (input.cameraDeltaX !== 0 || input.cameraDeltaY !== 0) {
      const mobileSens = 0.004 * mouseSensitivity;
      yaw.current += input.cameraDeltaX * mobileSens;
      pitch.current += (invertY ? -input.cameraDeltaY : input.cameraDeltaY) * mobileSens;
      pitch.current = THREE.MathUtils.clamp(pitch.current, -0.15, 0.95);

      // Reset camera deltas
      setInput({ cameraDeltaX: 0, cameraDeltaY: 0 });
    }

    // Dynamic FOV Zoom during Sprinting
    const isMoving = input.forward || input.backward || input.left || input.right;
    const targetFov = (input.sprint && isMoving) ? 62 : 56;
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 6.0 * dt);
      camera.updateProjectionMatrix();
    }

    // Keep store updated with current camera rotation
    setCameraRotation(yaw.current, pitch.current);

    // 0. Cinematic Winners' Stage Camera on Match Completion
    if (gamePhase === 'MATCH_OVER' || gamePhase === 'TIME_UP' || gamePhase === 'PLAYER_WON') {
      const podiumTarget = new THREE.Vector3(0, 1.9, -108.2);
      const time = performance.now() * 0.0006;
      // Gentle cinematic sweeping arc, responding smoothly to user yaw interaction
      const sweepAngle = Math.sin(time) * 0.18 + yaw.current;
      const camDist = 8.6;
      const camHeight = 3.2 + Math.sin(time * 0.6) * 0.2;

      const camX = podiumTarget.x + Math.sin(sweepAngle) * camDist;
      const camY = Math.max(1.2, camHeight + pitch.current * 3.0);
      const camZ = podiumTarget.z + Math.cos(sweepAngle) * camDist;

      const desiredPos = new THREE.Vector3(camX, camY, camZ);

      currentCameraPos.current.lerp(desiredPos, 4.0 * dt);
      camera.position.copy(currentCameraPos.current);

      currentLookAt.current.lerp(podiumTarget, 5.0 * dt);
      camera.lookAt(currentLookAt.current);
      return;
    }

    // Determine focus target (local player or spectated contestant)
    let focusX = playerPosition[0];
    let focusY = playerPosition[1];
    let focusZ = playerPosition[2];

    if (isSpectating && !isGhost) {
      const aliveRemotes = Object.values(remotePlayers).filter((p) => p.status === 'alive');
      const target = aliveRemotes.find((p) => p.id === spectateTargetId) || aliveRemotes[0];
      if (target) {
        focusX = target.position[0];
        focusY = target.position[1];
        focusZ = target.position[2];
      }
    }

    // Target look-at point: character chest/head
    const targetLookAt = new THREE.Vector3(focusX, focusY + 1.45, focusZ);

    // Desired camera position in spherical coordinates relative to target
    const distance = 4.8;
    const horizontalDist = Math.cos(pitch.current) * distance;
    const verticalDist = Math.sin(pitch.current) * distance;

    const desiredCamX = targetLookAt.x + Math.sin(yaw.current) * horizontalDist;
    const desiredCamY = Math.max(0.6, targetLookAt.y + verticalDist);
    const desiredCamZ = targetLookAt.z + Math.cos(yaw.current) * horizontalDist;

    const desiredPos = new THREE.Vector3(desiredCamX, desiredCamY, desiredCamZ);

    // Epsilon sleep: skip redundant matrix updates when stationary (PERF-002)
    const posDistSq = currentCameraPos.current.distanceToSquared(desiredPos);
    const lookDistSq = currentLookAt.current.distanceToSquared(targetLookAt);

    if (posDistSq > 0.00001) {
      currentCameraPos.current.lerp(desiredPos, 12 * dt);
      camera.position.copy(currentCameraPos.current);
    }
    if (lookDistSq > 0.00001) {
      currentLookAt.current.lerp(targetLookAt, 14 * dt);
      camera.lookAt(currentLookAt.current);
    }
  });

  return null;
};
