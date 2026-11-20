import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { multiplayerService } from '../services/multiplayerService';

export function useKeyboardControls() {
  const setInput = useGameStore((state) => state.setInput);
  const screen = useGameStore((state) => state.screen);
  const setScreen = useGameStore((state) => state.setScreen);
  const toggleCameraMode = useGameStore((state) => state.toggleCameraMode);

  useEffect(() => {
    if (screen !== 'playing') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Avoid intercepting input if typing into form input/textarea
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      // Drop all movement and interaction keys after match ends
      const currentPhase = useGameStore.getState().gamePhase;
      if (currentPhase === 'MATCH_OVER' || currentPhase === 'TIME_UP') {
        return;
      }

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          setInput({ forward: true });
          break;
        case 'KeyS':
        case 'ArrowDown':
          setInput({ backward: true });
          break;
        case 'KeyA':
        case 'ArrowLeft':
          setInput({ left: true });
          break;
        case 'KeyD':
        case 'ArrowRight':
          setInput({ right: true });
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          setInput({ sprint: true });
          break;
        case 'Space':
          e.preventDefault();
          setInput({ jump: true, flyUp: true });
          break;
        case 'ControlLeft':
        case 'ControlRight':
        case 'KeyQ':
          setInput({ flyDown: true });
          break;
        case 'KeyV':
        case 'KeyC':
          // Camera perspective toggle (1st person <-> 3rd person)
          toggleCameraMode();
          break;
        case 'KeyE':
        case 'KeyF': {
          setInput({ freeze: true, grab: true });
          const store = useGameStore.getState();
          if (store.canFreezeTarget && performance.now() >= store.freezeCooldownUntil && !store.isFrozen) {
            multiplayerService.sendFreezeRequest(store.canFreezeTarget.targetId);
          }
          break;
        }
        case 'Escape':
          if (document.pointerLockElement) {
            document.exitPointerLock?.();
          } else {
            setScreen('paused');
          }
          break;
        default:
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          setInput({ forward: false });
          break;
        case 'KeyS':
        case 'ArrowDown':
          setInput({ backward: false });
          break;
        case 'KeyA':
        case 'ArrowLeft':
          setInput({ left: false });
          break;
        case 'KeyD':
        case 'ArrowRight':
          setInput({ right: false });
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          setInput({ sprint: false });
          break;
        case 'Space':
          setInput({ jump: false, flyUp: false });
          break;
        case 'ControlLeft':
        case 'ControlRight':
        case 'KeyQ':
          setInput({ flyDown: false });
          break;
        case 'KeyE':
        case 'KeyF':
          setInput({ freeze: false, grab: false, throw: false });
          break;
        default:
          break;
      }
    };

    const handleBlur = () => {
      // Reset input keys when tab loses focus
      setInput({
        forward: false,
        backward: false,
        left: false,
        right: false,
        sprint: false,
        jump: false,
        flyUp: false,
        flyDown: false,
        freeze: false,
        grab: false,
        throw: false,
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [screen, setInput, setScreen, toggleCameraMode]);
}
