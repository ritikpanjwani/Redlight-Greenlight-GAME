import React, { useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GAME_CONFIG, easeInOutCubic } from '../../game-logic/gameConfig';
import { Eye, Minimize2, Video } from 'lucide-react';

class CCTVErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: any) {
    console.warn('[DollFaceCCTV] Suppressed CCTV canvas error:', err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black/90 text-neutral-400 font-mono text-[10px] p-2 text-center">
          <Video className="w-5 h-5 text-rose-500 mb-1 animate-pulse" />
          <span className="text-rose-400 font-bold">SIGNAL LOSS</span>
          <span className="text-[9px] text-neutral-500">SURVEILLANCE CAM #01</span>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * 3D Doll Model & Dynamic Surveillance Camera inside the CCTV Feed
 * Framed perfectly so the full face, pigtails, and shoulders are clearly visible.
 */
const DollSurveillanceScene: React.FC = () => {
  const { camera } = useThree();

  const dollRotatorRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEyeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rightEyeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const leftPupilRef = useRef<THREE.Mesh>(null);
  const rightPupilRef = useRef<THREE.Mesh>(null);
  const laserBeamsRef = useRef<THREE.Group>(null);
  const redRimLightRef = useRef<THREE.PointLight>(null);

  // Rotation & Zoom state - Framed so full face, pigtails, and shoulders are clearly visible
  // Starts at Math.PI (facing away towards tree, displaying backside of head during Green Light)
  const currentRotation = useRef(Math.PI);
  const targetCameraZ = useRef(3.75);
  const targetCameraY = useRef(-0.22);

  useFrame(({ clock }, delta) => {
    const elapsed = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    const storeState = useGameStore.getState();
    const gamePhase = storeState.gamePhase;
    const redLightTurnStartTime = storeState.redLightTurnStartTime;
    const redLightWatchingDuration = storeState.redLightWatchingDuration;

    const isRedPhase =
      gamePhase === 'RED_LIGHT' ||
      gamePhase === 'PLAYER_ELIMINATED' ||
      gamePhase === 'TIME_UP';

    if (isRedPhase) {
      const elapsedSinceTurnStart =
        redLightTurnStartTime > 0
          ? Math.max(0, (performance.now() - redLightTurnStartTime) / 1000)
          : 0;
      const turnTowardsDur = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 0.30s
      const watchingDur = redLightWatchingDuration || 2.75;
      const survEnd = turnTowardsDur + watchingDur;
      const turnAwayDur = GAME_CONFIG.DOLL_TURN_AWAY_DURATION_SECONDS; // 0.40s

      if (elapsedSinceTurnStart < turnTowardsDur) {
        // Phase 1: Rapid 300ms mechanical 180° turn from back (Math.PI) to front (0.0)
        const progress = Math.min(1, elapsedSinceTurnStart / turnTowardsDur);
        const eased = easeInOutCubic(progress);
        currentRotation.current = Math.PI - eased * Math.PI;
        targetCameraZ.current = THREE.MathUtils.lerp(3.75, 3.45, eased);
        targetCameraY.current = -0.22;

        if (laserBeamsRef.current) laserBeamsRef.current.visible = false;
        const eyeIntensity = THREE.MathUtils.lerp(0.0, 3.8, eased);
        if (leftEyeMatRef.current && rightEyeMatRef.current) {
          leftEyeMatRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMatRef.current.emissiveIntensity = eyeIntensity;
          leftEyeMatRef.current.color.set('#ef4444');
          rightEyeMatRef.current.color.set('#ef4444');
        }
        if (redRimLightRef.current) {
          redRimLightRef.current.intensity = eased * 2.0;
        }
        if (headRef.current) {
          headRef.current.rotation.y = 0;
          headRef.current.rotation.z = 0;
        }
      } else if (elapsedSinceTurnStart < survEnd) {
        // Phase 2: Doll actively watching with eyes locked and scanning side-to-side!
        currentRotation.current = 0.0;
        targetCameraZ.current = 3.45;
        targetCameraY.current = -0.22;

        if (laserBeamsRef.current) laserBeamsRef.current.visible = true;
        if (leftEyeMatRef.current && rightEyeMatRef.current) {
          leftEyeMatRef.current.emissiveIntensity = 3.8;
          rightEyeMatRef.current.emissiveIntensity = 3.8;
          leftEyeMatRef.current.color.set('#ef4444');
          rightEyeMatRef.current.color.set('#ef4444');
        }
        if (redRimLightRef.current) {
          redRimLightRef.current.intensity = 2.0;
        }

        // Active mechanical surveillance head turn side-to-side (sweeping players)
        if (headRef.current) {
          headRef.current.rotation.y = Math.sin(elapsed * 2.6) * 0.16;
          headRef.current.rotation.z = Math.sin(elapsed * 1.6) * 0.03;
        }

        // Robotic eye jitter / scanning
        const eyeJitterX = Math.sin(elapsed * 6.0) * 0.015;
        if (leftPupilRef.current) leftPupilRef.current.position.x = -0.24 + eyeJitterX;
        if (rightPupilRef.current) rightPupilRef.current.position.x = 0.24 + eyeJitterX;
      } else {
        // Phase 3: Surveillance ending, doll smoothly turns 180° back away towards tree
        const awayElapsed = elapsedSinceTurnStart - survEnd;
        const awayProgress = Math.min(1, awayElapsed / turnAwayDur);
        const easedAway = easeInOutCubic(awayProgress);
        currentRotation.current = easedAway * Math.PI;
        targetCameraZ.current = THREE.MathUtils.lerp(3.45, 3.75, easedAway);
        targetCameraY.current = -0.22;

        if (laserBeamsRef.current) laserBeamsRef.current.visible = false;
        const eyeIntensity = THREE.MathUtils.lerp(3.8, 0.0, easedAway);
        if (leftEyeMatRef.current && rightEyeMatRef.current) {
          leftEyeMatRef.current.emissiveIntensity = eyeIntensity;
          rightEyeMatRef.current.emissiveIntensity = eyeIntensity;
        }
        if (redRimLightRef.current) {
          redRimLightRef.current.intensity = (1 - easedAway) * 2.0;
        }
        if (headRef.current) {
          headRef.current.rotation.y = 0;
          headRef.current.rotation.z = 0;
        }
      }
    } else {
      // GREEN LIGHT / COUNTDOWN: Doll strictly faces away towards tree (Math.PI)
      // Camera sees backside of doll's head and pigtails first, with gentle singing head bob/sway
      currentRotation.current = Math.PI;
      targetCameraZ.current = 3.75;
      targetCameraY.current = -0.22;

      if (laserBeamsRef.current) laserBeamsRef.current.visible = false;
      if (leftEyeMatRef.current && rightEyeMatRef.current) {
        leftEyeMatRef.current.emissiveIntensity = 0.0;
        rightEyeMatRef.current.emissiveIntensity = 0.0;
        leftEyeMatRef.current.color.set('#18181b');
        rightEyeMatRef.current.color.set('#18181b');
      }
      if (redRimLightRef.current) {
        redRimLightRef.current.intensity = 0;
      }
      if (headRef.current) {
        // Singing rhythmic head sway and bob when turned away
        headRef.current.rotation.y = Math.sin(elapsed * 2.4) * 0.10;
        headRef.current.rotation.z = Math.sin(elapsed * 3.6) * 0.04;
      }
    }

    // Apply rotation to group
    if (dollRotatorRef.current) {
      dollRotatorRef.current.rotation.y = currentRotation.current;
    }

    // Smooth camera damping
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCameraZ.current, dt * 8);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCameraY.current, dt * 8);
    camera.lookAt(0, -0.22, 0);
  });

