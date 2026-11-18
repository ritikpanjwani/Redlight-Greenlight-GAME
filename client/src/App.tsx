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
import { multiplayerService } from './services/multiplayerService';
import { disposeTextures } from './utils/textures';
import { RotateCw } from 'lucide-react';

export const App: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const touchControls = useGameStore((state) => state.settings.touchControls);

  // Landscape orientation advisory for mobile portrait viewports (MOB-002)
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      if (typeof window === 'undefined') return;
      const isMobileWidth = window.innerWidth < 768;
      const isPortrait = window.innerHeight > window.innerWidth;
      setIsPortraitMobile(isMobileWidth && isPortrait);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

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
    <div className="relative w-full h-full min-h-screen select-none overflow-hidden bg-neutral-950">
      {/* Mobile Landscape Orientation Advisory (MOB-002) */}
      {isPortraitMobile && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-black/90 border border-amber-500/70 rounded-xl px-3.5 py-2 text-[11px] font-mono text-amber-300 shadow-xl flex items-center gap-2 pointer-events-auto backdrop-blur-md animate-in fade-in slide-in-from-top-2">
          <RotateCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
          <span>Rotate device to landscape for full arena view</span>
          <button
            onClick={() => setIsPortraitMobile(false)}
            className="ml-1.5 text-neutral-400 hover:text-white text-xs font-bold px-1 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {screen === 'landing' ? (
        <LandingScreen />
      ) : screen === 'lobby' ? (
        <LobbyScreen />
      ) : (
        <>
          {/* 3D Game Canvas */}
          <GameCanvas />

          {/* In-Game HUD & Overlays */}
          <GameHUD />

          {/* Virtual Mobile Joystick and Touch Buttons */}
          {touchControls && <MobileControls />}
        </>
      )}

      {/* Global Modals (Accessible from Landing Screen or In-Game HUD) */}
      <RoomModals />
      <HowToPlayModal />
      <SettingsModal />
    </div>
  );
};

export default App;
