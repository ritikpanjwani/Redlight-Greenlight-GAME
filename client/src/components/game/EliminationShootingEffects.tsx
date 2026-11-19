import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import type { SniperShotEffect } from '../../types';

interface ActiveShotProps {
  shot: SniperShotEffect;
}

const TRAVEL_DURATION = 0.22; // 220ms bullet flight time from doll to target

const SniperBeam: React.FC<ActiveShotProps> = ({ shot }) => {
  const muzzleFlashRef = useRef<THREE.Mesh>(null);
  const muzzleLightRef = useRef<THREE.PointLight>(null);

  const tracerMeshRef = useRef<THREE.Mesh>(null);
  const bulletHeadRef = useRef<THREE.Mesh>(null);
  const bulletLightRef = useRef<THREE.PointLight>(null);

  const impactSparksRef = useRef<THREE.Points>(null);
  const impactLightRef = useRef<THREE.PointLight>(null);
  const impactRingRef = useRef<THREE.Mesh>(null);

  const originVec = useMemo(() => new THREE.Vector3(...shot.origin), [shot.origin]);
  const targetVec = useMemo(
    () => new THREE.Vector3(shot.target[0], Math.max(0.2, shot.target[1] + 1.1), shot.target[2]),
    [shot.target]
  );

  const shotDir = useMemo(
    () => targetVec.clone().sub(originVec).normalize(),
    [originVec, targetVec]
  );
  const totalDistance = useMemo(() => originVec.distanceTo(targetVec), [originVec, targetVec]);

  // Pre-generate spark particle offsets for impact burst
  const sparkParticles = useMemo(() => {
    const count = 24;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = targetVec.x;
      positions[i * 3 + 1] = targetVec.y;
      positions[i * 3 + 2] = targetVec.z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.6;
      const speed = 3.0 + Math.random() * 5.5;

      velocities[i * 3] = Math.cos(theta) * Math.sin(phi) * speed;
      velocities[i * 3 + 1] = Math.cos(phi) * speed;
      velocities[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * speed;
    }

    return { positions, velocities, count };
  }, [targetVec]);

  // Helper orientation quaternion for tracer cylinder aligned along shot direction
  const tracerQuat = useMemo(() => {
    const orientation = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    orientation.setFromUnitVectors(up, shotDir);
    return orientation;
  }, [shotDir]);

  useFrame(() => {
    const elapsed = (performance.now() - shot.timestamp) / 1000;

    // 1. Muzzle Flash at the Doll (0.0 to 0.12s)
    if (muzzleFlashRef.current) {
      if (elapsed < 0.12) {
        const flashScale = 1.0 + Math.sin((elapsed / 0.12) * Math.PI) * 1.8;
        muzzleFlashRef.current.scale.setScalar(flashScale);
        (muzzleFlashRef.current.material as THREE.MeshBasicMaterial).opacity = 1.0 - elapsed / 0.12;
      } else {
        muzzleFlashRef.current.visible = false;
      }
    }
    if (muzzleLightRef.current) {
      muzzleLightRef.current.intensity = Math.max(0, 9.0 * (1.0 - elapsed / 0.14));
    }

    // 2. Visible Flying Bullet & High-Velocity Tracer (0.0 to TRAVEL_DURATION)
    if (elapsed < TRAVEL_DURATION) {
      const progress = Math.min(1.0, elapsed / TRAVEL_DURATION);
      const headPos = originVec.clone().lerp(targetVec, progress);

      // Trailing length grows as bullet moves, max 12m long
      const trailLength = Math.max(1.0, Math.min(12.0, totalDistance * progress));
      const tailPos = headPos.clone().sub(shotDir.clone().multiplyScalar(trailLength));
      const midPos = headPos.clone().add(tailPos).multiplyScalar(0.5);

      // Position and stretch tracer cylinder
      if (tracerMeshRef.current) {
        tracerMeshRef.current.visible = true;
        tracerMeshRef.current.position.copy(midPos);
        tracerMeshRef.current.quaternion.copy(tracerQuat);
        tracerMeshRef.current.scale.set(1.0, trailLength, 1.0);
      }

      // Position glowing bullet projectile head
      if (bulletHeadRef.current) {
        bulletHeadRef.current.visible = true;
        bulletHeadRef.current.position.copy(headPos);
      }

      // Dynamic light tracking flying bullet downfield
      if (bulletLightRef.current) {
        bulletLightRef.current.visible = true;
        bulletLightRef.current.position.copy(headPos);
        bulletLightRef.current.intensity = 6.0;
      }

      // Hide impact components during bullet flight
      if (impactLightRef.current) impactLightRef.current.visible = false;
      if (impactSparksRef.current) impactSparksRef.current.visible = false;
      if (impactRingRef.current) impactRingRef.current.visible = false;
    } else {
      // Bullet has arrived at target! Hide travelling projectile
      if (tracerMeshRef.current) tracerMeshRef.current.visible = false;
      if (bulletHeadRef.current) bulletHeadRef.current.visible = false;
      if (bulletLightRef.current) bulletLightRef.current.visible = false;

      const impactElapsed = elapsed - TRAVEL_DURATION;

      // 3. Impact Flash Light at Target (0.22s to 0.45s)
      if (impactLightRef.current) {
        if (impactElapsed < 0.25) {
          impactLightRef.current.visible = true;
          impactLightRef.current.intensity = Math.max(0, 10.0 * (1.0 - impactElapsed / 0.25));
        } else {
          impactLightRef.current.visible = false;
        }
      }

      // 4. Impact Sparks Explosive Burst (0.22s to 0.65s)
      if (impactSparksRef.current) {
        if (impactElapsed < 0.45) {
          impactSparksRef.current.visible = true;
          const posAttr = impactSparksRef.current.geometry.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < sparkParticles.count; i++) {
            const vx = sparkParticles.velocities[i * 3];
            const vy = sparkParticles.velocities[i * 3 + 1] - 9.8 * impactElapsed;
            const vz = sparkParticles.velocities[i * 3 + 2];

            posAttr.setXYZ(
              i,
              targetVec.x + vx * impactElapsed,
              Math.max(0.04, targetVec.y + vy * impactElapsed),
              targetVec.z + vz * impactElapsed
            );
          }
          posAttr.needsUpdate = true;
          (impactSparksRef.current.material as THREE.PointsMaterial).opacity = 1.0 - impactElapsed / 0.45;
        } else {
          impactSparksRef.current.visible = false;
        }
      }

      // 5. Expanding Crimson Ground Impact Shockwave (0.22s to 0.70s)
      if (impactRingRef.current) {
        if (impactElapsed < 0.48) {
          impactRingRef.current.visible = true;
          const ringProgress = impactElapsed / 0.48;
          const scale = 0.5 + ringProgress * 1.8;
          impactRingRef.current.scale.set(scale, scale, 1.0);
          (impactRingRef.current.material as THREE.MeshBasicMaterial).opacity = (1.0 - ringProgress) * 0.75;
        } else {
          impactRingRef.current.visible = false;
        }
      }
    }
  });

  return (
    <group>
      {/* 1. Muzzle Flash at Doll Sensor Perch */}
      <mesh ref={muzzleFlashRef} position={shot.origin}>
        <sphereGeometry args={[0.55, 12, 12]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.9} />
      </mesh>
      <pointLight
        ref={muzzleLightRef}
        position={shot.origin}
        color="#f59e0b"
        distance={25}
        decay={2}
        intensity={9}
      />

      {/* 2. Travelling Supersonic Tracer Cylinder */}
      <mesh ref={tracerMeshRef} visible={false}>
        <cylinderGeometry args={[0.045, 0.045, 1.0, 8]} />
        <meshStandardMaterial
          color="#ff2222"
          emissive="#ef4444"
          emissiveIntensity={5.5}
          roughness={0.1}
          metalness={0.9}
          transparent
          opacity={0.95}
        />
      </mesh>

      {/* 3. Glowing Bullet Projectile Head */}
      <mesh ref={bulletHeadRef} visible={false}>
        <sphereGeometry args={[0.08, 10, 10]} />
        <meshBasicMaterial color="#fffbeb" />
      </mesh>

      {/* 4. Dynamic Point Light Moving with Bullet */}
      <pointLight
        ref={bulletLightRef}
        visible={false}
        color="#fb923c"
        distance={18}
        decay={2}
        intensity={6}
      />

      {/* 5. Impact Flash Light at Target */}
      <pointLight
        ref={impactLightRef}
        position={[targetVec.x, targetVec.y, targetVec.z]}
        color="#ef4444"
        distance={20}
        decay={2}
        intensity={10}
        visible={false}
      />

      {/* 6. Impact Spark Burst */}
      <points ref={impactSparksRef} visible={false}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[sparkParticles.positions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.22}
          color="#fde047"
          transparent
          opacity={1.0}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* 7. Crimson Shockwave Decal Ring Expanding on Sand Ground */}
      <mesh
        ref={impactRingRef}
        position={[shot.target[0], 0.035, shot.target[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.2, 0.75, 24]} />
        <meshBasicMaterial color="#dc2626" transparent opacity={0.7} />
      </mesh>
    </group>
  );
};

export const EliminationShootingEffects: React.FC = () => {
  const recentSniperShots = useGameStore((state) => state.recentSniperShots);

  // Render active shots fired within the last 1000ms
  const now = performance.now();
  const visibleShots = recentSniperShots.filter((shot) => now - shot.timestamp < 1000);

  if (visibleShots.length === 0) return null;

  return (
    <group>
      {visibleShots.map((shot) => (
        <SniperBeam key={shot.id} shot={shot} />
      ))}
    </group>
  );
};
