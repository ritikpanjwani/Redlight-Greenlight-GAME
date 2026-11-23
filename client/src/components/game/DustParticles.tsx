import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';

interface DustParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  maxScale: number;
  life: number;
  maxLife: number;
  opacity: number;
}

const MAX_PARTICLES = 160;

export const DustParticles: React.FC = () => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const isGhost = useGameStore((state) => state.isGhost);

  const prevPlayerPos = useRef<[number, number, number]>([...useGameStore.getState().playerPosition]);
  const particles = useRef<DustParticle[]>([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lastSpawnTime = useRef(0);

  // Initialize particles pool
  useMemo(() => {
    particles.current = Array.from({ length: MAX_PARTICLES }, () => ({
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0.1,
      maxScale: 0.45,
      life: 0,
      maxLife: 0.6,
      opacity: 0,
    }));
  }, []);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const now = performance.now();
    const dt = Math.max(0.001, Math.min(delta, 0.05));
    const playerPosition = useGameStore.getState().playerPosition;

    // Calculate local player speed from displacement
    const dx = playerPosition[0] - prevPlayerPos.current[0];
    const dz = playerPosition[2] - prevPlayerPos.current[2];
    const disp = Math.hypot(dx, dz);
    const speed = disp / dt;
    prevPlayerPos.current = [playerPosition[0], playerPosition[1], playerPosition[2]];

    // 1. Spawn dust puffs when player is moving across sand
    const isMoving = speed > 1.2;
    const isSprinting = speed > 6.0;
    const canSpawn = !isGhost && isMoving && playerPosition[1] < 0.35;

    const spawnInterval = isSprinting ? 75 : 150; // ms between dust puffs
    if (canSpawn && now - lastSpawnTime.current > spawnInterval) {
      lastSpawnTime.current = now;

      const p = particles.current.find((part) => part.life <= 0);
      if (p) {
        const offsetX = (Math.random() - 0.5) * 0.3;
        const offsetZ = 0.2 + (Math.random() - 0.5) * 0.15;

        p.x = playerPosition[0] + offsetX;
        p.y = 0.06;
        p.z = playerPosition[2] + offsetZ;

        p.vx = (Math.random() - 0.5) * 0.35;
        p.vy = 0.22 + Math.random() * 0.3;
        p.vz = 0.15 + Math.random() * 0.35;

        p.scale = 0.08;
        p.maxScale = isSprinting ? 0.38 + Math.random() * 0.12 : 0.22 + Math.random() * 0.08;
        p.maxLife = isSprinting ? 0.65 : 0.45;
        p.life = p.maxLife;
        p.opacity = isSprinting ? 0.45 : 0.3;
      }
    }

    // 2. Also check remote players running on sand (multiplayer only)
    const currentMode = useGameStore.getState().gameMode;
    if (currentMode === 'multiplayer') {
      const remotePlayers = useGameStore.getState().remotePlayers;
      for (const rp of Object.values(remotePlayers || {})) {
        if (
          rp &&
          rp.is_moving &&
          rp.status === 'alive' &&
          Array.isArray(rp.position) &&
          rp.position.length >= 3 &&
          rp.position[1] < 0.35 &&
          Math.random() < 0.22
        ) {
          const p = particles.current.find((part) => part.life <= 0);
          if (p) {
            p.x = rp.position[0] + (Math.random() - 0.5) * 0.3;
            p.y = 0.06;
            p.z = rp.position[2] + 0.2;
            p.vx = (Math.random() - 0.5) * 0.3;
            p.vy = 0.2 + Math.random() * 0.25;
            p.vz = 0.15 + Math.random() * 0.3;
            p.scale = 0.08;
            p.maxScale = rp.is_running ? 0.34 : 0.2;
            p.maxLife = 0.55;
            p.life = p.maxLife;
            p.opacity = 0.35;
          }
        }
      }
    }

    // 3. Update active particles
    particles.current.forEach((p, idx) => {
      if (p.life > 0) {
        p.life -= dt;
        const progress = 1.0 - p.life / p.maxLife;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        p.vx *= 0.94;
        p.vy *= 0.92;
        p.vz *= 0.94;

        const currentScale = p.scale + (p.maxScale - p.scale) * Math.sin(progress * Math.PI * 0.5);
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(currentScale);
        dummy.rotation.set(0, progress * 1.5, 0);
        dummy.updateMatrix();
        meshRef.current?.setMatrixAt(idx, dummy.matrix);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        meshRef.current?.setMatrixAt(idx, dummy.matrix);
      }
    });

    if (meshRef.current) {
      meshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, MAX_PARTICLES]}
      frustumCulled={false}
    >
      <sphereGeometry args={[0.3, 8, 8]} />
      <meshStandardMaterial
        color="#d8ba8e"
        roughness={0.95}
        metalness={0.0}
        transparent
        opacity={0.38}
        depthWrite={false}
      />
    </instancedMesh>
  );
};
