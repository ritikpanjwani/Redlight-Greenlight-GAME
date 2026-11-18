import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { RemotePlayer } from './RemotePlayer';

export const RemotePlayers: React.FC = () => {
  const remotePlayers = useGameStore((state) => state.remotePlayers);
  const gamePhase = useGameStore((state) => state.gamePhase);
  const playerList = Object.values(remotePlayers);

  if (playerList.length === 0 || gamePhase === 'MATCH_OVER') {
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
