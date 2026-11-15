import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import {
  Menu,
  Play,
  RotateCcw,
  Sliders,
  HelpCircle,
  LogOut,
  Zap,
  Gauge,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';

export const GameHUD: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const setScreen = useGameStore((state) => state.setScreen);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const stamina = useGameStore((state) => state.stamina);
  const speed = useGameStore((state) => state.speed);
  const distanceToFinish = useGameStore((state) => state.distanceToFinish);
  const hasFinished = useGameStore((state) => state.hasFinished);
  const setHasFinished = useGameStore((state) => state.setHasFinished);
  const setPlayerPosition = useGameStore((state) => state.setPlayerPosition);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);

  // FPS Counter
  const [fps, setFps] = useState(60);

  useEffect(() => {
    let frameCount = 0;
    let lastTime = performance.now();
    let animId: number;

    const measure = () => {
      frameCount++;
      const now = performance.now();
      if (now - lastTime >= 1000) {
        setFps(Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;
      }
      animId = requestAnimationFrame(measure);
    };

    animId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(animId);
  }, []);

  const handleRestart = () => {
    setPlayerPosition([0, 0, 36]);
    setHasFinished(false);
    setScreen('playing');
  };

  const handleExitToMenu = () => {
    setPlayerPosition([0, 0, 36]);
    setHasFinished(false);
    setScreen('landing');
  };

  if (screen === 'landing') return null;

  return (
    <>
      {/* Top HUD Bar */}
      <div className="absolute top-0 left-0 right-0 p-4 pointer-events-none select-none z-30 flex items-start justify-between">
        {/* Left: Player Profile & Stamina */}
        <div className="flex flex-col gap-2 pointer-events-auto">
          <div className="flex items-center gap-2.5 bg-neutral-950/80 border border-neutral-800 backdrop-blur-md px-3.5 py-1.5 rounded-xl shadow-lg">
            <div className="w-7 h-7 rounded-lg bg-red-600 font-mono font-black text-xs text-black flex items-center justify-center">
              #{String(playerNumber).padStart(3, '0')}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white leading-tight font-mono">{playerName}</span>
              <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                ACTIVE TRIAL
              </span>
            </div>
          </div>

          {/* Stamina Bar */}
          <div className="w-48 bg-neutral-950/80 border border-neutral-800 backdrop-blur-md p-2 rounded-xl shadow-lg">
            <div className="flex justify-between items-center text-[10px] font-mono text-neutral-400 mb-1">
              <span className="flex items-center gap-1 font-bold">
                <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
                STAMINA
              </span>
              <span className="text-amber-400 font-bold">{Math.round(stamina)}%</span>
            </div>
            <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden border border-neutral-800">
              <div
                className={`h-full transition-all duration-75 rounded-full ${
                  stamina > 30
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-400 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                    : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-pulse'
                }`}
                style={{ width: `${stamina}%` }}
              />
            </div>
          </div>
        </div>

        {/* Center: Objective & Distance Meter */}
        <div className="flex flex-col items-center pointer-events-auto">
          <div className="bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-5 py-2.5 rounded-2xl shadow-xl flex items-center gap-6">
            {/* Distance Countdown */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                Distance to Finish
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span
                  className={`text-2xl font-black font-mono tracking-tight ${
                    distanceToFinish <= 5 ? 'text-emerald-400 animate-pulse' : 'text-white'
                  }`}
                >
                  {Math.max(0, distanceToFinish).toFixed(1)}
                </span>
                <span className="text-xs font-mono text-neutral-400">METERS</span>
              </div>
            </div>

            <div className="w-[1px] h-8 bg-neutral-800" />

            {/* Velocity */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest flex items-center gap-1">
                <Gauge className="w-3 h-3 text-blue-400" /> Speed
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-xl font-black font-mono text-neutral-200">
                  {speed.toFixed(1)}
                </span>
                <span className="text-[10px] font-mono text-neutral-500">m/s</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: FPS, Ping, Mobile Toggle, Menu */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {settings.showFps && (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 backdrop-blur-md text-[11px] font-mono text-neutral-400">
              <span className="text-emerald-400 font-bold">{fps} FPS</span>
              <span>•</span>
              <span className={serverStatus.connected ? 'text-blue-400' : 'text-neutral-500'}>
                {serverStatus.pingMs}ms
              </span>
            </div>
          )}

          {/* Toggle Virtual Touch Controls button */}
          <button
            onClick={() => updateSettings({ touchControls: !settings.touchControls })}
            className={`p-2 rounded-xl border transition-all active:scale-95 ${
              settings.touchControls
                ? 'border-amber-500/60 bg-amber-950/50 text-amber-400'
                : 'border-neutral-800 bg-neutral-950/80 text-neutral-400 hover:text-white'
            }`}
            title="Toggle On-screen Touch Controls"
          >
            <Smartphone className="w-4 h-4" />
          </button>

          {/* Pause / Menu Button */}
          <button
            onClick={() => setScreen('paused')}
            className="p-2 rounded-xl border border-neutral-800 bg-neutral-950/80 hover:bg-neutral-800 text-neutral-200 hover:text-white transition-all backdrop-blur-md active:scale-95"
            title="Pause Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Victory / Finish Line Reached Modal Banner */}
      {hasFinished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-emerald-500/80 rounded-3xl p-8 text-center shadow-[0_0_60px_rgba(16,185,129,0.3)]">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto mb-4 animate-bounce">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-emerald-400 font-bold">
              SAFE ZONE SECURED
            </span>
            <h2 className="text-3xl font-black uppercase text-white mt-1 tracking-tight">
              Trial 1 Complete!
            </h2>
            <p className="text-xs text-neutral-300 mt-2 leading-relaxed">
              Contestant #{String(playerNumber).padStart(3, '0')} has successfully crossed the finish line alive. The surveillance doll cannot touch you beyond this point.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                onClick={handleRestart}
                className="w-full py-3.5 rounded-xl font-bold text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.4)]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Run Trial Again</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-3 rounded-xl font-bold text-sm uppercase tracking-wider text-neutral-300 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {screen === 'paused' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-700 rounded-2xl p-6 text-neutral-100 shadow-2xl text-center">
            <span className="text-xs font-mono text-red-500 uppercase tracking-widest font-bold">
              MATCH PAUSED
            </span>
            <h3 className="text-2xl font-black uppercase text-white mt-1 mb-6">Game Options</h3>

            <div className="space-y-3">
              <button
                onClick={() => setScreen('playing')}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Resume Game</span>
              </button>

              <button
                onClick={handleRestart}
                className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-all flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Position</span>
              </button>

              <button
                onClick={() => setActiveModal('settings')}
                className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-all flex items-center justify-center gap-2"
              >
                <Sliders className="w-4 h-4" />
                <span>Settings</span>
              </button>

              <button
                onClick={() => setActiveModal('howToPlay')}
                className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-all flex items-center justify-center gap-2"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Controls Guide</span>
              </button>

              <div className="pt-2">
                <button
                  onClick={handleExitToMenu}
                  className="w-full py-2.5 rounded-xl font-semibold text-xs uppercase tracking-wider bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 text-red-300 transition-all flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Exit to Main Menu</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
