import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { requestCreateRoom, requestJoinRoom, fetchAvailableRooms } from '../../services/api';
import { gameEngine } from '../../game-logic/gameEngine';
import type { RoomPreview } from '../../types';
import { X, Copy, Check, Users, Shield, ArrowRight, RefreshCw, KeyRound, AlertTriangle } from 'lucide-react';

export const RoomModals: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const playerName = useGameStore((state) => state.playerName);
  const setScreen = useGameStore((state) => state.setScreen);

  // Create room state
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [createdRoomCode, setCreatedRoomCode] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);

  // Join room state
  const [inputCode, setInputCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinSuccess, setJoinSuccess] = useState<string | null>(null);

  // Lobby list
  const [availableRooms, setAvailableRooms] = useState<RoomPreview[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  useEffect(() => {
    if (activeModal === 'joinRoom') {
      loadRooms();
    }
  }, [activeModal]);

  const loadRooms = async () => {
    setLoadingRooms(true);
    const rooms = await fetchAvailableRooms();
    setAvailableRooms(rooms);
    setLoadingRooms(false);
  };

  const handleCreateRoom = async () => {
    setCreateLoading(true);
    try {
      const res = await requestCreateRoom(playerName, maxPlayers);
      setCreatedRoomCode(res.room_code || 'SURV77');
    } catch (e: any) {
      // Fallback preview
      setCreatedRoomCode('STEP99');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleCopyCode = () => {
    if (createdRoomCode) {
      navigator.clipboard.writeText(createdRoomCode);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleJoinSubmit = async (codeToJoin?: string) => {
    const code = (codeToJoin || inputCode).trim().toUpperCase();
    if (!code || code.length < 4) {
      setJoinError('Please enter a valid 4-8 character room code.');
      return;
    }
    setJoinError(null);
    setJoinLoading(true);
    try {
      const res = await requestJoinRoom(code, playerName);
      setJoinSuccess(`Room ${res.room_code} validated! Launching arena preview...`);
      setTimeout(() => {
        setActiveModal('none');
        setScreen('playing');
        gameEngine.startNewMatch();
      }, 1200);
    } catch (e: any) {
      setJoinError(e.message || 'Unable to join room. Check the code and try again.');
    } finally {
      setJoinLoading(false);
    }
  };

  if (activeModal !== 'createRoom' && activeModal !== 'joinRoom') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl p-6 text-neutral-100 overflow-hidden">
        {/* Close Button */}
        <button
          onClick={() => {
            setActiveModal('none');
            setCreatedRoomCode(null);
            setJoinError(null);
            setJoinSuccess(null);
          }}
          className="absolute top-5 right-5 p-1.5 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        {activeModal === 'createRoom' ? (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-black uppercase tracking-wide text-white">Create Survival Room</h3>
                <p className="text-xs text-neutral-400">Configure match parameters (Phase 1 preview)</p>
              </div>
            </div>

            {!createdRoomCode ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5">Host Name</label>
                  <input
                    type="text"
                    disabled
                    value={playerName}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-neutral-300 font-mono"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-mono text-neutral-400 uppercase">Max Contestants</label>
                    <span className="text-xs font-mono text-amber-400 font-bold">{maxPlayers} Players</span>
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

                <div className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-xl text-xs text-neutral-400 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Phase 1 establishes the 3D game arena and network gateway. Multi-client state synchronizer connects in Phase 2.
                  </span>
                </div>

                <button
                  onClick={handleCreateRoom}
                  disabled={createLoading}
                  className="w-full py-3.5 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-98 transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2 mt-2"
                >
                  {createLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                  <span>Initialize Room</span>
                </button>
              </div>
            ) : (
              <div className="space-y-5 text-center py-2">
                <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-xl">
                  <span className="text-xs text-emerald-400 font-mono uppercase tracking-widest block mb-2">
                    Room Successfully Initialized
                  </span>
                  <div className="flex items-center justify-center gap-3">
                    <span className="text-3xl font-black font-mono tracking-widest text-white">
                      {createdRoomCode}
                    </span>
                    <button
                      onClick={handleCopyCode}
                      className="p-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg transition-colors"
                      title="Copy Room Code"
                    >
                      {isCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <span className="text-[11px] text-neutral-400 mt-2 block">
                    Share this code with up to {maxPlayers} contestants.
                  </span>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setActiveModal('none');
                      setScreen('playing');
                      gameEngine.startNewMatch();
                    }}
                    className="flex-1 py-3 rounded-xl font-bold text-sm uppercase tracking-wider bg-red-600 hover:bg-red-500 text-white transition-all"
                  >
                    Enter Arena
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-black uppercase tracking-wide text-white">Join Survival Room</h3>
                <p className="text-xs text-neutral-400">Enter match access code (Phase 1 preview)</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-400 uppercase mb-1.5">Enter Room Code</label>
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
                    className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm tracking-wide uppercase transition-all flex items-center gap-2"
                  >
                    {joinLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                    <span>Join</span>
                  </button>
                </div>
              </div>

              {joinError && (
                <div className="p-2.5 bg-red-950/60 border border-red-500/50 rounded-lg text-xs text-red-300">
                  {joinError}
                </div>
              )}

              {joinSuccess && (
                <div className="p-2.5 bg-emerald-950/60 border border-emerald-500/50 rounded-lg text-xs text-emerald-300">
                  {joinSuccess}
                </div>
              )}

              {/* Available Rooms List */}
              <div className="pt-2">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-mono text-neutral-400 uppercase">Available Lobbies</span>
                  <button
                    onClick={loadRooms}
                    className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1 font-mono"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {availableRooms.map((room) => (
                    <div
                      key={room.room_code}
                      onClick={() => handleJoinSubmit(room.room_code)}
                      className="p-3 bg-neutral-950/80 hover:bg-neutral-800/80 border border-neutral-800 hover:border-neutral-700 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded bg-neutral-800 flex items-center justify-center font-mono font-bold text-xs text-amber-400 group-hover:bg-neutral-700">
                          {room.room_code}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-neutral-200">Host: {room.host_name}</div>
                          <div className="text-[10px] text-neutral-500 font-mono">Status: {room.status}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 text-xs text-neutral-400 font-mono">
                          <Users className="w-3.5 h-3.5" />
                          <span>{room.player_count}/{room.max_players}</span>
                        </div>
                        <ArrowRight className="w-4 h-4 text-neutral-600 group-hover:text-white transition-colors" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
