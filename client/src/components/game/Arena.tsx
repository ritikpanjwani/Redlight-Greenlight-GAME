import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import {
  createSandTexture,
  releaseSandTexture,
  createSandNormalMap,
  releaseSandNormalMap,
  createWheatMuralTexture,
  releaseWheatMuralTexture,
  createTerracottaTileTexture,
  releaseTerracottaTileTexture,
  createConcreteTexture,
  releaseConcreteTexture,
  createFinishLineTexture,
  releaseFinishLineTexture,
} from '../../utils/textures';
import { Text } from '@react-three/drei';
import { useGameStore } from '../../store/useGameStore';

const ArenaCountdownClock: React.FC<{ concreteTexture: THREE.CanvasTexture }> = React.memo(({ concreteTexture }) => {
  const matchTimeRemaining = useGameStore((state) => state.matchTimeRemaining);
  const formattedClock = useMemo(() => {
    const s = Math.max(0, Math.ceil(matchTimeRemaining));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [matchTimeRemaining]);

  return (
    <group position={[32.8, 6.0, -145]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.8, 4.2, 6.8]} />
        <meshStandardMaterial map={concreteTexture} color="#cbd5e1" roughness={0.8} />
      </mesh>
      <mesh position={[-0.42, 0.2, 0]}>
        <boxGeometry args={[0.1, 2.4, 5.2]} />
        <meshStandardMaterial color="#050505" roughness={0.2} metalness={0.8} />
      </mesh>
      <Text
        position={[-0.48, 0.2, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        fontSize={1.5}
        color="#ef4444"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.12}
      >
        {formattedClock}
      </Text>
    </group>
  );
});

export const Arena: React.FC = () => {
  const gamePhase = useGameStore((state) => state.gamePhase);

  // Safe procedural texture lifecycle management with reference counting (GRAPH-002)
  const sandTexture = useMemo(() => createSandTexture(), []);
  const sandNormalMap = useMemo(() => createSandNormalMap(), []);
  const wheatMuralTexture = useMemo(() => createWheatMuralTexture(), []);
  const sideWallMuralTexture = useMemo(() => {
    const tex = wheatMuralTexture.clone();
    tex.repeat.set(10.5, 1);
    tex.needsUpdate = true;
    return tex;
  }, [wheatMuralTexture]);
  const northSouthMuralTexture = useMemo(() => {
    const tex = wheatMuralTexture.clone();
    tex.repeat.set(3.5, 1);
    tex.needsUpdate = true;
    return tex;
  }, [wheatMuralTexture]);
  const terracottaTexture = useMemo(() => createTerracottaTileTexture(), []);
  const concreteTexture = useMemo(() => createConcreteTexture(), []);
  const finishTexture = useMemo(() => createFinishLineTexture(), []);

  useEffect(() => {
    return () => {
      releaseSandTexture();
      releaseSandNormalMap();
      releaseWheatMuralTexture();
      releaseTerracottaTileTexture();
      releaseConcreteTexture();
      releaseFinishLineTexture();
    };
  }, []);



  // 16 Starting circles coordinates (X spread evenly across [-27, +27], Z = 37.8)
  const startingCircles = useMemo(() => {
    const list = [];
    for (let i = 1; i <= 16; i++) {
      const x = ((i - 1) - 7.5) * 3.6;
      list.push({ num: i, x: Number(x.toFixed(2)) });
    }
    return list;
  }, []);

  // Distance lines every 25m along the 190m track
  const distanceMarkers = useMemo(() => [
    { dist: 25, z: 11 },
    { dist: 50, z: -14 },
    { dist: 75, z: -39 },
    { dist: 100, z: -64 },
    { dist: 125, z: -89 },
    { dist: 150, z: -114 },
    { dist: 175, z: -139 },
  ], []);

  return (
    <group>
      {/* 1. Vast Sandy Playground Ground (Length: 214m, Expanded Breadth: 68m, centered at Z: -63) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, -63]}
        receiveShadow
      >
        <planeGeometry args={[68, 214]} />
        <meshStandardMaterial
          map={sandTexture}
          normalMap={sandNormalMap}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          roughness={0.92}
          metalness={0.01}
          color="#ffffff"
        />
      </mesh>

      {/* 2. Perimeter Enclosure Walls with Painted Countryside Mural (Height: 14m, Breadth: 68m) */}
      {/* North Wall (Behind Doll and Cottages at Z = -169) */}
      <mesh position={[0, 7, -169]} receiveShadow castShadow={false}>
        <boxGeometry args={[70, 14, 2]} />
        <meshStandardMaterial map={northSouthMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      {/* North Wall Top Trim */}
      <mesh position={[0, 14.2, -169]}>
        <boxGeometry args={[70.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* South Wall (Behind Starting Line at Z = +43) */}
      <mesh position={[0, 7, 43]} receiveShadow castShadow={false}>
        <boxGeometry args={[70, 14, 2]} />
        <meshStandardMaterial map={northSouthMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      {/* South Wall Top Trim */}
      <mesh position={[0, 14.2, 43]}>
        <boxGeometry args={[70.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* West Wall (Length: 213m, centered at Z: -63, positioned at X = -34) */}
      <mesh position={[-34, 7, -63]} receiveShadow castShadow={false}>
        <boxGeometry args={[2, 14, 213]} />
        <meshStandardMaterial map={sideWallMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      <mesh position={[-34, 14.2, -63]}>
        <boxGeometry args={[2.4, 0.6, 213.5]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* East Wall (Length: 213m, centered at Z: -63, positioned at X = +34) */}
      <mesh position={[34, 7, -63]} receiveShadow castShadow={false}>
        <boxGeometry args={[2, 14, 213]} />
        <meshStandardMaterial map={sideWallMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      <mesh position={[34, 14.2, -63]}>
        <boxGeometry args={[2.4, 0.6, 213.5]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* 3. Perimeter Architectural Foundation Concrete Curbs / Baseboards */}
      <mesh position={[-32.8, 0.2, -63]} receiveShadow>
        <boxGeometry args={[0.5, 0.4, 213]} />
        <meshStandardMaterial color="#78716c" roughness={0.85} />
      </mesh>
      <mesh position={[32.8, 0.2, -63]} receiveShadow>
        <boxGeometry args={[0.5, 0.4, 213]} />
        <meshStandardMaterial color="#78716c" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.2, 41.8]} receiveShadow>
        <boxGeometry args={[66, 0.4, 0.5]} />
        <meshStandardMaterial color="#78716c" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.2, -167.8]} receiveShadow>
        <boxGeometry args={[66, 0.4, 0.5]} />
        <meshStandardMaterial color="#78716c" roughness={0.85} />
      </mesh>

      {/* 4. The Two Distant Cottages Flanking the Tree (Reference Panel 2, 4, 5, 8) */}
      {/* Left Cottage (Shifted to X = -20 for grand wide central plaza) */}
      <group position={[-20.0, 0, -163]}>
        {/* Main white stucco building */}
        <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.5, 4.4, 5.0]} />
          <meshStandardMaterial color="#f6f5ee" roughness={0.7} />
        </mesh>
        {/* Stone foundation base */}
        <mesh position={[0, 0.25, 0]} receiveShadow>
          <boxGeometry args={[6.7, 0.5, 5.2]} />
          <meshStandardMaterial color="#a8a29e" roughness={0.9} />
        </mesh>
        {/* Gabled Terracotta Tile Roof */}
        <mesh position={[0, 5.0, 0]} castShadow>
          <coneGeometry args={[4.8, 2.4, 4]} />
          <meshStandardMaterial map={terracottaTexture} roughness={0.75} color="#c25325" />
        </mesh>
        {/* Roof Overhang Eaves Trim */}
        <mesh position={[0, 4.25, 0]}>
          <boxGeometry args={[6.9, 0.2, 5.4]} />
          <meshStandardMaterial color="#8c3818" roughness={0.6} />
        </mesh>
        {/* Green Double Entrance Doors */}
        <mesh position={[0, 1.4, 2.52]}>
          <planeGeometry args={[1.8, 2.5]} />
          <meshStandardMaterial color="#1b4332" roughness={0.5} />
        </mesh>
        {/* White Door Frame */}
        <mesh position={[0, 1.45, 2.53]}>
          <ringGeometry args={[0.9, 1.05, 4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
        </mesh>
        {/* Front Windows with Green Shutters */}
        <group position={[-2.0, 2.0, 2.52]}>
          <mesh>
            <planeGeometry args={[0.9, 1.1]} />
            <meshStandardMaterial color="#bae6fd" roughness={0.2} metalness={0.6} />
          </mesh>
          <mesh position={[-0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
          <mesh position={[0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
        </group>
        <group position={[2.0, 2.0, 2.52]}>
          <mesh>
            <planeGeometry args={[0.9, 1.1]} />
            <meshStandardMaterial color="#bae6fd" roughness={0.2} metalness={0.6} />
          </mesh>
          <mesh position={[-0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
          <mesh position={[0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
        </group>
        {/* Small Brick Chimney */}
        <mesh position={[2.0, 5.6, -0.8]} castShadow>
          <boxGeometry args={[0.7, 1.6, 0.7]} />
          <meshStandardMaterial color="#991b1b" roughness={0.85} />
        </mesh>
        {/* Chimney Cap */}
        <mesh position={[2.0, 6.45, -0.8]} castShadow>
          <boxGeometry args={[0.85, 0.15, 0.85]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
      </group>

      {/* Right Cottage (Shifted to X = +20) */}
      <group position={[20.0, 0, -163]}>
        <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.5, 4.4, 5.0]} />
          <meshStandardMaterial color="#f6f5ee" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.25, 0]} receiveShadow>
          <boxGeometry args={[6.7, 0.5, 5.2]} />
          <meshStandardMaterial color="#a8a29e" roughness={0.9} />
        </mesh>
        <mesh position={[0, 5.0, 0]} castShadow>
          <coneGeometry args={[4.8, 2.4, 4]} />
          <meshStandardMaterial map={terracottaTexture} roughness={0.75} color="#c25325" />
        </mesh>
        <mesh position={[0, 4.25, 0]}>
          <boxGeometry args={[6.9, 0.2, 5.4]} />
          <meshStandardMaterial color="#8c3818" roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.4, 2.52]}>
          <planeGeometry args={[1.8, 2.5]} />
          <meshStandardMaterial color="#1b4332" roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.45, 2.53]}>
          <ringGeometry args={[0.9, 1.05, 4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
        </mesh>
        <group position={[-2.0, 2.0, 2.52]}>
          <mesh>
            <planeGeometry args={[0.9, 1.1]} />
            <meshStandardMaterial color="#bae6fd" roughness={0.2} metalness={0.6} />
          </mesh>
          <mesh position={[-0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
          <mesh position={[0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
        </group>
        <group position={[2.0, 2.0, 2.52]}>
          <mesh>
            <planeGeometry args={[0.9, 1.1]} />
            <meshStandardMaterial color="#bae6fd" roughness={0.2} metalness={0.6} />
          </mesh>
          <mesh position={[-0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
          <mesh position={[0.55, 0, 0.01]}>
            <planeGeometry args={[0.3, 1.1]} />
            <meshStandardMaterial color="#1b4332" roughness={0.5} />
          </mesh>
        </group>
        <mesh position={[-2.0, 5.6, -0.8]} castShadow>
          <boxGeometry args={[0.7, 1.6, 0.7]} />
          <meshStandardMaterial color="#991b1b" roughness={0.85} />
        </mesh>
        <mesh position={[-2.0, 6.45, -0.8]} castShadow>
          <boxGeometry args={[0.85, 0.15, 0.85]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
      </group>

      {/* 5. Authentic Arena Wall Digital Countdown Scoreboard (Mounted on East Wall at X = 33.8) */}
      <ArenaCountdownClock concreteTexture={concreteTexture} />

      {/* 6. Authentic Signal Traffic Light Boxes on Steel Posts (Panel 6 Reference) */}
      {/* West Boundary Traffic Light */}
      <group position={[-31.0, 0, -135]}>
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.18, 9, 12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.5, 0]} castShadow>
          <boxGeometry args={[1.0, 2.4, 0.6]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[0, 8.15, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 6.95, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 8.1, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ff2222' : '#450a0a'}
            emissive={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ef4444' : '#000000'}
            emissiveIntensity={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
        <mesh position={[0, 6.9, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'GREEN_LIGHT' ? '#10b981' : '#064e3b'}
            emissive={gamePhase === 'GREEN_LIGHT' ? '#10b981' : '#000000'}
            emissiveIntensity={gamePhase === 'GREEN_LIGHT' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
      </group>

      {/* East Boundary Traffic Light */}
      <group position={[31.0, 0, -135]}>
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.18, 9, 12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.5, 0]} castShadow>
          <boxGeometry args={[1.0, 2.4, 0.6]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[0, 8.15, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 6.95, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 8.1, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ff2222' : '#450a0a'}
            emissive={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ef4444' : '#000000'}
            emissiveIntensity={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
        <mesh position={[0, 6.9, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'GREEN_LIGHT' ? '#10b981' : '#064e3b'}
            emissive={gamePhase === 'GREEN_LIGHT' ? '#10b981' : '#000000'}
            emissiveIntensity={gamePhase === 'GREEN_LIGHT' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
      </group>

      {/* 7. Track Distance Lines & Markings (Every 25m along the 190m track) */}
      {distanceMarkers.map((m) => (
        <group key={m.dist} position={[0, 0.015, m.z]}>
          {/* Subtle transverse chalk track line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[65.0, 0.25]} />
            <meshStandardMaterial color="#ffffff" roughness={0.9} transparent opacity={0.35} />
          </mesh>
          {/* West Wall distance yardage marker sign */}
          <Text
            position={[-30.5, 0.03, 0]}
            rotation={[-Math.PI / 2, 0, Math.PI / 2]}
            fontSize={1.2}
            color="#ffffff"
            anchorX="center"
            anchorY="middle"
            fillOpacity={0.65}
          >
            {`${m.dist}M`}
          </Text>
          {/* East Wall distance yardage marker sign */}
          <Text
            position={[30.5, 0.03, 0]}
            rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
            fontSize={1.2}
            color="#ffffff"
            anchorX="center"
            anchorY="middle"
            fillOpacity={0.65}
          >
            {`${m.dist}M`}
          </Text>
        </group>
      ))}

      {/* 8. Authentic Squid Game Arena Starting Line (Z = 38) & 16 Contestant Starting Circles */}
      {/* Clean Starting Boundary Line etched across the 68m sand breadth */}
      <mesh position={[0, 0.02, 38]} receiveShadow>
        <planeGeometry args={[67.5, 0.8]} />
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.7}
        />
      </mesh>
      <mesh position={[0, 0.022, 38]} receiveShadow>
        <planeGeometry args={[67.5, 0.4]} />
        <meshStandardMaterial
          color="#dc2626"
          roughness={0.6}
        />
      </mesh>

      {/* 16 Contestant Staging Circles (Panel 1 reference: crisp white numbered circles) */}
      {startingCircles.map((c) => (
        <group key={c.num} position={[c.x, 0.025, 36.0]}>
          {/* Outer circle perimeter ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <ringGeometry args={[1.05, 1.25, 32]} />
            <meshStandardMaterial color="#ffffff" roughness={0.6} />
          </mesh>
          {/* Inner circle pale earth fill */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[1.05, 32]} />
            <meshStandardMaterial color="#f5e6cc" roughness={0.8} transparent opacity={0.65} />
          </mesh>
          {/* Contestant number etched in circle */}
          <Text
            position={[0, 0.01, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={0.45}
            color="#1e293b"
            anchorX="center"
            anchorY="middle"
            letterSpacing={0.06}
          >
            {String(c.num).padStart(3, '0')}
          </Text>
        </group>
      ))}

      {/* Starting Boundary Steel Perimeter Markers (Left and Right) */}
      <group position={[-32.5, 0, 38]}>
        <mesh position={[0, 3.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.25, 7, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.2, 0]} castShadow>
          <boxGeometry args={[0.6, 0.6, 0.6]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
        </mesh>
      </group>
      <group position={[32.5, 0, 38]}>
        <mesh position={[0, 3.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.25, 7, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.2, 0]} castShadow>
          <boxGeometry args={[0.6, 0.6, 0.6]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* 9. Grand High-Visibility Finish Line (Z = -154, exactly 190m from Start Z = 36) */}
      <group position={[0, 0, -154]}>
        {/* Main Checkered Finish Line Ground Strip */}
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <planeGeometry args={[67.5, 1.8]} />
          <meshStandardMaterial
            map={finishTexture}
            roughness={0.5}
            emissive="#ffffff"
            emissiveIntensity={0.15}
          />
        </mesh>

        {/* Luminous Green Neon Safety Threshold Strip */}
        <mesh position={[0, 0.025, -1.0]} receiveShadow>
          <planeGeometry args={[67.5, 0.25]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#10b981"
            emissiveIntensity={1.2}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[0, 0.025, 1.0]} receiveShadow>
          <planeGeometry args={[67.5, 0.25]} />
          <meshStandardMaterial
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={0.8}
            roughness={0.3}
          />
        </mesh>

        {/* Left Finish Pylon Tower (West Wall) */}
        <group position={[-33.2, 0, 0]}>
          <mesh position={[0, 4.0, 0]} castShadow>
            <cylinderGeometry args={[0.35, 0.45, 8.0, 12]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.8} />
          </mesh>
          <mesh position={[0, 8.2, 0]}>
            <sphereGeometry args={[0.45, 16, 16]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={2.5} />
          </mesh>
          <pointLight position={[0, 8.5, 0]} color="#10b981" intensity={3.5} distance={15} />
        </group>

        {/* Right Finish Pylon Tower (East Wall) */}
        <group position={[33.2, 0, 0]}>
          <mesh position={[0, 4.0, 0]} castShadow>
            <cylinderGeometry args={[0.35, 0.45, 8.0, 12]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.8} />
          </mesh>
          <mesh position={[0, 8.2, 0]}>
            <sphereGeometry args={[0.45, 16, 16]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={2.5} />
          </mesh>
          <pointLight position={[0, 8.5, 0]} color="#10b981" intensity={3.5} distance={15} />
        </group>

        {/* 3D Floating Finish Overhead Text */}
        <Text
          position={[0, 4.8, 0]}
          fontSize={1.4}
          color="#10b981"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.08}
          outlineColor="#022c22"
          letterSpacing={0.12}
        >
          FINISH LINE • SURVIVE
        </Text>
      </group>
    </group>
  );
};
