import React, { useMemo } from 'react';
import { Sky } from '@react-three/drei';
import * as THREE from 'three';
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

  // Target object in the center of the vast 214m playing field (Z = -63)
  const lightTarget = useMemo(() => {
    const target = new THREE.Object3D();
    target.position.set(0, 0, -63);
    return target;
  }, []);

  return (
    <>
      <primitive object={lightTarget} />

      {/* Cinematic Soft Atmosphere Fog matching the reference series horizon */}
      <fog attach="fog" args={['#d0e2f2', 120, 360]} />

      {/* Atmospheric Sky Dome matching clear natural sunny blue sky */}
      <Sky
        distance={450000}
        sunPosition={[15, 80, -20]}
        inclination={0.52}
        azimuth={0.22}
        mieCoefficient={0.002}
        mieDirectionalG={0.82}
        rayleigh={0.48}
        turbidity={4.2}
      />

      {/* Natural Ambient & Warm Sand Ground Bounce Fill */}
      <ambientLight intensity={0.52} color="#ffffff" />
      <hemisphereLight
        args={['#8ec5fc', '#ebd4b2', 0.72]}
      />

      {/* Main Directional Natural Sunlight: High-noon summer angle matching Reference Panels 2 & 5 */}
      <directionalLight
        position={[18, 92, -18]}
        target={lightTarget}
        intensity={2.35}
        color="#fff9ef"
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.00025}
        shadow-normalBias={0.035}
        shadow-camera-near={5}
        shadow-camera-far={220}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={125}
        shadow-camera-bottom={-125}
      />

      {/* Secondary Soft Fill Light: Soft sky bounce illuminating player backs */}
      <directionalLight
        position={[-22, 54, 38]}
        target={lightTarget}
        intensity={0.55}
        color="#dceaff"
      />
    </>
  );
};
