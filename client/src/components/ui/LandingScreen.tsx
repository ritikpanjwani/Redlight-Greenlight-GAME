import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { checkServerHealth } from '../../services/api';
import { socketClient } from '../../services/socket';
import { gameEngine } from '../../game-logic/gameEngine';
import { soundManager } from '../../game-logic/audioManager';
import { validateGuestName, generateSuggestedGuestName } from '../../utils/nameValidator';
import { Play, PlusCircle, LogIn, HelpCircle, Settings as SettingsIcon, Wifi, WifiOff, ShieldAlert, Users, Award, Dices, User } from 'lucide-react';

export const LandingScreen: React.FC = () => {
  const setScreen = useGameStore((state) => state.setScreen);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const setServerStatus = useGameStore((state) => state.setServerStatus);

  const [nameError, setNameError] = useState<string | null>(null);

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
    useGameStore.getState().setGameMode('singleplayer');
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
    <div className="relative w-full h-full min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-between overflow-x-hidden overflow-y-auto selection:bg-red-600 selection:text-white">
      {/* Background cinematic visuals: vignette, dark gradient, subtle grid & noise */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(220,38,38,0.25),rgba(255,255,255,0))] pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,rgba(10,10,10,0.85)_70%,rgba(10,10,10,1)_100%)] pointer-events-none" />
      <div className="absolute inset-0 opacity-15 pointer-events-none bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px]" />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full px-6 py-5 flex items-center justify-between border-b border-neutral-800/80 backdrop-blur-md bg-neutral-950/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-red-500/20 border border-neutral-700 flex items-center justify-center font-black text-xs tracking-tighter text-neutral-200 shadow-[0_0_15px_rgba(239,68,68,0.3)]">
            <span className="text-emerald-400">GL</span>
            <span className="text-neutral-500 font-light">/</span>
            <span className="text-red-400">RL</span>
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
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-8 max-w-4xl mx-auto w-full text-center">
        {/* Squid Game Iconic Symbols & Trial Badge */}
        <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full border border-rose-500/40 bg-neutral-900/80 text-rose-400 text-xs font-mono tracking-widest uppercase mb-4 shadow-[0_0_20px_rgba(244,63,94,0.25)]">
          <span className="text-base text-rose-400 tracking-widest font-black">○ △ □</span>
          <span className="text-neutral-500">|</span>
          <span className="text-neutral-300 font-semibold">TRIAL 01 • PLAYGROUND SURVIVAL</span>
        </div>

        {/* Main Title */}
        <div className="flex flex-col items-center">
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight uppercase leading-tight drop-shadow-[0_4px_30px_rgba(16,185,129,0.25)]">
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-green-400 to-teal-300">
              GREEN LIGHT
            </span>
            <span className="mx-2 sm:mx-3 text-neutral-500 font-light">&amp;</span>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-500 via-red-500 to-amber-500 drop-shadow-[0_4px_30px_rgba(239,68,68,0.35)]">
              RED LIGHT
            </span>
          </h1>
        </div>

        <p className="mt-3 text-base sm:text-lg text-neutral-400 max-w-xl mx-auto font-light leading-relaxed">
          Sprint on Green Light. Freeze instantly on Red Light. Any movement caught by the surveillance doll is fatal.
        </p>

        {/* Guest Identity Card */}
        <div className="mt-6 w-full max-w-md bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 font-bold">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              Contestant Identity (Guest)
            </span>
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-mono ${playerName.length > 16 || playerName.length < 2 ? 'text-red-400' : 'text-neutral-500'}`}>
                {playerName.length}/16
              </span>
              <span className="px-2 py-0.5 bg-neutral-800 border border-neutral-700/80 rounded text-[11px] font-mono text-amber-400 font-bold">
                #{String(playerNumber).padStart(3, '0')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className={`flex-1 flex items-center bg-neutral-950 border rounded-xl px-3.5 py-2.5 transition-all ${
              nameError ? 'border-red-500 ring-1 ring-red-500/30' : 'border-neutral-700/80 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500/30'
            }`}>
              <input
                type="text"
                value={playerName}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                placeholder="Enter guest name..."
                className="bg-transparent border-none outline-none text-sm font-bold text-white w-full font-mono placeholder:text-neutral-600"
              />
            </div>
            <button
              type="button"
              onClick={handleShuffleName}
              title="Generate Random Guest Name"
              className="p-2.5 rounded-xl border border-neutral-700/80 bg-neutral-800/80 hover:bg-neutral-700 hover:border-neutral-600 text-neutral-300 hover:text-white transition-all active:scale-95 flex items-center justify-center shrink-0"
            >
              <Dices className="w-5 h-5 text-emerald-400" />
            </button>
          </div>

          {/* Validation Feedback */}
          <div className="mt-2 min-h-[18px] flex items-center justify-between text-[11px]">
            {nameError ? (
              <span className="text-red-400 font-mono flex items-center gap-1">
                &bull; {nameError}
              </span>
            ) : (
              <span className="text-emerald-500 font-mono flex items-center gap-1">
                &bull; 2–16 alphanumeric characters, dashes, underscores
              </span>
            )}
            <span className="text-neutral-500 text-[10px] font-mono">No registration needed</span>
          </div>
        </div>

        {/* Action Buttons Grid */}
        <div className="mt-6 flex flex-col sm:flex-row gap-4 w-full max-w-md justify-center">
          {/* Main Play Button */}
          <button
            onClick={handleStartGame}
            className="group relative flex-1 flex items-center justify-center gap-3 px-8 py-4 rounded-xl font-black text-lg uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 via-teal-300 to-green-500 shadow-[0_0_35px_rgba(16,185,129,0.4)] hover:shadow-[0_0_50px_rgba(16,185,129,0.7)] hover:scale-[1.02] active:scale-[0.98] transition-all overflow-hidden"
          >
            <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
            <Play className="w-5 h-5 fill-current transition-transform group-hover:scale-110" />
            <span>ENTER ARENA</span>
          </button>
        </div>

        {/* Secondary Lobby Buttons */}
        <div className="mt-4 flex flex-wrap gap-3 w-full max-w-md justify-center">
          <button
            onClick={handleOpenCreateRoom}
            className="flex-1 min-w-[130px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 hover:border-neutral-600 text-sm font-semibold text-neutral-200 transition-all active:scale-95"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <span>Create Room</span>
          </button>

          <button
            onClick={handleOpenJoinRoom}
            className="flex-1 min-w-[130px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 hover:border-neutral-600 text-sm font-semibold text-neutral-200 transition-all active:scale-95"
          >
            <LogIn className="w-4 h-4 text-blue-400" />
            <span>Join Room</span>
          </button>

          <button
            onClick={() => setActiveModal('howToPlay')}
            className="flex-1 min-w-[130px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 hover:border-neutral-600 text-sm font-semibold text-neutral-200 transition-all active:scale-95"
          >
            <HelpCircle className="w-4 h-4 text-amber-400" />
            <span>How to Play</span>
          </button>
        </div>

        {/* Feature Highlights Grid */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-3xl text-left">
          <div className="p-4 rounded-xl border border-neutral-800/80 bg-neutral-900/40 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-red-950/80 border border-red-500/30 flex items-center justify-center text-red-400 mb-2">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold text-neutral-200">Surveillance Doll</h4>
            <p className="text-xs text-neutral-400 mt-1">
              Move only when the doll turns away. Any movement caught during the scanning phase is fatal.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-neutral-800/80 bg-neutral-900/40 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-emerald-950/80 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-2">
              <Award className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold text-neutral-200">Finish Line Goal</h4>
            <p className="text-xs text-neutral-400 mt-1">
              Sprint 140 meters across the extended arena to cross the safe zone line before time expires.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-neutral-800/80 bg-neutral-900/40 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-blue-950/80 border border-blue-500/30 flex items-center justify-center text-blue-400 mb-2">
              <Users className="w-4 h-4" />
            </div>
            <h4 className="text-sm font-bold text-neutral-200">12 Player Capacity</h4>
            <p className="text-xs text-neutral-400 mt-1">
              Engineered with FastAPI WebSockets & React Three Fiber for smooth cross-platform survival action.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full px-6 py-4 flex flex-col sm:flex-row items-center justify-between border-t border-neutral-800/80 text-xs text-neutral-500 bg-neutral-950/80 font-mono gap-2">
        <div className="flex items-center gap-4">
          <span>DESKTOP: WASD + MOUSE + SHIFT + SPACE</span>
          <span className="hidden sm:inline text-neutral-700">|</span>
          <span className="hidden sm:inline">TOUCH: JOYSTICK + ACTION BUTTONS</span>
        </div>
        <div className="flex items-center gap-3">
          <span>GREEN LIGHT AND RED LIGHT v1.1.0</span>
          <span className="text-neutral-700">•</span>
          <span>FASTAPI + THREE.JS + R3F</span>
        </div>
      </footer>
    </div>
  );
};
