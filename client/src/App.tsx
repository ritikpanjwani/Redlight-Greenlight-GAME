import React, { useEffect, useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { useKeyboardControls } from './hooks/useKeyboardControls';
import { LandingScreen } from './components/ui/LandingScreen';
import { LobbyScreen } from './components/ui/LobbyScreen';
import { GameCanvas } from './components/game/GameCanvas';
import { GameHUD } from './components/ui/GameHUD';
import { MobileControls } from './components/ui/MobileControls';
import { RoomModals } from './components/ui/RoomModals';
import { HowToPlayModal } from './components/ui/HowToPlayModal';
import { SettingsModal } from './components/ui/SettingsModal';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { multiplayerService } from './services/multiplayerService';
import { soundManager } from './game-logic/audioManager';
import { disposeTextures } from './utils/textures';
import { RotateCw, Smartphone, ChevronRight } from 'lucide-react';

export const App: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const touchControls = useGameStore((state) => state.settings.touchControls);
  const setInput = useGameStore((state) => state.setInput);

  // Landscape orientation advisory for mobile portrait viewports (MOB-002)
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissedPortraitWarning, setDismissedPortraitWarning] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      if (typeof window === 'undefined') return;
      const isMobileWidth = window.innerWidth < 1024;
      const isPortrait = window.innerHeight > window.innerWidth;
      setIsPortraitMobile(isMobileWidth && isPortrait);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);

    // Orientation media query listener for immediate mobile updates
    const mql = window.matchMedia('(orientation: portrait)');
    const handleMql = (e: MediaQueryListEvent) => {
      setIsPortraitMobile(e.matches && window.innerWidth < 1024);
    };
    if (mql?.addEventListener) {
      mql.addEventListener('change', handleMql);
    }

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      if (mql?.removeEventListener) {
        mql.removeEventListener('change', handleMql);
      }
    };
  }, []);

  // Global mobile audio unlock on first user touch / gesture
  useEffect(() => {
    const handleFirstGesture = () => {
      soundManager.unlockAudio();
    };

    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('click', handleFirstGesture, { once: true, passive: true });

    return () => {
      window.removeEventListener('touchstart', handleFirstGesture);
      window.removeEventListener('click', handleFirstGesture);
    };
  }, []);

  // Handle mobile tab switching and backgrounding (visibilitychange)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Clear all movement inputs when app is backgrounded
        setInput({
          forward: false,
          backward: false,
          left: false,
          right: false,
          sprint: false,
          joystickX: 0,
          joystickY: 0,
        });
      } else {
        // Re-check audio context and resume when returning to active tab
        soundManager.unlockAudio();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [setInput]);

  // Initialize multiplayer service
  useEffect(() => {
    multiplayerService.init();
    return () => {
      multiplayerService.cleanup();
    };
  }, []);

  // Complete GPU texture cleanup on application unmount / session exit (GRAPH-002)
  useEffect(() => {
    return () => {
      disposeTextures();
    };
  }, []);

  // Activate keyboard event listeners
  useKeyboardControls();

  return (
    <div className="relative w-full h-full min-h-screen select-none overflow-hidden bg-neutral-950 touch-none">
      {/* 1. Full-Screen Landscape Advisory Overlay during Gameplay */}
      {isPortraitMobile && !dismissedPortraitWarning && screen === 'playing' && (
        <div className="fixed inset-0 z-50 bg-black/92 backdrop-blur-lg flex flex-col items-center justify-center p-6 text-center text-white pointer-events-auto select-none animate-in fade-in duration-300">
          <div className="w-20 h-20 rounded-3xl bg-neutral-900 border-2 border-amber-500/80 flex items-center justify-center mb-5 shadow-[0_0_35px_rgba(245,158,11,0.4)] animate-pulse">
            <Smartphone className="w-10 h-10 text-amber-400 rotate-90 transition-transform duration-500" />
          </div>

          <span className="text-xs font-mono font-bold tracking-widest text-amber-400 uppercase">
            ORIENTATION NOTICE
          </span>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight mt-1 mb-2">
            Rotate to Landscape
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 max-w-xs font-light leading-relaxed mb-6 font-mono">
            For the optimal 190-meter survival view and simultaneous joystick + camera look, please turn your device sideways.
          </p>

          <button
            onClick={() => setDismissedPortraitWarning(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-neutral-700 bg-neutral-800/80 hover:bg-neutral-700 text-xs font-mono uppercase tracking-wider text-neutral-300 hover:text-white transition-all active:scale-95"
          >
            <span>Continue in Portrait</span>
            <ChevronRight className="w-4 h-4 text-neutral-400" />
          </button>
        </div>
      )}

      {/* 2. Compact Advisory Banner for Landing / Lobby */}
      {isPortraitMobile && screen !== 'playing' && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-black/90 border border-amber-500/70 rounded-xl px-3.5 py-2 text-[11px] font-mono text-amber-300 shadow-xl flex items-center gap-2 pointer-events-auto backdrop-blur-md animate-in fade-in slide-in-from-top-2">
          <RotateCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
          <span>Rotate device to landscape for best experience</span>
          <button
            onClick={() => setIsPortraitMobile(false)}
            className="ml-1.5 text-neutral-400 hover:text-white text-xs font-bold px-1 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      <ErrorBoundary fallbackTitle="Application Interface Interrupted">
        {screen === 'landing' ? (
          <LandingScreen />
        ) : screen === 'lobby' ? (
          <LobbyScreen />
        ) : (
          <ErrorBoundary fallbackTitle="Arena 3D Simulation Interrupted">
            {/* 3D Game Canvas */}
            <GameCanvas />

            {/* In-Game HUD & Overlays */}
            <GameHUD />

            {/* Virtual Mobile Joystick and Touch Buttons */}
            {touchControls && <MobileControls />}
          </ErrorBoundary>
        )}
      </ErrorBoundary>

      {/* Global Modals (Accessible from Landing Screen or In-Game HUD) */}
      <RoomModals />
      <HowToPlayModal />
      <SettingsModal />
    </div>
  );
};

export default App;
