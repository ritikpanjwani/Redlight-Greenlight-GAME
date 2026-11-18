import React from 'react';
import { LightingAndSky } from './LightingAndSky';
import { Arena } from './Arena';
import { EnvironmentalDetails } from './EnvironmentalDetails';
import { Doll } from './Doll';
import { Player } from './Player';
import { RemotePlayers } from './RemotePlayers';
import { ThirdPersonCamera } from './ThirdPersonCamera';
import { EliminationShootingEffects } from './EliminationShootingEffects';
import { WinnersPodium } from './WinnersPodium';

export const Scene: React.FC = () => {
  return (
    <>
      <LightingAndSky />
      <Arena />
      <EnvironmentalDetails />
      <Doll />
      <Player />
      <RemotePlayers />
      <EliminationShootingEffects />
      <WinnersPodium />
      <ThirdPersonCamera />
    </>
  );
};