  return (
    <>
      {/* Studio Lighting inside CCTV Camera */}
      <ambientLight intensity={1.3} />
      <directionalLight position={[0, 4, 3]} intensity={2.2} />
      <directionalLight position={[0, -2, 2]} intensity={0.7} />
      <pointLight ref={redRimLightRef} position={[0, 0.8, 1.5]} color="#ef4444" intensity={0} distance={4} />

      {/* Rotating Doll Bust */}
      <group ref={dollRotatorRef} position={[0, 0, 0]}>
        {/* Upper Torso / Schoolgirl Shirt & Shoulders */}
        <group position={[0, -0.95, 0]}>
          {/* Yellow Polo Shirt */}
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[0.72, 0.80, 0.70, 20]} />
            <meshStandardMaterial color="#facc15" roughness={0.6} />
          </mesh>
          {/* Orange Pinafore Front Square Bib */}
          <mesh position={[0, 0.06, 0.62]}>
            <boxGeometry args={[0.92, 0.58, 0.1]} />
            <meshStandardMaterial color="#ea580c" roughness={0.65} />
          </mesh>
          {/* Left & Right Shoulders with Pinafore Straps */}
          <mesh position={[-0.38, 0.12, 0.08]} rotation={[0.15, 0, 0]}>
            <boxGeometry args={[0.24, 0.72, 0.72]} />
            <meshStandardMaterial color="#ea580c" roughness={0.65} />
          </mesh>
          <mesh position={[0.38, 0.12, 0.08]} rotation={[0.15, 0, 0]}>
            <boxGeometry args={[0.24, 0.72, 0.72]} />
            <meshStandardMaterial color="#ea580c" roughness={0.65} />
          </mesh>
          {/* Left Shoulder Cap */}
          <mesh position={[-0.78, 0.05, 0]} rotation={[0, 0, -0.2]}>
            <cylinderGeometry args={[0.24, 0.22, 0.45, 14]} />
            <meshStandardMaterial color="#facc15" roughness={0.6} />
          </mesh>
          {/* Right Shoulder Cap */}
          <mesh position={[0.78, 0.05, 0]} rotation={[0, 0, 0.2]}>
            <cylinderGeometry args={[0.24, 0.22, 0.45, 14]} />
            <meshStandardMaterial color="#facc15" roughness={0.6} />
          </mesh>
          {/* White Peter-Pan Collar */}
          <mesh position={[-0.22, 0.40, 0.22]} rotation={[0.2, 0, -0.3]}>
            <boxGeometry args={[0.34, 0.07, 0.28]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0.22, 0.40, 0.22]} rotation={[0.2, 0, 0.3]}>
            <boxGeometry args={[0.34, 0.07, 0.28]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          {/* Orange Pinafore Back Square Bib */}
          <mesh position={[0, 0.06, -0.62]}>
            <boxGeometry args={[0.92, 0.58, 0.1]} />
            <meshStandardMaterial color="#ea580c" roughness={0.65} />
          </mesh>
          {/* Orange Pinafore Waistband */}
          <mesh position={[0, -0.32, 0]}>
            <cylinderGeometry args={[0.74, 0.82, 0.14, 20]} />
            <meshStandardMaterial color="#c2410c" roughness={0.6} />
          </mesh>
          {/* White Peter-Pan Collar Back */}
          <mesh position={[-0.22, 0.40, -0.22]} rotation={[-0.2, 0, -0.3]}>
            <boxGeometry args={[0.34, 0.07, 0.28]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0.22, 0.40, -0.22]} rotation={[-0.2, 0, 0.3]}>
            <boxGeometry args={[0.34, 0.07, 0.28]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        </group>

        {/* Neck */}
        <mesh position={[0, -0.52, 0]}>
          <cylinderGeometry args={[0.22, 0.24, 0.36, 16]} />
          <meshStandardMaterial color="#fbe8d7" roughness={0.4} />
        </mesh>

        {/* Porcelain Head Young-Hee */}
        <group ref={headRef} position={[0, 0, 0]}>
          {/* Face Sphere */}
          <mesh>
            <sphereGeometry args={[0.72, 28, 28]} />
            <meshStandardMaterial color="#fbe8d7" roughness={0.35} metalness={0.05} />
          </mesh>

          {/* Rosy Pink Cheek Blush (Left & Right) */}
          <mesh position={[-0.38, -0.05, 0.60]} rotation={[0, -0.35, 0]}>
            <circleGeometry args={[0.14, 16]} />
            <meshBasicMaterial color="#fb7185" transparent opacity={0.65} />
          </mesh>
          <mesh position={[0.38, -0.05, 0.60]} rotation={[0, 0.35, 0]}>
            <circleGeometry args={[0.14, 16]} />
            <meshBasicMaterial color="#fb7185" transparent opacity={0.65} />
          </mesh>

          {/* Petite Doll Lips */}
          <mesh position={[0, -0.2, 0.69]}>
            <boxGeometry args={[0.16, 0.06, 0.05]} />
            <meshStandardMaterial color="#e11d48" roughness={0.3} />
          </mesh>

          {/* Neat Straight Black Bangs / Fringe */}
          <mesh position={[0, 0.35, 0.54]} rotation={[-0.15, 0, 0]}>
            <boxGeometry args={[0.96, 0.38, 0.32]} />
            <meshStandardMaterial color="#171717" roughness={0.5} />
          </mesh>
          {/* Black Hair Back Skull Cap */}
          <mesh position={[0, 0.1, -0.12]}>
            <sphereGeometry args={[0.76, 24, 24]} />
            <meshStandardMaterial color="#171717" roughness={0.5} />
          </mesh>

          {/* Left Ponytail & Purple Scrunchie (Hanging naturally down) */}
          <group position={[-0.72, 0.1, -0.12]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.12, 0.05, 12, 18]} />
              <meshStandardMaterial color="#9333ea" roughness={0.4} />
            </mesh>
            <mesh position={[-0.08, -0.38, 0]} rotation={[0, 0, 0.12]}>
              <capsuleGeometry args={[0.11, 0.54, 12, 16]} />
              <meshStandardMaterial color="#171717" roughness={0.5} />
            </mesh>
          </group>

          {/* Right Ponytail & Purple Scrunchie (Hanging naturally down) */}
          <group position={[0.72, 0.1, -0.12]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.12, 0.05, 12, 18]} />
              <meshStandardMaterial color="#9333ea" roughness={0.4} />
            </mesh>
            <mesh position={[0.08, -0.38, 0]} rotation={[0, 0, -0.12]}>
              <capsuleGeometry args={[0.11, 0.54, 12, 16]} />
              <meshStandardMaterial color="#171717" roughness={0.5} />
            </mesh>
          </group>

          {/* Left Almond-Shaped Surveillance Camera Eye */}
          <group ref={leftPupilRef} position={[-0.24, 0.08, 0.65]}>
            <mesh>
              <sphereGeometry args={[0.12, 16, 16]} />
              <meshStandardMaterial
                ref={leftEyeMatRef}
                color="#18181b"
                emissive="#ef4444"
                emissiveIntensity={0.2}
                roughness={0.15}
              />
            </mesh>
            {/* Catchlight */}
            <mesh position={[-0.03, 0.03, 0.11]}>
              <circleGeometry args={[0.02, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* Right Almond-Shaped Surveillance Camera Eye */}
          <group ref={rightPupilRef} position={[0.24, 0.08, 0.65]}>
            <mesh>
              <sphereGeometry args={[0.12, 16, 16]} />
              <meshStandardMaterial
                ref={rightEyeMatRef}
                color="#18181b"
                emissive="#ef4444"
                emissiveIntensity={0.2}
                roughness={0.15}
              />
            </mesh>
            {/* Catchlight */}
            <mesh position={[-0.03, 0.03, 0.11]}>
              <circleGeometry args={[0.02, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* Red Surveillance Laser Beams from Eyes */}
          <group ref={laserBeamsRef} visible={false}>
            <mesh position={[-0.24, -0.5, 1.8]} rotation={[0.25, 0.04, 0]}>
              <coneGeometry args={[0.4, 3.2, 12, 1, true]} />
              <meshBasicMaterial
                color="#ef4444"
                transparent
                opacity={0.25}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0.24, -0.5, 1.8]} rotation={[0.25, -0.04, 0]}>
              <coneGeometry args={[0.4, 3.2, 12, 1, true]} />
              <meshBasicMaterial
                color="#ef4444"
                transparent
                opacity={0.25}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>
      </group>
    </>
  );
};

