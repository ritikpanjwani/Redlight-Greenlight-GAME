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
import { DustParticles } from './DustParticles';
import { AtmosphericDust } from './AtmosphericDust';
import { ScenePerformanceMonitor } from './ScenePerformanceMonitor';

export const Scene: React.FC = () => {
  return (
    <>
      <ScenePerformanceMonitor />
      <LightingAndSky />
      <AtmosphericDust />
      <Arena />
      <EnvironmentalDetails />
      <Doll />
      <Player />
      <RemotePlayers />
      <DustParticles />
      <EliminationShootingEffects />
      <WinnersPodium />
      <ThirdPersonCamera />
    </>
  );
};
