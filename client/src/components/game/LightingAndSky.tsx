import React, { useMemo } from 'react';
import { Sky } from '@react-three/drei';
import { useGameStore } from '../../store/useGameStore';

export const LightingAndSky: React.FC = () => {
  const shadows = useGameStore((state) => state.settings.shadows);
  const graphicsQuality = useGameStore((state) => state.settings.graphicsQuality);

  // Shadow map resolution based on quality
  const shadowMapSize = useMemo(() => {
    if (graphicsQuality === 'high') return 2048;
    if (graphicsQuality === 'medium') return 1024;
    return 512;
  }, [graphicsQuality]);

  return (
    <>
      {/* Cinematic Atmosphere Fog calibrated for extended 140m+ vast sandy arena */}
      <fog attach="fog" args={['#c5ddf5', 90, 320]} />

      {/* Atmospheric Sky Dome matching clear blue sky in reference image */}
      <Sky
        distance={450000}
        sunPosition={[45, 50, 22]}
        inclination={0.48}
        azimuth={0.25}
        mieCoefficient={0.0025}
        mieDirectionalG={0.80}
        rayleigh={0.58}
        turbidity={5}
      />

      {/* Natural Ambient & Hemisphere Lighting with warm sand ground bounce */}
      <ambientLight intensity={0.42} color="#ffffff" />
      <hemisphereLight
        args={['#7eb5ed', '#d4af7a', 0.62]}
      />

      {/* Main Directional Natural Sunlight */}
      <directionalLight
        position={[45, 52, 24]}
        intensity={2.2}
        color="#fff6e8"
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.00015}
        shadow-normalBias={0.035}
        shadow-camera-near={0.5}
        shadow-camera-far={260}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={90}
        shadow-camera-bottom={-135}
      />

      {/* Secondary Soft Fill Light */}
      <directionalLight
        position={[-35, 28, -75]}
        intensity={0.32}
        color="#cde2fe"
      />
    </>
  );
};
