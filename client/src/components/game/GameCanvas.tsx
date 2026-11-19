import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { Scene } from './Scene';
import { useGameStore } from '../../store/useGameStore';

export const GameCanvas: React.FC = () => {
  const shadows = useGameStore((state) => state.settings.shadows);
  const pixelRatio = useGameStore((state) => state.settings.pixelRatio);
  const graphicsQuality = useGameStore((state) => state.settings.graphicsQuality);

  return (
    <div
      className="relative w-full h-full min-h-screen min-h-[100dvh] bg-slate-950 overflow-hidden cursor-crosshair touch-none select-none"
      style={{ touchAction: 'none' }}
    >
      <Canvas
        shadows={shadows}
        dpr={pixelRatio}
        gl={{
          antialias: graphicsQuality !== 'low',
          powerPreference: 'high-performance',
          stencil: false,
          depth: true,
        }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = graphicsQuality === 'high' ? 1.15 : 1.08;
          if (gl.shadowMap) {
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
          }
        }}
        camera={{
          fov: 56,
          near: 0.1,
          far: 380,
          position: [0, 3, 41],
        }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
    </div>
  );
};
