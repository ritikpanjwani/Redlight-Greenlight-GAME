import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import type { SniperShotEffect } from '../../types';

interface ActiveShotProps {
  shot: SniperShotEffect;
}

const SniperBeam: React.FC<ActiveShotProps> = ({ shot }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const flashRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const sparksRef = useRef<THREE.Points>(null);

  const originVec = useMemo(() => new THREE.Vector3(...shot.origin), [shot.origin]);
  const targetVec = useMemo(
    () => new THREE.Vector3(shot.target[0], Math.max(0.2, shot.target[1] + 1.1), shot.target[2]),
    [shot.target]
  );

  const { position, quaternion, length } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(targetVec, originVec);
    const dist = dir.length();
    const mid = new THREE.Vector3().addVectors(originVec, targetVec).multiplyScalar(0.5);

    const orientation = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    orientation.setFromUnitVectors(up, dir.clone().normalize());

    return {
      position: mid,
      quaternion: orientation,
      length: dist,
    };
  }, [originVec, targetVec]);

  // Pre-generate spark particle offsets
  const sparkParticles = useMemo(() => {
    const count = 16;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = shot.target[0];
      positions[i * 3 + 1] = targetVec.y;
      positions[i * 3 + 2] = shot.target[2];

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.5;
      const speed = 2.5 + Math.random() * 4.0;

      velocities[i * 3] = Math.cos(theta) * Math.sin(phi) * speed;
      velocities[i * 3 + 1] = Math.cos(phi) * speed;
      velocities[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * speed;
    }

    return { positions, velocities, count };
  }, [shot.target, targetVec.y]);

  useFrame(() => {
    const elapsed = (performance.now() - shot.timestamp) / 1000;

    // 1. Muzzle Flash (0.12s duration)
    if (flashRef.current) {
      if (elapsed < 0.12) {
        const flashScale = 1.0 + Math.sin(elapsed / 0.12 * Math.PI) * 1.5;
        flashRef.current.scale.setScalar(flashScale);
        (flashRef.current.material as THREE.MeshBasicMaterial).opacity = 1.0 - elapsed / 0.12;
      } else {
        flashRef.current.visible = false;
      }
    }

    if (lightRef.current) {
      lightRef.current.intensity = Math.max(0, 8.0 * (1.0 - elapsed / 0.15));
    }

    // 2. High-Velocity Sniper Tracer Beam (0.35s duration)
    if (meshRef.current) {
      if (elapsed < 0.35) {
        const tracerFade = Math.max(0, 1.0 - elapsed / 0.35);
        const mat = meshRef.current.material as THREE.MeshStandardMaterial;
        mat.opacity = tracerFade * 0.95;
        mat.emissiveIntensity = tracerFade * 5.0;
      } else {
        meshRef.current.visible = false;
      }
    }

    // 3. Impact Spark Burst (0.45s duration)
    if (sparksRef.current) {
      if (elapsed < 0.45) {
        const posAttr = sparksRef.current.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < sparkParticles.count; i++) {
          const vx = sparkParticles.velocities[i * 3];
          const vy = sparkParticles.velocities[i * 3 + 1] - 9.8 * elapsed; // Gravity
          const vz = sparkParticles.velocities[i * 3 + 2];

          posAttr.setXYZ(
            i,
            shot.target[0] + vx * elapsed,
            Math.max(0.05, targetVec.y + vy * elapsed),
            shot.target[2] + vz * elapsed
          );
        }
        posAttr.needsUpdate = true;
        (sparksRef.current.material as THREE.PointsMaterial).opacity = 1.0 - elapsed / 0.45;
      } else {
        sparksRef.current.visible = false;
      }
    }
  });

  return (
    <group>
      {/* 1. Muzzle Flash at Sniper Perch */}
      <mesh ref={flashRef} position={shot.origin}>
        <sphereGeometry args={[0.6, 12, 12]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.9} />
      </mesh>
      <pointLight
        ref={lightRef}
        position={shot.origin}
        color="#f59e0b"
        distance={25}
        decay={2}
        intensity={8}
      />

      {/* 2. Sniper Laser Bullet Tracer Cylinder */}
      <mesh
        ref={meshRef}
        position={position}
        quaternion={quaternion}
      >
        <cylinderGeometry args={[0.045, 0.045, length, 8]} />
        <meshStandardMaterial
          color="#ef4444"
          emissive="#f87171"
          emissiveIntensity={4.5}
          roughness={0.1}
          metalness={0.9}
          transparent
          opacity={0.95}
        />
      </mesh>

      {/* 3. Impact Sparks at Eliminated Player Position */}
      <points ref={sparksRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[sparkParticles.positions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.18}
          color="#fbbf24"
          transparent
          opacity={1.0}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Ground Impact Ring */}
      <mesh
        position={[shot.target[0], 0.04, shot.target[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.2, 0.75, 24]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.6} />
      </mesh>
    </group>
  );
};

export const EliminationShootingEffects: React.FC = () => {
  const recentSniperShots = useGameStore((state) => state.recentSniperShots);

  // Render active shots fired within the last 600ms
  const now = performance.now();
  const visibleShots = recentSniperShots.filter((shot) => now - shot.timestamp < 600);

  if (visibleShots.length === 0) return null;

  return (
    <group>
      {visibleShots.map((shot) => (
        <SniperBeam key={shot.id} shot={shot} />
      ))}
    </group>
  );
};
