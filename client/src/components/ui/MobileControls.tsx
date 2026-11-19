import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { Zap, ArrowUp, ArrowDown, Hand, Sparkles } from 'lucide-react';

export const MobileControls: React.FC = () => {
  const setInput = useGameStore((state) => state.setInput);
  const input = useGameStore((state) => state.input);
  const gameMode = useGameStore((state) => state.gameMode);
  const isGhost = useGameStore((state) => state.isGhost);
  const canGrabTarget = useGameStore((state) => state.canGrabTarget);
  const activeInteraction = useGameStore((state) => state.activeInteraction);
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

  const maxRadius = 56; // Joystick thumb radius in pixels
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

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20 overflow-hidden touch-none">
      {/* 1. Full Right-Side Camera Look/Swipe Area (Excluding action buttons corner) */}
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
          className={`absolute bottom-6 left-6 w-32 h-32 rounded-full border-2 transition-colors touch-none flex items-center justify-center backdrop-blur-md ${
            isJoystickActive
              ? 'border-emerald-400/80 bg-black/60 shadow-[0_0_25px_rgba(16,185,129,0.4)]'
              : 'border-white/25 bg-black/35 shadow-lg'
          }`}
          style={{
            transform: joystickCenter
              ? `translate(${stickPos.x * 0.15}px, ${stickPos.y * 0.15}px)`
              : undefined,
          }}
        >
          {/* Outer sprint indicator ring */}
          <div className="absolute inset-1 rounded-full border border-dashed border-white/10 pointer-events-none" />

          {/* Directional ticks */}
          <div className="absolute top-1.5 w-1 h-2 bg-white/30 rounded-full" />
          <div className="absolute bottom-1.5 w-1 h-2 bg-white/30 rounded-full" />
          <div className="absolute left-1.5 w-2 h-1 bg-white/30 rounded-full" />
          <div className="absolute right-1.5 w-2 h-1 bg-white/30 rounded-full" />

          {/* Center Movable Thumbstick */}
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-transform duration-75 ${
              isJoystickActive
                ? 'bg-gradient-to-b from-emerald-400 to-teal-500 shadow-[0_0_20px_rgba(16,185,129,0.7)]'
                : 'bg-white/40 border border-white/20'
            }`}
            style={{
              transform: `translate(${stickPos.x}px, ${stickPos.y}px)`,
            }}
          >
            <div className="w-5 h-5 rounded-full bg-white/40 shadow-inner" />
          </div>
        </div>
      </div>

      {/* 3. Right Bottom Corner: Dedicated Mobile Action Buttons */}
      <div className="absolute bottom-6 right-6 pointer-events-auto flex flex-col gap-2.5 sm:gap-3 items-end z-30 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]">
        {/* Ghost Mode Flight Controls: Ascend & Descend & Boost */}
        {isGhost ? (
          <>
            {/* Ghost Ascend Button */}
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
              className={`w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.flyUp
                  ? 'border-sky-400 bg-sky-600/70 shadow-[0_0_20px_rgba(56,189,248,0.8)] text-white'
                  : 'border-sky-500/40 bg-black/50 text-sky-300'
              }`}
            >
              <ArrowUp className="w-6 h-6" />
              <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">Ascend</span>
            </button>

            {/* Ghost Descend Button */}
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
              className={`w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.flyDown
                  ? 'border-sky-400 bg-sky-600/70 shadow-[0_0_20px_rgba(56,189,248,0.8)] text-white'
                  : 'border-sky-500/40 bg-black/50 text-sky-300'
              }`}
            >
              <ArrowDown className="w-6 h-6" />
              <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">Descend</span>
            </button>

            {/* Ghost Boost Flight Button */}
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleSprintLock();
              }}
              onClick={toggleSprintLock}
              className={`w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.sprint || sprintLocked
                  ? 'border-amber-400 bg-amber-600/70 shadow-[0_0_20px_rgba(245,158,11,0.8)] text-white animate-pulse'
                  : 'border-white/25 bg-black/50 text-neutral-300'
              }`}
            >
              <Sparkles className="w-6 h-6" />
              <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">
                {sprintLocked ? 'Fast ON' : 'Fast'}
              </span>
            </button>
          </>
        ) : (
          <>
            {/* Grab / Throw Button (Multiplayer alive contestant) */}
            {gameMode === 'multiplayer' && (
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setInput({ grab: true, throw: true });
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setInput({ grab: false, throw: false });
                }}
                onMouseDown={() => setInput({ grab: true, throw: true })}
                onMouseUp={() => setInput({ grab: false, throw: false })}
                className={`w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                  activeInteraction?.role === 'attacker'
                    ? 'border-red-500 bg-red-600/70 shadow-[0_0_20px_rgba(239,68,68,0.8)] text-white animate-pulse'
                    : canGrabTarget
                    ? 'border-amber-400 bg-amber-600/60 shadow-[0_0_20px_rgba(245,158,11,0.8)] text-white animate-bounce'
                    : 'border-white/20 bg-black/40 text-neutral-400'
                }`}
              >
                <Hand className="w-6 h-6" />
                <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">
                  {activeInteraction?.role === 'attacker' ? 'Throw' : 'Grab'}
                </span>
              </button>
            )}

            {/* Dedicated Sprint Button (with Tap-to-Lock and Hold support) */}
            <button
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleSprintLock();
              }}
              onClick={toggleSprintLock}
              className={`w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
                input.sprint || sprintLocked
                  ? 'border-rose-500 bg-rose-600/70 shadow-[0_0_25px_rgba(244,63,94,0.8)] text-white font-black'
                  : 'border-white/30 bg-black/45 text-neutral-200'
              }`}
            >
              <Zap className={`w-6 h-6 ${input.sprint || sprintLocked ? 'fill-current' : ''}`} />
              <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">
                {sprintLocked ? 'Sprint ON' : 'Sprint'}
              </span>
            </button>

            {/* Jump Button */}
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
              className="w-15 h-15 sm:w-16 sm:h-16 rounded-full border-2 border-white/30 bg-black/45 text-neutral-200 backdrop-blur-md flex flex-col items-center justify-center transition-all active:scale-95 active:bg-emerald-500/50 active:border-emerald-400 active:text-white cursor-pointer"
            >
              <ArrowUp className="w-6 h-6" />
              <span className="text-[9px] uppercase font-bold tracking-wider mt-0.5">Jump</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
