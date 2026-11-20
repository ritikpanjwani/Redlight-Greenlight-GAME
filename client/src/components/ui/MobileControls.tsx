import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { multiplayerService } from '../../services/multiplayerService';
import { Zap, ArrowUp, ArrowDown, Sparkles, Snowflake } from 'lucide-react';

export const MobileControls: React.FC = () => {
  const setInput = useGameStore((state) => state.setInput);
  const input = useGameStore((state) => state.input);
  const gameMode = useGameStore((state) => state.gameMode);
  const isGhost = useGameStore((state) => state.isGhost);
  const isFrozen = useGameStore((state) => state.isFrozen);
  const stamina = useGameStore((state) => state.stamina);
  const canFreezeTarget = useGameStore((state) => state.canFreezeTarget);
  const freezeCooldownUntil = useGameStore((state) => state.freezeCooldownUntil);
  const mouseSensitivity = useGameStore((state) => state.settings.mouseSensitivity || 1.0);

  // Joystick state
  const joystickBaseRef = useRef<HTMLDivElement>(null);
  const [isJoystickActive, setIsJoystickActive] = useState(false);
  const [joystickCenter, setJoystickCenter] = useState<{ x: number; y: number } | null>(null);
  const [stickPos, setStickPos] = useState({ x: 0, y: 0 });
  const joystickTouchIdRef = useRef<number | null>(null);

  // Camera swipe state
  const cameraTouchIdRef = useRef<number | null>(null);
  const lastTouchPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Sprint toggle state for mobile ergonomics (tap-to-toggle or hold)
  const [sprintLocked, setSprintLocked] = useState(false);

  const maxRadius = 52; // Joystick thumb radius in pixels
  const deadZone = 6;   // Deadzone radius in pixels

  // Helper to update joystick coordinates & dispatch normalized vectors
  const processJoystickMove = useCallback(
    (clientX: number, clientY: number, centerX: number, centerY: number) => {
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      const distance = Math.hypot(dx, dy);

      if (distance < deadZone) {
        setStickPos({ x: 0, y: 0 });
        setInput({
          joystickX: 0,
          joystickY: 0,
          forward: false,
          backward: false,
          left: false,
          right: false,
        });
        return;
      }

      const clampedDist = Math.min(distance, maxRadius);
      const angle = Math.atan2(dy, dx);

      const nx = Math.cos(angle) * clampedDist;
      const ny = Math.sin(angle) * clampedDist;

      setStickPos({ x: nx, y: ny });

      // Normalized vector (-1 to 1) with Y inverted so forward is +1
      const normX = nx / maxRadius;
      const normY = -ny / maxRadius;

      // Auto-sprint trigger when pushed to outer edge (> 88%)
      const isOuterSprint = clampedDist >= maxRadius * 0.88 && normY > 0.4;
      if (isOuterSprint && !input.sprint && !sprintLocked) {
        setInput({ sprint: true });
      } else if (!isOuterSprint && !sprintLocked && input.sprint) {
        setInput({ sprint: false });
      }

      setInput({
        joystickX: normX,
        joystickY: normY,
        forward: normY > 0.2,
        backward: normY < -0.2,
        left: normX < -0.2,
        right: normX > 0.2,
      });
    },
    [setInput, input.sprint, sprintLocked]
  );

  // Joystick touch start: dynamically centers joystick under finger
  const handleJoystickZoneStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (joystickTouchIdRef.current !== null) return;

      const touch = e.changedTouches[0];
      joystickTouchIdRef.current = touch.identifier;

      const baseRect = joystickBaseRef.current?.getBoundingClientRect();
      const defaultCenter = baseRect
        ? { x: baseRect.left + baseRect.width / 2, y: baseRect.top + baseRect.height / 2 }
        : { x: touch.clientX, y: touch.clientY };

      setJoystickCenter(defaultCenter);
      setIsJoystickActive(true);
      processJoystickMove(touch.clientX, touch.clientY, defaultCenter.x, defaultCenter.y);
    },
    [processJoystickMove]
  );

  // Camera swipe touch start
  const handleCameraTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (cameraTouchIdRef.current !== null) return;
      const touch = e.changedTouches[0];
      cameraTouchIdRef.current = touch.identifier;
      lastTouchPosRef.current = { x: touch.clientX, y: touch.clientY };
    },
    []
  );

  // Window touchmove and touchend listener for multi-touch handling
  useEffect(() => {
    const handleWindowTouchMove = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];

        // Process active joystick touch
        if (touch.identifier === joystickTouchIdRef.current && joystickCenter) {
          processJoystickMove(touch.clientX, touch.clientY, joystickCenter.x, joystickCenter.y);
        }

        // Process active camera swipe touch
        if (touch.identifier === cameraTouchIdRef.current) {
          const deltaX = touch.clientX - lastTouchPosRef.current.x;
          const deltaY = touch.clientY - lastTouchPosRef.current.y;
          lastTouchPosRef.current = { x: touch.clientX, y: touch.clientY };

          // Scale camera delta with configurable sensitivity
          const sensFactor = 1.8 * mouseSensitivity;
          setInput({
            cameraDeltaX: deltaX * sensFactor,
            cameraDeltaY: deltaY * sensFactor,
          });
        }
      }
    };

    const handleWindowTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];

        if (touch.identifier === joystickTouchIdRef.current) {
          joystickTouchIdRef.current = null;
          setIsJoystickActive(false);
          setJoystickCenter(null);
          setStickPos({ x: 0, y: 0 });
          setInput({
            joystickX: 0,
            joystickY: 0,
            forward: false,
            backward: false,
            left: false,
            right: false,
            sprint: sprintLocked,
          });
        }

        if (touch.identifier === cameraTouchIdRef.current) {
          cameraTouchIdRef.current = null;
          setInput({
            cameraDeltaX: 0,
            cameraDeltaY: 0,
          });
        }
      }
    };

    window.addEventListener('touchmove', handleWindowTouchMove, { passive: false });
    window.addEventListener('touchend', handleWindowTouchEnd);
    window.addEventListener('touchcancel', handleWindowTouchEnd);

    return () => {
      window.removeEventListener('touchmove', handleWindowTouchMove);
      window.removeEventListener('touchend', handleWindowTouchEnd);
      window.removeEventListener('touchcancel', handleWindowTouchEnd);
    };
  }, [joystickCenter, processJoystickMove, setInput, mouseSensitivity, sprintLocked]);

  const toggleSprintLock = () => {
    const next = !sprintLocked;
    setSprintLocked(next);
    setInput({ sprint: next });
  };

  const handleFreezeTap = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (canFreezeTarget && performance.now() >= freezeCooldownUntil && !isFrozen) {
      multiplayerService.sendFreezeRequest(canFreezeTarget.targetId);
    }
  };

  // Stamina circle calculations (radius 22px, circumference ~138.2px)
  const staminaRadius = 22;
  const staminaCircumference = 2 * Math.PI * staminaRadius;
  const staminaOffset = staminaCircumference * (1 - Math.max(0, Math.min(100, stamina)) / 100);

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20 overflow-hidden touch-none">
      {/* 1. Full Right-Side Camera Look/Swipe Area (Excluding bottom-right action button area) */}
      <div
        className="absolute top-0 right-0 w-3/5 h-full pointer-events-auto touch-none"
        onTouchStart={handleCameraTouchStart}
        style={{ touchAction: 'none' }}
      />

      {/* 2. Left Bottom Quadrant: Virtual Joystick Capture Zone */}
      <div
        className="absolute bottom-0 left-0 w-2/5 h-3/5 pointer-events-auto touch-none"
        onTouchStart={handleJoystickZoneStart}
        style={{ touchAction: 'none' }}
      >
        {/* Visual Joystick Base Ring */}
        <div
          ref={joystickBaseRef}
          className={`absolute bottom-4 left-4 sm:bottom-6 sm:left-6 w-28 h-28 rounded-full border-2 transition-colors touch-none flex items-center justify-center backdrop-blur-md pl-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] ${
            isJoystickActive
              ? 'border-emerald-400/80 bg-black/60 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
              : 'border-white/20 bg-black/30 shadow-md'
          }`}
          style={{
            transform: joystickCenter
              ? `translate(${stickPos.x * 0.12}px, ${stickPos.y * 0.12}px)`
              : undefined,
          }}
        >
          {/* Subtle directional ticks */}
          <div className="absolute top-1 w-1 h-1.5 bg-white/25 rounded-full" />
          <div className="absolute bottom-1 w-1 h-1.5 bg-white/25 rounded-full" />
          <div className="absolute left-1 w-1.5 h-1 bg-white/25 rounded-full" />
          <div className="absolute right-1 w-1.5 h-1 bg-white/25 rounded-full" />

          {/* Center Movable Thumbstick */}
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform duration-75 ${
              isJoystickActive
                ? 'bg-gradient-to-b from-emerald-400 to-teal-500 shadow-[0_0_15px_rgba(16,185,129,0.6)]'
                : 'bg-white/35 border border-white/20'
            }`}
            style={{
              transform: `translate(${stickPos.x}px, ${stickPos.y}px)`,
            }}
          >
            <div className="w-4 h-4 rounded-full bg-white/40" />
          </div>
        </div>
      </div>

      {/* 3. Right Bottom Ergonomic Action Cluster (Horizontal / Thumb Arc, Minimizing Vertical Footprint) */}
      <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 pointer-events-auto flex flex-col items-end gap-2 z-30 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]">
        {/* Ghost Mode Flight Controls: Horizontal Row of Compact Buttons */}
        {isGhost ? (
          <div className="flex items-center gap-2">
            {/* Ghost Ascend */}
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setInput({ flyUp: true });
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setInput({ flyUp: false });
              }}
              onMouseDown={() => setInput({ flyUp: true })}
              onMouseUp={() => setInput({ flyUp: false })}
              className={`w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.flyUp
                  ? 'border-sky-400 bg-sky-600/70 shadow-[0_0_15px_rgba(56,189,248,0.8)] text-white'
                  : 'border-sky-500/35 bg-black/45 text-sky-300'
              }`}
              title="Ascend"
            >
              <ArrowUp className="w-5 h-5" />
              <span className="text-[8px] uppercase font-bold tracking-wider">Up</span>
            </button>

            {/* Ghost Descend */}
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setInput({ flyDown: true });
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setInput({ flyDown: false });
              }}
              onMouseDown={() => setInput({ flyDown: true })}
              onMouseUp={() => setInput({ flyDown: false })}
              className={`w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.flyDown
                  ? 'border-sky-400 bg-sky-600/70 shadow-[0_0_15px_rgba(56,189,248,0.8)] text-white'
                  : 'border-sky-500/35 bg-black/45 text-sky-300'
              }`}
              title="Descend"
            >
              <ArrowDown className="w-5 h-5" />
              <span className="text-[8px] uppercase font-bold tracking-wider">Down</span>
            </button>

            {/* Ghost Fast Flight */}
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleSprintLock();
              }}
              onClick={toggleSprintLock}
              className={`w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.sprint || sprintLocked
                  ? 'border-amber-400 bg-amber-600/70 shadow-[0_0_15px_rgba(245,158,11,0.8)] text-white animate-pulse'
                  : 'border-white/20 bg-black/45 text-neutral-300'
              }`}
              title="Fast Flight Toggle"
            >
              <Sparkles className="w-5 h-5" />
              <span className="text-[8px] uppercase font-bold tracking-wider">
                {sprintLocked ? 'Fast' : 'Slow'}
              </span>
            </button>
          </div>
        ) : (
          <>
            {/* Contextual Proximity Freeze Button (Appears ONLY when valid target in range) */}
            {gameMode === 'multiplayer' && canFreezeTarget && !isFrozen && (
              <button
                onTouchStart={handleFreezeTap}
                onClick={handleFreezeTap}
                disabled={performance.now() < freezeCooldownUntil}
                className={`px-3 py-1.5 rounded-full border-2 flex items-center gap-1.5 backdrop-blur-md transition-all active:scale-95 cursor-pointer shadow-lg ${
                  performance.now() >= freezeCooldownUntil
                    ? 'border-cyan-400 bg-cyan-600/80 text-white shadow-[0_0_15px_rgba(6,182,212,0.7)] animate-pulse'
                    : 'border-neutral-700 bg-neutral-900/70 text-neutral-500 cursor-not-allowed'
                }`}
              >
                <Snowflake className="w-4 h-4 animate-spin" />
                <span className="text-[10px] uppercase font-black tracking-wider">
                  FREEZE {canFreezeTarget.targetName.slice(0, 8)}
                </span>
              </button>
            )}

            {/* Bottom Controls: Jump + Sprint with Integrated Circular Stamina Indicator */}
            <div className="flex items-center gap-2.5">
              {/* Compact Jump Button */}
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setInput({ jump: true });
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setInput({ jump: false });
                }}
                onMouseDown={() => setInput({ jump: true })}
                onMouseUp={() => setInput({ jump: false })}
                className="w-11 h-11 rounded-full border-2 border-white/25 bg-black/40 text-neutral-300 backdrop-blur-md flex flex-col items-center justify-center transition-all active:scale-95 active:bg-emerald-500/40 active:border-emerald-400 active:text-white cursor-pointer"
                title="Jump"
              >
                <ArrowUp className="w-5 h-5" />
                <span className="text-[7px] uppercase font-bold">JUMP</span>
              </button>

              {/* Primary Sprint Button with Circular Stamina Ring */}
              <div className="relative w-14 h-14">
                {/* Radial Stamina Progress SVG Ring */}
                <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 56 56">
                  <circle
                    cx="28"
                    cy="28"
                    r={staminaRadius}
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="none"
                    className="text-white/10"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r={staminaRadius}
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="none"
                    strokeDasharray={staminaCircumference}
                    strokeDashoffset={staminaOffset}
                    strokeLinecap="round"
                    className={`transition-all duration-75 ${
                      stamina > 25 ? 'text-amber-400' : 'text-red-500 animate-pulse'
                    }`}
                  />
                </svg>

                <button
                  onTouchStart={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleSprintLock();
                  }}
                  onClick={toggleSprintLock}
                  className={`w-full h-full rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                    input.sprint || sprintLocked
                      ? 'border-rose-500 bg-rose-600/70 shadow-[0_0_20px_rgba(244,63,94,0.7)] text-white font-black'
                      : 'border-white/25 bg-black/45 text-neutral-200'
                  }`}
                  title="Sprint Toggle"
                >
                  <Zap className={`w-5 h-5 ${input.sprint || sprintLocked ? 'fill-current' : ''}`} />
                  <span className="text-[8px] uppercase font-bold tracking-wider mt-0.5">
                    {sprintLocked ? 'LOCK' : 'RUN'}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
