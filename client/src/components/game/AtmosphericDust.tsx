import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createSoftParticleTexture, releaseSoftParticleTexture } from '../../utils/textures';

const DUST_COUNT = 280;

export const AtmosphericDust: React.FC = () => {
  const pointsRef = useRef<THREE.Points>(null);

  const particleTexture = useMemo(() => createSoftParticleTexture(), []);

  useEffect(() => {
    return () => {
      releaseSoftParticleTexture();
    };
  }, []);

  const [positions, initialData] = useMemo(() => {
    const pos = new Float32Array(DUST_COUNT * 3);
    const meta: Array<{ speedY: number; driftX: number; driftZ: number; phase: number }> = [];

    for (let i = 0; i < DUST_COUNT; i++) {
      // Spread across the full 68m breadth (X: -32 to 32) and 190m length (Z: -160 to 40)
      pos[i * 3] = (Math.random() - 0.5) * 64;
      pos[i * 3 + 1] = Math.random() * 8 + 0.3;
      pos[i * 3 + 2] = Math.random() * 200 - 160;

      meta.push({
        speedY: 0.08 + Math.random() * 0.12,
        driftX: (Math.random() - 0.5) * 0.2,
        driftZ: (Math.random() - 0.5) * 0.2,
        phase: Math.random() * Math.PI * 2,
      });
    }

    return [pos, meta];
  }, []);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const t = clock.getElapsedTime();
    const posAttr = pointsRef.current.geometry.attributes.position;
    const array = posAttr.array as Float32Array;

    for (let i = 0; i < DUST_COUNT; i++) {
      const idx = i * 3;
      const m = initialData[i];

      // Subtle swirling motion
      array[idx] += Math.sin(t * 0.4 + m.phase) * 0.008 + m.driftX * 0.01;
      array[idx + 1] += Math.cos(t * 0.3 + m.phase) * 0.005 + m.speedY * 0.006;
      array[idx + 2] += Math.cos(t * 0.4 + m.phase) * 0.008 + m.driftZ * 0.01;

      // Wrap around arena boundaries
      if (array[idx + 1] > 8.5) array[idx + 1] = 0.4;
      if (array[idx] > 32) array[idx] = -32;
      if (array[idx] < -32) array[idx] = 32;
      if (array[idx + 2] > 40) array[idx + 2] = -160;
      if (array[idx + 2] < -160) array[idx + 2] = 40;
    }

    posAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        map={particleTexture}
        size={0.28}
        color="#ffe2b3"
        transparent
        opacity={0.65}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
};
