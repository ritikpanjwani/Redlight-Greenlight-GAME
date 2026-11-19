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

export const Arena: React.FC = () => {
  const gamePhase = useGameStore((state) => state.gamePhase);
  const matchTimeRemaining = useGameStore((state) => state.matchTimeRemaining);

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

  // Formatted match time for 3D wall clock display (Panel 9 reference)
  const formattedClock = useMemo(() => {
    const s = Math.max(0, Math.ceil(matchTimeRemaining));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [matchTimeRemaining]);

  return (
    <group>
      {/* 1. Vast Sandy Playground Ground (Length: 214m, Width: 38m, centered at Z: -63) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, -63]}
        receiveShadow
      >
        <planeGeometry args={[38, 214]} />
        <meshStandardMaterial
          map={sandTexture}
          normalMap={sandNormalMap}
          normalScale={new THREE.Vector2(0.4, 0.4)}
          roughness={0.92}
          metalness={0.01}
          color="#ffffff"
        />
      </mesh>

      {/* 2. Perimeter Enclosure Walls with Painted Countryside Mural (Height: 14m, Thickness: 2m) */}
      {/* North Wall (Behind Doll and Cottages at Z = -169) */}
      <mesh position={[0, 7, -169]} receiveShadow castShadow={false}>
        <boxGeometry args={[40, 14, 2]} />
        <meshStandardMaterial map={wheatMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      {/* North Wall Top Trim */}
      <mesh position={[0, 14.2, -169]}>
        <boxGeometry args={[40.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* South Wall (Behind Starting Line at Z = +43) */}
      <mesh position={[0, 7, 43]} receiveShadow castShadow={false}>
        <boxGeometry args={[40, 14, 2]} />
        <meshStandardMaterial map={wheatMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      {/* South Wall Top Trim */}
      <mesh position={[0, 14.2, 43]}>
        <boxGeometry args={[40.5, 0.6, 2.4]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* West Wall (Length: 213m, centered at Z: -63) */}
      <mesh position={[-19, 7, -63]} receiveShadow castShadow={false}>
        <boxGeometry args={[2, 14, 213]} />
        <meshStandardMaterial map={sideWallMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      <mesh position={[-19, 14.2, -63]}>
        <boxGeometry args={[2.4, 0.6, 213.5]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* East Wall (Length: 213m, centered at Z: -63) - castShadow={false} eliminates the harsh shadow box */}
      <mesh position={[19, 7, -63]} receiveShadow castShadow={false}>
        <boxGeometry args={[2, 14, 213]} />
        <meshStandardMaterial map={sideWallMuralTexture} roughness={0.9} color="#ffffff" />
      </mesh>
      <mesh position={[19, 14.2, -63]}>
        <boxGeometry args={[2.4, 0.6, 213.5]} />
        <meshStandardMaterial color="#2d2a26" roughness={0.6} />
      </mesh>

      {/* 3. The Two Distant Cottages Flanking the Tree (Reference Panel 2, 4, 5, 8) */}
      {/* Left Cottage */}
      <group position={[-11.5, 0, -163]}>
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

      {/* Right Cottage */}
      <group position={[11.5, 0, -163]}>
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

      {/* 4. Authentic Arena Wall Digital Countdown Scoreboard (Panel 9 Reference) */}
      <group position={[16.8, 6.0, -145]}>
        {/* Concrete Mounting Slab */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.8, 4.2, 6.8]} />
          <meshStandardMaterial map={concreteTexture} color="#cbd5e1" roughness={0.8} />
        </mesh>
        {/* Recessed Black Display Bezel */}
        <mesh position={[-0.42, 0.2, 0]}>
          <boxGeometry args={[0.1, 2.4, 5.2]} />
          <meshStandardMaterial color="#050505" roughness={0.2} metalness={0.8} />
        </mesh>
        {/* Glowing Red Digital 7-Segment Time Display */}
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

      {/* 5. Authentic Signal Traffic Light Boxes on Steel Posts (Panel 6 Reference) */}
      {/* West Boundary Traffic Light */}
      <group position={[-16.0, 0, -135]}>
        {/* Steel Mounting Post */}
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.18, 9, 12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Rectangular Traffic Signal Housing */}
        <mesh position={[0, 7.5, 0]} castShadow>
          <boxGeometry args={[1.0, 2.4, 0.6]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        {/* Top Sun Visor (Hood) */}
        <mesh position={[0, 8.15, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* Bottom Sun Visor (Hood) */}
        <mesh position={[0, 6.95, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* Upper Lens: RED LIGHT (faces approaching players along +Z) */}
        <mesh position={[0, 8.1, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ff2222' : '#450a0a'}
            emissive={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ef4444' : '#000000'}
            emissiveIntensity={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
        {/* Lower Lens: GREEN LIGHT (faces approaching players along +Z) */}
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
      <group position={[16.0, 0, -135]}>
        {/* Steel Mounting Post */}
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.18, 9, 12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Rectangular Traffic Signal Housing */}
        <mesh position={[0, 7.5, 0]} castShadow>
          <boxGeometry args={[1.0, 2.4, 0.6]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        {/* Top Sun Visor (Hood) */}
        <mesh position={[0, 8.15, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* Bottom Sun Visor (Hood) */}
        <mesh position={[0, 6.95, 0.32]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.35, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* Upper Lens: RED LIGHT */}
        <mesh position={[0, 8.1, 0.31]}>
          <circleGeometry args={[0.34, 24]} />
          <meshStandardMaterial
            color={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ff2222' : '#450a0a'}
            emissive={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? '#ef4444' : '#000000'}
            emissiveIntensity={gamePhase === 'RED_LIGHT' || gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP' ? 4.0 : 0}
            roughness={0.1}
          />
        </mesh>
        {/* Lower Lens: GREEN LIGHT */}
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

      {/* 6. Authentic Squid Game Arena Starting Line (Z = 38) (Reference Panels 1 & 2) */}
      {/* Clean Starting Boundary Line etched across the sand */}
      <mesh position={[0, 0.02, 38]} receiveShadow>
        <planeGeometry args={[37.5, 0.8]} />
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.7}
        />
      </mesh>
      <mesh position={[0, 0.022, 38]} receiveShadow>
        <planeGeometry args={[37.5, 0.4]} />
        <meshStandardMaterial
          color="#dc2626"
          roughness={0.6}
        />
      </mesh>

      {/* Starting Boundary Steel Perimeter Markers (Left and Right) */}
      <group position={[-17.8, 0, 38]}>
        <mesh position={[0, 3.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.25, 7, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.2, 0]} castShadow>
          <boxGeometry args={[0.6, 0.6, 0.6]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
        </mesh>
      </group>
      <group position={[17.8, 0, 38]}>
        <mesh position={[0, 3.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.25, 7, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 7.2, 0]} castShadow>
          <boxGeometry args={[0.6, 0.6, 0.6]} />
          <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* 7. Authentic Squid Game Finish Line (Z = -154, exactly 190m from Start Z = 36) */}
      {/* Scarlet & White Finish Line Ribbon (Panels 2, 4, 5 Reference) */}
      <mesh position={[0, 0.02, -154]} receiveShadow>
        <planeGeometry args={[37.5, 1.2]} />
        <meshStandardMaterial
          map={finishTexture}
          roughness={0.6}
        />
      </mesh>
    </group>
  );
};
