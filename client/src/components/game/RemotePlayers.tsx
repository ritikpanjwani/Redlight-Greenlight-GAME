import React, { useMemo } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { RemotePlayer } from './RemotePlayer';

export const RemotePlayers: React.FC = () => {
  const gameMode = useGameStore((state) => state.gameMode);
  const isMatchOver = useGameStore((state) => state.gamePhase === 'MATCH_OVER');

  // Stable selector that returns a hash of only roster membership and lifecycle statuses.
  // Transform/position updates are streamed directly to useFrame in RemotePlayer via useGameStore.getState(),
  // which means RemotePlayers will NOT re-render on 20Hz snapshots during active locomotion (PERF-001).
  const rosterKey = useGameStore((state) =>
    state.gameMode !== 'multiplayer'
      ? ''
      : Object.entries(state.remotePlayers)
          .filter(([, p]) => p.status !== 'waiting')
          .map(([id, p]) => `${id}:${p.status}:${p.is_frozen}`)
          .join('|')
  );

  // If singleplayer, match concluded, or no remote contestants in room, render NOTHING
  if (gameMode !== 'multiplayer' || !rosterKey || isMatchOver) {
    return null;
  }

  // Stable list of contestants derived only when roster membership or statuses change
  const playerList = useMemo(() => {
    return Object.values(useGameStore.getState().remotePlayers).filter(
      (p) => p.status !== 'waiting'
    );
  }, [rosterKey]);

  return (
    <group name="remote-players-group">
      {playerList.map((player) => (
        <RemotePlayer key={player.id} player={player} />
      ))}
    </group>
  );
};
