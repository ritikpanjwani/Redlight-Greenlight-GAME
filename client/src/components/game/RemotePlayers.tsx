import React, { useMemo } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { RemotePlayer } from './RemotePlayer';
import type { RemotePlayerState } from '../../types';

export const RemotePlayers: React.FC = () => {
  const gameMode = useGameStore((state) => state.gameMode);
  const isMatchOver = useGameStore((state) => state.gamePhase === 'MATCH_OVER');
  const myPlayerId = useGameStore((state) => state.myPlayerId);
  const playerNumber = useGameStore((state) => state.playerNumber);

  // Stable selector that returns a hash of only roster membership and lifecycle statuses.
  // Transform/position updates are streamed directly to useFrame in RemotePlayer via useGameStore.getState(),
  // which means RemotePlayers will NOT re-render on 20Hz snapshots during active locomotion (PERF-001).
  const rosterKey = useGameStore((state) => {
    if (state.gameMode !== 'multiplayer') return '';
    const myId = state.myPlayerId;
    const myNum = state.playerNumber;
    return Object.entries(state.remotePlayers)
      .filter(([id, p]) => p.status !== 'waiting' && id !== myId && p.id !== myId && (!myNum || p.number !== myNum))
      .map(([id, p]) => `${id}:${p.status}:${p.is_frozen}:${p.name}:${p.number}:${p.finish_rank}`)
      .join('|');
  });

  // CRITICAL: Unconditional hook execution prevents "Minified React error #300 — Rendered fewer hooks than expected"
  // Derived only when roster membership, player status, or match active state changes.
  // Also strictly deduplicates remote players and prevents local player from ever rendering as a remote player.
  const playerList = useMemo(() => {
    if (gameMode !== 'multiplayer' || isMatchOver) return [];
    const state = useGameStore.getState();
    const myId = state.myPlayerId;
    const myNum = state.playerNumber;

    const seenIds = new Set<string>();
    const seenNumbers = new Set<number>();
    const list: RemotePlayerState[] = [];

    for (const p of Object.values(state.remotePlayers)) {
      if (!p || p.status === 'waiting') continue;
      // Strictly prevent local player from ever being rendered as a remote player
      if (myId && p.id === myId) continue;
      if (myNum && p.number === myNum) continue;

      // Prevent duplicate instances of the same remote player
      if (seenIds.has(p.id)) continue;
      if (typeof p.number === 'number' && seenNumbers.has(p.number)) continue;

      seenIds.add(p.id);
      if (typeof p.number === 'number') seenNumbers.add(p.number);
      list.push(p);
    }
    return list;
  }, [rosterKey, gameMode, isMatchOver, myPlayerId, playerNumber]);

  // Safe early return ONLY AFTER all hooks have executed unconditionally
  if (gameMode !== 'multiplayer' || isMatchOver || playerList.length === 0) {
    return null;
  }

  return (
    <group name="remote-players-group">
      {playerList.map((player) => (
        <RemotePlayer key={player.id} player={player} />
      ))}
    </group>
  );
};
