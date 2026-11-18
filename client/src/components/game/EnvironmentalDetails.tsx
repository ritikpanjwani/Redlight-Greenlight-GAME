import React, { useMemo, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { PinkGuard } from './PinkGuard';

export const EnvironmentalDetails: React.FC = () => {
  // Watchtower corner coordinates (Extended arena corners and mid-field towers)
  const watchtowerPositions = useMemo(() => [
    { x: -19, z: -119 }, // North-West corner
    { x: 19, z: -119 },  // North-East corner
    { x: -19, z: -38 },  // Mid-field West tower
    { x: 19, z: -38 },   // Mid-field East tower
    { x: -19, z: 43 },   // South-West corner
    { x: 19, z: 43 },    // South-East corner
  ], []);

  // Perimeter tree coordinates (outside the walls)
  const outsideTrees = useMemo(() => {
    const trees = [];
    // North outside
    for (let x = -28; x <= 28; x += 7) {
      trees.push({ x, z: -125, scale: 0.9 + Math.random() * 0.4 });
      trees.push({ x: x + 3.5, z: -131, scale: 1.1 + Math.random() * 0.4 });
    }
    // South outside
    for (let x = -28; x <= 28; x += 7) {
      trees.push({ x, z: 49, scale: 0.9 + Math.random() * 0.4 });
      trees.push({ x: x + 3.5, z: 55, scale: 1.1 + Math.random() * 0.4 });
    }
    // West outside
    for (let z = -120; z <= 40; z += 9) {
      trees.push({ x: -26, z, scale: 1.0 + Math.random() * 0.3 });
      trees.push({ x: -32, z: z + 4, scale: 1.2 + Math.random() * 0.4 });
    }
    // East outside
    for (let z = -120; z <= 40; z += 9) {
      trees.push({ x: 26, z, scale: 1.0 + Math.random() * 0.3 });
      trees.push({ x: 32, z: z + 4, scale: 1.2 + Math.random() * 0.4 });
    }
    return trees;
  }, []);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const foliage1Ref = useRef<THREE.InstancedMesh>(null);
  const foliage2Ref = useRef<THREE.InstancedMesh>(null);
  const foliage3Ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const count = outsideTrees.length;

    for (let i = 0; i < count; i++) {
      const t = outsideTrees[i];

      // Trunk
      dummy.position.set(t.x, 2.5 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trunkRef.current?.setMatrixAt(i, dummy.matrix);

      // Tier 1 Cone
      dummy.position.set(t.x, 5.5 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      foliage1Ref.current?.setMatrixAt(i, dummy.matrix);

      // Tier 2 Cone
      dummy.position.set(t.x, 8.0 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      foliage2Ref.current?.setMatrixAt(i, dummy.matrix);

      // Tier 3 Cone
      dummy.position.set(t.x, 10.2 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      foliage3Ref.current?.setMatrixAt(i, dummy.matrix);
    }

    if (trunkRef.current) trunkRef.current.instanceMatrix.needsUpdate = true;
    if (foliage1Ref.current) foliage1Ref.current.instanceMatrix.needsUpdate = true;
    if (foliage2Ref.current) foliage2Ref.current.instanceMatrix.needsUpdate = true;
    if (foliage3Ref.current) foliage3Ref.current.instanceMatrix.needsUpdate = true;
  }, [outsideTrees]);

  return (
    <group>
      {/* 1. Corner Surveillance Watchtowers */}
      {watchtowerPositions.map((pos, idx) => (
        <group key={idx} position={[pos.x, 0, pos.z]}>
          {/* Main Tower Column */}
          <mesh position={[0, 8, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[1.2, 1.8, 16, 8]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
          </mesh>

          {/* Observation Cabin Platform */}
          <mesh position={[0, 16.5, 0]} castShadow>
            <cylinderGeometry args={[2.5, 2.2, 1.4, 8]} />
            <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.4} />
          </mesh>

          {/* Cabin Glass Windows */}
          <mesh position={[0, 17.5, 0]}>
            <cylinderGeometry args={[2.3, 2.3, 0.8, 8]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.1} metalness={0.9} opacity={0.7} transparent />
          </mesh>

          {/* Cabin Roof */}
          <mesh position={[0, 18.2, 0]} castShadow>
            <coneGeometry args={[2.8, 1.2, 8]} />
            <meshStandardMaterial color="#020617" metalness={0.5} roughness={0.5} />
          </mesh>

          {/* Searchlight Fixture */}
          <group position={[pos.x > 0 ? -1.8 : 1.8, 16, pos.z > 0 ? -1.8 : 1.8]}>
            <mesh rotation={[0.6, pos.x > 0 ? -0.5 : 0.5, 0]} castShadow>
              <cylinderGeometry args={[0.5, 0.3, 0.8, 12]} />
              <meshStandardMaterial color="#fef08a" emissive="#fef08a" emissiveIntensity={1.2} />
            </mesh>
            <pointLight
              color="#fffbeb"
              intensity={2.0}
              distance={40}
              decay={2}
            />
          </group>
        </group>
      ))}

      {/* 2. Side Wall Surveillance Cameras with Blinking Indicator along 160m track */}
      {[-95, -70, -45, -20, 5, 25].map((z) => (
        <React.Fragment key={z}>
          {/* West Wall Camera */}
          <group position={[-17.8, 11, z]}>
            <mesh rotation={[0, 0, -0.4]} castShadow>
              <boxGeometry args={[0.3, 0.3, 0.7]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* Blinking Red LED Sensor */}
            <mesh position={[0.2, -0.15, 0]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.0} />
            </mesh>
          </group>

          {/* East Wall Camera */}
          <group position={[17.8, 11, z]}>
            <mesh rotation={[0, 0, 0.4]} castShadow>
              <boxGeometry args={[0.3, 0.3, 0.7]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[-0.2, -0.15, 0]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.0} />
            </mesh>
          </group>
        </React.Fragment>
      ))}

      {/* 3. Pink Guard Sentries Stationed Around Arena (Panel 2, 8, 9 Reference) */}
      {/* Sentries Flanking the Left Cottage */}
      <PinkGuard position={[-12.8, 0, -110]} rotation={[0, 0.1, 0]} symbol="triangle" hasRifle={true} />
      <PinkGuard position={[-10.2, 0, -110]} rotation={[0, -0.1, 0]} symbol="circle" hasRifle={true} />

      {/* Sentries Flanking the Right Cottage */}
      <PinkGuard position={[10.2, 0, -110]} rotation={[0, 0.1, 0]} symbol="circle" hasRifle={true} />
      <PinkGuard position={[12.8, 0, -110]} rotation={[0, -0.1, 0]} symbol="triangle" hasRifle={true} />

      {/* Sentry Stationed Under the Digital Countdown Scoreboard (Panel 9 Reference) */}
      <PinkGuard position={[16.2, 0, -95]} rotation={[0, -Math.PI / 2, 0]} symbol="square" hasRifle={true} />

      {/* Wall Perimeter Sentries */}
      <PinkGuard position={[-17.6, 0, -50]} rotation={[0, Math.PI / 2, 0]} symbol="circle" hasRifle={true} />
      <PinkGuard position={[17.6, 0, -50]} rotation={[0, -Math.PI / 2, 0]} symbol="circle" hasRifle={true} />
      <PinkGuard position={[-17.6, 0, 0]} rotation={[0, Math.PI / 2, 0]} symbol="triangle" hasRifle={true} />
      <PinkGuard position={[17.6, 0, 0]} rotation={[0, -Math.PI / 2, 0]} symbol="triangle" hasRifle={true} />

      {/* 4. Realistic Dry Grass Tufts Along Boundary Perimeter */}
      {[-90, -70, -50, -30, -10, 10, 30].map((z) => (
        <React.Fragment key={z}>
          {/* West boundary dry grass cluster */}
          <group position={[-17.2, 0, z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <planeGeometry args={[1.2, 2.5]} />
              <meshStandardMaterial color="#c29a4a" roughness={0.9} opacity={0.7} transparent />
            </mesh>
            <mesh position={[0, 0.35, 0]} rotation={[0, 0.3, 0]}>
              <coneGeometry args={[0.3, 0.7, 5]} />
              <meshStandardMaterial color="#ba8d38" roughness={0.9} />
            </mesh>
          </group>
          {/* East boundary dry grass cluster */}
          <group position={[17.2, 0, z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <planeGeometry args={[1.2, 2.5]} />
              <meshStandardMaterial color="#c29a4a" roughness={0.9} opacity={0.7} transparent />
            </mesh>
            <mesh position={[0, 0.35, 0]} rotation={[0, -0.3, 0]}>
              <coneGeometry args={[0.3, 0.7, 5]} />
              <meshStandardMaterial color="#ba8d38" roughness={0.9} />
            </mesh>
          </group>
        </React.Fragment>
      ))}

      {/* 5. Outer Environmental Foliage & Trees (Instanced rendering GRAPH-001) */}
      <instancedMesh ref={trunkRef} args={[undefined, undefined, outsideTrees.length]}>
        <cylinderGeometry args={[0.35, 0.55, 5, 6]} />
        <meshStandardMaterial color="#3e2723" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={foliage1Ref} args={[undefined, undefined, outsideTrees.length]}>
        <coneGeometry args={[2.4, 4.5, 7]} />
        <meshStandardMaterial color="#1b4332" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={foliage2Ref} args={[undefined, undefined, outsideTrees.length]}>
        <coneGeometry args={[1.9, 3.8, 7]} />
        <meshStandardMaterial color="#2d6a4f" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={foliage3Ref} args={[undefined, undefined, outsideTrees.length]}>
        <coneGeometry args={[1.3, 3.0, 7]} />
        <meshStandardMaterial color="#40916c" roughness={0.8} />
      </instancedMesh>
    </group>
  );
};
