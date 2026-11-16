import { create } from 'zustand';
import type {
  GameScreen,
  GamePhase,
  ActiveModal,
  GraphicsQuality,
  GameSettings,
  ServerStatus,
  MatchStats,
} from '../types';
import { soundManager } from '../game-logic/audioManager';

interface MoveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
  // Mobile virtual joystick vector (-1 to 1)
  joystickX: number;
  joystickY: number;
  // Mobile swipe camera delta
  cameraDeltaX: number;
  cameraDeltaY: number;
}

interface GameState {
  // Screen & Navigation
  screen: GameScreen;
  setScreen: (screen: GameScreen) => void;
  activeModal: ActiveModal;
  setActiveModal: (modal: ActiveModal) => void;

  // Phase & Match Loop (Phase 2)
  gamePhase: GamePhase;
  setGamePhase: (phase: GamePhase) => void;
  matchTimeRemaining: number;
  setMatchTimeRemaining: (time: number) => void;
  countdownSeconds: number;
  setCountdownSeconds: (sec: number) => void;
  eliminationReason: string | null;
  setEliminationReason: (reason: string | null) => void;
  matchStats: MatchStats | null;
  setMatchStats: (stats: MatchStats | null) => void;
  playerMovingAlert: boolean;
  setPlayerMovingAlert: (isMoving: boolean) => void;
  redLightTurnStartTime: number;
  setRedLightTurnStartTime: (time: number) => void;

  // Player & Game Logic
  playerName: string;
  setPlayerName: (name: string) => void;
  playerNumber: number;
  setPlayerNumber: (num: number) => void;
  playerPosition: [number, number, number];
  setPlayerPosition: (pos: [number, number, number]) => void;
  playerRotation: number;
  setPlayerRotation: (rot: number) => void;
  isMoving: boolean;
  setIsMoving: (val: boolean) => void;
  isRunning: boolean;
  setIsRunning: (val: boolean) => void;
  isJumping: boolean;
  setIsJumping: (val: boolean) => void;
  stamina: number;
  setStamina: (val: number | ((prev: number) => number)) => void;
  speed: number;
  setSpeed: (val: number) => void;
  peakSpeed: number;
  distanceToFinish: number;
  setDistanceToFinish: (d: number) => void;
  hasFinished: boolean;
  setHasFinished: (val: boolean) => void;

  // Controls input
  input: MoveInput;
  setInput: (input: Partial<MoveInput>) => void;
  resetInput: () => void;

  // Camera angles (radians)
  cameraYaw: number;
  cameraPitch: number;
  setCameraRotation: (yaw: number, pitch: number) => void;

  // Settings
  settings: GameSettings;
  updateSettings: (newSettings: Partial<GameSettings>) => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;

  // Server & Network
  serverStatus: ServerStatus;
  setServerStatus: (status: Partial<ServerStatus>) => void;
}

const defaultSettings: GameSettings = {
  graphicsQuality: 'high',
  shadows: true,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  mouseSensitivity: 1.0,
  invertY: false,
  masterVolume: 80,
  sfxVolume: 85,
  musicVolume: 60,
  showFps: true,
  touchControls: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
};

export const useGameStore = create<GameState>((set) => ({
  screen: 'landing',
  setScreen: (screen) => set({ screen }),
  activeModal: 'none',
  setActiveModal: (activeModal) => set({ activeModal }),

  // Phase 2 Game Loop State
  gamePhase: 'WAITING',
  setGamePhase: (gamePhase) => set({ gamePhase }),
  matchTimeRemaining: 300,
  setMatchTimeRemaining: (matchTimeRemaining) => set({ matchTimeRemaining }),
  countdownSeconds: 3,
  setCountdownSeconds: (countdownSeconds) => set({ countdownSeconds }),
  eliminationReason: null,
  setEliminationReason: (eliminationReason) => set({ eliminationReason }),
  matchStats: null,
  setMatchStats: (matchStats) => set({ matchStats }),
  playerMovingAlert: false,
  setPlayerMovingAlert: (playerMovingAlert) => set({ playerMovingAlert }),
  redLightTurnStartTime: 0,
  setRedLightTurnStartTime: (redLightTurnStartTime) => set({ redLightTurnStartTime }),

  playerName: 'Contestant 456',
  setPlayerName: (playerName) => set({ playerName }),
  playerNumber: 456,
  setPlayerNumber: (playerNumber) => set({ playerNumber }),
  playerPosition: [0, 0, 36], // Near start line (Z = 36 is starting pod)
  setPlayerPosition: (playerPosition) => set({ playerPosition }),
  playerRotation: Math.PI, // Facing forward toward doll (-Z)
  setPlayerRotation: (playerRotation) => set({ playerRotation }),
  isMoving: false,
  setIsMoving: (isMoving) => set({ isMoving }),
  isRunning: false,
  setIsRunning: (isRunning) => set({ isRunning }),
  isJumping: false,
  setIsJumping: (isJumping) => set({ isJumping }),
  stamina: 100,
  setStamina: (val) =>
    set((state) => ({
      stamina: typeof val === 'function' ? val(state.stamina) : val,
    })),
  speed: 0,
  setSpeed: (speed) =>
    set((state) => ({
      speed,
      peakSpeed: Math.max(state.peakSpeed, speed),
    })),
  peakSpeed: 0,
  distanceToFinish: 68,
  setDistanceToFinish: (distanceToFinish) => set({ distanceToFinish }),
  hasFinished: false,
  setHasFinished: (hasFinished) => set({ hasFinished }),

  input: {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    joystickX: 0,
    joystickY: 0,
    cameraDeltaX: 0,
    cameraDeltaY: 0,
  },
  setInput: (newInput) =>
    set((state) => ({
      input: { ...state.input, ...newInput },
    })),
  resetInput: () =>
    set({
      input: {
        forward: false,
        backward: false,
        left: false,
        right: false,
        sprint: false,
        jump: false,
        joystickX: 0,
        joystickY: 0,
        cameraDeltaX: 0,
        cameraDeltaY: 0,
      },
    }),

  cameraYaw: 0,
  cameraPitch: 0.25,
  setCameraRotation: (cameraYaw, cameraPitch) => set({ cameraYaw, cameraPitch }),

  settings: defaultSettings,
  updateSettings: (newSettings) =>
    set((state) => {
      const merged = { ...state.settings, ...newSettings };
      soundManager.updateVolumes(merged.masterVolume, merged.musicVolume, merged.sfxVolume);
      return { settings: merged };
    }),
  setGraphicsQuality: (quality) =>
    set((state) => {
      let shadows = true;
      let pixelRatio = 1.5;
      if (quality === 'low') {
        shadows = false;
        pixelRatio = 1.0;
      } else if (quality === 'medium') {
        shadows = true;
        pixelRatio = 1.25;
      } else {
        shadows = true;
        pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      }
      return {
        settings: {
          ...state.settings,
          graphicsQuality: quality,
          shadows,
          pixelRatio,
        },
      };
    }),

  serverStatus: {
    connected: false,
    pingMs: 0,
    version: '1.0.0',
    activePlayers: 1,
    lastChecked: null,
  },
  setServerStatus: (status) =>
    set((state) => ({
      serverStatus: { ...state.serverStatus, ...status },
    })),
}));
