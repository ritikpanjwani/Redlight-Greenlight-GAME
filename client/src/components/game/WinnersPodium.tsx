import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import { useGameStore } from '../../store/useGameStore';
import type { LeaderboardItem } from '../../types';
import { PinkGuard } from './PinkGuard';

interface PodiumSlotConfig {
  rank: number;
  x: number;
  z: number;
  height: number;
  radius: number;
  color: string;
  metalness: number;
  roughness: number;
  glowColor: string;
  badgeLabel: string;
  badgeColor: string;
}

const PODIUM_SLOTS: PodiumSlotConfig[] = [
  {
    rank: 4,
    x: -4.3,
    z: -157.5,
    height: 0.7,
    radius: 0.65,
    color: '#334155',
    metalness: 0.8,
    roughness: 0.3,
    glowColor: '#64748b',
    badgeLabel: '#4',
    badgeColor: '#94a3b8',
  },
  {
    rank: 2,
    x: -2.15,
    z: -158.0,
    height: 1.4,
    radius: 0.72,
    color: '#e2e8f0',
    metalness: 0.92,
    roughness: 0.12,
    glowColor: '#93c5fd',
    badgeLabel: '🥈 2nd',
    badgeColor: '#e2e8f0',
  },
  {
    rank: 1,
    x: 0.0,
    z: -158.3,
    height: 2.1,
    radius: 0.88,
    color: '#f59e0b',
    metalness: 0.95,
    roughness: 0.08,
    glowColor: '#fbbf24',
    badgeLabel: '🥇 1st CHAMPION',
    badgeColor: '#fbbf24',
  },
  {
    rank: 3,
    x: 2.15,
    z: -158.0,
    height: 1.0,
    radius: 0.72,
    color: '#b45309',
    metalness: 0.88,
    roughness: 0.2,
    glowColor: '#d97706',
    badgeLabel: '🥉 3rd',
    badgeColor: '#f59e0b',
  },
  {
    rank: 5,
    x: 4.3,
    z: -157.5,
    height: 0.55,
    radius: 0.65,
    color: '#334155',
    metalness: 0.8,
    roughness: 0.3,
    glowColor: '#64748b',
    badgeLabel: '#5',
    badgeColor: '#94a3b8',
  },
];

interface PodiumAvatarProps {
  player: LeaderboardItem;
  rank: number;
  podiumHeight: number;
}

