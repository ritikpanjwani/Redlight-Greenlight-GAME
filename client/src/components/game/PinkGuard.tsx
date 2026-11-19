import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface PinkGuardProps {
  position: [number, number, number];
  rotation?: [number, number, number];
  symbol?: 'circle' | 'triangle' | 'square';
  hasRifle?: boolean;
  scale?: number;
}

export const PinkGuard: React.FC<PinkGuardProps> = ({
  position,
  rotation = [0, 0, 0],
  symbol = 'circle',
  hasRifle = true,
  scale = 1.0,
}) => {
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Subtle military attention idle breathing with spatial phase offset
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + (position[0] * 1.2 + position[2] * 0.7);
    if (torsoRef.current) {
      torsoRef.current.position.y = 1.58 + Math.sin(t * 2.0) * 0.006;
      torsoRef.current.scale.set(
        1.0 + Math.sin(t * 2.0) * 0.008,
        1.0,
        1.0 + Math.sin(t * 2.0) * 0.008
      );
    }
    if (headRef.current) {
      // Extremely subtle helmet surveillance scan
      headRef.current.rotation.y = Math.sin(t * 0.35) * 0.04;
    }
  });

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Dynamic Ground Shadow Disk */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.5, 20]} />
        <meshBasicMaterial color="#000000" opacity={0.4} transparent />
      </mesh>

      {/* 1. Tactical Black Boots */}
      <mesh position={[-0.18, 0.14, 0.04]} castShadow>
        <boxGeometry args={[0.18, 0.28, 0.36]} />
        <meshStandardMaterial color="#09090b" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0.18, 0.14, 0.04]} castShadow>
        <boxGeometry args={[0.18, 0.28, 0.36]} />
        <meshStandardMaterial color="#09090b" roughness={0.5} metalness={0.2} />
      </mesh>

      {/* 2. Lower Legs (Pink/Red Jumpsuit Pants) */}
      <mesh position={[-0.18, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.14, 0.55, 12]} />
        <meshStandardMaterial color="#be123c" roughness={0.7} />
      </mesh>
      <mesh position={[0.18, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.14, 0.55, 12]} />
        <meshStandardMaterial color="#be123c" roughness={0.7} />
      </mesh>

      {/* 3. Upper Thighs */}
      <mesh position={[-0.18, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.13, 0.55, 12]} />
        <meshStandardMaterial color="#e11d48" roughness={0.7} />
      </mesh>
      <mesh position={[0.18, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.13, 0.55, 12]} />
        <meshStandardMaterial color="#e11d48" roughness={0.7} />
      </mesh>

      {/* 4. Pelvis & Black Tactical Utility Belt */}
      <mesh position={[0, 1.15, 0]} castShadow>
        <boxGeometry args={[0.56, 0.25, 0.34]} />
        <meshStandardMaterial color="#be123c" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow>
        <boxGeometry args={[0.58, 0.1, 0.36]} />
        <meshStandardMaterial color="#09090b" roughness={0.4} metalness={0.5} />
      </mesh>
      {/* Belt Buckle */}
      <mesh position={[0, 1.25, 0.19]}>
        <boxGeometry args={[0.12, 0.08, 0.02]} />
        <meshStandardMaterial color="#71717a" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* 5. Torso (Pink/Red Hooded Jumpsuit with Center Zipper) */}
      <group ref={torsoRef}>
        <mesh position={[0, 1.58, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.62, 0.38]} />
          <meshStandardMaterial color="#e11d48" roughness={0.65} />
        </mesh>
        {/* Center Black Zipper Line */}
        <mesh position={[0, 1.58, 0.192]}>
          <planeGeometry args={[0.04, 0.6]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} />
        </mesh>

        {/* Tactical Cross Harness Straps */}
        <mesh position={[0, 1.62, 0.193]} rotation={[0, 0, 0.45]}>
          <planeGeometry args={[0.08, 0.65]} />
          <meshStandardMaterial color="#09090b" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.62, 0.193]} rotation={[0, 0, -0.45]}>
          <planeGeometry args={[0.08, 0.65]} />
          <meshStandardMaterial color="#09090b" roughness={0.4} />
        </mesh>
      </group>

      {/* 6. Arms & Black Gloves */}
      {/* Left Arm */}
      <group position={[-0.4, 1.75, 0]}>
        <mesh position={[0, -0.28, 0.08]} rotation={[0.4, 0, -0.1]} castShadow>
          <cylinderGeometry args={[0.11, 0.1, 0.55, 12]} />
          <meshStandardMaterial color="#e11d48" roughness={0.65} />
        </mesh>
        {/* Forearm & Hand */}
        <mesh position={[0, -0.6, 0.22]} rotation={[0.9, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.08, 0.45, 10]} />
          <meshStandardMaterial color="#e11d48" roughness={0.65} />
        </mesh>
        <mesh position={[0, -0.78, 0.35]} castShadow>
          <sphereGeometry args={[0.09, 10, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.4} metalness={0.2} />
        </mesh>
      </group>

      {/* Right Arm */}
      <group position={[0.4, 1.75, 0]}>
        <mesh position={[0, -0.28, 0.08]} rotation={[0.4, 0, 0.1]} castShadow>
          <cylinderGeometry args={[0.11, 0.1, 0.55, 12]} />
          <meshStandardMaterial color="#e11d48" roughness={0.65} />
        </mesh>
        <mesh position={[0, -0.6, 0.22]} rotation={[0.9, -0.2, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.08, 0.45, 10]} />
          <meshStandardMaterial color="#e11d48" roughness={0.65} />
        </mesh>
        <mesh position={[0, -0.78, 0.35]} castShadow>
          <sphereGeometry args={[0.09, 10, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.4} metalness={0.2} />
        </mesh>
      </group>

      {/* 7. Head, Pink Hood & Black Geometric Face Mask */}
      <group ref={headRef}>
        {/* Pink Fabric Hood */}
        <mesh position={[0, 2.12, -0.02]} castShadow>
          <sphereGeometry args={[0.28, 20, 20]} />
          <meshStandardMaterial color="#e11d48" roughness={0.7} />
        </mesh>
        {/* Hood Collar Gathering */}
        <mesh position={[0, 1.94, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.26, 0.15, 16]} />
          <meshStandardMaterial color="#be123c" roughness={0.7} />
        </mesh>

        {/* Rounded Black Fencing Face Mask */}
        <mesh position={[0, 2.12, 0.14]} scale={[1, 1.15, 0.65]} castShadow>
          <sphereGeometry args={[0.23, 20, 20]} />
          <meshStandardMaterial color="#050505" roughness={0.3} metalness={0.4} />
        </mesh>

        {/* Iconic Geometric White Mask Symbol */}
        <group position={[0, 2.14, 0.285]}>
          {symbol === 'circle' && (
            <mesh>
              <ringGeometry args={[0.065, 0.09, 32]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.6} roughness={0.2} />
            </mesh>
          )}
          {symbol === 'triangle' && (
            <mesh rotation={[0, 0, Math.PI]}>
              <ringGeometry args={[0.065, 0.09, 3]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.6} roughness={0.2} />
            </mesh>
          )}
          {symbol === 'square' && (
            <mesh rotation={[0, 0, Math.PI / 4]}>
              <ringGeometry args={[0.065, 0.09, 4]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.6} roughness={0.2} />
            </mesh>
          )}
        </group>
      </group>

      {/* 8. Tactical Guard Submachine Gun (MP5 Style) */}
      {hasRifle && (
        <group position={[0.08, 1.45, 0.32]} rotation={[0.4, 0.35, -0.2]}>
          {/* Gun Receiver */}
          <mesh castShadow>
            <boxGeometry args={[0.06, 0.12, 0.55]} />
            <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.3} />
          </mesh>
          {/* Barrel & Flash Hider */}
          <mesh position={[0, 0.02, 0.36]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.2, 8]} />
            <meshStandardMaterial color="#09090b" metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Curved Magazine */}
          <mesh position={[0, -0.14, 0.05]} rotation={[-0.2, 0, 0]}>
            <boxGeometry args={[0.04, 0.2, 0.08]} />
            <meshStandardMaterial color="#27272a" metalness={0.7} roughness={0.4} />
          </mesh>
          {/* Shoulder Stock */}
          <mesh position={[0, -0.02, -0.32]}>
            <boxGeometry args={[0.04, 0.1, 0.15]} />
            <meshStandardMaterial color="#09090b" roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
};
