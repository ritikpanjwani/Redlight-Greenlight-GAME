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
      {/* Cinematic Atmosphere Fog calibrated for extended 140m+ field */}
      <fog attach="fog" args={['#a8c0d8', 45, 230]} />

      {/* Atmospheric Sky Dome */}
      <Sky
        distance={450000}
        sunPosition={[60, 35, -40]}
        inclination={0.49}
        azimuth={0.25}
        mieCoefficient={0.005}
        mieDirectionalG={0.8}
        rayleigh={0.7}
        turbidity={8}
      />

      {/* Ambient & Hemisphere Lighting */}
      <ambientLight intensity={0.4} color="#ffffff" />
      <hemisphereLight
        args={['#d4e6f7', '#3d5236', 0.6]}
      />

      {/* Main Directional Sunlight with optimized shadow frustum (GRAPH-003) */}
      <directionalLight
        position={[60, 45, 30]}
        intensity={1.8}
        color="#fff4e0"
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.0003}
        shadow-camera-near={0.5}
        shadow-camera-far={220}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
      />

      {/* Secondary Fill Light from Doll's side at far North */}
      <directionalLight
        position={[-30, 20, -115]}
        intensity={0.4}
        color="#c8ddff"
      />
    </>
  );
};