const PodiumAvatar: React.FC<PodiumAvatarProps> = ({ player, rank, podiumHeight }) => {
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const crownRef = useRef<THREE.Group>(null);

  const numStr = String(player.number || 456).padStart(3, '0');
  const isWinner = rank === 1;
  const isSecond = rank === 2;
  const isThird = rank === 3;
  const isFinished = player.status === 'finished';

  useFrame((state) => {
    const time = state.clock.getElapsedTime();

    if (isWinner) {
      // Champion victorious animation: arms held high in celebration V-shape, waving enthusiastically
      const armWave = Math.sin(time * 3.5) * 0.15;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(-2.5 + armWave, 0, 0.45);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(-2.5 - armWave, 0, -0.45);
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(time * 3.5)) * 0.08;
        torsoRef.current.rotation.x = -0.08 + Math.sin(time * 1.8) * 0.04;
      }
      if (crownRef.current) {
        crownRef.current.position.y = 0.88 + Math.sin(time * 2.0) * 0.04;
        crownRef.current.rotation.y = time * 0.8;
      }
    } else if (isSecond) {
      // 2nd Place: Clapping celebratory pose
      const clap = Math.sin(time * 5.0) * 0.25;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(-1.3, 0.5 + clap * 0.2, 0.2);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(-1.3, -0.5 - clap * 0.2, -0.2);
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(time * 2.0) * 0.02;
      }
    } else if (isThird) {
      // 3rd Place: Proud posture with one celebratory raised fist
      const wave = Math.sin(time * 2.5) * 0.12;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(0.1, 0, 0.15);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(-2.3 + wave, 0, -0.2);
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(time * 2.0) * 0.02;
      }
    } else {
      // 4th & 5th Place: Athletic respectful posture with gentle breathing
      const breath = Math.sin(time * 2.0) * 0.02;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(0.08 + breath, 0, 0.1);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(0.08 + breath, 0, -0.1);
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + breath;
      }
    }
  });

  return (
    <group position={[0, podiumHeight, 0]}>
      {/* 1. Floating Holographic Info Card above Avatar */}
      <group position={[0, 2.25, 0]}>
        {/* Rank Header */}
        <Text
          fontSize={0.24}
          color={isWinner ? '#fbbf24' : isSecond ? '#e2e8f0' : isThird ? '#f59e0b' : '#94a3b8'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.025}
          outlineColor="#000000"
          font={undefined}
        >
          {isWinner
            ? '🥇 1st PLACE'
            : isSecond
            ? '🥈 2nd PLACE'
            : isThird
            ? '🥉 3rd PLACE'
            : `#${rank} PLACE`}
        </Text>

        {/* Player Name and Contestant Number */}
        <Text
          position={[0, -0.24, 0]}
          fontSize={0.16}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.02}
          outlineColor="#000000"
        >
          {`${player.name} [#${numStr}]`}
        </Text>

        {/* Result Subtitle: Finish Time or Distance Traveled */}
        <Text
          position={[0, -0.44, 0]}
          fontSize={0.12}
          color={isFinished ? '#34d399' : '#fb7185'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.015}
          outlineColor="#000000"
        >
          {isFinished
            ? `⏱ ${player.finish_time?.toFixed(1) || '0.0'}s • SURVIVED`
            : `${player.distance_traveled?.toFixed(1) || '0.0'}m • ${player.elimination_reason || 'ELIMINATED'}`}
        </Text>
      </group>

      {/* 2. Floating Golden Crown / Laurel above Rank 1 Champion */}
      {isWinner && (
        <group ref={crownRef} position={[0, 0.88, 0]}>
          <mesh castShadow>
            <torusGeometry args={[0.26, 0.04, 8, 24]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#d97706"
              emissiveIntensity={1.8}
              metalness={0.9}
              roughness={0.1}
            />
          </mesh>
          {/* Crown Spikes */}
          {[0, 1, 2, 3, 4].map((i) => {
            const ang = (i * Math.PI * 2) / 5;
            return (
              <mesh key={i} position={[Math.cos(ang) * 0.25, 0.08, Math.sin(ang) * 0.25]}>
                <coneGeometry args={[0.04, 0.12, 6]} />
                <meshStandardMaterial color="#fef08a" metalness={0.9} roughness={0.1} />
              </mesh>
            );
          })}
        </group>
      )}

      {/* 3. Authentic Contestant Character Model */}
      <group position={[0, 0, 0]}>
        {/* Pelvis / Pants Hips */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[0.54, 0.22, 0.32]} />
          <meshStandardMaterial color="#0d4639" roughness={0.7} />
        </mesh>

        {/* Left Leg */}
        <group position={[-0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial color="#115243" roughness={0.7} />
          </mesh>
          <mesh position={[-0.105, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.58]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          {/* Shoe */}
          <mesh position={[0, -0.61, 0.04]} castShadow>
            <boxGeometry args={[0.14, 0.08, 0.26]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
        </group>

        {/* Right Leg */}
        <group position={[0.18, 0.65, 0]}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.095, 0.58, 12]} />
            <meshStandardMaterial color="#115243" roughness={0.7} />
          </mesh>
          <mesh position={[0.105, -0.3, 0]}>
            <planeGeometry args={[0.03, 0.58]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          {/* Shoe */}
          <mesh position={[0, -0.61, 0.04]} castShadow>
            <boxGeometry args={[0.14, 0.08, 0.26]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
        </group>

        {/* Torso & Head */}
        <group ref={torsoRef} position={[0, 1.05, 0]}>
          {/* Jacket */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.65, 0.36]} />
            <meshStandardMaterial color="#115243" roughness={0.68} metalness={0.08} />
          </mesh>

          {/* White Zipper */}
          <mesh position={[0, 0, 0.185]}>
            <planeGeometry args={[0.05, 0.64]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>

          {/* White Shoulder Stripes */}
          <mesh position={[-0.315, 0.05, 0]}>
            <boxGeometry args={[0.02, 0.55, 0.12]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0.315, 0.05, 0]}>
            <boxGeometry args={[0.02, 0.55, 0.12]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>

          {/* Front Number Badge */}
          <mesh position={[0.15, 0.12, 0.186]}>
            <planeGeometry args={[0.20, 0.13]} />
            <meshStandardMaterial color="#ffffff" roughness={0.3} />
          </mesh>
          <Text
            position={[0.15, 0.12, 0.188]}
            fontSize={0.075}
            color="#0f172a"
            anchorX="center"
            anchorY="middle"
          >
            {numStr}
          </Text>

          {/* Back Number Badge */}
          <mesh position={[0, 0.1, -0.186]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.36, 0.24]} />
            <meshStandardMaterial color="#ffffff" roughness={0.3} />
          </mesh>
          <Text
            position={[0, 0.1, -0.188]}
            rotation={[0, Math.PI, 0]}
            fontSize={0.14}
            color="#09090b"
            anchorX="center"
            anchorY="middle"
          >
            {numStr}
          </Text>

          {/* Head & Hair */}
          <group ref={headRef} position={[0, 0.54, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.22, 20, 20]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} metalness={0.02} />
            </mesh>
            <mesh position={[0, 0.08, -0.04]} castShadow>
              <sphereGeometry args={[0.23, 20, 20]} />
              <meshStandardMaterial color="#18181b" roughness={0.65} />
            </mesh>
          </group>

          {/* Left Arm */}
          <group ref={leftArmRef} position={[-0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial color="#115243" roughness={0.68} />
            </mesh>
            <mesh position={[-0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>

          {/* Right Arm */}
          <group ref={rightArmRef} position={[0.4, 0.22, 0]}>
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 10, 10]} />
              <meshStandardMaterial color="#115243" roughness={0.68} />
            </mesh>
            <mesh position={[0.09, -0.22, 0]}>
              <planeGeometry args={[0.03, 0.4]} />
              <meshStandardMaterial color="#ffffff" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#eec8a3" roughness={0.55} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
};

export const WinnersPodium: React.FC = () => {
  const isPodiumActive = useGameStore(
    (state) =>
      state.gamePhase === 'MATCH_OVER' ||
      state.gamePhase === 'TIME_UP' ||
      (state.gameMode === 'singleplayer' && state.gamePhase === 'PLAYER_WON')
  );
  const multiplayerResults = useGameStore((state) => state.multiplayerResults);
  const playerName = useGameStore((state) => state.playerName);
  const playerNumber = useGameStore((state) => state.playerNumber);

  // Confetti particles reference
  const confettiMeshRef = useRef<THREE.InstancedMesh>(null);
  const dummyRef = useRef(new THREE.Object3D());
  const podiumRootRef = useRef<THREE.Group>(null);
  const confettiCount = 140;

  const { gl, scene, camera } = useThree();
  const shadersPrewarmedRef = useRef(false);

  // Pre-compile all podium shader programs on mount to prevent any game-over hitch
  useEffect(() => {
    if (shadersPrewarmedRef.current || !podiumRootRef.current) return;
    try {
      const prevVisible = podiumRootRef.current.visible;
      podiumRootRef.current.visible = true;
      gl.compile(scene, camera, podiumRootRef.current as any);
      podiumRootRef.current.visible = prevVisible;
      shadersPrewarmedRef.current = true;
    } catch {
      // Non-fatal fallback
    }
  }, [gl, scene, camera]);

  const confettiData = useMemo(() => {
    const data = [];
    for (let i = 0; i < confettiCount; i++) {
      data.push({
        x: (Math.random() - 0.5) * 12,
        y: Math.random() * 8 + 3,
        z: -158 + (Math.random() - 0.5) * 5,
        speedY: Math.random() * 1.5 + 0.8,
        rotSpeedX: Math.random() * 3 + 1,
        rotSpeedY: Math.random() * 4 + 1,
        color: ['#fbbf24', '#f43f5e', '#10b981', '#38bdf8', '#f8fafc', '#a855f7'][
          Math.floor(Math.random() * 6)
        ],
        scale: Math.random() * 0.12 + 0.08,
      });
    }
    return data;
  }, []);

  // Compute top 5 players for the podium
  const top5Players: Array<LeaderboardItem | null> = useMemo(() => {
    if (multiplayerResults?.leaderboard && multiplayerResults.leaderboard.length > 0) {
      const top = multiplayerResults.leaderboard.slice(0, 5);
      return PODIUM_SLOTS.map((slot) => {
        const found = top.find((p) => p.rank === slot.rank);
        return found || null;
      });
    }

    // Single-player or fallback mock podium for current player
    const currentPhase = useGameStore.getState().gamePhase;
    const fallbackPlayer: LeaderboardItem = {
      rank: 1,
      player_id: 'local_player',
      name: playerName || 'Player 456',
      number: playerNumber || 456,
      status: currentPhase === 'PLAYER_WON' ? 'finished' : 'eliminated',
      finish_time: currentPhase === 'PLAYER_WON' ? 84.5 : undefined,
      distance_traveled: 190.0,
      elimination_reason: currentPhase === 'TIME_UP' ? 'Time expired' : undefined,
    };

    return PODIUM_SLOTS.map((slot) => (slot.rank === 1 ? fallbackPlayer : null));
  }, [multiplayerResults, playerName, playerNumber, isPodiumActive]);

  // Update animated celebratory confetti (zero-allocations, runs only when podium active)
  useFrame((state, delta) => {
    if (!isPodiumActive || !confettiMeshRef.current) return;
    const dummy = dummyRef.current;
    const time = state.clock.getElapsedTime();

    for (let i = 0; i < confettiCount; i++) {
      const p = confettiData[i];
      p.y -= p.speedY * delta;
      if (p.y < 0.2) p.y = Math.random() * 4 + 7;

      dummy.position.set(
        p.x + Math.sin(time * 2 + i) * 0.35,
        p.y,
        p.z + Math.cos(time * 1.5 + i) * 0.35
      );
      dummy.rotation.set(time * p.rotSpeedX, time * p.rotSpeedY, i);
      dummy.scale.set(p.scale, p.scale * 0.6, p.scale);
      dummy.updateMatrix();

      confettiMeshRef.current.setMatrixAt(i, dummy.matrix);
    }
    confettiMeshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={podiumRootRef} position={[0, 0, 0]} visible={isPodiumActive}>
      {/* 1. Ceremonial Grand Stage Floor (Length 14m, Depth 7m) */}
      <mesh position={[0, 0.12, -158]} receiveShadow castShadow>
        <boxGeometry args={[14.0, 0.24, 7.0]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.7} />
      </mesh>

      {/* Neon Edge Trim on Stage Floor (Squid Game Pink Glowing Line) */}
      <mesh position={[0, 0.25, -154.5]}>
        <boxGeometry args={[14.1, 0.04, 0.08]} />
        <meshStandardMaterial
          color="#ff2079"
          emissive="#ff2079"
          emissiveIntensity={3.0}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[-7.0, 0.25, -158]}>
        <boxGeometry args={[0.08, 0.04, 7.0]} />
        <meshStandardMaterial
          color="#ff2079"
          emissive="#ff2079"
          emissiveIntensity={3.0}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[7.0, 0.25, -158]}>
        <boxGeometry args={[0.08, 0.04, 7.0]} />
        <meshStandardMaterial
          color="#ff2079"
          emissive="#ff2079"
          emissiveIntensity={3.0}
          roughness={0.2}
        />
      </mesh>

      {/* Sentry Pink Guards Flanking the Winners' Stage */}
      <PinkGuard position={[-6.2, 0.24, -157]} rotation={[0, 0.35, 0]} symbol="triangle" hasRifle={true} />
      <PinkGuard position={[6.2, 0.24, -157]} rotation={[0, -0.35, 0]} symbol="triangle" hasRifle={true} />

      {/* 2. Top 5 Ranked Podium Pedestals */}
      {PODIUM_SLOTS.map((slot, idx) => {
        const player = top5Players[idx];

        return (
          <group key={slot.rank} position={[slot.x, 0.24, slot.z]}>
            {/* The Solid Pedestal Column */}
            <mesh position={[0, slot.height / 2, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[slot.radius, slot.radius * 1.08, slot.height, 28]} />
              <meshStandardMaterial
                color={slot.color}
                metalness={slot.metalness}
                roughness={slot.roughness}
              />
            </mesh>

            {/* Glowing Base LED Trim Ring */}
            <mesh position={[0, 0.06, 0]}>
              <cylinderGeometry args={[slot.radius * 1.1, slot.radius * 1.12, 0.1, 28]} />
              <meshStandardMaterial
                color={slot.glowColor}
                emissive={slot.glowColor}
                emissiveIntensity={slot.rank === 1 ? 3.5 : 2.0}
                roughness={0.1}
              />
            </mesh>

            {/* Glowing Top Ring Rim */}
            <mesh position={[0, slot.height, 0]}>
              <torusGeometry args={[slot.radius, 0.03, 8, 28]} />
              <meshStandardMaterial
                color={slot.glowColor}
                emissive={slot.glowColor}
                emissiveIntensity={slot.rank === 1 ? 2.5 : 1.2}
              />
            </mesh>

            {/* Front 3D Rank Number Plaque */}
            <mesh position={[0, slot.height * 0.5, slot.radius * 1.02]}>
              <planeGeometry args={[0.65, 0.36]} />
              <meshStandardMaterial color="#09090b" roughness={0.3} metalness={0.7} />
            </mesh>
            <Text
              position={[0, slot.height * 0.5, slot.radius * 1.03]}
              fontSize={0.2}
              color={slot.badgeColor}
              anchorX="center"
              anchorY="middle"
              outlineWidth={0.015}
              outlineColor="#000000"
            >
              {slot.badgeLabel}
            </Text>

            {/* Special Volumetric Spotlight Beam & Aura for Rank 1 Winner (Zero dynamic lights / shader recompiles) */}
            {slot.rank === 1 && (
              <>
                <mesh position={[0, slot.height + 2.5, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[1.5, 5.0, 24, 1, true]} />
                  <meshBasicMaterial
                    color="#fbbf24"
                    transparent
                    opacity={0.16}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
                {/* Golden circular floor aura */}
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                  <circleGeometry args={[1.5, 32]} />
                  <meshBasicMaterial color="#fbbf24" transparent opacity={0.35} />
                </mesh>
              </>
            )}

            {/* 3D Actual Character Avatar Standing on Pedestal Top */}
            {player && (
              <PodiumAvatar
                player={player}
                rank={slot.rank}
                podiumHeight={slot.height}
              />
            )}
          </group>
        );
      })}

      {/* 3. Celebratory Fluttering Confetti Mesh Particles */}
      <instancedMesh ref={confettiMeshRef} args={[undefined, undefined, confettiCount]}>
        <planeGeometry args={[0.2, 0.12]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={1.5}
          side={THREE.DoubleSide}
          roughness={0.3}
        />
      </instancedMesh>
    </group>
  );
};