/**
 * Tactical CCTV Surveillance Monitor Component in the Game HUD
 * Clean, unobstructed video feed of the Doll showing face, pigtails, and shoulders.
 * Completely free of clutter, badges, or distracting text overlays.
 */
interface DollFaceCCTVProps {
  compact?: boolean;
}

export const DollFaceCCTV: React.FC<DollFaceCCTVProps> = ({ compact = false }) => {
  const [collapsed, setCollapsed] = useState(compact);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const redLightTurnStartTime = useGameStore((state) => state.redLightTurnStartTime);
  const redLightWatchingDuration = useGameStore((state) => state.redLightWatchingDuration);

  const isRedPhase =
    gamePhase === 'RED_LIGHT' ||
    gamePhase === 'PLAYER_ELIMINATED' ||
    gamePhase === 'TIME_UP';

  // Compute turn progress for subtle border state
  const turnDurationMs = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS * 1000;
  const watchingDurationMs = (redLightWatchingDuration || 2.75) * 1000;
  const elapsedMs = redLightTurnStartTime > 0 ? performance.now() - redLightTurnStartTime : 0;
  const isTurningTowards = isRedPhase && elapsedMs < turnDurationMs;
  const isTurningAway = isRedPhase && elapsedMs >= turnDurationMs + watchingDurationMs;
  const isActivelyWatching = isRedPhase && !isTurningTowards && !isTurningAway;

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className={`px-2 py-1 rounded-xl border backdrop-blur-md flex items-center gap-1.5 font-mono text-[10px] font-bold transition-all active:scale-95 cursor-pointer shadow-md select-none ${
          isActivelyWatching
            ? 'border-red-500 bg-red-950/70 text-red-300 shadow-[0_0_12px_rgba(239,68,68,0.5)] animate-pulse'
            : isTurningTowards || isTurningAway
            ? 'border-amber-500 bg-amber-950/60 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.4)]'
            : 'border-emerald-500/50 bg-neutral-950/80 text-emerald-300'
        }`}
        title="Tap to Expand Doll Surveillance Feed"
      >
        <Eye className="w-3.5 h-3.5" />
        <span>{isActivelyWatching ? 'WATCHING' : isTurningTowards ? 'TURNING' : 'AWAY'}</span>
        <Video className="w-3 h-3 text-neutral-400 ml-0.5" />
      </button>
    );
  }

  return (
    <div
      className={`relative ${
        compact ? 'w-[105px] h-[68px]' : 'w-[155px] h-[100px] sm:w-[200px] sm:h-[130px]'
      } rounded-xl overflow-hidden border-2 transition-all duration-300 shadow-2xl backdrop-blur-md select-none ${
        isActivelyWatching
          ? 'border-red-500 bg-red-950/40 shadow-[0_0_25px_rgba(239,68,68,0.6)] animate-pulse'
          : isTurningTowards || isTurningAway
          ? 'border-amber-500 bg-amber-950/30 shadow-[0_0_20px_rgba(245,158,11,0.5)]'
          : 'border-emerald-500/70 bg-emerald-950/20 shadow-[0_0_18px_rgba(16,185,129,0.3)]'
      }`}
    >
      {/* Minimize button */}
      <button
        onClick={() => setCollapsed(true)}
        className="absolute top-1 right-1 z-20 p-1 rounded-md bg-black/60 hover:bg-black/80 text-neutral-400 hover:text-white transition-all cursor-pointer"
        title="Minimize Doll Camera"
      >
        <Minimize2 className="w-3 h-3" />
      </button>

      {/* 3D Surveillance Camera Canvas (low-power, DPR clamped to 1 for PiP view) */}
      <CCTVErrorBoundary>
        <Canvas
          camera={{ position: [0, -0.22, 3.75], fov: 44 }}
          dpr={1}
          gl={{ antialias: false, alpha: true, powerPreference: 'low-power', depth: true, stencil: false }}
          className="w-full h-full pointer-events-none"
        >
          <DollSurveillanceScene />
        </Canvas>
      </CCTVErrorBoundary>

      {/* Subtle CRT Scanline Overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.4)_50%)] bg-[length:100%_4px]"
      />
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]" />

      {/* Clean Minimalist Corner Framing Brackets */}
      <div className="absolute inset-2 sm:inset-3 pointer-events-none flex flex-col justify-between">
        <div className="flex justify-between w-full">
          <div
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 border-t-2 border-l-2 transition-colors duration-200 ${
              isActivelyWatching
                ? 'border-red-400'
                : isTurningTowards || isTurningAway
                ? 'border-amber-400'
                : 'border-emerald-400/60'
            }`}
          />
          <div
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 border-t-2 border-r-2 transition-colors duration-200 ${
              isActivelyWatching
                ? 'border-red-400'
                : isTurningTowards || isTurningAway
                ? 'border-amber-400'
                : 'border-emerald-400/60'
            }`}
          />
        </div>

        <div className="flex justify-between w-full">
          <div
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 border-b-2 border-l-2 transition-colors duration-200 ${
              isActivelyWatching
                ? 'border-red-400'
                : isTurningTowards || isTurningAway
                ? 'border-amber-400'
                : 'border-emerald-400/60'
            }`}
          />
          <div
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 border-b-2 border-r-2 transition-colors duration-200 ${
              isActivelyWatching
                ? 'border-red-400'
                : isTurningTowards || isTurningAway
                ? 'border-amber-400'
                : 'border-emerald-400/60'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
