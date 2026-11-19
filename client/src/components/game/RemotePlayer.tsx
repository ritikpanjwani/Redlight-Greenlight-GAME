import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import type { RemotePlayerState } from '../../types';
import {
  createTracksuitTexture,
  releaseTracksuitTexture,
  createBloodSplatterTexture,
  releaseBloodSplatterTexture,
} from '../../utils/textures';

interface RemotePlayerProps {
  player: RemotePlayerState;
}

export const RemotePlayer: React.FC<RemotePlayerProps> = ({ player }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Procedural PBR Textures
  const tracksuitTexture = useMemo(() => createTracksuitTexture(), []);
  const bloodSplatterTexture = useMemo(() => createBloodSplatterTexture(), []);

  useEffect(() => {
    return () => {
      releaseTracksuitTexture();
      releaseBloodSplatterTexture();
    };
  }, []);

  // Smooth transform interpolation targets
  const currentPos = useRef(new THREE.Vector3(player.position[0], player.position[1], player.position[2]));
  const currentRot = useRef(player.rotation);
  const animTime = useRef(0);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);

    // 1. Interpolate position smoothly with exponential decay (NET-004)
    const targetPos = new THREE.Vector3(player.position[0], player.position[1], player.position[2]);
    const posBlend = 1.0 - Math.exp(-18 * dt);
    currentPos.current.lerp(targetPos, posBlend);
    if (rootRef.current) {
      rootRef.current.position.copy(currentPos.current);
      rootRef.current.rotation.set(0, 0, 0);
    }

    // 2. Interpolate yaw rotation smoothly without wrap-around stutter (NET-004)
    let diff = player.rotation - currentRot.current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const rotBlend = 1.0 - Math.exp(-20 * dt);
    currentRot.current += diff * rotBlend;

    if (bodyRef.current && player.status !== 'eliminated') {
      bodyRef.current.position.set(0, 0, 0);
      bodyRef.current.rotation.set(0, currentRot.current, 0);
    }

    // 3. Procedural animations based on remote player state
    if (player.status === 'eliminated') {
      // Rapid crumple collapse posture on sniper elimination
      if (bodyRef.current) {
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.22, 18 * dt);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -Math.PI / 2 + 0.15, 18 * dt);
        bodyRef.current.rotation.z = THREE.MathUtils.lerp(bodyRef.current.rotation.z, 0.35, 16 * dt);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.x = 1.2;
      if (rightArmRef.current) rightArmRef.current.rotation.x = 0.9;
      if (leftLegRef.current) leftLegRef.current.rotation.x = -0.3;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0.4;
    } else if (player.status === 'finished') {
      // Victorious celebration in safe zone
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(clock.getElapsedTime() * 4) * 0.05;
        torsoRef.current.rotation.set(0, 0, 0);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.set(2.4, 0, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(2.4, 0, 0);
      if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);
    } else if (player.interaction_role === 'attacker') {
      // Attacker holding contestant forward posture
      if (leftArmRef.current) leftArmRef.current.rotation.set(-1.4, 0.2, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(-1.4, -0.2, 0);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.25, 12 * dt);
        torsoRef.current.rotation.y = 0;
        torsoRef.current.rotation.z = 0;
      }
    } else if (player.interaction_role === 'target') {
      // Restrained target posture
      const struggle = Math.sin(clock.getElapsedTime() * 16) * 0.05;
      if (leftArmRef.current) leftArmRef.current.rotation.set(0.65, 0.25, -0.2);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.65, -0.25, 0.2);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, -0.15 + struggle, 12 * dt);
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 12) * 0.2;
      }
    } else if (player.interaction_role === 'stumbling') {
      // Stumbling off-balance posture
      const t = clock.getElapsedTime();
      if (leftArmRef.current) leftArmRef.current.rotation.set(-1.1 + Math.sin(t * 22) * 0.6, 0.4, 0.3);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.5 + Math.cos(t * 22) * 0.6, -0.4, -0.3);
      if (leftLegRef.current) leftLegRef.current.rotation.set(Math.sin(t * 25) * 0.7, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-Math.sin(t * 25) * 0.7, 0, 0);
      if (torsoRef.current) {
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.45, 16 * dt);
      }
    } else if (player.speed > 0.2) {
      // Continuous speed-normalized gait cycle matching local player
      const speedNorm = Math.min(1.0, player.speed / 10.4);
      const strideFrequency = 8.5 + speedNorm * 9.0;
      animTime.current += dt * strideFrequency;

      const legSwing = Math.sin(animTime.current);
      const maxLegAngle = 0.48 + speedNorm * 0.38;
      const maxArmAngle = 0.45 + speedNorm * 0.45;

      if (leftLegRef.current) leftLegRef.current.rotation.set(legSwing * maxLegAngle, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-legSwing * maxLegAngle, 0, 0);

      const armFlex = 0.12 + speedNorm * 0.28;
      if (leftArmRef.current) leftArmRef.current.rotation.set(-legSwing * maxArmAngle, 0, -armFlex);
      if (rightArmRef.current) rightArmRef.current.rotation.set(legSwing * maxArmAngle, 0, armFlex);

      if (torsoRef.current) {
        const targetForwardLean = 0.07 + speedNorm * 0.16;
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetForwardLean, 12 * dt);
        torsoRef.current.rotation.y = Math.sin(animTime.current) * (0.02 + speedNorm * 0.04);
        torsoRef.current.rotation.z = 0;
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(animTime.current)) * (0.05 + speedNorm * 0.05);
      }
    } else {
      // Idle breathing cycle
      animTime.current += dt * 3.0;
      const breathBob = Math.sin(animTime.current) * 0.03;

      if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);

      if (leftArmRef.current) leftArmRef.current.rotation.set(Math.sin(animTime.current * 0.5) * 0.08, 0, 0);
      if (rightArmRef.current) rightArmRef.current.rotation.set(-Math.sin(animTime.current * 0.5) * 0.08, 0, 0);

      if (torsoRef.current) {
        torsoRef.current.rotation.set(0, 0, 0);
        torsoRef.current.position.y = 1.05 + breathBob;
      }
    }
  });

  const isEliminated = player.status === 'eliminated';
  const isFinished = player.status === 'finished';

  return (
    <group ref={rootRef} position={[player.position[0], player.position[1], player.position[2]]}>
      {/* Dynamic Player Shadow Disk on Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.4} transparent />
      </mesh>

      {/* Overhead Floating Nametag (Billboards to Camera) */}
      <group position={[0, 2.15, 0]}>
        <Text
          fontSize={0.2}
          color={isEliminated ? '#ef4444' : isFinished ? '#10b981' : '#f8fafc'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.02}
          outlineColor="#000000"
        >
          {`${player.name} [#${String(player.number).padStart(3, '0')}]`}
        </Text>
        {isEliminated && (
          <Text
            position={[0, -0.22, 0]}
            fontSize={0.14}
            color="#ef4444"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.02}
            outlineColor="#000000"
          >
            [ELIMINATED]
          </Text>
        )}
        {isFinished && (
          <Text
            position={[0, -0.22, 0]}
            fontSize={0.14}
            color="#10b981"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.02}
            outlineColor="#000000"
          >
            {`[FINISHED #${player.finish_rank || 1}]`}
          </Text>
        )}
      </group>

      {/* Dynamic Player Shadow Disk on Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.42} transparent />
      </mesh>

      {/* Elimination Blood Pool on Sand (Panel 8 Reference) */}
      {isEliminated && (
        <group position={[0, 0.025, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.5, 2.5]} />
            <meshStandardMaterial
              map={bloodSplatterTexture}
              transparent
              opacity={0.92}
              roughness={0.12}
              metalness={0.08}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Rotating Body Hierarchy */}
      <group ref={bodyRef}>
        {/* 1. Torso & Upper Body */}
        <group ref={torsoRef} position={[0, 1.05, 0]}>
          {/* Main Contestant Tracksuit Jacket (Teal-Green with subtle variation per contestant) */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.65, 0.36]} />
            <meshStandardMaterial
              map={tracksuitTexture}
              color={isEliminated ? '#1f2937' : '#115243'}
              roughness={0.65}
              metalness={0.06}
            />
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

          {/* Front Contestant Number Badge */}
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
            {String(player.number).padStart(3, '0')}
          </Text>

          {/* Back Contestant Number Badge (Panel 5 Reference) */}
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
            {String(player.number).padStart(3, '0')}
          </Text>

          {/* Neck Collar */}
          <mesh position={[0, 0.36, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.16, 0.12, 14]} />
            <meshStandardMaterial color="#eec8a3" roughness={0.55} />
          </mesh>

          {/* Head & Natural Hair Style */}
          <group ref={headRef} position={[0, 0.54, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.22, 20, 20]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} metalness={0.02} />
            </mesh>
            <mesh position={[0, 0.08, -0.04]} castShadow>
              <sphereGeometry args={[0.23, 20, 20]} />
              <meshStandardMaterial color="#18181b" roughness={0.65} />
            </mesh>
            <mesh position={[-0.22, -0.02, 0]} rotation={[0, 0, 0.2]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.6} />
            </mesh>
            <mesh position={[0.22, -0.02, 0]} rotation={[0, 0, -0.2]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.6} />
            </mesh>
          </group>

          {/* Left Arm with White Stripe */}
          <group ref={leftArmRef} position={[-0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color={isEliminated ? '#1f2937' : '#115243'}
                roughness={0.65}
              />
            </mesh>
            <mesh position={[-0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>

          {/* Right Arm with White Stripe */}
          <group ref={rightArmRef} position={[0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial
                map={tracksuitTexture}
                color={isEliminated ? '#1f2937' : '#115243'}
                roughness={0.65}
              />
            </mesh>
            <mesh position={[0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>
        </group>

        {/* 2. Pelvis / Hips */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[0.54, 0.22, 0.32]} />
          <meshStandardMaterial
            map={tracksuitTexture}
            color={isEliminated ? '#111827' : '#0d4639'}
            roughness={0.68}
          />
        </mesh>

        {/* 3. Left Leg with White Outer Stripe & Shoes */}
        <group ref={leftLegRef} position={[-0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial
              map={tracksuitTexture}
              color={isEliminated ? '#1f2937' : '#115243'}
              roughness={0.68}
            />
          </mesh>
          <mesh position={[-0.10, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.55]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
          </mesh>
          <mesh position={[0, -0.65, 0.06]}>
            <boxGeometry args={[0.145, 0.02, 0.305]} />
            <meshStandardMaterial color="#27272a" roughness={0.6} />
          </mesh>
        </group>

        {/* 4. Right Leg with White Outer Stripe & Shoes */}
        <group ref={rightLegRef} position={[0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial
              map={tracksuitTexture}
              color={isEliminated ? '#1f2937' : '#115243'}
              roughness={0.68}
            />
          </mesh>
          <mesh position={[0.10, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.55]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
          </mesh>
          <mesh position={[0, -0.65, 0.06]}>
            <boxGeometry args={[0.145, 0.02, 0.305]} />
            <meshStandardMaterial color="#27272a" roughness={0.6} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
