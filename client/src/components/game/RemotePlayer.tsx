import React, { useRef, useEffect, useState } from 'react';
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

  // Smooth transform interpolation targets
  const currentPos = useRef(new THREE.Vector3(player.position[0], player.position[1], player.position[2]));
  const currentRot = useRef(player.rotation);
  const animTime = useRef(0);
  const eliminationTimeRef = useRef<number | null>(null);
  const eliminationPosRef = useRef<[number, number, number] | null>(null);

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
    if (player.status === 'ghost') {
      animTime.current += dt * 3.0;
      const ghostBob = Math.sin(animTime.current * 2.8) * 0.12;
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + ghostBob;
        torsoRef.current.rotation.set(0.08, 0, 0);
      }
      if (leftArmRef.current) leftArmRef.current.rotation.set(0.35, 0.1, -0.25);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.35, -0.1, 0.25);
      if (leftLegRef.current) leftLegRef.current.rotation.set(-0.15 + Math.sin(animTime.current * 2.0) * 0.05, 0, 0.05);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-0.25 - Math.sin(animTime.current * 2.0) * 0.05, 0, -0.05);
    } else if (player.status === 'eliminated') {
      if (eliminationTimeRef.current === null) {
        eliminationTimeRef.current = performance.now();
        eliminationPosRef.current = [player.position[0], 0.025, player.position[2]];
      }

      const elapsed = (performance.now() - eliminationTimeRef.current) / 1000;

      if (elapsed < 0.22) {
        // Bullet in flight (0.0s to 0.22s) - frozen in motion
        if (bodyRef.current) {
          bodyRef.current.position.set(0, 0, 0);
        }
      } else if (elapsed < 0.45) {
        // Bullet Impact Hit Reaction (0.22s to 0.45s) - violent recoil flinch
        const recoilIntensity = Math.sin(((elapsed - 0.22) / 0.23) * Math.PI);
        if (bodyRef.current) {
          bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.08 * recoilIntensity, 24 * dt);
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -0.42 * recoilIntensity, 24 * dt);
        }
        if (torsoRef.current) torsoRef.current.rotation.x = -0.35 * recoilIntensity;
        if (headRef.current) headRef.current.rotation.x = -0.30 * recoilIntensity;
        if (leftArmRef.current) leftArmRef.current.rotation.set(0.6 * recoilIntensity, 0.2, 0.4);
        if (rightArmRef.current) rightArmRef.current.rotation.set(0.6 * recoilIntensity, -0.2, -0.4);
      } else {
        // Natural Collapse Crumple to Ground (0.45s to 1.40s)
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
      const speedNorm = Math.min(1.0, player.speed / 7.2);
      const strideFrequency = 8.5 + speedNorm * 9.5;
      animTime.current += dt * strideFrequency;

      const legSwing = Math.sin(animTime.current);
      const maxLegAngle = 0.52 + speedNorm * 0.42;
      const maxArmAngle = 0.50 + speedNorm * 0.48;

      if (leftLegRef.current) leftLegRef.current.rotation.set(legSwing * maxLegAngle, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(-legSwing * maxLegAngle, 0, 0);

      // Natural athletic arm counter-swing with bent elbows
      const armFlex = 0.32 + speedNorm * 0.40;
      if (leftArmRef.current) leftArmRef.current.rotation.set(-legSwing * maxArmAngle + 0.15, 0.08, -armFlex);
      if (rightArmRef.current) rightArmRef.current.rotation.set(legSwing * maxArmAngle + 0.15, -0.08, armFlex);

      if (torsoRef.current) {
        const targetForwardLean = 0.12 + speedNorm * 0.22;
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetForwardLean, 12 * dt);
        torsoRef.current.rotation.y = Math.sin(animTime.current) * (0.02 + speedNorm * 0.04);
        torsoRef.current.rotation.z = 0;
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(animTime.current)) * (0.04 + speedNorm * 0.06);
      }
    } else {
      // Natural resting idle: breathing cycle, athletic ready posture, and relaxed bent elbows
      animTime.current += dt * 2.4;
      const breathCycle = Math.sin(animTime.current * 2.2);
      const breathBob = breathCycle * 0.018;

      if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, 0);
      if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, 0);

      const armSway = Math.sin(animTime.current * 1.6) * 0.03;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(0.14 + armSway, 0.08, -0.16);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(0.14 - armSway, -0.08, 0.16);
      }

      if (torsoRef.current) {
        const targetChestLean = 0.04 + breathCycle * 0.012;
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetChestLean, 10 * dt);
        torsoRef.current.rotation.y = 0;
        torsoRef.current.rotation.z = 0;
        torsoRef.current.position.y = 1.05 + breathBob;
      }
    }
  });

  const isEliminated = player.status === 'eliminated';
  const isFinished = player.status === 'finished';
  const isGhost = player.status === 'ghost';

  const ghostMatProps = isGhost
    ? { transparent: true, opacity: 0.52, emissive: '#38bdf8', emissiveIntensity: 0.45, depthWrite: false }
    : { transparent: false, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };
  const ghostSkinProps = isGhost
    ? { transparent: true, opacity: 0.52, emissive: '#38bdf8', emissiveIntensity: 0.35, depthWrite: false }
    : { transparent: false, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };
  const ghostWhiteProps = isGhost
    ? { transparent: true, opacity: 0.55, emissive: '#38bdf8', emissiveIntensity: 0.5, depthWrite: false }
    : { transparent: false, opacity: 1.0, emissive: '#000000', emissiveIntensity: 0.0, depthWrite: true };

  return (
    <>
      {/* Elimination Blood Pool on Sand pinned to ground at elimination coordinate */}
      {(isEliminated || isGhost) && eliminationPosRef.current && (
        <group position={eliminationPosRef.current}>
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
      )}

      <group ref={rootRef} position={[player.position[0], player.position[1], player.position[2]]}>
      {/* Overhead Floating Nametag (Billboards to Camera) */}
      <group position={[0, 2.15, 0]}>
        <Text
          fontSize={0.2}
          color={isGhost ? '#38bdf8' : isEliminated ? '#ef4444' : isFinished ? '#10b981' : '#f8fafc'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.02}
          outlineColor="#000000"
        >
          {isGhost
            ? `👻 ${player.name} [#${String(player.number).padStart(3, '0')}]`
            : `${player.name} [#${String(player.number).padStart(3, '0')}]`}
        </Text>
        {isGhost && (
          <Text
            position={[0, -0.22, 0]}
            fontSize={0.14}
            color="#38bdf8"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.02}
            outlineColor="#000000"
          >
            [GHOST]
          </Text>
        )}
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

      {/* Ghost Mode Altitude Indicator (Only when airborne in Ghost Mode) */}
      {isGhost && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -player.position[1] + 0.02, 0]}>
          <circleGeometry args={[Math.max(0.15, 0.55 - player.position[1] * 0.02), 20]} />
          <meshBasicMaterial
            color="#0284c7"
            opacity={Math.max(0, 0.22 - player.position[1] * 0.010)}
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
      {player.is_frozen && (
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

      {/* Elimination Blood Pool on Sand (Panel 8 Reference) */}
      {(isEliminated || isGhost) && (
        <group position={[0, -player.position[1] + 0.025, 0]}>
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
          {/* Athletic Upper Chest & Sloping Shoulders */}
          <mesh position={[0, 0.12, 0]} castShadow={!isGhost} receiveShadow={!isGhost}>
            <boxGeometry args={[0.62, 0.42, 0.36]} />
            <meshStandardMaterial
              map={tracksuitTexture}
              color={isEliminated ? '#1f2937' : '#145d4d'}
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
              color={isEliminated ? '#111827' : '#125445'}
              roughness={0.58}
              metalness={0.06}
              {...ghostMatProps}
            />
          </mesh>

          {/* Natural Rounded Shoulder Caps (Left & Right Deltoids) */}
          <mesh position={[-0.32, 0.24, 0]} castShadow={!isGhost}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color={isEliminated ? '#1f2937' : '#145d4d'} roughness={0.55} {...ghostMatProps} />
          </mesh>
          <mesh position={[0.32, 0.24, 0]} castShadow={!isGhost}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshStandardMaterial color={isEliminated ? '#1f2937' : '#145d4d'} roughness={0.55} {...ghostMatProps} />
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

          {/* Front Contestant Number Badge */}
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
            {String(player.number).padStart(3, '0')}
          </Text>

          {/* Back Contestant Number Badge (Panel 5 Reference) */}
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
            {String(player.number).padStart(3, '0')}
          </Text>

          {/* Tracksuit Ribbed Neck Collar */}
          <mesh position={[0, 0.35, 0]} castShadow={!isGhost}>
            <cylinderGeometry args={[0.135, 0.145, 0.08, 16]} />
            <meshStandardMaterial color={isEliminated ? '#111827' : '#0b382e'} roughness={0.65} {...ghostMatProps} />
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

            {/* Natural Sculpted Hair Cap */}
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

            {/* Anatomical Ears */}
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
                color={isEliminated ? '#1f2937' : '#145d4d'}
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
                color={isEliminated ? '#1f2937' : '#145d4d'}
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
            color={isEliminated ? '#111827' : '#115243'}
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
              color={isEliminated ? '#1f2937' : '#145d4d'}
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
              color={isEliminated ? '#1f2937' : '#145d4d'}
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
