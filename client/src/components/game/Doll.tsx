import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export const Doll: React.FC = () => {
  const headRef = useRef<THREE.Group>(null);
  const spotlightRef = useRef<THREE.SpotLight>(null);
  const spotlightTargetRef = useRef<THREE.Object3D>(null);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();

    // Ominous rhythmic head scan rotation (oscillating ±65 degrees or slow panoramic sweep)
    if (headRef.current) {
      const scanAngle = Math.sin(elapsed * 0.7) * 0.85;
      headRef.current.rotation.y = scanAngle;
    }

    // Spot target follows scan sweep
    if (spotlightTargetRef.current && spotlightRef.current) {
      const targetX = Math.sin(elapsed * 0.7) * 12;
      spotlightTargetRef.current.position.set(targetX, 0, 0);
      spotlightRef.current.target = spotlightTargetRef.current;
    }
  });

  return (
    <group position={[0, 0, -42]}>
      {/* 1. Large Stylized Dead Ancient Tree Behind Doll */}
      <group position={[0, 0, -3]}>
        {/* Main Trunk */}
        <mesh position={[0, 7, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.6, 2.8, 14, 10]} />
          <meshStandardMaterial color="#2d251e" roughness={0.95} />
        </mesh>
        {/* Major Branch Left */}
        <mesh position={[-3.5, 12, 0.5]} rotation={[0, 0, 0.7]} castShadow>
          <cylinderGeometry args={[0.7, 1.2, 8, 8]} />
          <meshStandardMaterial color="#241d18" roughness={0.95} />
        </mesh>
        {/* Major Branch Right */}
        <mesh position={[3.5, 12.5, 0]} rotation={[0, 0, -0.65]} castShadow>
          <cylinderGeometry args={[0.7, 1.2, 9, 8]} />
          <meshStandardMaterial color="#241d18" roughness={0.95} />
        </mesh>
        {/* High Canopy Branches */}
        <mesh position={[0, 16, -1]} rotation={[0.4, 0, 0]} castShadow>
          <cylinderGeometry args={[0.5, 0.9, 7, 8]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
        <mesh position={[-6, 14, 1]} rotation={[0, 0.5, 0.9]} castShadow>
          <cylinderGeometry args={[0.3, 0.6, 6, 6]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
        <mesh position={[6, 14, 0.5]} rotation={[0, -0.4, -0.8]} castShadow>
          <cylinderGeometry args={[0.3, 0.6, 6, 6]} />
          <meshStandardMaterial color="#1e1814" roughness={0.95} />
        </mesh>
      </group>

      {/* 2. Elevated Octagonal Stone Pedestal */}
      <mesh position={[0, 0.6, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[3.2, 3.6, 1.2, 8]} />
        <meshStandardMaterial color="#334155" roughness={0.8} metalness={0.2} />
      </mesh>
      {/* Brass Pedestal Rim */}
      <mesh position={[0, 1.25, 0]} receiveShadow>
        <cylinderGeometry args={[2.9, 2.9, 0.1, 8]} />
        <meshStandardMaterial color="#b45309" roughness={0.4} metalness={0.7} />
      </mesh>

      {/* 3. The Surveillance Automaton Doll (Total Height ~6.5m) */}
      <group position={[0, 1.3, 0]}>
        {/* Doll Base / Lower Boots */}
        <mesh position={[-0.55, 0.6, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.35, 1.2, 12]} />
          <meshStandardMaterial color="#1e1b18" roughness={0.6} />
        </mesh>
        <mesh position={[0.55, 0.6, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.35, 1.2, 12]} />
          <meshStandardMaterial color="#1e1b18" roughness={0.6} />
        </mesh>

        {/* Legs / Stockings */}
        <mesh position={[-0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.28, 1.0, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
        <mesh position={[0.55, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.28, 1.0, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>

        {/* Stylized Crimson & Gold Automaton Dress / Chassis */}
        <mesh position={[0, 2.6, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.7, 1.6, 1.6, 16]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.5} metalness={0.3} />
        </mesh>

        {/* Dress Trim */}
        <mesh position={[0, 1.85, 0]}>
          <cylinderGeometry args={[1.62, 1.62, 0.1, 16]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.3} metalness={0.8} />
        </mesh>

        {/* Upper Torso / Brass Armor */}
        <mesh position={[0, 3.8, 0]} castShadow>
          <cylinderGeometry args={[0.65, 0.7, 1.0, 16]} />
          <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
        </mesh>

        {/* Chest Optical Reactor Core */}
        <mesh position={[0, 3.85, 0.68]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.1, 16]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.8} />
        </mesh>

        {/* Left Arm */}
        <group position={[-0.95, 3.8, 0]}>
          <mesh position={[0, -0.7, 0]} rotation={[0, 0, -0.15]} castShadow>
            <cylinderGeometry args={[0.18, 0.15, 1.4, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[-0.1, -1.5, 0]} castShadow>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group position={[0.95, 3.8, 0]}>
          <mesh position={[0, -0.7, 0]} rotation={[0, 0, 0.15]} castShadow>
            <cylinderGeometry args={[0.18, 0.15, 1.4, 12]} />
            <meshStandardMaterial color="#78350f" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[0.1, -1.5, 0]} castShadow>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
        </group>

        {/* Neck Column */}
        <mesh position={[0, 4.45, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.28, 0.5, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>

        {/* 4. Rotating Articulated Head */}
        <group ref={headRef} position={[0, 5.2, 0]}>
          {/* Porcelain / Metallic Mask Face */}
          <mesh castShadow>
            <sphereGeometry args={[0.7, 24, 24]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.25} metalness={0.1} />
          </mesh>

          {/* Stylized Sleek Hair / Helmet */}
          <mesh position={[0, 0.25, -0.1]} castShadow>
            <sphereGeometry args={[0.74, 20, 20]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.2} />
          </mesh>

          {/* Left Surveillance Sensor Eye (Glowing Crimson/Amber) */}
          <mesh position={[-0.24, 0.08, 0.62]}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshStandardMaterial
              color="#dc2626"
              emissive="#ef4444"
              emissiveIntensity={1.5}
              roughness={0.2}
            />
          </mesh>

          {/* Right Surveillance Sensor Eye */}
          <mesh position={[0.24, 0.08, 0.62]}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshStandardMaterial
              color="#dc2626"
              emissive="#ef4444"
              emissiveIntensity={1.5}
              roughness={0.2}
            />
          </mesh>

          {/* Forehead Targeting Reticle */}
          <mesh position={[0, 0.42, 0.63]}>
            <circleGeometry args={[0.07, 16]} />
            <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.0} />
          </mesh>
        </group>
      </group>

      {/* 5. Overhead Scanning Spotlight */}
      <object3D ref={spotlightTargetRef} position={[0, 0, 30]} />
      <spotLight
        ref={spotlightRef}
        position={[0, 11, -38]}
        intensity={3.5}
        color="#fef08a"
        angle={0.32}
        penumbra={0.6}
        distance={95}
        castShadow
        shadow-bias={-0.001}
      />
    </group>
  );
};
