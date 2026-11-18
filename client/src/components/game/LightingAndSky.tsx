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
      <fog attach="fog" args={['#b8d8f0', 70, 260]} />

      {/* Atmospheric Sky Dome matching clear blue sky in reference image */}
      <Sky
        distance={450000}
        sunPosition={[50, 48, 25]}
        inclination={0.46}
        azimuth={0.22}
        mieCoefficient={0.003}
        mieDirectionalG={0.82}
        rayleigh={0.55}
        turbidity={6}
      />

      {/* Natural Ambient & Hemisphere Lighting with warm sand ground bounce */}
      <ambientLight intensity={0.48} color="#ffffff" />
      <hemisphereLight
        args={['#7eb5ed', '#cfab7a', 0.65]}
      />

      {/* Main Directional Natural Sunlight */}
      <directionalLight
        position={[50, 52, 28]}
        intensity={2.1}
        color="#fff5e4"
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.0003}
        shadow-camera-near={0.5}
        shadow-camera-far={240}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
      />

      {/* Secondary Soft Fill Light */}
      <directionalLight
        position={[-35, 28, -80]}
        intensity={0.35}
        color="#d0e5ff"
      />
    </>
  );
};
