import React, { useMemo, useEffect } from 'react';
import {
  createGrassTexture,
  releaseGrassTexture,
  createConcreteTexture,
  releaseConcreteTexture,
  createHazardTexture,
  releaseHazardTexture,
  createFinishLineTexture,
  releaseFinishLineTexture,
} from '../../utils/textures';
import { Text } from '@react-three/drei';
import { EnvironmentalCovers } from './EnvironmentalCovers';

export const Arena: React.FC = () => {
  // Safe procedural texture lifecycle management with reference counting (GRAPH-002)
  const grassTexture = useMemo(() => createGrassTexture(), []);
  const concreteTexture = useMemo(() => createConcreteTexture(), []);
  const hazardTexture = useMemo(() => createHazardTexture(), []);
  const finishTexture = useMemo(() => createFinishLineTexture(), []);

  useEffect(() => {
    return () => {
      releaseGrassTexture();
      releaseConcreteTexture();
      releaseHazardTexture();
      releaseFinishLineTexture();
    };
  }, []);

  // Distance markers along the extended 140m field (every 10 meters from Z=36 to Z=-104)
  const distanceMarkers = useMemo(() => [
    { z: 26, label: '10 METERS' },
    { z: 16, label: '20 METERS' },
    { z: 6, label: '30 METERS' },
    { z: -4, label: '40 METERS' },
    { z: -14, label: '50 METERS' },
    { z: -24, label: '60 METERS' },
    { z: -34, label: '70 METERS' },
    { z: -44, label: '80 METERS' },
    { z: -54, label: '90 METERS' },
    { z: -64, label: '100 METERS' },
    { z: -74, label: '110 METERS' },
    { z: -84, label: '120 METERS' },
    { z: -94, label: '130 METERS' },
  ], []);

  // 12 Starting positions for contestants
  const contestantSlots = useMemo(() => {
    const slots = [];
    for (let i = 0; i < 12; i++) {
      const x = -13.75 + i * 2.5;
      slots.push({ x, number: i + 1 });
    }
    return slots;
  }, []);

  return (
    <group>
      {/* 1. Extended Main Playing Field Ground (Length: 164m, centered at Z: -38) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, -38]}
        receiveShadow
      >
        <planeGeometry args={[38, 164]} />
        <meshStandardMaterial
          map={grassTexture}
          roughness={0.9}
          metalness={0.05}
          color="#3f6630"
        />
      </mesh>

      {/* Safe Zone Floor Pad (Beyond Finish Line, Z: -104 to -118) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, -111.0]}
        receiveShadow
      >
        <planeGeometry args={[37.5, 14]} />
        <meshStandardMaterial
          color="#152b1b"
          roughness={0.7}
          metalness={0.1}
          opacity={0.8}
          transparent
        />
      </mesh>

      {/* 2. Perimeter Enclosing Walls (Height: 14m, Thickness: 2m) */}
      {/* North Wall (Behind Doll at Z = -119) */}
      <mesh position={[0, 7, -119]} receiveShadow castShadow>
        <boxGeometry args={[40, 14, 2]} />
        <meshStandardMaterial map={concreteTexture} roughness={0.85} color="#75777e" />
      </mesh>
      {/* North Wall Top Trim */}
      <mesh position={[0, 14.2, -119]}>
        <boxGeometry args={[40.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#222428" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* South Wall (Behind Starting Line at Z = +43) */}
      <mesh position={[0, 7, 43]} receiveShadow castShadow>
        <boxGeometry args={[40, 14, 2]} />
        <meshStandardMaterial map={concreteTexture} roughness={0.85} color="#75777e" />
      </mesh>
      {/* South Wall Top Trim */}
      <mesh position={[0, 14.2, 43]}>
        <boxGeometry args={[40.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#222428" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* West Wall (Length: 163m, centered at Z: -38) */}
      <mesh position={[-19, 7, -38]} receiveShadow castShadow>
        <boxGeometry args={[2, 14, 163]} />
        <meshStandardMaterial map={concreteTexture} roughness={0.85} color="#75777e" />
      </mesh>
      <mesh position={[-19, 14.2, -38]}>
        <boxGeometry args={[2.4, 0.6, 163.5]} />
        <meshStandardMaterial color="#222428" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* East Wall (Length: 163m, centered at Z: -38) */}
      <mesh position={[19, 7, -38]} receiveShadow castShadow>
        <boxGeometry args={[2, 14, 163]} />
        <meshStandardMaterial map={concreteTexture} roughness={0.85} color="#75777e" />
      </mesh>
      <mesh position={[19, 14.2, -38]}>
        <boxGeometry args={[2.4, 0.6, 163.5]} />
        <meshStandardMaterial color="#222428" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* 3. Starting Line Area (Z = 38) */}
      {/* Hazard striped floor bar */}
      <mesh position={[0, 0.02, 38]} receiveShadow>
        <planeGeometry args={[37.5, 1.2]} />
        <meshStandardMaterial
          map={hazardTexture}
          roughness={0.6}
        />
      </mesh>
      {/* Raised boundary curbing */}
      <mesh position={[0, 0.1, 38.6]} receiveShadow castShadow>
        <boxGeometry args={[37.5, 0.2, 0.3]} />
        <meshStandardMaterial color="#d97706" roughness={0.4} />
      </mesh>

      {/* Starting Zone Label */}
      <Text
        position={[0, 0.03, 37.0]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={1.2}
        color="#fbbf24"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.15}
      >
        STARTING ZONE • DO NOT CROSS BEFORE SIGNAL
      </Text>

      {/* 12 Contestant Starting Pod Markers */}
      {contestantSlots.map((slot) => (
        <group key={slot.number} position={[slot.x, 0.02, 35.8]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <ringGeometry args={[0.75, 0.9, 32]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.5} emissive="#78350f" emissiveIntensity={0.2} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[0.74, 32]} />
            <meshStandardMaterial color="#1c1917" roughness={0.9} />
          </mesh>
          <Text
            position={[0, 0.03, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={0.4}
            color="#fbbf24"
            anchorX="center"
            anchorY="middle"
          >
            {String(slot.number).padStart(3, '0')}
          </Text>
        </group>
      ))}

      {/* Starting Arch Pillars (Left and Right) */}
      <group position={[-17.8, 0, 38]}>
        <mesh position={[0, 4, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.3, 0.3, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 8.2, 0]} castShadow>
          <boxGeometry args={[0.8, 0.8, 0.8]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.6} />
        </mesh>
      </group>
      <group position={[17.8, 0, 38]}>
        <mesh position={[0, 4, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.3, 0.3, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 8.2, 0]} castShadow>
          <boxGeometry args={[0.8, 0.8, 0.8]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.6} />
        </mesh>
      </group>

      {/* 4. Finish Line Area (Z = -104, exactly 140m from Start Z = 36) */}
      {/* Checkered Green Finish Line Ribbon */}
      <mesh position={[0, 0.02, -104]} receiveShadow>
        <planeGeometry args={[37.5, 2.0]} />
        <meshStandardMaterial
          map={finishTexture}
          roughness={0.5}
          emissive="#059669"
          emissiveIntensity={0.25}
        />
      </mesh>

      {/* Safe Zone Floor Text */}
      <Text
        position={[0, 0.03, -106.0]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={1.4}
        color="#34d399"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.2}
      >
        ★ SAFE ZONE • TRIAL 1 FINISH LINE (140 METERS) ★
      </Text>

      {/* Overhead Finish Gantry Truss Arch */}
      <group position={[0, 0, -104]}>
        {/* Left Post */}
        <mesh position={[-17.8, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.4, 0.4, 9]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Right Post */}
        <mesh position={[17.8, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.4, 0.4, 9]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Horizontal Cross Truss */}
        <mesh position={[0, 9, 0]} castShadow>
          <boxGeometry args={[36, 0.8, 0.8]} />
          <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.4} />
        </mesh>
        {/* Signboard Banner */}
        <mesh position={[0, 9.6, 0]} castShadow>
          <boxGeometry args={[14, 1.4, 0.2]} />
          <meshStandardMaterial color="#064e3b" roughness={0.4} />
        </mesh>
        <Text
          position={[0, 9.6, 0.15]}
          fontSize={0.8}
          color="#6ee7b7"
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.1}
        >
          FINISH LINE
        </Text>
      </group>

      {/* 5. Intermediate Track Distance Markers */}
      {distanceMarkers.map((marker) => (
        <group key={marker.z}>
          {/* Dashed white center line stripe across field */}
          <mesh position={[0, 0.015, marker.z]} receiveShadow>
            <planeGeometry args={[37.5, 0.15]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.8} opacity={0.65} transparent />
          </mesh>

          {/* Wall Marker Plaques (Left and Right) */}
          <group position={[-17.9, 1.8, marker.z]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <boxGeometry args={[2.5, 0.8, 0.1]} />
              <meshStandardMaterial color="#0f172a" roughness={0.5} />
            </mesh>
            <Text
              position={[0.06, 0, 0]}
              rotation={[0, Math.PI / 2, 0]}
              fontSize={0.4}
              color="#e2e8f0"
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.05}
            >
              {marker.label}
            </Text>
          </group>

          <group position={[17.9, 1.8, marker.z]}>
            <mesh rotation={[0, -Math.PI / 2, 0]}>
              <boxGeometry args={[2.5, 0.8, 0.1]} />
              <meshStandardMaterial color="#0f172a" roughness={0.5} />
            </mesh>
            <Text
              position={[-0.06, 0, 0]}
              rotation={[0, -Math.PI / 2, 0]}
              fontSize={0.4}
              color="#e2e8f0"
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.05}
            >
              {marker.label}
            </Text>
          </group>
        </group>
      ))}

      {/* 6. Environmental Tactical Covers and Shadow Casters */}
      <EnvironmentalCovers />
    </group>
  );
};
