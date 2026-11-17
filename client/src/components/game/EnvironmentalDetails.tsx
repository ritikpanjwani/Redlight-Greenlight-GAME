import React, { useMemo } from 'react';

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

      {/* 3. Outer Environmental Foliage & Trees (Optimized without redundant shadow passes GRAPH-001) */}
      {outsideTrees.map((t, idx) => (
        <group key={idx} position={[t.x, 0, t.z]} scale={[t.scale, t.scale, t.scale]}>
          {/* Trunk */}
          <mesh position={[0, 2.5, 0]}>
            <cylinderGeometry args={[0.35, 0.55, 5, 6]} />
            <meshStandardMaterial color="#3e2723" roughness={0.9} />
          </mesh>
          {/* Foliage Cones / Canopies */}
          <mesh position={[0, 5.5, 0]}>
            <coneGeometry args={[2.4, 4.5, 7]} />
            <meshStandardMaterial color="#1b4332" roughness={0.8} />
          </mesh>
          <mesh position={[0, 8, 0]}>
            <coneGeometry args={[1.9, 3.8, 7]} />
            <meshStandardMaterial color="#2d6a4f" roughness={0.8} />
          </mesh>
          <mesh position={[0, 10.2, 0]}>
            <coneGeometry args={[1.3, 3.0, 7]} />
            <meshStandardMaterial color="#40916c" roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
