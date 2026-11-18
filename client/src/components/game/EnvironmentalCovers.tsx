import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { ENVIRONMENTAL_OBSTACLES, type ObstacleData } from '../../game-logic/coverSystem';
import { createWoodPlankTexture, releaseWoodPlankTexture } from '../../utils/textures';

interface ObstacleProps {
  data: ObstacleData;
  woodTexture?: THREE.CanvasTexture;
}

const CrateObstacle: React.FC<ObstacleProps> = ({ data, woodTexture }) => {
  const [w, h, d] = data.size;
  return (
    <group position={data.pos}>
      {/* Main realistic wooden crate block */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          map={woodTexture}
          color="#9c6d3e"
          roughness={0.85}
          metalness={0.05}
        />
      </mesh>
      {/* Wooden corner/edge trim reinforcements */}
      <mesh position={[0, 0, d * 0.505]} castShadow>
        <boxGeometry args={[w * 0.9, h * 0.9, 0.02]} />
        <meshStandardMaterial color="#6b441f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0, -d * 0.505]} castShadow>
        <boxGeometry args={[w * 0.9, h * 0.9, 0.02]} />
        <meshStandardMaterial color="#6b441f" roughness={0.9} />
      </mesh>
      {/* Metal corner bracket straps */}
      <mesh position={[0, h * 0.48, 0]}>
        <boxGeometry args={[w * 1.01, h * 0.06, d * 1.01]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[0, -h * 0.48, 0]}>
        <boxGeometry args={[w * 1.01, h * 0.06, d * 1.01]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.7} />
      </mesh>
    </group>
  );
};

const BarrierObstacle: React.FC<ObstacleProps> = ({ data }) => {
  const [w, h, d] = data.size;
  return (
    <group position={data.pos}>
      {/* Heavy concrete barrier base */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h * 0.85, d]} />
        <meshStandardMaterial color="#64748b" roughness={0.9} metalness={0.05} />
      </mesh>
      {/* Bevelled top strip */}
      <mesh position={[0, h * 0.46, 0]} castShadow>
        <boxGeometry args={[w * 0.98, h * 0.12, d * 0.7]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      {/* Warning stripe band across center */}
      <mesh position={[0, 0, d * 0.505]} receiveShadow>
        <planeGeometry args={[w * 0.95, h * 0.25]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, -d * 0.505]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[w * 0.95, h * 0.25]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.5} />
      </mesh>
    </group>
  );
};

const ContainerObstacle: React.FC<ObstacleProps> = ({ data }) => {
  const [w, h, d] = data.size;
  return (
    <group position={data.pos}>
      {/* Industrial Shipping Container Body */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color="#1e3a8a" roughness={0.7} metalness={0.3} />
      </mesh>
      {/* Steel frame rims */}
      <mesh position={[0, h * 0.49, 0]}>
        <boxGeometry args={[w * 1.02, h * 0.03, d * 1.02]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[0, -h * 0.49, 0]}>
        <boxGeometry args={[w * 1.02, h * 0.03, d * 1.02]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.8} />
      </mesh>
      {/* Door latches detailing on south end (+Z) */}
      <mesh position={[w * 0.2, 0, d * 0.505]} castShadow>
        <boxGeometry args={[0.08, h * 0.7, 0.04]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[-w * 0.2, 0, d * 0.505]} castShadow>
        <boxGeometry args={[0.08, h * 0.7, 0.04]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
      </mesh>
    </group>
  );
};

const PlaygroundObstacle: React.FC<ObstacleProps> = ({ data }) => {
  const [w, h, d] = data.size;
  return (
    <group position={data.pos}>
      {/* Geometric playground climbing structure / block */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color="#dc2626" roughness={0.6} metalness={0.1} />
      </mesh>
      {/* Playful top platform rail */}
      <mesh position={[0, h * 0.52, 0]} castShadow>
        <boxGeometry args={[w * 0.95, 0.08, d * 0.95]} />
        <meshStandardMaterial color="#facc15" roughness={0.4} />
      </mesh>
      {/* Stepping side bars */}
      <mesh position={[w * 0.505, -h * 0.2, 0]} castShadow>
        <boxGeometry args={[0.04, 0.1, d * 0.7]} />
        <meshStandardMaterial color="#2563eb" roughness={0.5} />
      </mesh>
      <mesh position={[-w * 0.505, -h * 0.2, 0]} castShadow>
        <boxGeometry args={[0.04, 0.1, d * 0.7]} />
        <meshStandardMaterial color="#2563eb" roughness={0.5} />
      </mesh>
    </group>
  );
};

const WallObstacle: React.FC<ObstacleProps> = ({ data }) => {
  const [w, h, d] = data.size;
  return (
    <group position={data.pos}>
      {/* Heavy reinforced concrete blast wall */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color="#475569" roughness={0.88} metalness={0.1} />
      </mesh>
      {/* Steel coping cap */}
      <mesh position={[0, h * 0.51, 0]} castShadow>
        <boxGeometry args={[w * 1.02, 0.08, d * 1.15]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.7} />
      </mesh>
      {/* Vertical support pilasters */}
      <mesh position={[-w * 0.4, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.3, h * 1.01, d * 1.2]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      <mesh position={[w * 0.4, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.3, h * 1.01, d * 1.2]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
    </group>
  );
};

export const EnvironmentalCovers: React.FC = () => {
  const obstacles = useMemo(() => ENVIRONMENTAL_OBSTACLES, []);
  const woodTexture = useMemo(() => createWoodPlankTexture(), []);

  useEffect(() => {
    return () => {
      releaseWoodPlankTexture();
    };
  }, []);

  return (
    <group name="EnvironmentalCovers">
      {obstacles.map((obs) => {
        switch (obs.type) {
          case 'crate':
            return <CrateObstacle key={obs.id} data={obs} woodTexture={woodTexture} />;
          case 'barrier':
            return <BarrierObstacle key={obs.id} data={obs} />;
          case 'container':
            return <ContainerObstacle key={obs.id} data={obs} />;
          case 'playground':
            return <PlaygroundObstacle key={obs.id} data={obs} />;
          case 'wall':
            return <WallObstacle key={obs.id} data={obs} />;
          default:
            return <CrateObstacle key={obs.id} data={obs} woodTexture={woodTexture} />;
        }
      })}
    </group>
  );
};
