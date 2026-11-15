import React from 'react';
import { useGameStore } from './store/useGameStore';
import { useKeyboardControls } from './hooks/useKeyboardControls';
import { LandingScreen } from './components/ui/LandingScreen';
import { GameCanvas } from './components/game/GameCanvas';
import { GameHUD } from './components/ui/GameHUD';
import { MobileControls } from './components/ui/MobileControls';
import { RoomModals } from './components/ui/RoomModals';
import { HowToPlayModal } from './components/ui/HowToPlayModal';
import { SettingsModal } from './components/ui/SettingsModal';

export const App: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const touchControls = useGameStore((state) => state.settings.touchControls);

  // Activate keyboard event listeners
  useKeyboardControls();

  return (
    <div className="relative w-full h-full min-h-screen select-none overflow-hidden bg-neutral-950">
      {screen === 'landing' ? (
        <LandingScreen />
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
