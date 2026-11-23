import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { multiplayerService } from '../../services/multiplayerService';
import { fetchAvailableRooms, requestJoinRoom } from '../../services/api';
import { validateGuestName } from '../../utils/nameValidator';
import type { RoomPreview } from '../../types';
import {
  X,
  Users,
  Shield,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  KeyRound,
  User,
  AlertCircle,
  Hash,
} from 'lucide-react';

export const RoomModals: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const setLandingNavStep = useGameStore((state) => state.setLandingNavStep);

  // Common user name state
  const [nameInput, setNameInput] = useState(playerName || 'Contestant 456');

  // Create room state
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [isPublic, setIsPublic] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join room state
  const [inputCode, setInputCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinLoading, setJoinLoading] = useState(false);

  // Lobby list
  const [availableRooms, setAvailableRooms] = useState<RoomPreview[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  const handleBack = () => {
    setActiveModal('none');
    setLandingNavStep('multiplayer_options');
    setCreateError(null);
    setJoinError(null);
    setRoomsError(null);
  };

  const handleClose = () => {
    setActiveModal('none');
    setLandingNavStep('multiplayer_options');
    setCreateError(null);
    setJoinError(null);
    setRoomsError(null);
  };

  // Keyboard Escape navigation
  useEffect(() => {
    if (activeModal !== 'createRoom' && activeModal !== 'joinRoom' && activeModal !== 'browseRooms') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  useEffect(() => {
    if (activeModal === 'joinRoom' || activeModal === 'browseRooms') {
      loadRooms();
    }
    if (activeModal === 'createRoom' || activeModal === 'joinRoom' || activeModal === 'browseRooms') {
      setNameInput(playerName || 'Contestant 456');
      setCreateError(null);
      setJoinError(null);
      setRoomsError(null);
    }
  }, [activeModal, playerName]);

  const loadRooms = async () => {
    setLoadingRooms(true);
    setRoomsError(null);
    try {
      const rooms = await fetchAvailableRooms();
      setAvailableRooms(rooms);
    } catch (err: any) {
      setRoomsError(err?.message || 'Unable to load public rooms. Please verify connection.');
      setAvailableRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  const validateInputName = (): { ok: boolean; name: string; error?: string } => {
    const res = validateGuestName(nameInput);
    if (!res.isValid) {
      return { ok: false, name: '', error: res.error || 'Please enter a valid guest username (2-16 characters).' };
    }
    return { ok: true, name: res.sanitized };
  };

  const handleCreateRoom = async () => {
    const checked = validateInputName();
    if (!checked.ok) {
      setCreateError(checked.error || 'Please enter a valid guest username (2-16 characters).');
      return;
    }
    setCreateLoading(true);
    setCreateError(null);
    setPlayerName(checked.name);

    try {
      await multiplayerService.createRoom(checked.name, maxPlayers, isPublic);
      // Socket event ROOM_JOINED will close modal and open lobby
    } catch (e: any) {
      setCreateError(e.message || 'Unable to create room. Please verify backend connection.');
      setCreateLoading(false);
    }
  };

  const handleJoinSubmit = async (codeToJoin?: string) => {
    const checked = validateInputName();
    if (!checked.ok) {
      setJoinError(checked.error || 'Please enter a valid guest username (2-16 characters).');
      return;
    }
    const code = (codeToJoin || inputCode).trim().toUpperCase();
    if (!code || code.length < 4) {
      setJoinError('Please enter a valid 6-character room code.');
      return;
    }
    setJoinError(null);
    setJoinLoading(true);
    setPlayerName(checked.name);

    try {
      // 1. Authoritative backend validation before joining (RULE 4)
      await requestJoinRoom(code, checked.name);
      // 2. Establish WebSocket session and complete join
      await multiplayerService.joinRoom(code, checked.name);
      // Socket event ROOM_JOINED will close modal and open lobby
    } catch (e: any) {
      setJoinError(e.message || "Room doesn't exist.");
      setJoinLoading(false);
    }
  };

  if (activeModal !== 'createRoom' && activeModal !== 'joinRoom' && activeModal !== 'browseRooms') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl p-5 sm:p-6 text-neutral-100 max-h-[90dvh] overflow-y-auto">
        {activeModal === 'createRoom' ? (
          <div>
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-neutral-800">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-700/80 bg-neutral-800/80 hover:bg-neutral-700 text-xs font-mono font-semibold text-neutral-300 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm group"
                  title="Back to Multiplayer Options (Esc)"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-neutral-400 group-hover:text-red-400 group-hover:-translate-x-0.5 transition-all" />
                  <span className="hidden sm:inline">Back</span>
                </button>
                <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-500 shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">Create Survival Room</h3>
                  <p className="text-[11px] text-neutral-400">Host an authoritative multiplayer match</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-2 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all active:scale-95 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Display Name Input */}
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-neutral-400" /> Contestant Name
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter your name (e.g. ApexRunner)"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-red-500 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-neutral-100 font-mono outline-none transition-colors"
                />
              </div>

              {/* Max Contestants Slider */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-mono text-neutral-400 uppercase">Max Contestants</label>
                  <span className="text-xs font-mono text-red-400 font-bold">{maxPlayers} Players</span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="12"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full accent-red-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-neutral-500 font-mono mt-1">
                  <span>2 (Duel)</span>
                  <span>6 (Squad)</span>
                  <span>12 (Full Arena)</span>
                </div>
              </div>

              {/* Room Visibility Selection (Public vs Private) */}
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5">
                  Room Visibility
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPublic(false)}
                    className={`py-2 px-3 rounded-xl border text-xs font-mono font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      !isPublic
                        ? 'border-red-500 bg-red-950/40 text-red-200 ring-1 ring-red-500/40'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <span>🔒 PRIVATE ROOM</span>
                    <span className="text-[10px] text-neutral-500 font-normal">Code-gated only (Unlisted)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPublic(true)}
                    className={`py-2 px-3 rounded-xl border text-xs font-mono font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      isPublic
                        ? 'border-emerald-500 bg-emerald-950/40 text-emerald-200 ring-1 ring-emerald-500/40'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <span>🌐 PUBLIC ROOM</span>
                    <span className="text-[10px] text-neutral-500 font-normal">Visible in Room Browser</span>
                  </button>
                </div>
              </div>

              {createError && (
                <div className="p-3 bg-red-950/60 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{createError}</span>
                </div>
              )}

              <button
                onClick={handleCreateRoom}
                disabled={createLoading}
                className="w-full py-3.5 rounded-xl font-black text-sm uppercase tracking-wider text-white bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 active:scale-98 transition-all shadow-lg shadow-red-950/50 flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                {createLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                <span>{createLoading ? 'Generating Room...' : 'Create Room & Enter Lobby'}</span>
              </button>
            </div>
          </div>
        ) : activeModal === 'joinRoom' ? (
          <div>
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-neutral-800">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-700/80 bg-neutral-800/80 hover:bg-neutral-700 text-xs font-mono font-semibold text-neutral-300 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm group"
                  title="Back to Multiplayer Options (Esc)"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-neutral-400 group-hover:text-blue-400 group-hover:-translate-x-0.5 transition-all" />
                  <span className="hidden sm:inline">Back</span>
                </button>
                <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">Join Private Room</h3>
                  <p className="text-[11px] text-neutral-400">Enter a 6-character room code to connect</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-2 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all active:scale-95 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Contestant Name */}
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-neutral-400" /> Contestant Name
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter your name (e.g. Runner_01)"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-blue-500 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-neutral-100 font-mono outline-none transition-colors"
                />
              </div>

              {/* Room Code */}
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-neutral-400" /> Enter 6-Character Room Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputCode}
                    onChange={(e) => {
                      setInputCode(e.target.value.toUpperCase());
                      setJoinError(null);
                    }}
                    placeholder="e.g. SURV88"
                    maxLength={8}
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-base font-black tracking-widest text-white font-mono uppercase focus:border-blue-500 outline-none"
                  />
                  <button
                    onClick={() => handleJoinSubmit()}
                    disabled={joinLoading}
                    className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm tracking-wide uppercase transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-blue-950/40"
                  >
                    {joinLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                    <span>{joinLoading ? 'Joining...' : 'Join'}</span>
                  </button>
                </div>
              </div>

              {joinError && (
                <div className="p-3 bg-red-950/60 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{joinError}</span>
                </div>
              )}

              <div className="pt-2 border-t border-neutral-800 flex justify-between items-center text-xs">
                <button
                  type="button"
                  onClick={() => setActiveModal('browseRooms')}
                  className="text-blue-400 hover:text-blue-300 font-mono flex items-center gap-1 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" /> Browse Public Rooms instead &rarr;
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* BROWSE PUBLIC ROOMS MODAL */
          <div>
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-neutral-800">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-700/80 bg-neutral-800/80 hover:bg-neutral-700 text-xs font-mono font-semibold text-neutral-300 hover:text-white transition-all active:scale-95 cursor-pointer shadow-sm group"
                  title="Back to Multiplayer Options (Esc)"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-neutral-400 group-hover:text-emerald-400 group-hover:-translate-x-0.5 transition-all" />
                  <span className="hidden sm:inline">Back</span>
                </button>
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">Public Rooms</h3>
                  <p className="text-[11px] text-neutral-400">Discover and join open matches with 1 click</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadRooms}
                  disabled={loadingRooms}
                  className="px-3 py-1.5 rounded-lg border border-neutral-700 bg-neutral-800/80 hover:bg-neutral-700 text-xs font-mono text-emerald-400 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                  title="Refresh Public Rooms List"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="p-2 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all active:scale-95 cursor-pointer"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {/* Contestant Name */}
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-neutral-400" /> Your Contestant Name
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter your name (e.g. Runner_01)"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-emerald-500 rounded-lg px-3.5 py-2 text-sm font-semibold text-neutral-100 font-mono outline-none transition-colors"
                />
              </div>

              {joinError && (
                <div className="p-3 bg-red-950/60 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{joinError}</span>
                </div>
              )}

              {/* Room Browser List */}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {loadingRooms ? (
                  <div className="text-center py-8 bg-neutral-950/60 rounded-xl border border-neutral-800 text-xs text-neutral-400 font-mono flex flex-col items-center gap-2">
                    <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin" />
                    <span>Searching for active public rooms...</span>
                  </div>
                ) : roomsError ? (
                  <div className="text-center py-6 px-4 bg-neutral-950/80 rounded-xl border border-red-900/50 text-xs font-mono flex flex-col items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-red-950/80 border border-red-500/40 flex items-center justify-center text-red-400">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-red-300 text-sm">Unable to Discover Rooms</span>
                    <p className="text-neutral-400 text-[11px] max-w-sm leading-relaxed">{roomsError}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={loadRooms}
                        disabled={loadingRooms}
                        className="px-3.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 active:scale-95 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                        <span>Retry Discovery</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModal('createRoom')}
                        className="px-3.5 py-1.5 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 active:scale-95 text-red-300 rounded-lg font-bold cursor-pointer transition-all"
                      >
                        + Host Room
                      </button>
                    </div>
                  </div>
                ) : availableRooms.length === 0 ? (
                  <div className="text-center py-8 bg-neutral-950/60 rounded-xl border border-neutral-800 text-xs text-neutral-400 font-mono flex flex-col items-center gap-2">
                    <Users className="w-6 h-6 text-neutral-600" />
                    <span>No active public rooms found. Be the first to host!</span>
                    <button
                      type="button"
                      onClick={() => setActiveModal('createRoom')}
                      className="mt-1 px-3 py-1 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 rounded-lg font-bold cursor-pointer"
                    >
                      Host a Public Room
                    </button>
                  </div>
                ) : (
                  availableRooms.map((room) => {
                    const isFull = room.player_count >= room.max_players;
                    const canJoin = !isFull && (room.status === 'lobby' || room.status === 'waiting');
                    return (
                      <div
                        key={room.room_code}
                        className="flex items-center justify-between p-3 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-xl text-xs transition-all shadow-sm"
                      >
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-sm text-emerald-400 tracking-wider">
                              #{room.room_code}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-400 font-mono uppercase">
                              {room.status}
                            </span>
                          </div>
                          <span className="text-neutral-400 text-xs">
                            Host: <span className="text-neutral-200 font-semibold">{room.host_name}</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-neutral-300 font-mono text-xs flex items-center gap-1 bg-neutral-900 px-2 py-1 rounded-md border border-neutral-800">
                            <Users className="w-3.5 h-3.5 text-neutral-400" /> {room.player_count} / {room.max_players}
                          </span>
                          <button
                            onClick={() => handleJoinSubmit(room.room_code)}
                            disabled={!canJoin || joinLoading}
                            className={`px-3.5 py-1.5 rounded-lg font-bold text-xs tracking-wider uppercase transition-all flex items-center gap-1.5 ${
                              !canJoin
                                ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 cursor-pointer active:scale-95'
                            }`}
                          >
                            <span>{isFull ? 'Room Full' : !canJoin ? 'Match in Progress' : 'Join'}</span>
                            {canJoin && <ArrowRight className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-2 border-t border-neutral-800 flex justify-between items-center text-xs">
                <button
                  type="button"
                  onClick={() => setActiveModal('joinRoom')}
                  className="text-neutral-400 hover:text-white font-mono flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Have a private code? Join here
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('createRoom')}
                  className="text-red-400 hover:text-red-300 font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  + Create Room
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
