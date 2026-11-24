import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { gameEngine } from '../../game-logic/gameEngine';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import { DollFaceCCTV } from './DollFaceCCTV';
import {
  Menu,
  RotateCcw,
  LogOut,
  Zap,
  Smartphone,
  CheckCircle2,
  Skull,
  Timer,
  Users,
  Eye,
  Ghost,
  ChevronLeft,
  ChevronRight,
  Trophy,
  Snowflake,
  Play,
  Settings as SettingsIcon,
  HelpCircle,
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
  const remoteAlive = useGameStore((state) => state.remoteAliveCount);
  const remoteElim = useGameStore((state) => state.remoteElimCount);
  const aliveContestants = useGameStore((state) => state.aliveSpectateTargets);
  const isSpectating = useGameStore((state) => state.isSpectating);
  const isGhost = useGameStore((state) => state.isGhost);
  const spectateTargetId = useGameStore((state) => state.spectateTargetId);
  const setSpectateTargetId = useGameStore((state) => state.setSpectateTargetId);
  const isHost = useGameStore((state) => state.isHost);
  const multiplayerResults = useGameStore((state) => state.multiplayerResults);
  const isFrozen = useGameStore((state) => state.isFrozen);
  const freezeCooldownUntil = useGameStore((state) => state.freezeCooldownUntil);
  const canFreezeTarget = useGameStore((state) => state.canFreezeTarget);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const toggleCameraMode = useGameStore((state) => state.toggleCameraMode);

  // FPS Counter
  const [fps, setFps] = useState(60);
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(false);
  const [isMobileView, setIsMobileView] = useState(false);
  const [showEliminationModal, setShowEliminationModal] = useState(false);
  const [phaseBanner, setPhaseBanner] = useState<'RED' | 'GREEN' | null>(null);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState(false);

  // Keyboard Escape navigation during active match
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showLeaveConfirmModal) {
          setShowLeaveConfirmModal(false);
        } else if (screen === 'paused') {
          setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLeaveConfirmModal, screen, setScreen]);

  // Elimination modal delay for singleplayer so player witnesses sniper shot, sparks, and collapse
  useEffect(() => {
    let timer: number | null = null;
    if (gameMode === 'singleplayer' && (gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'TIME_UP')) {
      if (gamePhase === 'PLAYER_ELIMINATED') {
        timer = window.setTimeout(() => setShowEliminationModal(true), 1250);
      } else {
        setShowEliminationModal(true);
      }
    } else {
      setShowEliminationModal(false);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [gameMode, gamePhase]);

  // Dynamic state shockwave & banner on Red Light / Green Light transitions
  useEffect(() => {
    let bannerTimer: number | null = null;
    if (gamePhase === 'RED_LIGHT') {
      setPhaseBanner('RED');
      bannerTimer = window.setTimeout(() => setPhaseBanner(null), 1400);
    } else if (gamePhase === 'GREEN_LIGHT') {
      setPhaseBanner('GREEN');
      bannerTimer = window.setTimeout(() => setPhaseBanner(null), 1200);
    } else {
      setPhaseBanner(null);
    }
    return () => {
      if (bannerTimer) window.clearTimeout(bannerTimer);
    };
  }, [gamePhase]);

  useEffect(() => {
    const updateViewport = () => {
      if (typeof window === 'undefined') return;
      const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints > 0);
      const isSmall = window.innerWidth < 1024;
      setIsMobileView(isSmall || (isTouch && window.innerWidth < 1200));
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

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

  // User-facing clean, thematic elimination reason (replaces raw internal debug strings)
  const formatDisplayEliminationReason = (reason: string | null, phase: string): string => {
    if (phase === 'TIME_UP') {
      return 'Trial time expired before reaching the finish line.';
    }
    if (!reason) {
      return 'Movement was detected while the doll was watching.';
    }

    const lower = reason.toLowerCase();
    if (lower.includes('jump')) {
      return 'Jumping while the doll is watching is strictly prohibited.';
    }
    if (lower.includes('shadow')) {
      return 'Your movement was detected by the doll’s surveillance scanner.';
    }
    if (lower.includes('time') || lower.includes('expired')) {
      return 'Trial time expired before reaching the finish line.';
    }
    if (
      lower.includes('movement') ||
      lower.includes('velocity') ||
      lower.includes('displacement') ||
      lower.includes('surveillance') ||
      lower.includes('limit')
    ) {
      return 'Movement was detected while the doll was watching.';
    }
    return reason;
  };

  const handleRestart = () => {
    soundManager.unlockAudio();
    const store = useGameStore.getState();
    store.setIsGhost(false);
    store.setIsSpectating(false);
    store.setGhostNotification(null);
    if (gameMode === 'multiplayer') {
      multiplayerService.requestRematch();
    } else {
      gameEngine.startNewMatch();
      setScreen('playing');
    }
  };

  const handleReturnToLobby = () => {
    soundManager.unlockAudio();
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    const store = useGameStore.getState();
    store.setIsGhost(false);
    store.setIsSpectating(false);
    store.setGhostNotification(null);
    if (gameMode === 'multiplayer') {
      multiplayerService.returnToLobby();
    } else {
      gameEngine.cleanup();
      store.resetMultiplayerState();
      setScreen('landing');
    }
  };

  const handleGhostLeaveGame = () => {
    soundManager.unlockAudio();
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    const store = useGameStore.getState();
    store.setIsGhost(false);
    store.setIsSpectating(false);
    store.setGhostNotification(null);
    if (gameMode === 'multiplayer') {
      multiplayerService.returnToLobby();
    } else {
      gameEngine.cleanup();
      store.resetMultiplayerState();
      setScreen('landing');
    }
  };

  const handleExitToMenu = (skipConfirm: boolean | React.MouseEvent = false) => {
    // If player is dead or in ghost/spectator mode in multiplayer, return them directly to the lobby without forfeit modal
    if (gameMode === 'multiplayer' && (isGhost || isSpectating || gamePhase === 'PLAYER_ELIMINATED')) {
      handleGhostLeaveGame();
      return;
    }

    // If mid-match and not yet finished or time up, request confirmation to prevent accidental forfeits
    const isMidMatch =
      gamePhase !== 'MATCH_OVER' &&
      gamePhase !== 'TIME_UP' &&
      gamePhase !== 'PLAYER_WON';

    if (isMidMatch && skipConfirm !== true) {
      setShowLeaveConfirmModal(true);
      return;
    }

    performExitToMenu();
  };

  const performExitToMenu = () => {
    setShowLeaveConfirmModal(false);
    const store = useGameStore.getState();
    store.setIsGhost(false);
    store.setIsSpectating(false);
    store.setGhostNotification(null);
    if (gameMode === 'multiplayer') {
      store.setLandingNavStep('multiplayer_options');
      multiplayerService.leaveRoom();
    } else {
      store.setLandingNavStep('choose_mode');
      gameEngine.cleanup();
    }
    store.resetMultiplayerState();
    setScreen('landing');
  };

  // Spectator alive targets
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
  const totalAlive = (isMeAlive ? 1 : 0) + remoteAlive;
  const totalElim = (isMeAlive ? 0 : 1) + remoteElim;

  if (screen === 'landing' || screen === 'lobby') return null;

  return (
    <>
      {/* Dynamic Transition Shockwave & Thematic Banners */}
      {phaseBanner === 'RED' && (
        <>
          <div className="fixed inset-0 pointer-events-none z-30 shadow-[inset_0_0_120px_rgba(239,68,68,0.70)] animate-pulse" />
          <div className="fixed top-20 left-1/2 -translate-x-1/2 pointer-events-none z-40 px-6 py-2 bg-red-600/90 backdrop-blur-md rounded-full border-2 border-red-400 text-white font-black tracking-widest text-xs sm:text-sm uppercase shadow-[0_0_35px_rgba(239,68,68,0.85)] animate-in fade-in zoom-in-90 duration-150">
            RED LIGHT • FREEZE!
          </div>
        </>
      )}
      {phaseBanner === 'GREEN' && (
        <>
          <div className="fixed inset-0 pointer-events-none z-30 shadow-[inset_0_0_80px_rgba(16,185,129,0.45)]" />
          <div className="fixed top-20 left-1/2 -translate-x-1/2 pointer-events-none z-40 px-6 py-2 bg-emerald-600/90 backdrop-blur-md rounded-full border-2 border-emerald-400 text-white font-black tracking-widest text-xs sm:text-sm uppercase shadow-[0_0_35px_rgba(16,185,129,0.8)] animate-in fade-in zoom-in-90 duration-150">
            GREEN LIGHT • ADVANCE!
          </div>
        </>
      )}

      {/* 0. Red Light Active Surveillance Border Pulse */}
      {gamePhase === 'RED_LIGHT' && (
        <div className="fixed inset-0 pointer-events-none z-20 shadow-[inset_0_0_80px_rgba(239,68,68,0.35)] border-2 border-red-500/25 transition-all duration-300 animate-pulse" />
      )}

      {/* 1. Pre-Game 3, 2, 1 Countdown Big Overlay */}
      {gamePhase === 'COUNTDOWN' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center pointer-events-none select-none bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <span className="text-xs sm:text-sm font-mono tracking-widest text-amber-400 uppercase font-black mb-2 animate-pulse">
            GET READY TO ADVANCE
          </span>
          <div className="text-7xl sm:text-9xl font-black font-mono tracking-tighter text-white drop-shadow-[0_0_40px_rgba(251,191,36,0.6)] animate-in zoom-in-50 duration-300">
            {countdownSeconds > 0 ? countdownSeconds : 'SURVIVE!'}
          </div>
          <p className="text-[10px] sm:text-xs font-mono text-neutral-300 mt-3 sm:mt-4 tracking-wider uppercase text-center px-4">
            Move only when the doll turns away. Cross the line alive.
          </p>
        </div>
      )}

      {/* 2. Top HUD Bar (Hidden during Cinematic Podium Presentation) */}
      {gamePhase !== 'MATCH_OVER' && gamePhase !== 'TIME_UP' && (
        <>
          {/* MOBILE STREAMLINED TOP BAR (Ultra-Compact Single Row, 100% Unobstructed Arena View) */}
          {isMobileView ? (
            <div className="absolute top-0 left-0 right-0 pt-[max(0.35rem,env(safe-area-inset-top))] px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pointer-events-none select-none z-30 flex items-center justify-between gap-1.5">
              {/* Left Group: Contestant #, Camera Toggle, Alive Counter */}
              <div className="flex items-center gap-1.5 pointer-events-auto">
                <div className={`px-2 py-0.5 rounded-lg font-mono font-black text-xs flex items-center gap-1 border shadow-sm ${
                  isGhost
                    ? 'bg-sky-950/80 border-sky-500/60 text-sky-300'
                    : 'bg-neutral-950/85 border-neutral-700/80 text-amber-400'
                }`}>
                  <span>{isGhost ? '👻' : `#${String(playerNumber).padStart(3, '0')}`}</span>
                </div>

                <button
                  onClick={toggleCameraMode}
                  className={`px-2 py-0.5 rounded-lg font-mono font-bold text-xs border backdrop-blur-md active:scale-95 transition-all shadow-sm ${
                    cameraMode === 'first-person'
                      ? 'border-cyan-500/80 bg-cyan-950/70 text-cyan-300 shadow-[0_0_8px_rgba(6,182,212,0.4)]'
                      : 'border-neutral-800 bg-neutral-950/80 text-neutral-300 hover:text-white'
                  }`}
                  title="Toggle Camera Perspective (1P / 3P)"
                >
                  {cameraMode === 'first-person' ? '1P' : '3P'}
                </button>

                {gameMode === 'multiplayer' && (
                  <div className="px-2 py-0.5 rounded-lg font-mono text-[10px] bg-neutral-950/85 border border-neutral-800 text-emerald-400 flex items-center gap-1 shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="font-bold">{totalAlive} ALIVE</span>
                  </div>
                )}
              </div>

              {/* Center Unified Capsule: Match Timer | Phase Indicator | Distance */}
              <div className="flex flex-col items-center pointer-events-auto">
                <div className={`px-3 py-1 rounded-xl border backdrop-blur-md flex items-center gap-2 shadow-lg transition-all ${
                  gamePhase === 'RED_LIGHT'
                    ? 'border-red-500/80 bg-red-950/85 text-red-200 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
                    : gamePhase === 'GREEN_LIGHT'
                    ? 'border-emerald-500/60 bg-neutral-950/85 text-emerald-300'
                    : 'border-amber-500/60 bg-neutral-950/85 text-amber-300'
                }`}>
                  {/* Timer */}
                  <span className={`font-mono font-black text-xs tracking-wider ${
                    matchTimeRemaining <= 60 ? 'text-red-400 animate-pulse' : 'text-white'
                  }`}>
                    {formatTime(matchTimeRemaining)}
                  </span>

                  <span className="text-neutral-600 text-xs font-light">|</span>

                  {/* Phase Status */}
                  <div className="flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${
                      gamePhase === 'RED_LIGHT'
                        ? 'bg-red-500 animate-ping'
                        : gamePhase === 'GREEN_LIGHT'
                        ? 'bg-emerald-400'
                        : 'bg-amber-400 animate-pulse'
                    }`} />
                    <span className="font-mono font-black text-[10px] tracking-wide uppercase">
                      {gamePhase === 'RED_LIGHT'
                        ? 'RED LIGHT'
                        : gamePhase === 'GREEN_LIGHT'
                        ? 'GREEN LIGHT'
                        : 'WAITING'}
                    </span>
                  </div>

                  <span className="text-neutral-600 text-xs font-light">|</span>

                  {/* Distance to Finish Line */}
                  <div className="flex items-baseline gap-0.5 font-mono">
                    <span className={`font-black text-xs ${
                      distanceToFinish <= 15 ? 'text-emerald-400 animate-pulse' : 'text-white'
                    }`}>
                      {Math.max(0, distanceToFinish).toFixed(1)}
                    </span>
                    <span className="text-[9px] text-neutral-400">m</span>
                  </div>
                </div>

                {/* Sleek 2px micro-stamina progress line directly under capsule when depleted */}
                {!isGhost && stamina < 99 && (
                  <div className="w-32 h-1 bg-neutral-900/80 rounded-full mt-0.5 overflow-hidden border border-neutral-800 shadow-sm">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${
                        stamina > 25 ? 'bg-amber-400' : 'bg-red-500 animate-pulse'
                      }`}
                      style={{ width: `${stamina}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Right Group: Collapsible Doll Cam, Connection Ping, Menu Button */}
              <div className="flex items-center gap-1.5 pointer-events-auto">
                {/* Collapsible Mini-PIP Doll CCTV Monitor */}
                <DollFaceCCTV compact={true} />

                {/* Compact Ping Indicator */}
                <div className="px-2 py-0.5 rounded-lg border border-neutral-800 bg-neutral-950/85 font-mono text-[10px] text-neutral-400 flex items-center gap-1 shadow-sm">
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    connectionStatus === 'connected' ? 'bg-emerald-400' : 'bg-red-500'
                  }`} />
                  <span>{serverStatus.pingMs}ms</span>
                </div>

                {/* Accessible Leave Game button for Ghost / Spectator on mobile */}
                {(isGhost || isSpectating) && (
                  <button
                    onClick={handleGhostLeaveGame}
                    className="px-2 py-1 rounded-lg border border-red-700/80 bg-red-950/90 text-red-300 font-mono text-[10px] font-bold flex items-center gap-1 active:scale-95 transition-all shadow-sm cursor-pointer"
                    title="Leave Game and Return to Lobby"
                  >
                    <LogOut className="w-3 h-3 text-red-400" />
                    <span>Return to Lobby</span>
                  </button>
                )}

                {/* Pause / Menu Button */}
                <button
                  onClick={() => setScreen('paused')}
                  className="p-1.5 rounded-lg border border-neutral-800 bg-neutral-950/85 hover:bg-neutral-800 text-neutral-300 hover:text-white active:scale-95 transition-all shadow-sm"
                  title="Pause Menu"
                >
                  <Menu className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            /* DESKTOP FULL HUD BAR */
            <div className="absolute top-0 left-0 right-0 p-4 pt-[max(0.5rem,env(safe-area-inset-top))] px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pointer-events-none select-none z-30 flex items-start justify-between gap-2">
              {/* Left: Player Profile, Stamina Bar, and Multiplayer Roster */}
              <div className="flex flex-col gap-2 pointer-events-auto">
                <div className="flex items-center gap-2.5 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-3.5 py-1.5 rounded-xl shadow-lg">
                  <div className={`w-7 h-7 rounded-lg font-mono font-black text-xs flex items-center justify-center ${
                    isGhost ? 'bg-sky-500 text-black' : 'bg-red-600 text-black'
                  }`}>
                    {isGhost ? '👻' : `#${String(playerNumber).padStart(3, '0')}`}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-white leading-tight font-mono">
                      {playerName} {isGhost && <span className="text-sky-400 text-[10px]">[GHOST]</span>}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      {gameMode === 'multiplayer' ? `MATCH • ROOM #${multiplayerRoom?.room_code || ''}` : 'SINGLE PLAYER TRIAL'}
                    </span>
                  </div>
                </div>

                {/* Multiplayer Alive / Eliminated Counter Badge */}
                {gameMode === 'multiplayer' && (
                  <div className="flex items-center gap-2 bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-3 py-1.5 rounded-xl shadow-lg w-max text-xs font-mono">
                    <Users className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="text-emerald-400 font-bold">{totalAlive} ALIVE</span>
                    <span className="text-neutral-600">•</span>
                    <span className="text-red-400 font-bold">{totalElim} ELIMINATED</span>
                  </div>
                )}

                {/* Contextual Stamina Bar: fades in when depleted, hides cleanly at 100% */}
                {!isGhost && stamina < 99 && (
                  <div className={`w-48 bg-neutral-950/85 border backdrop-blur-md p-2 rounded-xl shadow-lg transition-all duration-300 animate-in fade-in ${
                    stamina < 25
                      ? 'border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.7)] animate-pulse'
                      : 'border-neutral-800'
                  }`}>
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
                )}

                {/* Ghost Flight Status */}
                {isGhost && (
                  <div className="flex items-center gap-2 bg-sky-950/85 border border-sky-700 backdrop-blur-md px-3 py-1 rounded-lg w-max shadow-md">
                    <Eye className="w-3 h-3 text-sky-400 animate-pulse" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-300">
                      Status: <span className="font-bold text-sky-400">GHOST SPECTATOR</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Center: Match Timer & Distance to Goal */}
              <div className="flex flex-col items-center pointer-events-auto">
                <div className="bg-neutral-950/85 border border-neutral-800 backdrop-blur-md px-6 py-2 rounded-xl shadow-xl flex items-center gap-6">
                  {/* Match Countdown Timer */}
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
                          distanceToFinish <= 15 ? 'text-emerald-400 animate-pulse' : 'text-white'
                        }`}
                      >
                        {Math.max(0, distanceToFinish).toFixed(1)}
                      </span>
                      <span className="text-[10px] font-mono text-neutral-400">m</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Corner: Controls & Corner Doll Surveillance Camera Feed */}
              <div className="flex flex-col items-end gap-2 pointer-events-auto">
                <div className="flex items-center gap-2">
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
                    onClick={toggleCameraMode}
                    className={`min-w-[40px] min-h-[40px] px-2 rounded-xl border transition-all active:scale-95 flex items-center justify-center font-mono font-bold text-xs cursor-pointer ${
                      cameraMode === 'first-person'
                        ? 'border-cyan-500/80 bg-cyan-950/60 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.4)]'
                        : 'border-neutral-800 bg-neutral-950/80 text-neutral-300 hover:text-white'
                    }`}
                    title="Toggle Perspective: 1st Person / 3rd Person [Key V / C]"
                  >
                    {cameraMode === 'first-person' ? '1P' : '3P'}
                  </button>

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

                  {/* Accessible Leave Game button for Ghost / Spectator on desktop */}
                  {(isGhost || isSpectating) && (
                    <button
                      onClick={handleGhostLeaveGame}
                      className="min-h-[40px] px-3 rounded-xl border border-red-700/80 bg-red-950/85 hover:bg-red-900 active:scale-95 text-red-300 hover:text-white transition-all backdrop-blur-md flex items-center gap-1.5 font-mono text-xs font-bold cursor-pointer shadow-md"
                      title="Leave Game and Return to Lobby"
                    >
                      <LogOut className="w-4 h-4 text-red-400" />
                      <span>Leave Game</span>
                    </button>
                  )}

                  <button
                    onClick={() => setScreen('paused')}
                    className="min-w-[40px] min-h-[40px] p-2 rounded-xl border border-neutral-800 bg-neutral-950/80 hover:bg-neutral-800 text-neutral-200 hover:text-white transition-all backdrop-blur-md active:scale-95 flex items-center justify-center cursor-pointer"
                    title="Pause Menu"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                </div>

                {/* Desktop CCTV Feed */}
                <DollFaceCCTV compact={false} />
              </div>
            </div>
          )}
        </>
      )}

      {/* 2.5 DESKTOP PROXIMITY FREEZE ACTION BUTTON (Mobile renders it inside MobileControls thumb cluster) */}
      {!isMobileView && gameMode === 'multiplayer' && canFreezeTarget && !isGhost && !isFrozen && (() => {
        const isFreezeOnCooldown = performance.now() < freezeCooldownUntil;
        return (
          <div className="fixed bottom-24 sm:bottom-28 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
            <button
              onClick={() => {
                if (!isFreezeOnCooldown) {
                  multiplayerService.sendFreezeRequest(canFreezeTarget.targetId);
                }
              }}
              disabled={isFreezeOnCooldown}
              className={`px-5 py-3 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center gap-2 shadow-2xl backdrop-blur-md border transition-all active:scale-95 ${
                !isFreezeOnCooldown
                  ? 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white border-cyan-400 shadow-[0_0_25px_rgba(6,182,212,0.6)] cursor-pointer'
                  : 'bg-neutral-800 text-neutral-400 border-neutral-700 cursor-not-allowed'
              }`}
            >
              <span className="bg-black/40 px-2 py-0.5 rounded text-cyan-200 font-mono text-xs">[E]</span>
              <Snowflake className="w-4 h-4 text-cyan-300" />
              <span>FREEZE {canFreezeTarget.targetName}!</span>
            </button>
          </div>
        );
      })()}

      {/* 2.6 FROZEN SCREEN VIGNETTE & IMMOBILIZATION NOTICE */}
      {isFrozen && (
        <div className="fixed inset-0 pointer-events-none z-30 flex flex-col items-center justify-center">
          <div className="absolute inset-0 border-8 sm:border-[16px] border-cyan-400/80 shadow-[inset_0_0_80px_rgba(6,182,212,0.6)] animate-pulse" />
          <div className="relative bg-neutral-950/90 border-2 border-cyan-400 rounded-2xl px-5 py-3.5 sm:px-6 sm:py-4 text-center shadow-2xl backdrop-blur-md max-w-xs sm:max-w-sm">
            <div className="text-cyan-400 font-mono font-black text-base sm:text-lg tracking-widest uppercase flex items-center justify-center gap-2 mb-1">
              <Snowflake className="w-5 h-5 text-cyan-400 animate-spin" />
              <span>FROZEN!</span>
              <Snowflake className="w-5 h-5 text-cyan-400 animate-spin" />
            </div>
            <p className="text-neutral-200 text-xs font-semibold">You have been immobilized by an opponent!</p>
            <p className="text-cyan-300 font-mono text-xs mt-1 font-bold">Movement Locked</p>
          </div>
        </div>
      )}

      {/* 3. MULTIPLAYER SPECTATOR & GHOST MODE BAR OVERLAY (Non-blocking) */}
      {gameMode === 'multiplayer' && (isSpectating || isGhost) && (
        <div className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-neutral-950/90 border border-neutral-700/80 rounded-2xl p-3 sm:p-4 shadow-2xl backdrop-blur-md flex flex-wrap items-center justify-between gap-3 max-w-lg w-[92%] sm:w-[90%] text-neutral-100 pointer-events-auto">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center ${
              isGhost ? 'bg-sky-600/20 border-sky-500/50 text-sky-400' : 'bg-red-600/20 border-red-500/50 text-red-400'
            }`}>
              {isGhost ? <Ghost className="w-4 h-4 sm:w-5 sm:h-5" /> : <Eye className="w-4 h-4 sm:w-5 sm:h-5" />}
            </div>
            <div>
              <span className={`text-[9px] sm:text-[10px] font-mono uppercase tracking-widest font-bold block ${
                isGhost ? 'text-sky-400' : 'text-red-400'
              }`}>
                {isGhost ? '👻 GHOST FLIGHT MODE • SPECTATING' : 'YOU WERE ELIMINATED • SPECTATING'}
              </span>
              <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                {isSpectating
                  ? (currentSpectateTarget ? `${currentSpectateTarget.name} (#${currentSpectateTarget.number})` : 'All Survivors Finished')
                  : 'Free Flight (WASD + Space / Shift)'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isGhost && (
              <button
                onClick={() => {
                  useGameStore.getState().setIsSpectating(!isSpectating);
                }}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                  isSpectating
                    ? 'bg-sky-900/60 border-sky-500 text-sky-200'
                    : 'bg-neutral-800 hover:bg-neutral-700 border-neutral-700 text-neutral-300'
                }`}
                title={isSpectating ? 'Switch to Free Ghost Flight' : 'Follow Living Survivor Camera'}
              >
                {isSpectating ? 'Free Flight' : 'Follow Player'}
              </button>
            )}

            {isSpectating && aliveContestants.length > 1 && (
              <>
                <button
                  onClick={() => handleCycleSpectate('prev')}
                  className="p-1.5 sm:p-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300 cursor-pointer"
                  title="Previous Survivor"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleCycleSpectate('next')}
                  className="p-1.5 sm:p-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300 cursor-pointer"
                  title="Next Survivor"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={handleGhostLeaveGame}
              className="px-3 sm:px-3.5 py-1 sm:py-1.5 bg-red-950/80 hover:bg-red-900 active:scale-95 border border-red-700/70 text-xs font-bold rounded-lg text-red-200 hover:text-white flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="Leave Game and Return to Lobby"
            >
              <LogOut className="w-3.5 h-3.5 text-red-400" />
              <span>Leave Game</span>
            </button>
          </div>
        </div>
      )}

      {/* 3.5 IN-GAME PAUSE MENU MODAL */}
      {screen === 'paused' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in zoom-in-95 duration-200">
          <div className="relative w-full max-w-xs sm:max-w-sm bg-neutral-900 border-2 border-neutral-700 rounded-3xl p-5 sm:p-6 text-center shadow-2xl">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold block mb-1">
              SURVIVAL ARENA
            </span>
            <h2 className="text-xl sm:text-2xl font-black uppercase text-white tracking-tight mb-4">
              TRIAL PAUSED
            </h2>

            <div className="flex flex-col gap-2.5 font-mono text-xs">
              <button
                onClick={() => setScreen('playing')}
                className="w-full py-2.5 rounded-xl font-bold uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Resume Trial</span>
              </button>

              <button
                onClick={handleRestart}
                className="w-full py-2.5 rounded-xl font-semibold uppercase tracking-wider text-neutral-200 bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all flex items-center justify-center gap-2 border border-neutral-700 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-amber-400" />
                <span>Restart Trial</span>
              </button>

              <button
                onClick={() => setActiveModal('settings')}
                className="w-full py-2.5 rounded-xl font-semibold uppercase tracking-wider text-neutral-300 bg-neutral-800/80 hover:bg-neutral-700 active:scale-98 transition-all flex items-center justify-center gap-2 border border-neutral-800 cursor-pointer"
              >
                <SettingsIcon className="w-4 h-4 text-neutral-400" />
                <span>Settings</span>
              </button>

              <button
                onClick={() => setActiveModal('howToPlay')}
                className="w-full py-2.5 rounded-xl font-semibold uppercase tracking-wider text-neutral-300 bg-neutral-800/80 hover:bg-neutral-700 active:scale-98 transition-all flex items-center justify-center gap-2 border border-neutral-800 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-neutral-400" />
                <span>How to Play</span>
              </button>

              <button
                onClick={handleExitToMenu}
                className="w-full py-2.5 rounded-xl font-bold uppercase tracking-wider text-red-400 bg-red-950/30 hover:bg-red-900/40 active:scale-98 transition-all flex items-center justify-center gap-2 border border-red-800/50 mt-1 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-red-400" />
                <span>Return to Lobby</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. SINGLEPLAYER PLAYER ELIMINATED / TIME UP MODAL */}
      {gameMode === 'singleplayer' && showEliminationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 animate-in fade-in zoom-in-95 duration-200">
          <div className="relative w-full max-w-sm sm:max-w-md bg-neutral-900 border-2 border-red-600 rounded-3xl p-4 sm:p-6 text-center shadow-[0_0_70px_rgba(239,68,68,0.5)] max-h-[88dvh] overflow-y-auto">
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-500 flex items-center justify-center mx-auto mb-2 sm:mb-3 animate-pulse">
              <Skull className="w-7 h-7 sm:w-9 sm:h-9" />
            </div>

            <span className="text-[11px] sm:text-xs font-mono uppercase tracking-widest text-red-500 font-black">
              {gamePhase === 'TIME_UP' ? 'TIME EXPIRED' : 'SURVEILLANCE VIOLATION'}
            </span>
            <h2 className="text-xl sm:text-3xl font-black uppercase text-white mt-0.5 tracking-tight">ELIMINATED</h2>
            <p className="text-xs sm:text-sm text-red-200 mt-1.5 px-3 font-medium">
              {formatDisplayEliminationReason(eliminationReason, gamePhase)}
            </p>

            {matchStats && (
              <div className="mt-3 sm:mt-4 p-2.5 sm:p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl text-left grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-1.5 sm:p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[9px] sm:text-[10px] text-neutral-500 block uppercase">Time Survived</span>
                  <span className="font-bold text-white text-xs sm:text-sm">{formatTime(matchStats.elapsedSeconds)}</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[9px] sm:text-[10px] text-neutral-500 block uppercase">Distance Remaining</span>
                  <span className="font-bold text-amber-400 text-xs sm:text-sm">{matchStats.distanceRemaining.toFixed(1)}m</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[9px] sm:text-[10px] text-neutral-500 block uppercase">Peak Velocity</span>
                  <span className="font-bold text-blue-400 text-xs sm:text-sm">{matchStats.peakSpeed.toFixed(1)} m/s</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-neutral-900 rounded-lg">
                  <span className="text-[9px] sm:text-[10px] text-neutral-500 block uppercase">Rounds Survived</span>
                  <span className="font-bold text-emerald-400 text-xs sm:text-sm">{matchStats.greenPhasesSurvived}</span>
                </div>
              </div>
            )}

            <div className="mt-4 sm:mt-5 flex flex-col gap-2">
              <button
                onClick={handleRestart}
                className="w-full py-2.5 sm:py-3 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.4)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Trial</span>
              </button>

              <button
                onClick={() => handleExitToMenu(true)}
                className="w-full py-2 sm:py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all cursor-pointer font-mono"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. SINGLEPLAYER PLAYER WON MODAL */}
      {gameMode === 'singleplayer' && gamePhase === 'PLAYER_WON' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 animate-in fade-in zoom-in-95 duration-200">
          <div className="relative w-full max-w-sm sm:max-w-md bg-neutral-900 border-2 border-emerald-500 rounded-3xl p-4 sm:p-6 text-center shadow-[0_0_70px_rgba(16,185,129,0.5)] max-h-[88dvh] overflow-y-auto">
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 flex items-center justify-center mx-auto mb-2 sm:mb-3 animate-bounce">
              <CheckCircle2 className="w-7 h-7 sm:w-10 sm:h-10" />
            </div>

            <span className="text-[11px] sm:text-xs font-mono uppercase tracking-widest text-emerald-400 font-black">
              SAFE ZONE SECURED
            </span>
            <h2 className="text-xl sm:text-3xl font-black uppercase text-white mt-0.5 tracking-tight">TRIAL 1 SURVIVED!</h2>
            <p className="text-[11px] sm:text-xs text-neutral-300 mt-1 px-2 font-mono">
              Contestant #{String(playerNumber).padStart(3, '0')} crossed the finish line safely before time expired.
            </p>

            <div className="mt-4 sm:mt-5 flex flex-col gap-2">
              <button
                onClick={handleRestart}
                className="w-full py-2.5 sm:py-3 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.4)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>

              <button
                onClick={() => handleExitToMenu(true)}
                className="w-full py-2 sm:py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-neutral-400 hover:text-white bg-neutral-800 hover:bg-neutral-700 active:scale-98 transition-all cursor-pointer font-mono"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. CINEMATIC TOP 5 WINNERS PODIUM HUD & CONTROLS */}
      {(gamePhase === 'MATCH_OVER' || activeModal === 'multiplayerResults') && (
        <>
          {/* Top Floating Cinematic Presentation Header */}
          <div className="fixed top-3 sm:top-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none select-none flex flex-col items-center animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="flex items-center gap-2 sm:gap-2.5 px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-2xl bg-neutral-950/95 border-2 border-amber-500/60 shadow-[0_0_35px_rgba(245,158,11,0.35)] text-center">
              <span className="text-rose-500 font-bold text-xs sm:text-sm tracking-widest font-mono">○ △ □</span>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
              <div className="flex flex-col items-center">
                <span className="text-xs sm:text-base font-black font-mono tracking-wider text-amber-300 uppercase">
                  🏆 TOP 5 WINNERS PODIUM
                </span>
                <span className="text-[8px] sm:text-[10px] font-mono text-neutral-300">
                  {multiplayerResults
                    ? `${multiplayerResults.winners_count} Survivors • ${multiplayerResults.eliminated_count} Eliminated`
                    : 'Match Completed'}
                </span>
              </div>
              <span className="text-rose-500 font-bold text-xs sm:text-sm tracking-widest font-mono">○ △ □</span>
            </div>
          </div>

          {/* Bottom Floating Action Bar: Rematch / Return to Lobby & Leaderboard Toggle */}
          <div className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-2 sm:gap-3 bg-neutral-950/95 border border-neutral-700/80 px-3.5 sm:px-5 py-2 sm:py-3 rounded-2xl shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300">
            {gameMode === 'multiplayer' && (
              <button
                onClick={handleReturnToLobby}
                className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 sm:gap-2 cursor-pointer shadow-lg shadow-emerald-950/40"
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Return to Lobby</span>
              </button>
            )}

            {isHost && gameMode === 'multiplayer' && (
              <button
                onClick={handleRestart}
                className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider text-neutral-200 bg-neutral-800 hover:bg-neutral-700 active:scale-95 transition-all flex items-center gap-1.5 sm:gap-2 cursor-pointer border border-neutral-700"
                title="Reset room directly to lobby for rematch"
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Reset Room</span>
              </button>
            )}

            {gameMode === 'singleplayer' && (
              <button
                onClick={handleRestart}
                className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 sm:gap-2 cursor-pointer shadow-lg shadow-red-950/40"
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Play Again</span>
              </button>
            )}

            <button
              onClick={handleExitToMenu}
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider text-neutral-200 bg-neutral-800 hover:bg-neutral-700 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5 sm:gap-2"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-neutral-400" />
              <span>{gameMode === 'multiplayer' ? 'Leave Room' : 'Main Menu'}</span>
            </button>

            {multiplayerResults?.leaderboard && multiplayerResults.leaderboard.length > 0 && (
              <button
                onClick={() => setShowFullLeaderboard(!showFullLeaderboard)}
                className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border ${
                  showFullLeaderboard
                    ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">{showFullLeaderboard ? 'Hide Roster' : 'View Full Roster'}</span>
                <span className="sm:hidden">{showFullLeaderboard ? 'Hide' : 'Roster'}</span>
              </button>
            )}
          </div>

          {/* Optional Slide-Over Drawer for Full Roster */}
          {showFullLeaderboard && multiplayerResults?.leaderboard && (
            <div className="fixed top-16 sm:top-20 right-2 sm:right-4 bottom-20 sm:bottom-24 w-72 sm:w-96 z-40 bg-neutral-950/95 border border-neutral-800 rounded-3xl p-3 sm:p-4 shadow-2xl flex flex-col animate-in slide-in-from-right-4 duration-200 text-neutral-100">
              <div className="flex items-center justify-between pb-2 sm:pb-3 border-b border-neutral-800 mb-2">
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

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs font-mono">
                {multiplayerResults.leaderboard.map((entry, idx) => (
                  <div
                    key={entry.player_id}
                    className={`flex items-center justify-between p-2 rounded-xl border ${
                      entry.status === 'finished'
                        ? idx === 0
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                          : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                        : 'bg-neutral-900/60 border-neutral-800 text-neutral-400'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-center font-bold text-neutral-500">#{idx + 1}</span>
                      <span className="font-bold text-white">{entry.name}</span>
                      <span className="text-[10px] text-neutral-500">#{entry.number}</span>
                    </div>

                    <div className="flex items-center gap-2 text-right">
                      {entry.status === 'finished' ? (
                        <span className="text-[10px] font-bold text-emerald-400">
                          {entry.finish_time?.toFixed(2)}s
                        </span>
                      ) : (
                        <span className="text-[10px] text-red-400">
                          {entry.distance_traveled ? `${(190 - entry.distance_traveled).toFixed(1)}m` : 'Eliminated'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* 7. ACTIVE GAMEPLAY LEAVE CONFIRMATION MODAL */}
      {showLeaveConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in zoom-in-95 duration-200">
          <div className="relative w-full max-w-sm bg-neutral-900 border-2 border-red-600/70 rounded-3xl p-5 sm:p-6 text-center shadow-[0_0_50px_rgba(239,68,68,0.4)]">
            <div className="w-12 h-12 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-500 flex items-center justify-center mx-auto mb-3">
              <LogOut className="w-6 h-6" />
            </div>

            <span className="text-[10px] font-mono uppercase tracking-widest text-red-500 font-bold block mb-1">
              FORFEIT WARNING
            </span>
            <h3 className="text-xl font-black uppercase text-white tracking-tight mb-2">
              Leave Active Match?
            </h3>
            <p className="text-xs text-neutral-300 mb-5 font-mono leading-relaxed">
              Exiting now will forfeit your survival progress and instantly eliminate your contestant from this round.
            </p>

            <div className="flex gap-2.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => setShowLeaveConfirmModal(false)}
                className="flex-1 py-3 rounded-xl font-bold uppercase tracking-wider text-neutral-200 bg-neutral-800 hover:bg-neutral-700 active:scale-95 transition-all cursor-pointer border border-neutral-700"
              >
                Stay in Match
              </button>
              <button
                type="button"
                onClick={performExitToMenu}
                className="flex-1 py-3 rounded-xl font-bold uppercase tracking-wider text-white bg-red-600 hover:bg-red-500 active:scale-95 transition-all cursor-pointer shadow-lg shadow-red-950/50"
              >
                Confirm Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
