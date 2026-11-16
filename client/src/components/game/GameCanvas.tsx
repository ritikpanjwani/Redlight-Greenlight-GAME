import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Scene } from './Scene';
import { useGameStore } from '../../store/useGameStore';

export const GameCanvas: React.FC = () => {
  const shadows = useGameStore((state) => state.settings.shadows);
  const pixelRatio = useGameStore((state) => state.settings.pixelRatio);
  const graphicsQuality = useGameStore((state) => state.settings.graphicsQuality);

  return (
    <div
      className="relative w-full h-full min-h-screen bg-slate-900 overflow-hidden cursor-crosshair touch-none select-none"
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
        camera={{
          fov: 58,
          near: 0.1,
          far: 350,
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
