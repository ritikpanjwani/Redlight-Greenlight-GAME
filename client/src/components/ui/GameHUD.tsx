import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { gameEngine } from '../../game-logic/gameEngine';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import { GAME_CONFIG } from '../../game-logic/gameConfig';
import {
  Menu,
  Play,
  RotateCcw,
  Sliders,
  HelpCircle,
  LogOut,
  Zap,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  Skull,
  Timer,
  Activity,
  Users,
  Eye,
  ChevronLeft,
  ChevronRight,
  Trophy,
  Hand,
  MousePointer,
} from 'lucide-react';

export const GameHUD: React.FC = () => {
  const screen = useGameStore((state) => state.screen);
  const setScreen = useGameStore((state) => state.setScreen);
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const gameMode = useGameStore((state) => state.gameMode);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const matchTimeRemaining = useGameStore((state) => state.matchTimeRemaining);
  const countdownSeconds = useGameStore((state) => state.countdownSeconds);
  const eliminationReason = useGameStore((state) => state.eliminationReason);
  const matchStats = useGameStore((state) => state.matchStats);
  const playerMovingAlert = useGameStore((state) => state.playerMovingAlert);
  const redLightTurnStartTime = useGameStore((state) => state.redLightTurnStartTime);
  const redLightWatchingDuration = useGameStore((state) => state.redLightWatchingDuration);
  const playerName = useGameStore((state) => state.playerName);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const stamina = useGameStore((state) => state.stamina);
  const distanceToFinish = useGameStore((state) => state.distanceToFinish);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const connectionStatus = useGameStore((state) => state.connectionStatus);
  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);

  // Multiplayer store selectors
  const multiplayerRoom = useGameStore((state) => state.multiplayerRoom);
  const remotePlayers = useGameStore((state) => state.remotePlayers);
  const isSpectating = useGameStore((state) => state.isSpectating);
  const isGhost = useGameStore((state) => state.isGhost);
  const ghostNotification = useGameStore((state) => state.ghostNotification);
  const setGhostNotification = useGameStore((state) => state.setGhostNotification);
  const spectateTargetId = useGameStore((state) => state.spectateTargetId);
  const setSpectateTargetId = useGameStore((state) => state.setSpectateTargetId);
  const isHost = useGameStore((state) => state.isHost);
  const multiplayerResults = useGameStore((state) => state.multiplayerResults);
  const canGrabTarget = useGameStore((state) => state.canGrabTarget);
  const isPointerLocked = useGameStore((state) => state.isPointerLocked);
  const activeInteraction = useGameStore((state) => state.activeInteraction);

  // FPS Counter
  const [fps, setFps] = useState(60);
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(false);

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
    soundManager.unlockAudio();
    if (gameMode === 'multiplayer') {
      multiplayerService.requestRematch();
    } else {
      gameEngine.startNewMatch();
      setScreen('playing');
    }
  };

  const handleExitToMenu = () => {
    if (gameMode === 'multiplayer') {
      multiplayerService.leaveRoom();
    } else {
      gameEngine.cleanup();
      setScreen('landing');
    }
  };

  // Spectator alive targets
  const aliveContestants = Object.values(remotePlayers).filter((p) => p.status === 'alive');
  const currentSpectateTarget = aliveContestants.find((p) => p.id === spectateTargetId) || aliveContestants[0];

  const handleCycleSpectate = (direction: 'next' | 'prev') => {
    if (aliveContestants.length === 0) return;
    const currentIndex = aliveContestants.findIndex((p) => p.id === currentSpectateTarget?.id);
    let nextIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex >= aliveContestants.length) nextIndex = 0;
    if (nextIndex < 0) nextIndex = aliveContestants.length - 1;
    setSpectateTargetId(aliveContestants[nextIndex].id);
  };

  // Alive & eliminated counts for multiplayer
  const isMeAlive = gamePhase !== 'PLAYER_ELIMINATED';
  const remoteAlive = Object.values(remotePlayers).filter((p) => p.status === 'alive').length;
  const totalAlive = (isMeAlive ? 1 : 0) + remoteAlive;
  const remoteElim = Object.values(remotePlayers).filter((p) => p.status === 'eliminated').length;
  const totalElim = (isMeAlive ? 0 : 1) + remoteElim;

  if (screen === 'landing' || screen === 'lobby') return null;

  return (
    <>
      {/* 0. Red Light Active Surveillance Border Pulse */}
      {gamePhase === 'RED_LIGHT' && (
        <div className="fixed inset-0 pointer-events-none z-20 shadow-[inset_0_0_80px_rgba(239,68,68,0.35)] border-2 border-red-500/25 transition-all duration-300 animate-pulse" />
      )}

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

      {/* 2. Top HUD Bar (Hidden during Cinematic Podium Presentation) */}
      {gamePhase !== 'MATCH_OVER' && gamePhase !== 'TIME_UP' && (
        <div className="absolute top-0 left-0 right-0 p-2 sm:p-4 pt-[max(0.5rem,env(safe-area-inset-top))] px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pointer-events-none select-none z-30 flex flex-wrap sm:flex-nowrap items-start justify-between gap-1.5 sm:gap-2">
        {/* Left: Player Profile, Stamina Bar, and Multiplayer Roster */}
        <div className="order-1 flex flex-col gap-1.5 sm:gap-2 pointer-events-auto">
          <div className="flex items-center gap-2 sm:gap-2.5 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl shadow-lg">
            <div className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg font-mono font-black text-[10px] sm:text-xs flex items-center justify-center ${
              isGhost ? 'bg-sky-500 text-black' : 'bg-red-600 text-black'
            }`}>
              {isGhost ? '👻' : `#${String(playerNumber).padStart(3, '0')}`}
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] sm:text-xs font-bold text-white leading-tight font-mono">
                {playerName} {isGhost && <span className="text-sky-400 text-[10px]">[GHOST]</span>}
              </span>
              <span className="text-[9px] sm:text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                {gameMode === 'multiplayer' ? `MATCH • ROOM #${multiplayerRoom?.room_code || ''}` : 'SINGLE PLAYER TRIAL'}
              </span>
            </div>
          </div>

          {/* Multiplayer Alive / Eliminated Counter Badge */}
          {gameMode === 'multiplayer' && (
            <div className="flex items-center gap-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl shadow-lg w-max text-[10px] sm:text-xs font-mono">
              <Users className="w-3.5 h-3.5 text-neutral-400" />
              <span className="text-emerald-400 font-bold">{totalAlive} ALIVE</span>
              <span className="text-neutral-600">•</span>
              <span className="text-red-400 font-bold">{totalElim} ELIMINATED</span>
            </div>
          )}

          {/* Stamina Bar with Low-Stamina Pulse Alert (Hidden during Ghost Mode) */}
          {!isGhost && (
            <div className={`w-32 sm:w-48 bg-neutral-950/85 border backdrop-blur-md p-1.5 sm:p-2 rounded-xl shadow-lg transition-all duration-300 ${
              stamina < 25
                ? 'border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.7)] animate-pulse'
                : 'border-neutral-800'
            }`}>
              <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-mono text-neutral-400 mb-1">
                <span className="flex items-center gap-1 font-bold">
                  <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
                  STAMINA
                </span>
                <span className="text-amber-400 font-bold">{Math.round(stamina)}%</span>
              </div>
              <div className="w-full h-1.5 sm:h-2 bg-neutral-900 rounded-full overflow-hidden border border-neutral-800">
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
          )}

          {/* Live Physical Movement Sensor Alert / Ghost Flight Status */}
          {isGhost ? (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-sky-950/85 border border-sky-700 backdrop-blur-md px-2.5 sm:px-3 py-1 rounded-lg w-max shadow-md">
              <Eye className="w-3 h-3 text-sky-400 animate-pulse" />
              <span className="text-[9px] sm:text-[10px] font-mono uppercase tracking-wider text-neutral-300">
                Status: <span className="font-bold text-sky-400">GHOST SPECTATOR</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-2.5 sm:px-3 py-1 rounded-lg w-max">
              <Activity className={`w-3 h-3 ${playerMovingAlert ? 'text-amber-400 animate-pulse' : 'text-neutral-500'}`} />
              <span className="text-[9px] sm:text-[10px] font-mono uppercase tracking-wider text-neutral-400">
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
          )}
        </div>

        {/* Center: Prominent GREEN LIGHT / RED LIGHT Phase Banner & 5-Min Timer */}
        <div className="order-3 sm:order-2 w-full sm:w-auto flex flex-col items-center pointer-events-auto mt-1 sm:mt-0">
          {/* Phase Banner */}
          <div
            className={`transition-all duration-200 px-3 sm:px-6 py-1.5 sm:py-2 rounded-2xl border-2 backdrop-blur-lg flex items-center gap-2 sm:gap-3 shadow-2xl ${
              gamePhase === 'GREEN_LIGHT'
                ? 'border-emerald-500 bg-emerald-950/80 shadow-[0_0_30px_rgba(16,185,129,0.5)] text-white'
                : gamePhase === 'RED_LIGHT'
                ? 'border-red-500 bg-red-950/90 shadow-[0_0_35px_rgba(239,68,68,0.7)] text-white animate-pulse'
                : 'border-neutral-800 bg-neutral-950/80 text-neutral-300'
            }`}
          >
            {gamePhase === 'GREEN_LIGHT' ? (
              <>
                <div className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981] animate-ping" />
                <div className="flex flex-col items-center">
                  <span className="text-sm sm:text-2xl font-black font-mono tracking-wider text-emerald-300">
                    GREEN LIGHT
                  </span>
                  <span className="text-[8px] sm:text-[10px] tracking-widest font-mono text-emerald-400 uppercase">
                    SAFE TO ADVANCE • DOLL TURNED AWAY
                  </span>
                </div>
              </>
            ) : gamePhase === 'RED_LIGHT' ? (
              (() => {
                const turnDurationMs = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS * 1000;
                const watchingDurationMs = (redLightWatchingDuration || 2.75) * 1000;
                const elapsedMs = performance.now() - redLightTurnStartTime;
                const isTurning = elapsedMs < turnDurationMs;
                const isTurningAway = elapsedMs >= turnDurationMs + watchingDurationMs;

                return (
                  <>
                    <AlertTriangle
                      className={`w-4 h-4 sm:w-6 sm:h-6 ${
                        isTurning || isTurningAway ? 'text-amber-400 animate-spin' : 'text-red-400 animate-bounce'
                      }`}
                    />
                    <div className="flex flex-col items-center">
                      <span
                        className={`text-sm sm:text-2xl font-black font-mono tracking-wider ${
                          isTurning || isTurningAway ? 'text-amber-300' : 'text-red-300'
                        }`}
                      >
                        {isTurning
                          ? 'DOLL TURNING... FREEZE!'
                          : isTurningAway
                          ? 'DOLL TURNING AWAY...'
                          : 'RED LIGHT'}
                      </span>
                      <span
                        className={`text-[8px] sm:text-[10px] tracking-widest font-mono uppercase font-bold ${
                          isTurning || isTurningAway ? 'text-amber-400' : 'text-red-400'
                        }`}
                      >
                        {isTurning
                          ? 'ROTATING 180° • STOP ALL MOTION'
                          : isTurningAway
                          ? 'SURVEILLANCE ENDED • PREPARE TO ADVANCE'
                          : 'DOLL EYES LOCKED • SURVEILLANCE ACTIVE'}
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

          {/* Lower Center: Match Timer & Distance to Safe Zone */}
          <div className="mt-1.5 sm:mt-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-4 sm:px-6 py-1.5 sm:py-2 rounded-2xl shadow-xl flex items-center gap-4 sm:gap-8">
            {/* Match Countdown Timer (Synchronized with Arena Wall Scoreboard) */}
            <div className="flex flex-col items-center">
              <span className="text-[8px] sm:text-[10px] font-mono text-neutral-400 uppercase tracking-widest flex items-center gap-1">
                <Timer className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-400" /> Match Timer
              </span>
              <span
                className={`text-sm sm:text-xl font-black font-mono tracking-wider ${
                  matchTimeRemaining <= 60 ? 'text-red-400 animate-pulse' : 'text-white'
                }`}
              >
                {formatTime(matchTimeRemaining)}
              </span>
            </div>

            <div className="w-[1px] h-6 sm:h-7 bg-neutral-800" />

            {/* Distance Countdown to Finish Line */}
            <div className="flex flex-col items-center">
              <span className="text-[8px] sm:text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                Distance to Goal
              </span>
              <div className="flex items-baseline gap-1">
                <span
                  className={`text-sm sm:text-xl font-black font-mono tracking-tight ${
                    distanceToFinish <= 15 ? 'text-emerald-400 animate-pulse' : 'text-white'
                  }`}
                >
                  {Math.max(0, distanceToFinish).toFixed(1)}
                </span>
                <span className="text-[8px] sm:text-[10px] font-mono text-neutral-400">m</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Connection Status, FPS, Touch Toggle, Menu */}
        <div className="order-2 sm:order-3 flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          {/* Connection Status Indicator */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 backdrop-blur-md text-[11px] font-mono shadow-md">
            {connectionStatus === 'connected' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                <span className="text-emerald-400 font-bold hidden md:inline">CONNECTED</span>
                <span className="text-neutral-400">{serverStatus.pingMs}ms</span>
              </>
            ) : connectionStatus === 'reconnecting' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span className="text-amber-400 font-bold">RECONNECTING...</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-red-500" />
                <span className="text-red-400 font-bold">OFFLINE</span>
              </>
            )}
          </div>

          {settings.showFps && (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 backdrop-blur-md text-[11px] font-mono text-neutral-400">
              <span className="text-emerald-400 font-bold">{fps} FPS</span>
            </div>
          )}

          <button
            onClick={() => updateSettings({ touchControls: !settings.touchControls })}
            className={`min-w-[40px] min-h-[40px] p-2 rounded-xl border transition-all active:scale-95 flex items-center justify-center cursor-pointer ${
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
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl border border-neutral-800 bg-neutral-950/80 hover:bg-neutral-800 text-neutral-200 hover:text-white transition-all backdrop-blur-md active:scale-95 flex items-center justify-center cursor-pointer"
            title="Pause Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>
      )}

      {/* 3. MULTIPLAYER SPECTATOR BAR OVERLAY (Non-blocking) */}
      {gameMode === 'multiplayer' && isSpectating && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-neutral-950/90 border border-red-500/60 rounded-2xl p-4 shadow-2xl backdrop-blur-md flex flex-wrap items-center justify-between gap-4 max-w-lg w-[90%] text-neutral-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/50 text-red-400 flex items-center justify-center">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-bold block">
                YOU WERE ELIMINATED • SPECTATING
              </span>
              <span className="text-sm font-bold text-white flex items-center gap-2">
                {currentSpectateTarget ? `${currentSpectateTarget.name} (#${currentSpectateTarget.number})` : 'All Survivors Finished'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {aliveContestants.length > 1 && (
              <>
                <button
                  onClick={() => handleCycleSpectate('prev')}
                  className="p-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300"
                  title="Previous Survivor"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleCycleSpectate('next')}
                  className="p-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300"
                  title="Next Survivor"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={handleExitToMenu}
              className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg text-neutral-300"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Contextual Grab / Throw Interaction Prompt (Phase 4) */}
      {gameMode === 'multiplayer' && canGrabTarget && !activeInteraction && gamePhase === 'GREEN_LIGHT' && !isSpectating && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-none animate-bounce z-40">
          <div className="px-4 py-2 rounded-xl bg-amber-950/90 border-2 border-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.6)] backdrop-blur-md flex items-center gap-2 text-white">
            <Hand className="w-5 h-5 text-amber-300" />
            <span className="font-mono text-xs sm:text-sm font-bold tracking-wider">
              PRESS <span className="bg-amber-500 text-black px-1.5 py-0.5 rounded font-black">[E]</span> TO GRAB {canGrabTarget.targetName.toUpperCase()}
            </span>
          </div>
        </div>
      )}

      {gameMode === 'multiplayer' && activeInteraction?.role === 'attacker' && !isSpectating && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-none animate-pulse z-40">
          <div className="px-5 py-2.5 rounded-xl bg-red-950/90 border-2 border-red-500 shadow-[0_0_30px_rgba(239,68,68,0.7)] backdrop-blur-md flex items-center gap-2 text-white">
            <Hand className="w-5 h-5 text-red-400" />
            <span className="font-mono text-xs sm:text-sm font-bold tracking-wider">
              HOLDING CONTESTANT • PRESS <span className="bg-red-500 text-white px-1.5 py-0.5 rounded font-black">[E]</span> TO THROW
            </span>
          </div>
        </div>
      )}

      {gameMode === 'multiplayer' && activeInteraction?.role === 'target' && !isSpectating && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-none z-40 animate-pulse">
          <div className="px-4 py-2 rounded-xl bg-neutral-900/90 border-2 border-amber-500 shadow-xl backdrop-blur-md flex items-center gap-2 text-amber-300">
            <Hand className="w-5 h-5 text-amber-400" />
            <span className="font-mono text-xs sm:text-sm font-bold tracking-wider">
              GRABBED BY {activeInteraction.otherPlayerName?.toUpperCase() || 'OPPONENT'}!
            </span>
          </div>
        </div>
      )}

      {/* 4. SINGLEPLAYER PLAYER ELIMINATED / TIME UP MODAL */}
      {gameMode === 'singleplayer' && (gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-red-600 rounded-3xl p-5 sm:p-6 text-center shadow-[0_0_70px_rgba(239,68,68,0.5)] max-h-[90dvh] overflow-y-auto">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-500 flex items-center justify-center mx-auto mb-3 animate-pulse">
              <Skull className="w-8 h-8 sm:w-9 sm:h-9" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-red-500 font-black">
              {gamePhase === 'TIME_UP' ? 'TIME EXPIRED' : 'SURVEILLANCE VIOLATION'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black uppercase text-white mt-0.5 tracking-tight">ELIMINATED</h2>
            <p className="text-xs text-red-300 mt-1.5 px-2 font-mono">
              {eliminationReason || (gamePhase === 'TIME_UP' ? 'Three-minute match time expired before crossing the finish line.' : 'Movement was detected during the active Red Light phase.')}
            </p>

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
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.4)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Trial</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all cursor-pointer"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. SINGLEPLAYER PLAYER WON MODAL */}
      {gameMode === 'singleplayer' && gamePhase === 'PLAYER_WON' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-300">
          <div className="relative w-full max-w-md bg-neutral-900 border-2 border-emerald-500 rounded-3xl p-5 sm:p-6 text-center shadow-[0_0_70px_rgba(16,185,129,0.5)] max-h-[90dvh] overflow-y-auto">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 flex items-center justify-center mx-auto mb-3 animate-bounce">
              <CheckCircle2 className="w-9 h-9 sm:w-10 sm:h-10" />
            </div>

            <span className="text-xs font-mono uppercase tracking-widest text-emerald-400 font-black">
              SAFE ZONE SECURED
            </span>
            <h2 className="text-2xl sm:text-3xl font-black uppercase text-white mt-0.5 tracking-tight">TRIAL 1 SURVIVED!</h2>
            <p className="text-xs text-neutral-300 mt-1 px-2 font-mono">
              Contestant #{String(playerNumber).padStart(3, '0')} crossed the finish line safely before time expired.
            </p>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                onClick={handleRestart}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.4)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all cursor-pointer"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. CINEMATIC TOP 5 WINNERS PODIUM HUD & CONTROLS */}
      {(gamePhase === 'MATCH_OVER' || activeModal === 'multiplayerResults') && (
        <>
          {/* Top Floating Cinematic Presentation Header (Non-blocking) */}
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none select-none flex flex-col items-center animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="flex items-center gap-2.5 px-5 py-2 rounded-2xl bg-neutral-950/80 border-2 border-amber-500/60 backdrop-blur-md shadow-[0_0_35px_rgba(245,158,11,0.35)] text-center">
              <span className="text-rose-500 font-bold text-sm tracking-widest font-mono">○ △ □</span>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
              <div className="flex flex-col items-center">
                <span className="text-xs sm:text-base font-black font-mono tracking-wider text-amber-300 uppercase">
                  🏆 TOP 5 WINNERS PODIUM
                </span>
                <span className="text-[9px] sm:text-[10px] font-mono text-neutral-300">
                  {multiplayerResults
                    ? `${multiplayerResults.winners_count} Survivors • ${multiplayerResults.eliminated_count} Eliminated • 3-Minute Match Concluded`
                    : 'Match Completed • 3-Minute Match Concluded'}
                </span>
              </div>
              <span className="text-rose-500 font-bold text-sm tracking-widest font-mono">○ △ □</span>
            </div>
          </div>

          {/* Bottom Floating Action Bar: Rematch / Return to Lobby & Leaderboard Toggle */}
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-3 bg-neutral-950/85 border border-neutral-700/80 backdrop-blur-md px-5 py-3 rounded-2xl shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-500">
            {isHost && (
              <button
                onClick={handleRestart}
                className="px-4 py-2 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-95 transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-red-950/40"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Start Rematch / Return to Lobby</span>
              </button>
            )}

            <button
              onClick={handleExitToMenu}
              className="px-4 py-2 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider text-neutral-200 bg-neutral-800 hover:bg-neutral-700 active:scale-95 transition-all cursor-pointer flex items-center gap-2"
            >
              <LogOut className="w-4 h-4 text-neutral-400" />
              <span>Return to Lobby</span>
            </button>

            {multiplayerResults?.leaderboard && multiplayerResults.leaderboard.length > 0 && (
              <button
                onClick={() => setShowFullLeaderboard(!showFullLeaderboard)}
                className={`px-3.5 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border ${
                  showFullLeaderboard
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{showFullLeaderboard ? 'Hide Full Roster' : 'View Full Roster'}</span>
              </button>
            )}
          </div>

          {/* Optional Slide-Over Drawer for Full Roster (Right Side) */}
          {showFullLeaderboard && multiplayerResults?.leaderboard && (
            <div className="fixed top-20 right-4 bottom-24 w-80 sm:w-96 z-40 bg-neutral-950/90 border border-neutral-800 rounded-3xl p-4 shadow-2xl backdrop-blur-lg flex flex-col animate-in slide-in-from-right-4 duration-300 text-neutral-100">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4" />
                  Full Contestant Leaderboard
                </span>
                <button
                  onClick={() => setShowFullLeaderboard(false)}
                  className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
                {multiplayerResults.leaderboard.map((entry, idx) => {
                  const isFinisher = entry.status === 'finished';
                  return (
                    <div
                      key={entry.player_id || idx}
                      className={`flex items-center justify-between p-2.5 rounded-xl border ${
                        entry.rank === 1
                          ? 'bg-amber-950/30 border-amber-500/50 text-amber-200'
                          : isFinisher
                          ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                          : 'bg-neutral-900/60 border-neutral-800 text-neutral-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-6 h-6 rounded-md flex items-center justify-center font-mono font-bold text-[11px] ${
                          entry.rank === 1
                            ? 'bg-amber-500 text-black'
                            : entry.rank === 2
                            ? 'bg-slate-300 text-black'
                            : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-neutral-800 text-neutral-400'
                        }`}>
                          #{entry.rank || idx + 1}
                        </span>
                        <div>
                          <span className="font-semibold text-white block text-[11px]">
                            {entry.name} <span className="text-neutral-400 font-mono">#{String(entry.number).padStart(3, '0')}</span>
                          </span>
                          <span className="text-[10px] text-neutral-400 block font-mono">
                            {isFinisher
                              ? `Finished in ${entry.finish_time?.toFixed(1)}s`
                              : `${entry.distance_traveled?.toFixed(1) || '0.0'}m • ${entry.elimination_reason || 'Eliminated'}`}
                          </span>
                        </div>
                      </div>

                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                        isFinisher ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                      }`}>
                        {isFinisher ? 'SURVIVED' : 'ELIMINATED'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* 7. Pause Menu Overlay */}
      {screen === 'paused' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-700 rounded-2xl p-5 sm:p-6 text-neutral-100 shadow-2xl text-center max-h-[90dvh] overflow-y-auto">
            <span className="text-xs font-mono text-red-500 uppercase tracking-widest font-bold">MATCH PAUSED</span>
            <h3 className="text-2xl font-black uppercase text-white mt-1 mb-5">Game Options</h3>

            <div className="space-y-2.5">
              <button
                onClick={() => setScreen('playing')}
                className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Resume Game</span>
              </button>

              {gameMode === 'singleplayer' && (
                <button
                  onClick={handleRestart}
                  className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Restart Trial</span>
                </button>
              )}

              <button
                onClick={() => setActiveModal('settings')}
                className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                <span>Settings</span>
              </button>

              <button
                onClick={() => setActiveModal('howToPlay')}
                className="w-full py-2.5 rounded-xl font-semibold text-sm uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Controls Guide</span>
              </button>

              <div className="pt-2">
                <button
                  onClick={handleExitToMenu}
                  className="w-full py-2.5 rounded-xl font-semibold text-xs uppercase tracking-wider bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 text-red-300 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Exit to Main Menu</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ghost Mode Activation Notification Toast */}
      {ghostNotification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-3 bg-neutral-950/95 border-2 border-sky-400 px-5 sm:px-6 py-2.5 sm:py-3 rounded-2xl shadow-[0_0_35px_rgba(56,189,248,0.6)] animate-in fade-in zoom-in-95 duration-300">
          <span className="text-2xl">👻</span>
          <div className="flex flex-col">
            <span className="text-xs sm:text-sm font-black font-mono tracking-wider text-sky-300 uppercase">
              {ghostNotification}
            </span>
            <span className="text-[9px] sm:text-[10px] font-mono text-neutral-400">
              Spectator flight active. Fly freely anywhere in the arena to watch the match.
            </span>
          </div>
          <button
            onClick={() => setGhostNotification(null)}
            className="ml-2 text-neutral-400 hover:text-white text-[10px] font-mono px-2 py-1 bg-neutral-800 hover:bg-neutral-700 rounded transition-colors"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Ghost Spectator Flight Controls Hint Pill */}
      {isGhost && gamePhase !== 'MATCH_OVER' && gamePhase !== 'TIME_UP' && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-2 sm:gap-3 bg-neutral-950/90 border border-sky-500/60 backdrop-blur-md px-4 py-2 rounded-2xl shadow-xl text-[10px] sm:text-xs font-mono text-neutral-300">
          <span className="text-sky-400 font-bold flex items-center gap-1">
            <span>👻</span> GHOST FLIGHT:
          </span>
          <span><strong className="text-white">WASD</strong> Fly</span>
          <span className="text-neutral-600">•</span>
          <span><strong className="text-white">Space</strong> Ascend</span>
          <span className="text-neutral-600">•</span>
          <span><strong className="text-white">Ctrl / C</strong> Descend</span>
          <span className="text-neutral-600">•</span>
          <span><strong className="text-white">Shift</strong> Boost</span>
          <span className="text-neutral-600">•</span>
          <span><strong className="text-white">Mouse</strong> Look</span>
        </div>
      )}

      {/* Pointer Lock Notification Hint */}
      {!isPointerLocked && !settings.touchControls && screen === 'playing' && activeModal === 'none' && gamePhase !== 'MATCH_OVER' && gamePhase !== 'TIME_UP' && !isGhost && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-2 bg-neutral-950/85 border border-neutral-700/70 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg text-[11px] font-mono text-neutral-300 animate-pulse">
          <MousePointer className="w-3.5 h-3.5 text-emerald-400" />
          <span>Click anywhere to lock mouse &bull; Press <kbd className="px-1 py-0.5 rounded bg-neutral-800 text-neutral-200 border border-neutral-700 text-[10px]">ESC</kbd> to unlock</span>
        </div>
      )}
    </>
  );
};
