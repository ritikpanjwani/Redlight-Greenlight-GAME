export type GameScreen = 'landing' | 'lobby' | 'playing' | 'paused' | 'gameover' | 'victory';

export type GameMode = 'singleplayer' | 'multiplayer';

export type GamePhase =
  | 'WAITING'
  | 'COUNTDOWN'
  | 'GREEN_LIGHT'
  | 'RED_LIGHT'
  | 'PLAYER_ELIMINATED'
  | 'PLAYER_WON'
  | 'TIME_UP'
  | 'MATCH_OVER';

export type ActiveModal = 'none' | 'createRoom' | 'joinRoom' | 'browseRooms' | 'settings' | 'howToPlay' | 'multiplayerResults';

export type CameraMode = 'third-person' | 'first-person';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  shadows: boolean;
  pixelRatio: number;
  mouseSensitivity: number;
  invertY: boolean;
  cameraSmoothing: boolean;
  cameraDistance: number;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  showFps: boolean;
  touchControls: boolean;
  highContrast?: boolean;
  reducedMotion?: boolean;
  visualAudioCues?: boolean;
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
  is_public?: boolean;
}

// Multiplayer Protocol Types
export type MultiplayerPlayerStatus = 'waiting' | 'alive' | 'eliminated' | 'finished' | 'ghost';

export interface RoomPlayerSummary {
  id: string;
  name: string;
  number: number;
  is_host: boolean;
  is_ready: boolean;
  status: MultiplayerPlayerStatus;
  finish_rank?: number | null;
  finish_time?: number | null;
  elimination_reason?: string | null;
  is_frozen?: boolean;
}

export interface MultiplayerRoomState {
  room_code: string;
  host_id: string;
  status: 'lobby' | 'countdown' | 'in_progress' | 'finished';
  players: RoomPlayerSummary[];
  max_players: number;
  match_time_remaining: number;
  game_phase: string;
  is_public?: boolean;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  number: number;
  position: [number, number, number];
  rotation: number;
  speed: number;
  is_moving: boolean;
  is_running: boolean;
  is_jumping: boolean;
  status: MultiplayerPlayerStatus;
  finish_rank?: number | null;
  is_frozen?: boolean;
  timestamp?: number;
}

export interface LeaderboardItem {
  rank?: number | null;
  player_id: string;
  name: string;
  number: number;
  status: MultiplayerPlayerStatus;
  finish_time?: number | null;
  distance_traveled?: number | null;
  elimination_reason?: string | null;
}

export interface MultiplayerMatchResults {
  reason: string;
  leaderboard: LeaderboardItem[];
  winners_count: number;
  eliminated_count: number;
}

export interface SniperShotEffect {
  id: string;
  origin: [number, number, number];
  target: [number, number, number];
  timestamp: number;
}
