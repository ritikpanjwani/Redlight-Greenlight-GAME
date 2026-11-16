import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { gameEngine } from '../../game-logic/gameEngine';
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
  AlertTriangle,
  Skull,
  Timer,
  Activity,
} from 'lucide-react';

export const GameHUD: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const setScreen = useGameStore((state) => state.setScreen);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const matchTimeRemaining = useGameStore((state) => state.matchTimeRemaining);
  const countdownSeconds = useGameStore((state) => state.countdownSeconds);
  const eliminationReason = useGameStore((state) => state.eliminationReason);
  const matchStats = useGameStore((state) => state.matchStats);
  const playerMovingAlert = useGameStore((state) => state.playerMovingAlert);
  const redLightTurnStartTime = useGameStore((state) => state.redLightTurnStartTime);
  const playerName = useGameStore((state) => state.playerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const stamina = useGameStore((state) => state.stamina);
  const speed = useGameStore((state) => state.speed);
  const distanceToFinish = useGameStore((state) => state.distanceToFinish);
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

  // Format MM:SS for countdown timer
  const formatTime = (totalSeconds: number): string => {
    const s = Math.max(0, Math.ceil(totalSeconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleRestart = () => {
    gameEngine.startNewMatch();
    setScreen('playing');
  };

  const handleExitToMenu = () => {
    gameEngine.cleanup();
    setScreen('landing');
  };

  if (screen === 'landing') return null;

  return (
    <>
      {/* 1. Pre-Game 3, 2, 1 Countdown Big Overlay */}
      {gamePhase === 'COUNTDOWN' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center pointer-events-none select-none bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <span className="text-sm font-mono tracking-widest text-amber-400 uppercase font-black mb-2 animate-pulse">
            GET READY TO ADVANCE
          </span>
          <div className="text-8xl sm:text-9xl font-black font-mono tracking-tighter text-white drop-shadow-[0_0_40px_rgba(251,191,36,0.6)] animate-in zoom-in-50 duration-300">
            {countdownSeconds > 0 ? countdownSeconds : 'SURVIVE!'}
          </div>
          <p className="text-xs font-mono text-neutral-300 mt-4 tracking-wider uppercase">
            Move only when the doll turns away. Cross the line alive.
          </p>
        </div>
      )}

      {/* 2. Top HUD Bar */}
      <div className="absolute top-0 left-0 right-0 p-4 pointer-events-none select-none z-30 flex items-start justify-between">
        {/* Left: Player Profile & Stamina Bar */}
        <div className="flex flex-col gap-2 pointer-events-auto">
          <div className="flex items-center gap-2.5 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-3.5 py-1.5 rounded-xl shadow-lg">
            <div className="w-7 h-7 rounded-lg bg-red-600 font-mono font-black text-xs text-black flex items-center justify-center">
              #{String(playerNumber).padStart(3, '0')}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white leading-tight font-mono">{playerName}</span>
              <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                TRIAL ACTIVE
              </span>
            </div>
          </div>

          {/* Stamina Bar */}
          <div className="w-48 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md p-2 rounded-xl shadow-lg">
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

          {/* Live Physical Movement Sensor Alert */}
          <div className="flex items-center gap-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-3 py-1 rounded-lg w-max">
            <Activity className={`w-3 h-3 ${playerMovingAlert ? 'text-amber-400 animate-pulse' : 'text-neutral-500'}`} />
            <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
              Motion:{' '}
              <span
                className={`font-bold ${
                  playerMovingAlert
                    ? gamePhase === 'RED_LIGHT'
                      ? 'text-red-400 animate-pulse'
                      : 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {playerMovingAlert ? 'MOVING' : 'STATIONARY'}
              </span>
            </span>
          </div>
        </div>

        {/* Center: Prominent GREEN LIGHT / RED LIGHT Phase Banner & 5-Min Timer */}
        <div className="flex flex-col items-center pointer-events-auto">
          {/* Phase Banner */}
          <div
            className={`transition-all duration-200 px-6 py-2 rounded-2xl border-2 backdrop-blur-lg flex items-center gap-3 shadow-2xl ${
              gamePhase === 'GREEN_LIGHT'
                ? 'border-emerald-500 bg-emerald-950/80 shadow-[0_0_30px_rgba(16,185,129,0.5)] text-white'
                : gamePhase === 'RED_LIGHT'
                ? 'border-red-500 bg-red-950/90 shadow-[0_0_35px_rgba(239,68,68,0.7)] text-white animate-pulse'
                : 'border-neutral-800 bg-neutral-950/80 text-neutral-300'
            }`}
          >
            {gamePhase === 'GREEN_LIGHT' ? (
              <>
                <div className="w-3.5 h-3.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981] animate-ping" />
                <div className="flex flex-col items-center">
                  <span className="text-xl sm:text-2xl font-black font-mono tracking-wider text-emerald-300">
                    GREEN LIGHT
                  </span>
                  <span className="text-[10px] tracking-widest font-mono text-emerald-400 uppercase">
                    SAFE TO ADVANCE • DOLL TURNED AWAY
                  </span>
                </div>
              </>
            ) : gamePhase === 'RED_LIGHT' ? (
              (() => {
                const isTurning = (performance.now() - redLightTurnStartTime) < 1350;
                return (
                  <>
                    <AlertTriangle className={`w-6 h-6 ${isTurning ? 'text-amber-400 animate-spin' : 'text-red-400 animate-bounce'}`} />
                    <div className="flex flex-col items-center">
                      <span className={`text-xl sm:text-2xl font-black font-mono tracking-wider ${isTurning ? 'text-amber-300' : 'text-red-300'}`}>
                        {isTurning ? 'DOLL TURNING... FREEZE!' : 'RED LIGHT'}
                      </span>
                      <span className={`text-[10px] tracking-widest font-mono uppercase font-bold ${isTurning ? 'text-amber-400' : 'text-red-400'}`}>
                        {isTurning ? 'ROTATING 180° • STOP ALL MOTION' : 'DOLL EYES LOCKED • SURVEILLANCE ACTIVE'}
                      </span>
                    </div>
                  </>
                );
              })()
            ) : (
              <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
                <Timer className="w-4 h-4" />
                <span>MATCH INITIALIZING...</span>
              </div>
            )}
          </div>

          {/* Lower Center: Match Timer & Distance Telemetry */}
          <div className="mt-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-5 py-2 rounded-2xl shadow-xl flex items-center gap-6">
            {/* 5-Minute Match Countdown Timer */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest flex items-center gap-1">
                <Timer className="w-3 h-3 text-amber-400" /> Match Timer
              </span>
              <span
                className={`text-xl font-black font-mono tracking-wider ${
                  matchTimeRemaining <= 60 ? 'text-red-400 animate-pulse' : 'text-white'
                }`}
              >
                {formatTime(matchTimeRemaining)}
              </span>
            </div>

            <div className="w-[1px] h-7 bg-neutral-800" />

            {/* Distance Countdown */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                Distance to Goal
              </span>
              <div className="flex items-baseline gap-1">
                <span
                  className={`text-xl font-black font-mono tracking-tight ${
                    distanceToFinish <= 5 ? 'text-emerald-400 animate-pulse' : 'text-white'
                  }`}
                >
                  {Math.max(0, distanceToFinish).toFixed(1)}
                </span>
                <span className="text-[10px] font-mono text-neutral-400">M</span>
              </div>
            </div>

            <div className="w-[1px] h-7 bg-neutral-800" />

            {/* Speedometer */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest flex items-center gap-1">
                <Gauge className="w-3 h-3 text-blue-400" /> Speed
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-lg font-black font-mono text-neutral-200">
                  {speed.toFixed(1)}
                </span>
                <span className="text-[10px] font-mono text-neutral-500">m/s</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: FPS, Touch Toggle, Menu */}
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

          <button
            onClick={() => setScreen('paused')}
            className="p-2 rounded-xl border border-neutral-800 bg-neutral-950/80 hover:bg-neutral-800 text-neutral-200 hover:text-white transition-all backdrop-blur-md active:scale-95"
            title="Pause Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 3. PLAYER ELIMINATED MODAL OVERLAY */}
      {gamePhase === 'PLAYER_ELIMINATED' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-red-600 rounded-3xl p-6 text-center shadow-[0_0_70px_rgba(239,68,68,0.5)]">
            <div className="w-16 h-16 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-500 flex items-center justify-center mx-auto mb-3 animate-pulse">
              <Skull className="w-9 h-9" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-red-500 font-black">
              SURVEILLANCE VIOLATION
            </span>
            <h2 className="text-3xl font-black uppercase text-white mt-0.5 tracking-tight">
              ELIMINATED
            </h2>
            <p className="text-xs text-red-300 mt-1.5 px-2 font-mono">
              {eliminationReason || 'Movement was detected during the active Red Light phase.'}
            </p>

            {/* Match Statistics Card */}
            {matchStats && (
              <div className="mt-4 p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl text-left grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Time Survived</span>
                  <span className="font-bold text-white text-sm">{formatTime(matchStats.elapsedSeconds)}</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Distance Remaining</span>
                  <span className="font-bold text-amber-400 text-sm">{matchStats.distanceRemaining.toFixed(1)}m</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Peak Velocity</span>
                  <span className="font-bold text-blue-400 text-sm">{matchStats.peakSpeed.toFixed(1)} m/s</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Rounds Survived</span>
                  <span className="font-bold text-emerald-400 text-sm">{matchStats.greenPhasesSurvived}</span>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                onClick={handleRestart}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.4)]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Trial</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. PLAYER WON / SAFE ZONE MODAL OVERLAY */}
      {gamePhase === 'PLAYER_WON' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-emerald-500 rounded-3xl p-6 text-center shadow-[0_0_70px_rgba(16,185,129,0.5)]">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 flex items-center justify-center mx-auto mb-3 animate-bounce">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-emerald-400 font-black">
              SAFE ZONE SECURED
            </span>
            <h2 className="text-3xl font-black uppercase text-white mt-0.5 tracking-tight">
              TRIAL 1 SURVIVED!
            </h2>
            <p className="text-xs text-neutral-300 mt-1 px-2 font-mono">
              Contestant #{String(playerNumber).padStart(3, '0')} has crossed the finish line safely before time expired.
            </p>

            {/* Victory Match Statistics Card */}
            {matchStats && (
              <div className="mt-4 p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl text-left grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Completion Time</span>
                  <span className="font-bold text-emerald-400 text-sm">{formatTime(matchStats.elapsedSeconds)}</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Average Velocity</span>
                  <span className="font-bold text-white text-sm">{matchStats.averageSpeed.toFixed(1)} m/s</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Peak Sprint</span>
                  <span className="font-bold text-blue-400 text-sm">{matchStats.peakSpeed.toFixed(1)} m/s</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[10px] text-neutral-500 block uppercase">Phases Conquered</span>
                  <span className="font-bold text-amber-400 text-sm">{matchStats.greenPhasesSurvived}</span>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                onClick={handleRestart}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.4)]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. TIME UP MODAL OVERLAY */}
      {gamePhase === 'TIME_UP' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-amber-600 rounded-3xl p-6 text-center shadow-[0_0_70px_rgba(245,158,11,0.5)]">
            <div className="w-16 h-16 rounded-2xl bg-amber-600/20 border border-amber-500/50 text-amber-500 flex items-center justify-center mx-auto mb-3 animate-pulse">
              <Timer className="w-9 h-9" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-amber-500 font-black">
              MATCH TERMINATED
            </span>
            <h2 className="text-3xl font-black uppercase text-white mt-0.5 tracking-tight">
              TIME EXPIRED
            </h2>
            <p className="text-xs text-neutral-300 mt-1.5 px-2 font-mono">
              The five-minute match window expired before you crossed the safe zone finish line.
            </p>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                onClick={handleRestart}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-amber-500 to-yellow-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Match</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Pause Menu Overlay */}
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
                <span>Restart Trial</span>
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
