import React, { useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { checkServerHealth } from '../../services/api';
import { socketClient } from '../../services/socket';
import { gameEngine } from '../../game-logic/gameEngine';
import { Play, PlusCircle, LogIn, HelpCircle, Settings as SettingsIcon, Wifi, WifiOff, ShieldAlert, Users, Award } from 'lucide-react';

export const LandingScreen: React.FC = () => {
  const setScreen = useGameStore((state) => state.setScreen);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const setServerStatus = useGameStore((state) => state.setServerStatus);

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

  const handleStartGame = () => {
    useGameStore.getState().setGameMode('singleplayer');
    setScreen('playing');
    gameEngine.startNewMatch();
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
          <div className="w-9 h-9 rounded bg-red-600 flex items-center justify-center font-black text-xl tracking-tighter text-black shadow-[0_0_15px_rgba(239,68,68,0.6)]">
            LS
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold tracking-widest text-sm text-neutral-200 uppercase font-mono">
              PROJECT LAST STEP
            </span>
            <span className="text-[10px] tracking-wider text-neutral-400 uppercase font-mono">
              Multiplayer Red Light, Green Light Survival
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
        {/* Warning Badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-red-500/40 bg-red-950/40 text-red-400 text-xs font-mono tracking-widest uppercase mb-4 animate-pulse">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>High Stakes Survival Arena</span>
        </div>

        {/* Main Title */}
        <h1 className="text-6xl sm:text-7xl md:text-8xl font-black tracking-tight text-white uppercase drop-shadow-[0_4px_30px_rgba(239,68,68,0.3)]">
          LAST <span className="text-transparent bg-clip-text bg-gradient-to-r from-red-500 via-rose-500 to-amber-500">STEP</span>
        </h1>

        <p className="mt-3 text-base sm:text-lg text-neutral-400 max-w-xl mx-auto font-light leading-relaxed">
          Survival is one step away. Hesitate when the eyes turn, and it will be your last. Cross the line alive.
        </p>

        {/* Player Profile Tag */}
        <div className="mt-6 flex items-center justify-center gap-3">
          <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 focus-within:border-red-500 transition-colors">
            <span className="text-xs font-mono text-neutral-500 mr-2 uppercase">PLAYER:</span>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value || 'Contestant')}
              maxLength={16}
              className="bg-transparent border-none outline-none text-sm font-semibold text-white w-32 focus:w-40 transition-all font-mono"
            />
          </div>
          <div className="px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs font-mono text-amber-400 font-bold">
            #{String(playerNumber).padStart(3, '0')}
          </div>
        </div>

        {/* Action Buttons Grid */}
        <div className="mt-8 flex flex-col sm:flex-row gap-4 w-full max-w-md justify-center">
          {/* Main Play Button */}
          <button
            onClick={handleStartGame}
            className="group relative flex-1 flex items-center justify-center gap-3 px-8 py-4 rounded-xl font-black text-lg uppercase tracking-wider text-black bg-gradient-to-r from-red-500 via-rose-500 to-amber-500 shadow-[0_0_35px_rgba(239,68,68,0.5)] hover:shadow-[0_0_50px_rgba(239,68,68,0.8)] hover:scale-[1.02] active:scale-[0.98] transition-all overflow-hidden"
          >
            <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
            <Play className="w-5 h-5 fill-current transition-transform group-hover:scale-110" />
            <span>ENTER ARENA</span>
          </button>
        </div>

        {/* Secondary Lobby Buttons */}
        <div className="mt-4 flex flex-wrap gap-3 w-full max-w-md justify-center">
          <button
            onClick={() => setActiveModal('createRoom')}
            className="flex-1 min-w-[130px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-neutral-700/80 bg-neutral-900/90 hover:bg-neutral-800 hover:border-neutral-600 text-sm font-semibold text-neutral-200 transition-all active:scale-95"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <span>Create Room</span>
          </button>

          <button
            onClick={() => setActiveModal('joinRoom')}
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
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-3xl text-left">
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
          <span>LAST STEP v1.0.0</span>
          <span className="text-neutral-700">•</span>
          <span>FASTAPI + THREE.JS + R3F</span>
        </div>
      </footer>
    </div>
  );
};
