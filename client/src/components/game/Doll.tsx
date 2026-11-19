import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GAME_CONFIG, easeInOutCubic } from '../../game-logic/gameConfig';
import { PinkGuard } from './PinkGuard';
import {
  createTreeBarkTexture,
  releaseTreeBarkTexture,
  createTreeBarkNormalMap,
  releaseTreeBarkNormalMap,
} from '../../utils/textures';

export const Doll: React.FC = () => {
  const gamePhase = useGameStore((state) => state.gamePhase);
  const redLightTurnStartTime = useGameStore((state) => state.redLightTurnStartTime);
  const redLightWatchingDuration = useGameStore((state) => state.redLightWatchingDuration);

  // Scene node refs
  const dollRotatorRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const eyeBeamsRef = useRef<THREE.Group>(null);
  const spotlightRef = useRef<THREE.SpotLight>(null);
  const spotlightTargetRef = useRef<THREE.Object3D>(null);
  const leftEyeMaterialRef = useRef<THREE.MeshStandardMaterial>(null);
  const rightEyeMaterialRef = useRef<THREE.MeshStandardMaterial>(null);
  const leftCheekRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightCheekRef = useRef<THREE.MeshBasicMaterial>(null);

  // Tree PBR textures
  const treeBarkTexture = useMemo(() => createTreeBarkTexture(), []);
  const treeBarkNormalMap = useMemo(() => createTreeBarkNormalMap(), []);

  useEffect(() => {
    return () => {
      releaseTreeBarkTexture();
      releaseTreeBarkNormalMap();
    };
  }, []);

  // Rotation animation state
  // 0 = Facing South (towards contestants)
  // Math.PI = Facing North (away towards the tree)
  const currentDollRotation = useRef(Math.PI);

  useFrame(({ clock }, delta) => {
    const elapsed = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    // Determine target rotation based on game phase
    const isRedPhase =
      gamePhase === 'RED_LIGHT' ||
      gamePhase === 'PLAYER_ELIMINATED' ||
      gamePhase === 'TIME_UP';

    if (isRedPhase) {
      // Frame-rate independent turn progress derived from authoritative timestamp (DOLL-001)
      const elapsedSinceTurnStart = redLightTurnStartTime > 0
        ? Math.max(0, (performance.now() - redLightTurnStartTime) / 1000)
        : 0;
      const turnTowardsDur = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 0.30s (300ms)
      const watchingDur = redLightWatchingDuration || 2.75;
      const survEnd = turnTowardsDur + watchingDur;
      const turnAwayDur = GAME_CONFIG.DOLL_TURN_AWAY_DURATION_SECONDS; // 0.40s (400ms)

      if (elapsedSinceTurnStart < turnTowardsDur) {
        // Phase 1: Rapid 300ms 180° turn towards contestants using cubic easing
        const turnProgress = Math.min(1, elapsedSinceTurnStart / turnTowardsDur);
        const easedProgress = easeInOutCubic(turnProgress);
        currentDollRotation.current = Math.PI - easedProgress * Math.PI;

        if (eyeBeamsRef.current) eyeBeamsRef.current.visible = false;
        const eyeIntensity = THREE.MathUtils.lerp(0.3, 3.5, easedProgress);
        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          leftEyeMaterialRef.current.color.set('#ef4444');
          rightEyeMaterialRef.current.color.set('#ef4444');
        }
        if (headRef.current) {
          headRef.current.rotation.y = 0;
          headRef.current.rotation.z = 0;
        }
        if (spotlightRef.current) {
          spotlightRef.current.intensity = THREE.MathUtils.lerp(spotlightRef.current.intensity, 3.0, 8 * dt);
        }
      } else if (elapsedSinceTurnStart < survEnd) {
        // Phase 2: Active surveillance window facing players (2.5–3.0s total)
        currentDollRotation.current = 0;
        if (eyeBeamsRef.current) eyeBeamsRef.current.visible = true;

        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = 3.5;
          rightEyeMaterialRef.current.emissiveIntensity = 3.5;
          leftEyeMaterialRef.current.color.set('#ef4444');
          rightEyeMaterialRef.current.color.set('#ef4444');
        }

        // Menacing alert micro-scan side to side
        if (headRef.current) {
          headRef.current.rotation.y = Math.sin(elapsed * 2.2) * 0.12;
          headRef.current.rotation.z = 0;
        }

        // Spotlight tracking scan across player field or laser convergence on eliminated contestant (DOLL-002)
        if (spotlightTargetRef.current && spotlightRef.current) {
          if (gamePhase === 'PLAYER_ELIMINATED') {
            const pPos = useGameStore.getState().playerPosition;
            spotlightTargetRef.current.position.set(pPos[0], pPos[1], pPos[2]);
            spotlightRef.current.target = spotlightTargetRef.current;
            spotlightRef.current.color.set('#ef4444');
            spotlightRef.current.intensity = THREE.MathUtils.lerp(
              spotlightRef.current.intensity,
              7.0,
              12 * dt
            );
          } else {
            const targetX = Math.sin(elapsed * 2.0) * 16;
            spotlightTargetRef.current.position.set(targetX, 0, 32);
            spotlightRef.current.target = spotlightTargetRef.current;
            spotlightRef.current.intensity = THREE.MathUtils.lerp(
              spotlightRef.current.intensity,
              4.5,
              8 * dt
            );
            spotlightRef.current.color.set('#fffbeb');
          }
        }
      } else {
        // Phase 3: Surveillance has ended! Doll smoothly turns 180° away towards tree in 400ms
        if (eyeBeamsRef.current) eyeBeamsRef.current.visible = false;
        const awayElapsed = elapsedSinceTurnStart - survEnd;
        const awayProgress = Math.min(1, awayElapsed / turnAwayDur);
        const easedAway = easeInOutCubic(awayProgress);
        currentDollRotation.current = easedAway * Math.PI;

        const eyeIntensity = THREE.MathUtils.lerp(3.5, 0.2, easedAway);
        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          leftEyeMaterialRef.current.color.set('#27272a');
          rightEyeMaterialRef.current.color.set('#27272a');
        }
        if (headRef.current) {
          headRef.current.rotation.y = 0;
          headRef.current.rotation.z = 0;
        }
        if (spotlightRef.current) {
          spotlightRef.current.intensity = THREE.MathUtils.lerp(spotlightRef.current.intensity, 0.4, 6 * dt);
        }
      }

      if (dollRotatorRef.current) {
        dollRotatorRef.current.rotation.y = currentDollRotation.current;
      }
    } else {
      // GREEN LIGHT: Doll strictly faces tree (Math.PI)
      currentDollRotation.current = Math.PI;
      if (eyeBeamsRef.current) eyeBeamsRef.current.visible = false;

      if (dollRotatorRef.current) {
        dollRotatorRef.current.rotation.y = Math.PI;
      }

      // Singing rhythmic natural head bob and sway when turned away (Green Light)
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(elapsed * 2.4) * 0.10;
        headRef.current.rotation.z = Math.sin(elapsed * 3.6) * 0.05;
      }

      // Dimmed spotlight during chant
      if (spotlightRef.current) {
        spotlightRef.current.intensity = THREE.MathUtils.lerp(
          spotlightRef.current.intensity,
          0.3,
          4 * dt
        );
      }

      // Eye sensors dim to natural dark eyes
      if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
        leftEyeMaterialRef.current.emissiveIntensity = 0.1;
        rightEyeMaterialRef.current.emissiveIntensity = 0.1;
        leftEyeMaterialRef.current.color.set('#18181b');
        rightEyeMaterialRef.current.color.set('#18181b');
      }
    }
  });

  return (
    <group position={[0, 0, GAME_CONFIG.DOLL_Z]}>
      {/* 1. Large Realistic Gnarled Eerie Ancient Tree beside/behind the Doll (Panel 1, 2, 3 Reference) */}
      <group position={[0.6, 0, -2.6]}>
        {/* Base Trunk Roots gripping the sand */}
        <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.2, 3.4, 3.6, 14]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            normalMap={treeBarkNormalMap}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            color="#3a271c"
            roughness={0.92}
          />
        </mesh>
        {/* Main Gnarled Trunk */}
        <mesh position={[0.2, 5.2, 0]} rotation={[0.08, 0.2, -0.05]} castShadow receiveShadow>
          <cylinderGeometry args={[1.7, 2.2, 4.0, 14]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            normalMap={treeBarkNormalMap}
            normalScale={new THREE.Vector2(1.2, 1.2)}
            color="#342217"
            roughness={0.92}
          />
        </mesh>
        {/* Mid Trunk Twist */}
        <mesh position={[0.4, 8.8, -0.1]} rotation={[-0.1, -0.15, 0.1]} castShadow receiveShadow>
          <cylinderGeometry args={[1.3, 1.7, 4.2, 12]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            normalMap={treeBarkNormalMap}
            normalScale={new THREE.Vector2(1.0, 1.0)}
            color="#2e1d13"
            roughness={0.94}
          />
        </mesh>
        {/* Upper Trunk Bough Fork */}
        <mesh position={[0.6, 12.2, -0.2]} castShadow receiveShadow>
          <cylinderGeometry args={[1.0, 1.3, 3.6, 12]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            normalMap={treeBarkNormalMap}
            color="#281910"
            roughness={0.94}
          />
        </mesh>

        {/* Primary Spreading Bare Branches reaching high across the sky */}
        {/* Major Left Spreading Bough */}
        <mesh position={[-3.2, 12.5, 0.4]} rotation={[0.2, 0.3, 0.75]} castShadow>
          <cylinderGeometry args={[0.6, 1.0, 7.5, 10]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#24160e"
            roughness={0.94}
          />
        </mesh>
        <mesh position={[-6.2, 15.2, 0.8]} rotation={[0.1, 0.4, 1.05]} castShadow>
          <cylinderGeometry args={[0.35, 0.6, 5.5, 8]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#20130c"
            roughness={0.95}
          />
        </mesh>

        {/* Major Right Spreading Bough */}
        <mesh position={[3.6, 13.0, -0.2]} rotation={[-0.1, -0.2, -0.72]} castShadow>
          <cylinderGeometry args={[0.6, 1.0, 8.0, 10]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#24160e"
            roughness={0.94}
          />
        </mesh>
        <mesh position={[6.8, 15.8, -0.4]} rotation={[-0.15, -0.3, -0.98]} castShadow>
          <cylinderGeometry args={[0.35, 0.6, 6.0, 8]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#20130c"
            roughness={0.95}
          />
        </mesh>

        {/* High Center Spreading Branches */}
        <mesh position={[0.8, 15.6, -1.0]} rotation={[0.45, 0.1, 0.15]} castShadow>
          <cylinderGeometry args={[0.45, 0.8, 5.8, 10]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#1d110a"
            roughness={0.95}
          />
        </mesh>
        <mesh position={[1.4, 18.8, -1.8]} rotation={[0.65, 0.2, -0.2]} castShadow>
          <cylinderGeometry args={[0.25, 0.45, 4.5, 8]} />
          <meshStandardMaterial
            map={treeBarkTexture}
            color="#1a0f09"
            roughness={0.95}
          />
        </mesh>

        {/* Additional Eerie Crown Branches (Panel 2 Silhouette) */}
        <mesh position={[-4.0, 16.5, -0.5]} rotation={[0.5, 0.1, 0.5]} castShadow>
          <cylinderGeometry args={[0.2, 0.4, 4.2, 8]} />
          <meshStandardMaterial color="#1a0f09" roughness={0.95} />
        </mesh>
        <mesh position={[4.5, 17.2, 0.6]} rotation={[-0.3, -0.2, -0.6]} castShadow>
          <cylinderGeometry args={[0.2, 0.4, 4.2, 8]} />
          <meshStandardMaterial color="#1a0f09" roughness={0.95} />
        </mesh>
      </group>

      {/* 2. Elevated Stone Pedestal Platform in the Sand */}
      <mesh position={[0, 0.35, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.8, 3.2, 0.7, 16]} />
        <meshStandardMaterial color="#475569" roughness={0.8} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.75, 0]} receiveShadow>
        <cylinderGeometry args={[2.5, 2.5, 0.1, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.6} />
      </mesh>

      {/* 3. The Giant Animatronic Schoolgirl Doll Young-hee (Panel 1, 3, 7 Reference) */}
      <group ref={dollRotatorRef} position={[0, 0.8, 0]} rotation={[0, Math.PI, 0]}>
        {/* Glossy Black Mary-Jane Strap Shoes */}
        <group position={[-0.55, 0, 0]}>
          <mesh position={[0, 0.18, 0.08]} castShadow>
            <boxGeometry args={[0.38, 0.24, 0.62]} />
            <meshStandardMaterial color="#09090b" roughness={0.25} metalness={0.1} />
          </mesh>
          {/* Mary-Jane Buckle Strap */}
          <mesh position={[0, 0.31, 0.05]}>
            <boxGeometry args={[0.39, 0.06, 0.12]} />
            <meshStandardMaterial color="#18181b" roughness={0.3} />
          </mesh>
        </group>
        <group position={[0.55, 0, 0]}>
          <mesh position={[0, 0.18, 0.08]} castShadow>
            <boxGeometry args={[0.38, 0.24, 0.62]} />
            <meshStandardMaterial color="#09090b" roughness={0.25} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.31, 0.05]}>
            <boxGeometry args={[0.39, 0.06, 0.12]} />
            <meshStandardMaterial color="#18181b" roughness={0.3} />
          </mesh>
        </group>

        {/* White Knee-High Socks */}
        <mesh position={[-0.55, 0.85, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.25, 1.2, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
        <mesh position={[0.55, 0.85, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.25, 1.2, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>

        {/* Exposed Porcelain Knees & Lower Thighs */}
        <mesh position={[-0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.27, 0.65, 16]} />
          <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
        </mesh>
        <mesh position={[0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.27, 0.65, 16]} />
          <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
        </mesh>

        {/* Vibrant Orange Pinafore Skirt (Pleated / Flared A-line) */}
        <mesh position={[0, 2.65, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.85, 1.85, 1.8, 20]} />
          <meshStandardMaterial color="#ea580c" roughness={0.65} metalness={0.05} />
        </mesh>

        {/* Orange Pinafore Waistband */}
        <mesh position={[0, 3.48, 0]}>
          <cylinderGeometry args={[0.88, 0.88, 0.16, 20]} />
          <meshStandardMaterial color="#c2410c" roughness={0.6} />
        </mesh>

        {/* Warm Yellow Polo Shirt (Under Pinafore) */}
        <mesh position={[0, 3.95, 0]} castShadow>
          <cylinderGeometry args={[0.78, 0.84, 1.0, 18]} />
          <meshStandardMaterial color="#facc15" roughness={0.6} />
        </mesh>

        {/* Orange Pinafore Front Square Bib */}
        <mesh position={[0, 3.95, 0.72]} castShadow>
          <boxGeometry args={[1.05, 0.85, 0.1]} />
          <meshStandardMaterial color="#ea580c" roughness={0.65} />
        </mesh>

        {/* Pinafore Shoulder Straps over the Yellow Shirt */}
        <mesh position={[-0.38, 4.1, 0.1]} rotation={[0.15, 0, 0]} castShadow>
          <boxGeometry args={[0.24, 0.95, 0.82]} />
          <meshStandardMaterial color="#ea580c" roughness={0.65} />
        </mesh>
        <mesh position={[0.38, 4.1, 0.1]} rotation={[0.15, 0, 0]} castShadow>
          <boxGeometry args={[0.24, 0.95, 0.82]} />
          <meshStandardMaterial color="#ea580c" roughness={0.65} />
        </mesh>

        {/* White Rounded Peter-Pan Collar on Yellow Shirt */}
        <mesh position={[-0.24, 4.45, 0.25]} rotation={[0.2, 0, -0.3]}>
          <boxGeometry args={[0.38, 0.08, 0.32]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
        <mesh position={[0.24, 4.45, 0.25]} rotation={[0.2, 0, 0.3]}>
          <boxGeometry args={[0.38, 0.08, 0.32]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>

        {/* Yellow Short Sleeves */}
        <mesh position={[-0.92, 4.05, 0]} rotation={[0, 0, -0.25]} castShadow>
          <cylinderGeometry args={[0.26, 0.24, 0.65, 14]} />
          <meshStandardMaterial color="#facc15" roughness={0.6} />
        </mesh>
        <mesh position={[0.92, 4.05, 0]} rotation={[0, 0, 0.25]} castShadow>
          <cylinderGeometry args={[0.26, 0.24, 0.65, 14]} />
          <meshStandardMaterial color="#facc15" roughness={0.6} />
        </mesh>

        {/* Animatronic Mannequin Ball Joints on Arms (Iconic Show Detail - Panel 1 & 3) */}
        {/* Left Arm with Exposed Ball Joints */}
        <group position={[-1.05, 3.6, 0]}>
          {/* Upper Arm Porcelain Cylinder */}
          <mesh position={[0, -0.35, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.16, 0.7, 12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
          {/* Elbow Ball Joint */}
          <mesh position={[0, -0.75, 0]} castShadow>
            <sphereGeometry args={[0.18, 14, 14]} />
            <meshStandardMaterial color="#eddcd2" roughness={0.3} metalness={0.1} />
          </mesh>
          {/* Forearm Porcelain Cylinder */}
          <mesh position={[0, -1.15, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.14, 0.7, 12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
          {/* Wrist Ball Joint */}
          <mesh position={[0, -1.55, 0]} castShadow>
            <sphereGeometry args={[0.14, 12, 12]} />
            <meshStandardMaterial color="#eddcd2" roughness={0.3} />
          </mesh>
          {/* Porcelain Hand with Sculpted Fingers */}
          <mesh position={[0, -1.75, 0.04]} castShadow>
            <boxGeometry args={[0.18, 0.28, 0.12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
        </group>

        {/* Right Arm with Exposed Ball Joints */}
        <group position={[1.05, 3.6, 0]}>
          <mesh position={[0, -0.35, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.16, 0.7, 12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.75, 0]} castShadow>
            <sphereGeometry args={[0.18, 14, 14]} />
            <meshStandardMaterial color="#eddcd2" roughness={0.3} metalness={0.1} />
          </mesh>
          <mesh position={[0, -1.15, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.14, 0.7, 12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
          <mesh position={[0, -1.55, 0]} castShadow>
            <sphereGeometry args={[0.14, 12, 12]} />
            <meshStandardMaterial color="#eddcd2" roughness={0.3} />
          </mesh>
          <mesh position={[0, -1.75, 0.04]} castShadow>
            <boxGeometry args={[0.18, 0.28, 0.12]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
          </mesh>
        </group>

        {/* Neck */}
        <mesh position={[0, 4.6, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.28, 0.45, 16]} />
          <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
        </mesh>

        {/* 4. Realistic Korean Schoolgirl Porcelain Head Young-hee (Panel 1, 3, 7 Reference) */}
        <group ref={headRef} position={[0, 5.35, 0]}>
          {/* Pale Porcelain Head with Chubby Doll Cheeks */}
          <mesh castShadow>
            <sphereGeometry args={[0.78, 28, 28]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.35} metalness={0.05} />
          </mesh>

          {/* Rosy Pink Cheek Blush (Left & Right) */}
          <mesh position={[-0.42, -0.05, 0.65]} rotation={[0, -0.35, 0]}>
            <circleGeometry args={[0.16, 16]} />
            <meshBasicMaterial ref={leftCheekRef} color="#fb7185" transparent opacity={0.6} />
          </mesh>
          <mesh position={[0.42, -0.05, 0.65]} rotation={[0, 0.35, 0]}>
            <circleGeometry args={[0.16, 16]} />
            <meshBasicMaterial ref={rightCheekRef} color="#fb7185" transparent opacity={0.6} />
          </mesh>

          {/* Petite Doll Lips */}
          <mesh position={[0, -0.22, 0.74]}>
            <boxGeometry args={[0.18, 0.07, 0.05]} />
            <meshStandardMaterial color="#e11d48" roughness={0.3} />
          </mesh>

          {/* Neat Straight Black Fringe / Bangs across Forehead */}
          <mesh position={[0, 0.38, 0.58]} rotation={[-0.15, 0, 0]} castShadow>
            <boxGeometry args={[1.05, 0.42, 0.35]} />
            <meshStandardMaterial color="#171717" roughness={0.5} />
          </mesh>
          {/* Black Hair Back Skull Cap */}
          <mesh position={[0, 0.12, -0.15]} castShadow>
            <sphereGeometry args={[0.82, 24, 24]} />
            <meshStandardMaterial color="#171717" roughness={0.5} />
          </mesh>

          {/* Left Side Ponytail / Pigtail with Purple Bobble Scrunchie (Panel 1 & 7 Reference) */}
          <group position={[-0.78, 0.1, -0.15]}>
            {/* Purple Scrunchie Bobble */}
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.14, 0.06, 12, 18]} />
              <meshStandardMaterial color="#9333ea" roughness={0.4} />
            </mesh>
            {/* Tapering Black Hair Ponytail */}
            <mesh position={[-0.15, -0.65, 0]} rotation={[0, 0, 0.22]} castShadow>
              <coneGeometry args={[0.22, 1.25, 14]} />
              <meshStandardMaterial color="#171717" roughness={0.5} />
            </mesh>
          </group>

          {/* Right Side Ponytail / Pigtail with Purple Bobble Scrunchie (Panel 1 & 7 Reference) */}
          <group position={[0.78, 0.1, -0.15]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.14, 0.06, 12, 18]} />
              <meshStandardMaterial color="#9333ea" roughness={0.4} />
            </mesh>
            <mesh position={[0.15, -0.65, 0]} rotation={[0, 0, -0.22]} castShadow>
              <coneGeometry args={[0.22, 1.25, 14]} />
              <meshStandardMaterial color="#171717" roughness={0.5} />
            </mesh>
          </group>

          {/* Almond-Shaped Surveillance Camera Eyes */}
          {/* Left Eye: Almond Base + Camera Scanner Iris */}
          <group position={[-0.26, 0.08, 0.70]}>
            <mesh>
              <sphereGeometry args={[0.13, 16, 16]} />
              <meshStandardMaterial
                ref={leftEyeMaterialRef}
                color="#18181b"
                emissive="#ef4444"
                emissiveIntensity={0.2}
                roughness={0.15}
              />
            </mesh>
            {/* Catchlight highlight */}
            <mesh position={[-0.03, 0.04, 0.12]}>
              <circleGeometry args={[0.025, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* Right Eye: Almond Base + Camera Scanner Iris */}
          <group position={[0.26, 0.08, 0.70]}>
            <mesh>
              <sphereGeometry args={[0.13, 16, 16]} />
              <meshStandardMaterial
                ref={rightEyeMaterialRef}
                color="#18181b"
                emissive="#ef4444"
                emissiveIntensity={0.2}
                roughness={0.15}
              />
            </mesh>
            <mesh position={[-0.03, 0.04, 0.12]}>
              <circleGeometry args={[0.025, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* Dual Red Surveillance Scanning Beams from Eyes */}
          <group ref={eyeBeamsRef} visible={false}>
            <mesh position={[-0.26, -1.8, 4.2]} rotation={[0.42, 0.05, 0]}>
              <coneGeometry args={[0.9, 8.5, 12, 1, true]} />
              <meshBasicMaterial
                color="#ef4444"
                transparent
                opacity={0.16}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0.26, -1.8, 4.2]} rotation={[0.42, -0.05, 0]}>
              <coneGeometry args={[0.9, 8.5, 12, 1, true]} />
              <meshBasicMaterial
                color="#ef4444"
                transparent
                opacity={0.16}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* 5. Pink Uniform Guards Stationed beside Doll and Tree (Panel 2, 3, 7 Reference) */}
      {/* Left Pink Guard (Circle Mask) */}
      <PinkGuard position={[-3.2, 0, 0.4]} rotation={[0, 0.12, 0]} symbol="circle" hasRifle={true} />
      {/* Right Pink Guard (Triangle Mask) */}
      <PinkGuard position={[3.2, 0, 0.4]} rotation={[0, -0.12, 0]} symbol="triangle" hasRifle={true} />

      {/* 6. Overhead Surveillance Scanning Spotlight */}
      <object3D ref={spotlightTargetRef} position={[0, 0, 75]} />
      <spotLight
        ref={spotlightRef}
        position={[0, 11, 4]}
        intensity={2.2}
        color="#fffbeb"
        angle={0.38}
        penumbra={0.65}
        distance={180}
        castShadow
        shadow-bias={-0.001}
      />
    </group>
  );
};

