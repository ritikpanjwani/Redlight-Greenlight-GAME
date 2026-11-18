import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { Zap, ArrowUp, Hand } from 'lucide-react';

export const MobileControls: React.FC = () => {
  const setInput = useGameStore((state) => state.setInput);
  const input = useGameStore((state) => state.input);
  const gameMode = useGameStore((state) => state.gameMode);
  const canGrabTarget = useGameStore((state) => state.canGrabTarget);
  const activeInteraction = useGameStore((state) => state.activeInteraction);

  // Joystick state
  const joystickBaseRef = useRef<HTMLDivElement>(null);
  const [isJoystickActive, setIsJoystickActive] = useState(false);
  const [stickPos, setStickPos] = useState({ x: 0, y: 0 });
  const joystickTouchIdRef = useRef<number | null>(null);

  // Camera swipe state
  const cameraTouchIdRef = useRef<number | null>(null);
  const lastTouchPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Joystick touch handlers
  const handleJoystickStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    joystickTouchIdRef.current = touch.identifier;
    setIsJoystickActive(true);
    updateJoystick(touch.clientX, touch.clientY);
  }, []);

  const updateJoystick = useCallback((clientX: number, clientY: number) => {
    if (!joystickBaseRef.current) return;
    const rect = joystickBaseRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);
    const maxRadius = rect.width / 2;

    const clampedDist = Math.min(distance, maxRadius);
    const angle = Math.atan2(dy, dx);

    const nx = Math.cos(angle) * clampedDist;
    const ny = Math.sin(angle) * clampedDist;

    setStickPos({ x: nx, y: ny });

    // Normalized vector (-1 to 1)
    const normX = nx / maxRadius;
    const normY = -ny / maxRadius; // invert Y so forward is positive

    setInput({
      joystickX: normX,
      joystickY: normY,
      forward: normY > 0.25,
      backward: normY < -0.25,
      left: normX < -0.25,
      right: normX > 0.25,
    });
  }, [setInput]);

  // Global touchmove / touchend for joystick and camera swipe
  useEffect(() => {
    const handleTouchMove = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];

        // Handle joystick touch
        if (touch.identifier === joystickTouchIdRef.current) {
          updateJoystick(touch.clientX, touch.clientY);
        }

        // Handle camera swipe touch
        if (touch.identifier === cameraTouchIdRef.current) {
          const deltaX = touch.clientX - lastTouchPosRef.current.x;
          const deltaY = touch.clientY - lastTouchPosRef.current.y;
          lastTouchPosRef.current = { x: touch.clientX, y: touch.clientY };

          setInput({
            cameraDeltaX: deltaX * 1.5,
            cameraDeltaY: deltaY * 1.5,
          });
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];

        if (touch.identifier === joystickTouchIdRef.current) {
          joystickTouchIdRef.current = null;
          setIsJoystickActive(false);
          setStickPos({ x: 0, y: 0 });
          setInput({
            joystickX: 0,
            joystickY: 0,
            forward: false,
            backward: false,
            left: false,
            right: false,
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

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd);
    window.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [updateJoystick, setInput]);

  // Camera touch start
  const handleCameraTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (cameraTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    cameraTouchIdRef.current = touch.identifier;
    lastTouchPosRef.current = { x: touch.clientX, y: touch.clientY };
  };

  return (
    <div className="absolute inset-0 pointer-events-none select-none z-20 overflow-hidden">
      {/* Right side camera swipe zone (excluding the action buttons corner) */}
      <div
        className="absolute right-0 top-0 w-1/2 h-2/3 pointer-events-auto touch-none"
        onTouchStart={handleCameraTouchStart}
      />

      {/* Left Bottom: Virtual Joystick */}
      <div className="absolute bottom-6 left-6 pointer-events-auto">
        <div
          ref={joystickBaseRef}
          onTouchStart={handleJoystickStart}
          className={`w-32 h-32 rounded-full border-2 transition-colors touch-none flex items-center justify-center backdrop-blur-md ${
            isJoystickActive
              ? 'border-amber-400/80 bg-black/50 shadow-[0_0_20px_rgba(251,191,36,0.3)]'
              : 'border-white/20 bg-black/30'
          }`}
        >
          {/* Center Stick */}
          <div
            className={`w-14 h-14 rounded-full transition-transform duration-75 flex items-center justify-center ${
              isJoystickActive
                ? 'bg-gradient-to-b from-amber-400 to-amber-600 shadow-[0_0_15px_rgba(245,158,11,0.6)]'
                : 'bg-white/40'
            }`}
            style={{
              transform: `translate(${stickPos.x}px, ${stickPos.y}px)`,
            }}
          >
            <div className="w-5 h-5 rounded-full bg-white/30" />
          </div>
        </div>
      </div>

      {/* Right Bottom: Action Buttons (Sprint & Jump & Grab/Throw) */}
      <div className="absolute bottom-6 right-6 pointer-events-auto flex flex-col gap-3 items-end">
        {/* Grab / Throw Button (Multiplayer) */}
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
            className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 ${
              activeInteraction?.role === 'attacker'
                ? 'border-red-500 bg-red-600/70 shadow-[0_0_20px_rgba(239,68,68,0.8)] text-white animate-pulse'
                : canGrabTarget
                ? 'border-amber-400 bg-amber-600/60 shadow-[0_0_20px_rgba(245,158,11,0.8)] text-white animate-bounce'
                : 'border-white/20 bg-black/30 text-neutral-400'
            }`}
          >
            <Hand className="w-6 h-6" />
            <span className="text-[10px] uppercase font-bold tracking-wider mt-0.5">
              {activeInteraction?.role === 'attacker' ? 'Throw' : 'Grab'}
            </span>
          </button>
        )}

        {/* Sprint Button */}
        <button
          onTouchStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setInput({ sprint: true });
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setInput({ sprint: false });
          }}
          onMouseDown={() => setInput({ sprint: true })}
          onMouseUp={() => setInput({ sprint: false })}
          className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center backdrop-blur-md transition-all active:scale-95 ${
            input.sprint
              ? 'border-red-500 bg-red-600/60 shadow-[0_0_20px_rgba(239,68,68,0.7)] text-white'
              : 'border-white/30 bg-black/40 text-neutral-200'
          }`}
        >
          <Zap className="w-6 h-6" />
          <span className="text-[10px] uppercase font-bold tracking-wider mt-0.5">Sprint</span>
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
          className="w-16 h-16 rounded-full border-2 border-white/30 bg-black/40 text-neutral-200 backdrop-blur-md flex flex-col items-center justify-center transition-all active:scale-95 active:bg-amber-500/50 active:border-amber-400 active:text-white"
        >
          <ArrowUp className="w-6 h-6" />
          <span className="text-[10px] uppercase font-bold tracking-wider mt-0.5">Jump</span>
        </button>
      </div>
    </div>
  );
};
