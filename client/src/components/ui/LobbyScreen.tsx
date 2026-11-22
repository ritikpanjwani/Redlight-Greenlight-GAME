import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import { validateGuestName } from '../../utils/nameValidator';
import {
  Users,
  Copy,
  Check,
  Shield,
  Play,
  LogOut,
  Sparkles,
  Clock,
  CircleCheck,
  CircleAlert,
  Loader2,
  Pencil,
  X as CloseIcon,
} from 'lucide-react';

export const LobbyScreen: React.FC = () => {
  const multiplayerRoom = useGameStore((state) => state.multiplayerRoom);
  const myPlayerId = useGameStore((state) => state.myPlayerId);
  const isHost = useGameStore((state) => state.isHost);
  const serverStatus = useGameStore((state) => state.serverStatus);
  const connectionStatus = useGameStore((state) => state.connectionStatus);

  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [nameEditError, setNameEditError] = useState<string | null>(null);

  // Automatically reset starting state whenever room returns to lobby (e.g. on rematch)
  useEffect(() => {
    if (multiplayerRoom?.status === 'lobby') {
      setStarting(false);
    }
  }, [multiplayerRoom?.status]);

  // Safeguard: immediately redirect to landing if multiplayerRoom becomes null (instant leave)
  useEffect(() => {
    if (!multiplayerRoom) {
      useGameStore.getState().setScreen('landing');
    }
  }, [multiplayerRoom]);

  if (!multiplayerRoom) {
    return null;
  }

  const roomCode = multiplayerRoom.room_code;
  const players = multiplayerRoom.players || [];
  const myPlayer = players.find((p) => p.id === myPlayerId);
  const isReady = myPlayer?.is_ready || false;
  const isPublic = multiplayerRoom.is_public ?? false;

  // Host never needs to mark themselves ready.
  // All non-host participants must be Ready. Minimum 2 total players required.
  // All remaining participants must be back in the lobby before starting the next match.
  const nonHostPlayers = players.filter((p) => p.id !== multiplayerRoom.host_id);
  const notReadyNonHosts = nonHostPlayers.filter((p) => !p.is_ready);
  const notInLobbyPlayers = players.filter((p) => p.status && p.status !== 'waiting');
  const allBackInLobby = notInLobbyPlayers.length === 0;
  const allReady = players.length >= 2 && notReadyNonHosts.length === 0 && allBackInLobby;
  const canStart = isHost && allReady;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleReady = () => {
    soundManager.unlockAudio();
    multiplayerService.setReady(!isReady);
  };

  const handleStartMatch = () => {
    soundManager.unlockAudio();
    if (!canStart) return;
    setStarting(true);
    multiplayerService.startMatch();
  };

  const handleLeaveRoom = () => {
    soundManager.stopAll();
    useGameStore.getState().setScreen('landing');
    multiplayerService.leaveRoom();
  };

  return (
    <div className="relative flex flex-col items-center justify-between min-h-screen min-h-[100dvh] w-full bg-gradient-to-b from-neutral-950 via-neutral-900 to-black text-neutral-100 p-3 sm:p-4 md:p-8 select-none overflow-y-auto">
      {/* Background Ambience */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-red-950/20 via-transparent to-black pointer-events-none" />

      {/* Top Bar: Room Code & Server Connection Status */}
      <header className="relative z-10 w-full max-w-5xl flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-rose-500/20 to-emerald-500/20 border border-rose-500/30 flex items-center justify-center font-black text-xs text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.3)]">
            <span className="text-sm font-black tracking-tighter">○△□</span>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-wider text-neutral-100 flex items-center gap-2">
              GREEN LIGHT AND RED LIGHT
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-950/60 border border-rose-600/40 text-rose-300 font-mono font-bold">
                ROOM #{roomCode}
              </span>
            </h1>
            <p className="text-xs text-neutral-400">Contestant Assembly • Synchronize before trial starts</p>
          </div>
        </div>

        {/* Room Code Card with Copy & Visibility Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-2 gap-3 shadow-inner">
            <span className="text-xs uppercase tracking-widest text-neutral-400 font-mono">Room Code:</span>
            <span className="text-lg font-black tracking-widest font-mono text-emerald-400">{roomCode}</span>
            <button
              onClick={handleCopyCode}
              title="Copy Room Code"
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors flex items-center gap-1 text-xs cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>

          {/* Visibility Badge & Host Toggle */}
          <div className="flex items-center gap-2 bg-neutral-900/90 border border-neutral-800 px-3 py-1.5 rounded-xl">
            <span
              className={`text-xs px-2 py-0.5 rounded font-mono font-bold border ${
                isPublic
                  ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-400'
              }`}
            >
              {isPublic ? '🌐 PUBLIC' : '🔒 PRIVATE'}
            </span>
            {isHost && (
              <button
                type="button"
                onClick={() => multiplayerService.setRoomVisibility(!isPublic)}
                className="text-[11px] font-mono px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 transition-colors cursor-pointer"
                title="Toggle Public / Private visibility"
              >
                {isPublic ? 'Make Private' : 'Make Public'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs font-mono bg-neutral-900/80 border border-neutral-800 px-3 py-2 rounded-xl">
            {connectionStatus === 'connected' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                <span className="text-emerald-400 font-bold hidden sm:inline">CONNECTED</span>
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
                <span className="text-red-400 font-bold">DISCONNECTED</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area: Roster & Room Information */}
      <main className="relative z-10 w-full max-w-5xl flex-1 flex flex-col md:flex-row gap-4 sm:gap-6 my-3 sm:my-6 items-stretch">
        {/* Contestants Grid */}
        <div className="flex-1 bg-neutral-900/70 border border-neutral-800 rounded-2xl p-3.5 sm:p-6 backdrop-blur-md flex flex-col shadow-xl">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3 mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-red-500" />
              <h2 className="text-base font-semibold tracking-wide text-neutral-200">Registered Contestants</h2>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-neutral-800 text-neutral-300">
              {players.length} / {multiplayerRoom.max_players} PLAYERS
            </span>
          </div>

          {/* Player Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 overflow-y-auto max-h-[380px] pr-1">
            {players.map((p) => {
              const isMe = p.id === myPlayerId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between p-3.5 rounded-xl border transition-all ${
                    isMe
                      ? 'bg-neutral-800/90 border-red-500/50 shadow-md ring-1 ring-red-500/20'
                      : 'bg-neutral-900/50 border-neutral-800/80 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {/* Contestant Number Circle */}
                    <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex flex-col items-center justify-center text-center">
                      <span className="text-[9px] text-neutral-500 leading-none">NO.</span>
                      <span className="text-xs font-black font-mono text-neutral-200 leading-tight">
                        {String(p.number).padStart(3, '0')}
                      </span>
                    </div>

                    <div>
                      {isMe && isEditingName ? (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editedName}
                              onChange={(e) => {
                                setEditedName(e.target.value);
                                setNameEditError(null);
                              }}
                              maxLength={16}
                              className="bg-neutral-950 border border-neutral-600 rounded px-2 py-0.5 text-xs font-mono font-bold text-white w-28 outline-none focus:border-emerald-400"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const res = validateGuestName(editedName);
                                if (!res.isValid) {
                                  setNameEditError(res.error || 'Invalid name');
                                  return;
                                }
                                setNameEditError(null);
                                setIsEditingName(false);
                                useGameStore.getState().setPlayerName(res.sanitized);
                                multiplayerService.updatePlayerName(res.sanitized);
                              }}
                              className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                              title="Save Name"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingName(false);
                                setNameEditError(null);
                              }}
                              className="p-1 rounded bg-neutral-700 hover:bg-neutral-600 text-neutral-300"
                              title="Cancel"
                            >
                              <CloseIcon className="w-3 h-3" />
                            </button>
                          </div>
                          {nameEditError && (
                            <span className="text-[10px] text-red-400 font-mono">{nameEditError}</span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-neutral-100 flex items-center gap-1.5">
                            {p.name}
                            {isMe && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-700 text-neutral-300 uppercase font-mono">
                                YOU
                              </span>
                            )}
                          </span>
                          {isMe && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditedName(p.name);
                                setNameEditError(null);
                                setIsEditingName(true);
                              }}
                              className="p-1 rounded hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors"
                              title="Edit Guest Name"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                          {p.is_host && (
                            <span className="flex items-center gap-0.5 text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/30 px-1.5 py-0.5 rounded">
                              <Shield className="w-2.5 h-2.5" /> HOST
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-neutral-400 flex items-center gap-1 mt-0.5">
                        {p.is_host ? (
                          <>
                            <Shield className="w-3 h-3 text-amber-500" />
                            Status: <span className="font-mono font-semibold text-amber-400">Host (Ready)</span>
                          </>
                        ) : p.is_ready ? (
                          <>
                            <CircleCheck className="w-3 h-3 text-emerald-400" />
                            Status: <span className="font-mono font-semibold text-emerald-400">Ready</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3 text-amber-400" />
                            Status: <span className="font-mono font-semibold text-amber-300">Not Ready</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Ready Indicator Badge */}
                  <div>
                    {p.is_host ? (
                      <span className="flex items-center gap-1 text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                        <Shield className="w-3 h-3 text-amber-400" /> HOST
                      </span>
                    ) : p.is_ready ? (
                      <span className="flex items-center gap-1 text-xs font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                        <CircleCheck className="w-3.5 h-3.5 text-emerald-400" /> READY
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-medium text-amber-300 bg-amber-950/30 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                        <Clock className="w-3.5 h-3.5 text-amber-400" /> NOT READY
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800/80 flex items-center justify-between text-xs text-neutral-400 font-mono">
            <span>Min 2 players required. All non-host contestants must be Ready.</span>
            <span>Capacity: 12</span>
          </div>
        </div>

        {/* Sidebar Controls & Game Rules */}
        <div className="w-full md:w-80 flex flex-col gap-4">
          {/* Trial Controls Card */}
          <div className="bg-neutral-900/70 border border-neutral-800 rounded-2xl p-6 backdrop-blur-md flex flex-col shadow-xl">
            <h3 className="text-sm font-semibold tracking-wide text-neutral-200 mb-3 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-red-500" /> Contestant Status & Controls
            </h3>

            <div className="flex flex-col gap-3">
              {/* Ready / Not Ready Toggle: ONLY for non-host participants (PHASE-2) */}
              {!isHost && (
                <>
                  <button
                    onClick={handleToggleReady}
                    className={`w-full py-3 px-4 rounded-xl font-bold tracking-wider uppercase text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      isReady
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-400 active:scale-[0.98]'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/40 hover:border-amber-400 active:scale-[0.98]'
                    }`}
                    title={isReady ? 'Click to change status to Not Ready' : 'Click to change status to Ready'}
                  >
                    {isReady ? (
                      <>
                        <CircleCheck className="w-4 h-4 text-white" />
                        <span>Ready</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-4 h-4 text-amber-400" />
                        <span>Not Ready</span>
                      </>
                    )}
                  </button>

                  <p className="text-xs text-neutral-400 text-center font-mono">
                    {allReady
                      ? 'All contestants ready! Waiting for host to start trial.'
                      : `Waiting for all contestants to be ready (${nonHostPlayers.length - notReadyNonHosts.length}/${nonHostPlayers.length} Ready).`}
                  </p>
                </>
              )}

              {/* Host Controls: ONLY Start Game & Status warnings (PHASE-2) */}
              {isHost && (
                <>
                  <button
                    onClick={handleStartMatch}
                    disabled={!canStart || starting}
                    className={`w-full py-3.5 px-4 rounded-xl font-bold tracking-wider uppercase text-sm flex items-center justify-center gap-2 shadow-lg transition-all ${
                      canStart && !starting
                        ? 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white shadow-red-950/40 cursor-pointer active:scale-[0.98]'
                        : 'bg-neutral-800 text-neutral-500 border border-neutral-700/50 cursor-not-allowed'
                    }`}
                  >
                    {starting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Starting Match...
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" /> Start Match
                      </>
                    )}
                  </button>

                  {!canStart && (
                    <div className="text-xs text-amber-400/90 flex flex-col gap-1.5 bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl font-mono">
                      <div className="flex items-center gap-1.5 font-bold">
                        <CircleAlert className="w-4 h-4 shrink-0" />
                        {players.length < 2
                          ? `Need at least 2 contestants to start trial (${players.length}/2)`
                          : notInLobbyPlayers.length > 0
                          ? `Waiting for contestants to return to lobby`
                          : `Waiting for contestants to be Ready (${nonHostPlayers.length - notReadyNonHosts.length}/${nonHostPlayers.length} Ready)`}
                      </div>
                      {players.length >= 2 && notInLobbyPlayers.length > 0 && (
                        <span className="text-[11px] text-amber-300/80">
                          In results: {notInLobbyPlayers.map((p) => p.name).join(', ')}
                        </span>
                      )}
                      {players.length >= 2 && notInLobbyPlayers.length === 0 && notReadyNonHosts.length > 0 && (
                        <span className="text-[11px] text-amber-300/80">
                          Waiting on: {notReadyNonHosts.map((p) => p.name).join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {canStart && (
                    <p className="text-xs text-emerald-400 text-center font-mono font-semibold">
                      ✓ All contestants ready. You may start the trial!
                    </p>
                  )}
                </>
              )}
            </div>

            <button
              onClick={handleLeaveRoom}
              className="mt-4 w-full py-2.5 px-4 rounded-xl font-medium text-xs text-neutral-400 hover:text-red-400 hover:bg-red-500/10 border border-neutral-800 hover:border-red-500/30 transition-all flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" /> Leave Room
            </button>
          </div>

          {/* Quick Arena Rules Reminder */}
          <div className="bg-neutral-900/50 border border-neutral-800/80 rounded-2xl p-5 text-xs text-neutral-400 flex flex-col gap-2">
            <h4 className="font-semibold text-neutral-300 uppercase tracking-wider text-[11px]">Arena Guidelines</h4>
            <ul className="space-y-1.5 list-disc pl-4 text-neutral-400">
              <li>Track length is 190 meters to the Finish Line safe zone.</li>
              <li>Green Light: Sprint or walk towards the finish.</li>
              <li>Red Light: Stop immediately. Any movement results in instant elimination.</li>
              <li>Match duration is 3 minutes (180 seconds).</li>
            </ul>
          </div>
        </div>
      </main>

      {/* Footer Branding */}
      <footer className="relative z-10 text-neutral-500 text-xs tracking-widest uppercase font-mono">
        GREEN LIGHT AND RED LIGHT &bull; Multi-Contestant Synchronized Survival
      </footer>
    </div>
  );
};
