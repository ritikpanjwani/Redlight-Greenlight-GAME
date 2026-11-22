import React, { useMemo } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { RemotePlayer } from './RemotePlayer';

export const RemotePlayers: React.FC = () => {
  const remotePlayers = useGameStore((state) => state.remotePlayers);
  const isMatchOver = useGameStore((state) => state.gamePhase === 'MATCH_OVER');

  // Stable player list memoized by contestant IDs and statuses.
  // Transform/position updates are streamed directly to useFrame in RemotePlayer,
  // preventing 20Hz React component remounts and reconciliations (PERF-001).
  const playerList = useMemo(() => {
    return Object.values(remotePlayers);
  }, [
    Object.entries(remotePlayers)
      .map(([id, p]) => `${id}:${p.status}:${p.is_frozen}`)
      .join('|')
  ]);

  if (playerList.length === 0 || isMatchOver) {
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
