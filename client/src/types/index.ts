export type GameScreen = 'landing' | 'playing' | 'paused' | 'gameover' | 'victory';

export type GamePhase =
  | 'WAITING'
  | 'COUNTDOWN'
  | 'GREEN_LIGHT'
  | 'RED_LIGHT'
  | 'PLAYER_ELIMINATED'
  | 'PLAYER_WON'
  | 'TIME_UP';

export type ActiveModal = 'none' | 'createRoom' | 'joinRoom' | 'settings' | 'howToPlay';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  shadows: boolean;
  pixelRatio: number;
  mouseSensitivity: number;
  invertY: boolean;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  showFps: boolean;
  touchControls: boolean;
}

export interface PlayerState {
  name: string;
  number: number;
  position: [number, number, number];
  rotation: number;
  isMoving: boolean;
  isRunning: boolean;
  isJumping: boolean;
  isGrounded: boolean;
  stamina: number;
  maxStamina: number;
  speed: number;
}

export interface MatchStats {
  elapsedSeconds: number;
  distanceRemaining: number;
  peakSpeed: number;
  averageSpeed: number;
  eliminationReason?: string;
  greenPhasesSurvived: number;
}

export interface ServerStatus {
  connected: boolean;
  pingMs: number;
  version: string;
  activePlayers: number;
  lastChecked: string | null;
}

export interface RoomPreview {
  room_code: string;
  host_name: string;
  player_count: number;
  max_players: number;
  status: string;
}
