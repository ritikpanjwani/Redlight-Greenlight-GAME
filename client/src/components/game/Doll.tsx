import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GAME_CONFIG, easeInOutCubic } from '../../game-logic/gameConfig';

export const Doll: React.FC = () => {
  const gamePhase = useGameStore((state) => state.gamePhase);
  const redLightTurnStartTime = useGameStore((state) => state.redLightTurnStartTime);
  const redLightWatchingDuration = useGameStore((state) => state.redLightWatchingDuration);

  // Scene node refs
  const dollRotatorRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const spotlightRef = useRef<THREE.SpotLight>(null);
  const spotlightTargetRef = useRef<THREE.Object3D>(null);
  const leftEyeMaterialRef = useRef<THREE.MeshStandardMaterial>(null);
  const rightEyeMaterialRef = useRef<THREE.MeshStandardMaterial>(null);
  const reticleMaterialRef = useRef<THREE.MeshStandardMaterial>(null);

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

        const eyeIntensity = THREE.MathUtils.lerp(0.3, 3.0, easedProgress);
        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          leftEyeMaterialRef.current.color.set('#ef4444');
          rightEyeMaterialRef.current.color.set('#ef4444');
        }
        if (reticleMaterialRef.current) {
          reticleMaterialRef.current.emissiveIntensity = THREE.MathUtils.lerp(0.2, 2.0, easedProgress);
        }
        if (headRef.current) {
          headRef.current.rotation.y = 0;
          headRef.current.rotation.z = 0;
        }
        if (spotlightRef.current) {
          spotlightRef.current.intensity = THREE.MathUtils.lerp(spotlightRef.current.intensity, 2.5, 6 * dt);
        }
      } else if (elapsedSinceTurnStart < survEnd) {
        // Phase 2: Active surveillance window facing players (2.5–3.0s total)
        currentDollRotation.current = 0;

        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = 3.0;
          rightEyeMaterialRef.current.emissiveIntensity = 3.0;
          leftEyeMaterialRef.current.color.set('#ef4444');
          rightEyeMaterialRef.current.color.set('#ef4444');
        }
        if (reticleMaterialRef.current) {
          reticleMaterialRef.current.emissiveIntensity = 2.0;
        }

        // Menacing alert micro-scan
        if (headRef.current) {
          headRef.current.rotation.y = Math.sin(elapsed * 1.8) * 0.12;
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
              6.5,
              12 * dt
            );
          } else {
            const targetX = Math.sin(elapsed * 1.8) * 14;
            spotlightTargetRef.current.position.set(targetX, 0, 32);
            spotlightRef.current.target = spotlightTargetRef.current;
            spotlightRef.current.intensity = THREE.MathUtils.lerp(
              spotlightRef.current.intensity,
              4.5,
              8 * dt
            );
            spotlightRef.current.color.set('#fef08a');
          }
        }
      } else {
        // Phase 3: Surveillance has ended! Doll smoothly turns 180° away towards tree in 400ms
        const awayElapsed = elapsedSinceTurnStart - survEnd;
        const awayProgress = Math.min(1, awayElapsed / turnAwayDur);
        const easedAway = easeInOutCubic(awayProgress);
        currentDollRotation.current = easedAway * Math.PI;

        const eyeIntensity = THREE.MathUtils.lerp(3.0, 0.3, easedAway);
        if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
          leftEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMaterialRef.current.emissiveIntensity = eyeIntensity;
          leftEyeMaterialRef.current.color.set('#d97706');
          rightEyeMaterialRef.current.color.set('#d97706');
        }
        if (reticleMaterialRef.current) {
          reticleMaterialRef.current.emissiveIntensity = THREE.MathUtils.lerp(2.0, 0.2, easedAway);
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

      if (dollRotatorRef.current) {
        dollRotatorRef.current.rotation.y = Math.PI;
      }

      // Singing / Humming natural animation when turned away (Green Light)
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(elapsed * 2.2) * 0.08;
        headRef.current.rotation.z = Math.sin(elapsed * 3.5) * 0.06;
      }

      // Dimmed spotlight
      if (spotlightRef.current) {
        spotlightRef.current.intensity = THREE.MathUtils.lerp(
          spotlightRef.current.intensity,
          0.4,
          4 * dt
        );
      }

      // Eye sensors dim to calm amber
      if (leftEyeMaterialRef.current && rightEyeMaterialRef.current) {
        leftEyeMaterialRef.current.emissiveIntensity = 0.3;
        rightEyeMaterialRef.current.emissiveIntensity = 0.3;
        leftEyeMaterialRef.current.color.set('#d97706');
        rightEyeMaterialRef.current.color.set('#d97706');
      }
      if (reticleMaterialRef.current) {
        reticleMaterialRef.current.emissiveIntensity = 0.2;
      }
    }
  });

  return (
    <group position={[0, 0, GAME_CONFIG.DOLL_Z]}>
      {/* 1. Large Stylized Dead Ancient Tree Behind Doll */}
      <group position={[0, 0, -3]}>
        <mesh position={[0, 7, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.6, 2.8, 14, 10]} />
          <meshStandardMaterial color="#2d251e" roughness={0.95} />
        </mesh>
        <mesh position={[-3.5, 12, 0.5]} rotation={[0, 0, 0.7]} castShadow>
          <cylinderGeometry args={[0.7, 1.2, 8, 8]} />
          <meshStandardMaterial color="#241d18" roughness={0.95} />
        </mesh>
        <mesh position={[3.5, 12.5, 0]} rotation={[0, 0, -0.65]} castShadow>
          <cylinderGeometry args={[0.7, 1.2, 9, 8]} />
          <meshStandardMaterial color="#241d18" roughness={0.95} />
        </mesh>
        <mesh position={[0, 16, -1]} rotation={[0.4, 0, 0]} castShadow>
          <cylinderGeometry args={[0.5, 0.9, 7, 8]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
        <mesh position={[-6, 14, 1]} rotation={[0, 0.5, 0.9]} castShadow>
          <cylinderGeometry args={[0.3, 0.6, 6, 6]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
        <mesh position={[6, 14, 0.5]} rotation={[0, -0.4, -0.8]} castShadow>
          <cylinderGeometry args={[0.3, 0.6, 6, 6]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
      </group>

      {/* 2. Elevated Octagonal Stone Pedestal */}
      <mesh position={[0, 0.6, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[3.2, 3.6, 1.2, 8]} />
        <meshStandardMaterial color="#334155" roughness={0.8} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.25, 0]} receiveShadow>
        <cylinderGeometry args={[2.9, 2.9, 0.1, 8]} />
        <meshStandardMaterial color="#b45309" roughness={0.4} metalness={0.7} />
      </mesh>

      {/* 3. The Surveillance Automaton Doll (Smoothly Rotates around Y) */}
      <group ref={dollRotatorRef} position={[0, 1.3, 0]} rotation={[0, Math.PI, 0]}>
        {/* Doll Base / Lower Boots */}
        <mesh position={[-0.55, 0.6, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.35, 1.2, 12]} />
          <meshStandardMaterial color="#1e1b18" roughness={0.6} />
        </mesh>
        <mesh position={[0.55, 0.6, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.35, 1.2, 12]} />
          <meshStandardMaterial color="#1e1b18" roughness={0.6} />
        </mesh>

        {/* Legs / Stockings */}
        <mesh position={[-0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.28, 1.0, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
        <mesh position={[0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.28, 1.0, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>

        {/* Stylized Crimson & Gold Automaton Dress / Chassis */}
        <mesh position={[0, 2.6, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.7, 1.6, 1.6, 16]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.5} metalness={0.3} />
        </mesh>

        {/* Dress Trim */}
        <mesh position={[0, 1.85, 0]}>
          <cylinderGeometry args={[1.62, 1.62, 0.1, 16]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.3} metalness={0.8} />
        </mesh>

        {/* Upper Torso / Brass Armor */}
        <mesh position={[0, 3.8, 0]} castShadow>
          <cylinderGeometry args={[0.65, 0.7, 1.0, 16]} />
          <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
        </mesh>

        {/* Chest Optical Reactor Core */}
        <mesh position={[0, 3.85, 0.68]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.1, 16]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.8} />
        </mesh>

        {/* Left Arm */}
        <group position={[-0.95, 3.8, 0]}>
          <mesh position={[0, -0.7, 0]} rotation={[0, 0, -0.15]} castShadow>
            <cylinderGeometry args={[0.18, 0.15, 1.4, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[-0.1, -1.5, 0]} castShadow>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group position={[0.95, 3.8, 0]}>
          <mesh position={[0, -0.7, 0]} rotation={[0, 0, 0.15]} castShadow>
            <cylinderGeometry args={[0.18, 0.15, 1.4, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[0.1, -1.5, 0]} castShadow>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
        </group>

        {/* Neck Column */}
        <mesh position={[0, 4.45, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.28, 0.5, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>

        {/* 4. Articulated Surveillance Head */}
        <group ref={headRef} position={[0, 5.2, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.7, 24, 24]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.25} metalness={0.1} />
          </mesh>

          <mesh position={[0, 0.25, -0.1]} castShadow>
            <sphereGeometry args={[0.74, 20, 20]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.2} />
          </mesh>

          {/* Left Surveillance Sensor Eye */}
          <mesh position={[-0.24, 0.08, 0.62]}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshStandardMaterial
              ref={leftEyeMaterialRef}
              color="#dc2626"
              emissive="#ef4444"
              emissiveIntensity={1.5}
              roughness={0.2}
            />
          </mesh>

          {/* Right Surveillance Sensor Eye */}
          <mesh position={[0.24, 0.08, 0.62]}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshStandardMaterial
              ref={rightEyeMaterialRef}
              color="#dc2626"
              emissive="#ef4444"
              emissiveIntensity={1.5}
              roughness={0.2}
            />
          </mesh>

          {/* Forehead Targeting Reticle */}
          <mesh position={[0, 0.42, 0.63]}>
            <circleGeometry args={[0.07, 16]} />
            <meshStandardMaterial
              ref={reticleMaterialRef}
              color="#fbbf24"
              emissive="#fbbf24"
              emissiveIntensity={1.0}
            />
          </mesh>
        </group>
      </group>

      {/* 5. Overhead Scanning Spotlight */}
      <object3D ref={spotlightTargetRef} position={[0, 0, 75]} />
      <spotLight
        ref={spotlightRef}
        position={[0, 11, 4]}
        intensity={2.2}
        color="#fef08a"
        angle={0.36}
        penumbra={0.65}
        distance={175}
        castShadow
        shadow-bias={-0.001}
      />
    </group>
  );
};
