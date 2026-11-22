import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { checkServerHealth } from '../../services/api';
import { socketClient } from '../../services/socket';
import { multiplayerService } from '../../services/multiplayerService';
import { gameEngine } from '../../game-logic/gameEngine';
import { soundManager } from '../../game-logic/audioManager';
import { validateGuestName, generateSuggestedGuestName } from '../../utils/nameValidator';
import { Play, PlusCircle, LogIn, HelpCircle, Settings as SettingsIcon, Wifi, WifiOff, Dices, User, Users, ArrowLeft, Gamepad2, Globe } from 'lucide-react';

export const LandingScreen: React.FC = () => {
  const setScreen = useGameStore((state) => state.setScreen);
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const setServerStatus = useGameStore((state) => state.setServerStatus);
  const navStep = useGameStore((state) => state.landingNavStep);
  const setNavStep = useGameStore((state) => state.setLandingNavStep);

  const [nameError, setNameError] = useState<string | null>(null);

  // Global keyboard escape navigation for menu hierarchy
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeModal !== 'none') return;
        if (navStep === 'multiplayer_options') {
          setNavStep('choose_mode');
        } else if (navStep === 'choose_mode') {
          setNavStep('main');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, navStep, setNavStep]);

  useEffect(() => {
    // Initial health check to FastAPI backend
    const checkBackend = async () => {
      try {
        const health = await checkServerHealth();
        setServerStatus({
          connected: true,
          pingMs: (health as any).latency || 12,
          version: health.version,
          activePlayers: health.active_connections || 1,
          lastChecked: new Date().toLocaleTimeString(),
        });
      } catch (e) {
        setServerStatus({
          connected: false,
          pingMs: 0,
          lastChecked: new Date().toLocaleTimeString(),
        });
      }
    };

    checkBackend();

    // Connect WebSocket
    socketClient.connect();
    socketClient.onStatusChange = (connected, ping) => {
      setServerStatus({
        connected,
        pingMs: ping,
      });
    };

    return () => {
      // Keep socket or reconnect as needed
    };
  }, [setServerStatus]);

  const handleNameChange = (val: string) => {
    setPlayerName(val);
    const res = validateGuestName(val);
    if (!res.isValid) {
      setNameError(res.error || 'Invalid name');
    } else {
      setNameError(null);
    }
  };

  const handleShuffleName = () => {
    const suggested = generateSuggestedGuestName();
    setPlayerName(suggested);
    setNameError(null);
  };

  const ensureValidName = (): boolean => {
    const res = validateGuestName(playerName);
    if (!res.isValid) {
      setNameError(res.error || 'Please enter a valid guest username (2-16 characters).');
      return false;
    }
    return true;
  };

  const handleStartGame = () => {
    soundManager.unlockAudio();
    if (!ensureValidName()) return;

    // Explicitly leave any prior multiplayer session and purge all multiplayer state
    multiplayerService.leaveRoom();
    const store = useGameStore.getState();
    store.resetMultiplayerState();
    setScreen('playing');
    gameEngine.startNewMatch();
  };

  const handleOpenCreateRoom = () => {
    soundManager.unlockAudio();
    if (!ensureValidName()) return;
    setActiveModal('createRoom');
  };

  const handleOpenJoinRoom = () => {
    soundManager.unlockAudio();
    if (!ensureValidName()) return;
    setActiveModal('joinRoom');
  };

  return (
    <div className="relative w-full h-full min-h-screen min-h-[100dvh] bg-[#0b0d11] text-neutral-100 flex flex-col justify-between overflow-x-hidden overflow-y-auto selection:bg-rose-600 selection:text-white pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* Background cinematic visuals: subtle dark atmospheric vignette and soundstage concrete depth */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,rgba(225,29,72,0.14),rgba(0,0,0,0))] pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,13,17,0.3)_0%,rgba(11,13,17,0.85)_65%,rgba(11,13,17,1)_100%)] pointer-events-none" />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full px-4 sm:px-6 py-3 sm:py-5 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center justify-between border-b border-neutral-800/80 backdrop-blur-md bg-[#0b0d11]/80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-900 border border-neutral-700 flex items-center justify-center font-black text-xs tracking-tighter text-neutral-200 shadow-md">
            <span className="text-emerald-400">GL</span>
            <span className="text-neutral-500 font-light mx-0.5">/</span>
            <span className="text-rose-400">RL</span>
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold tracking-widest text-sm text-neutral-200 uppercase font-mono">
              GREEN LIGHT AND RED LIGHT
            </span>
            <span className="text-[10px] tracking-wider text-neutral-400 uppercase font-mono">
              3D Multiplayer Survival Arena
            </span>
          </div>
        </div>

        {/* Server & Settings Status */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-neutral-800 bg-neutral-900/80 text-xs font-mono">
            {serverStatus.connected ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                <span className="text-emerald-400 font-semibold">SERVER LIVE</span>
                <span className="text-neutral-500 text-[10px]">({serverStatus.pingMs}ms)</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-amber-400">STANDALONE MODE</span>
              </>
            )}
          </div>

          <button
            onClick={() => setActiveModal('settings')}
            className="p-2 rounded-lg border border-neutral-800 bg-neutral-900/60 hover:bg-neutral-800 text-neutral-400 hover:text-white transition-all active:scale-95"
            title="Settings"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hero & Center Menu */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-3 sm:px-4 py-3 sm:py-8 max-w-4xl mx-auto w-full text-center">
        {/* Squid Game Iconic Symbols & Trial Badge */}
        <div className="inline-flex items-center gap-2 sm:gap-3 px-3.5 sm:px-5 py-1 sm:py-2 rounded-full border border-rose-500/50 bg-neutral-900/90 text-rose-400 text-[10px] sm:text-xs font-mono tracking-widest uppercase mb-2 sm:mb-5 shadow-[0_0_20px_rgba(225,29,72,0.25)]">
          <span className="text-sm sm:text-base text-rose-400 tracking-widest font-black">○ △ □</span>
          <span className="text-neutral-600">|</span>
          <span className="text-neutral-200 font-bold tracking-wider">TRIAL 01 • SURVIVAL ARENA</span>
        </div>

        {/* Main Title */}
        <div className="flex flex-col items-center">
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase leading-tight">
            <span className="text-emerald-400 drop-shadow-[0_2px_20px_rgba(16,185,129,0.3)]">
              GREEN LIGHT
            </span>
            <span className="mx-2 sm:mx-3 text-neutral-500 font-light">&amp;</span>
            <span className="text-rose-500 drop-shadow-[0_2px_20px_rgba(244,63,94,0.35)]">
              RED LIGHT
            </span>
          </h1>
        </div>

        <p className="mt-1.5 sm:mt-3 text-xs sm:text-base text-neutral-300 max-w-xl mx-auto font-light leading-relaxed">
          Sprint on Green Light. Freeze instantly on Red Light. Any movement caught by the surveillance doll is fatal.
        </p>

        {/* Guest Identity Card */}
        <div className="mt-3 sm:mt-6 w-full max-w-md bg-neutral-900/90 border border-neutral-800 rounded-2xl p-3 sm:p-4 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between mb-1.5 sm:mb-2">
            <span className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 font-bold">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              Contestant Callout
            </span>
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-mono ${playerName.length > 16 || playerName.length < 2 ? 'text-red-400' : 'text-neutral-500'}`}>
                {playerName.length}/16
              </span>
              <span className="px-2 py-0.5 bg-neutral-800 border border-neutral-700/80 rounded text-[10px] sm:text-[11px] font-mono text-amber-400 font-bold">
                #{String(playerNumber).padStart(3, '0')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className={`flex-1 flex items-center bg-neutral-950 border rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 transition-all ${
              nameError ? 'border-red-500 ring-1 ring-red-500/30' : 'border-neutral-700/80 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500/30'
            }`}>
              <input
                type="text"
                value={playerName}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                placeholder="Enter nickname..."
                className="bg-transparent border-none outline-none text-xs sm:text-sm font-bold text-white w-full font-mono placeholder:text-neutral-600"
              />
            </div>
            <button
              type="button"
              onClick={handleShuffleName}
              title="Generate Random Guest Name"
              className="p-2 sm:p-2.5 rounded-xl border border-neutral-700/80 bg-neutral-800/80 hover:bg-neutral-700 hover:border-neutral-600 text-neutral-300 hover:text-white transition-all active:scale-95 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Dices className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            </button>
          </div>

          {/* Validation Feedback (Only shown if error) */}
          {nameError && (
            <div className="mt-1.5 min-h-[16px] flex items-center text-[10px] sm:text-[11px]">
              <span className="text-red-400 font-mono flex items-center gap-1">
                • {nameError}
              </span>
            </div>
          )}
        </div>

        {/* Hierarchical Navigation Flow (Architecture Section 1) */}
        {navStep === 'main' && (
          <div className="mt-4 sm:mt-6 flex flex-col gap-3 w-full max-w-md animate-in fade-in duration-200">
            {/* Primary PLAY Button */}
            <button
              onClick={() => {
                soundManager.unlockAudio();
                if (!ensureValidName()) return;
                setNavStep('choose_mode');
              }}
              className="group relative w-full flex items-center justify-center gap-2.5 sm:gap-3 px-6 py-4 rounded-xl font-black text-lg sm:text-xl uppercase tracking-wider text-neutral-950 bg-emerald-500 hover:bg-emerald-400 shadow-[0_4px_25px_rgba(16,185,129,0.4)] hover:shadow-[0_4px_35px_rgba(16,185,129,0.6)] active:scale-[0.98] transition-all overflow-hidden cursor-pointer"
            >
              <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
              <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current transition-transform group-hover:scale-110" />
              <span>PLAY</span>
            </button>

            {/* Secondary Controls: Settings & How to Play */}
            <div className="flex gap-2.5 w-full">
              <button
                onClick={() => setActiveModal('settings')}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 text-xs sm:text-sm font-semibold text-neutral-200 transition-all cursor-pointer"
              >
                <SettingsIcon className="w-4 h-4 text-neutral-400" />
                <span>Settings</span>
              </button>
              <button
                onClick={() => setActiveModal('howToPlay')}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 text-xs sm:text-sm font-semibold text-neutral-200 transition-all cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-amber-400" />
                <span>How to Play</span>
              </button>
            </div>
          </div>
        )}

        {navStep === 'choose_mode' && (
          <div className="mt-4 sm:mt-6 flex flex-col gap-3 w-full max-w-md animate-in fade-in duration-200">
            {/* Top-left back navigation header */}
            <div className="flex items-center justify-between w-full pb-1 mb-0.5">
              <button
                onClick={() => setNavStep('main')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 text-xs font-mono font-semibold text-neutral-300 hover:text-white transition-all active:scale-95 cursor-pointer group shadow-sm"
                title="Back to Main Menu (Esc)"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-neutral-400 group-hover:text-emerald-400 group-hover:-translate-x-0.5 transition-all" />
                <span>Back</span>
              </button>
              <span className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold">
                Choose Mode
              </span>
            </div>

            {/* Singleplayer Option */}
            <button
              onClick={handleStartGame}
              className="flex items-center justify-between p-4 rounded-xl border border-neutral-700/80 bg-neutral-900/90 hover:border-emerald-500/80 hover:bg-emerald-950/20 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform">
                  <Gamepad2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white group-hover:text-emerald-300 transition-colors uppercase tracking-wide">
                    Singleplayer
                  </h3>
                  <p className="text-xs text-neutral-400">Solo trial against surveillance doll • Instant launch</p>
                </div>
              </div>
              <Play className="w-4 h-4 text-neutral-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
            </button>

            {/* Multiplayer Option */}
            <button
              onClick={() => {
                soundManager.unlockAudio();
                if (!ensureValidName()) return;
                setNavStep('multiplayer_options');
              }}
              className="flex items-center justify-between p-4 rounded-xl border border-neutral-700/80 bg-neutral-900/90 hover:border-rose-500/80 hover:bg-rose-950/20 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 group-hover:scale-105 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white group-hover:text-rose-300 transition-colors uppercase tracking-wide">
                    Multiplayer
                  </h3>
                  <p className="text-xs text-neutral-400">2-12 Contestants • Real-time synchronized lobby</p>
                </div>
              </div>
              <Users className="w-4 h-4 text-neutral-500 group-hover:text-rose-400 group-hover:translate-x-1 transition-all" />
            </button>
          </div>
        )}

        {navStep === 'multiplayer_options' && (
          <div className="mt-4 sm:mt-6 flex flex-col gap-3 w-full max-w-md animate-in fade-in duration-200">
            {/* Top-left back navigation header */}
            <div className="flex items-center justify-between w-full pb-1 mb-0.5">
              <button
                onClick={() => setNavStep('choose_mode')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 text-xs font-mono font-semibold text-neutral-300 hover:text-white transition-all active:scale-95 cursor-pointer group shadow-sm"
                title="Back to Game Modes (Esc)"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-neutral-400 group-hover:text-rose-400 group-hover:-translate-x-0.5 transition-all" />
                <span>Back</span>
              </button>
              <span className="text-xs font-mono uppercase tracking-wider text-rose-400 font-bold">
                Multiplayer Options
              </span>
            </div>

            {/* Create Room Button */}
            <button
              onClick={handleOpenCreateRoom}
              className="flex items-center justify-between p-3.5 rounded-xl border border-neutral-700/80 bg-neutral-900/90 hover:border-emerald-500 hover:bg-emerald-950/20 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <PlusCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white group-hover:text-emerald-300 uppercase tracking-wide">
                    Create Room
                  </h3>
                  <p className="text-[11px] text-neutral-400">Host a match • Private by default with Public option</p>
                </div>
              </div>
            </button>

            {/* Join by Code Button */}
            <button
              onClick={handleOpenJoinRoom}
              className="flex items-center justify-between p-3.5 rounded-xl border border-neutral-700/80 bg-neutral-900/90 hover:border-blue-500 hover:bg-blue-950/20 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <LogIn className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white group-hover:text-blue-300 uppercase tracking-wide">
                    Join by Code
                  </h3>
                  <p className="text-[11px] text-neutral-400">Enter a 6-character room code to join instantly</p>
                </div>
              </div>
            </button>

            {/* Browse Public Rooms Button */}
            <button
              onClick={() => {
                soundManager.unlockAudio();
                if (!ensureValidName()) return;
                setActiveModal('browseRooms');
              }}
              className="flex items-center justify-between p-3.5 rounded-xl border border-neutral-700/80 bg-neutral-900/90 hover:border-cyan-500 hover:bg-cyan-950/20 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white group-hover:text-cyan-300 uppercase tracking-wide">
                    Browse Public Rooms
                  </h3>
                  <p className="text-[11px] text-neutral-400">Discover and join active public survival lobbies</p>
                </div>
              </div>
            </button>
          </div>
        )}
      </main>

      {/* Clean Minimalist Footer */}
      <footer className="relative z-10 w-full px-6 py-4 flex flex-col sm:flex-row items-center justify-between border-t border-neutral-800/80 text-xs text-neutral-500 bg-neutral-950/80 font-mono gap-2">
        <div className="flex items-center gap-4">
          <span>DESKTOP: WASD + MOUSE • MOBILE: TOUCH CONTROLS</span>
        </div>
        <div className="flex items-center gap-3">
          <span>GREEN LIGHT &amp; RED LIGHT</span>
        </div>
      </footer>
    </div>
  );
};
