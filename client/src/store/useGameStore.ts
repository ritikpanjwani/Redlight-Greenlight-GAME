import { create } from 'zustand';
import type {
  GameScreen,
  GameMode,
  GamePhase,
  ActiveModal,
  GraphicsQuality,
  GameSettings,
  ServerStatus,
  MatchStats,
  MultiplayerRoomState,
  RemotePlayerState,
  MultiplayerMatchResults,
  SniperShotEffect,
  CameraMode,
} from '../types';
import { soundManager } from '../game-logic/audioManager.ts';
import { getStoredGuestName, saveStoredGuestName } from '../utils/nameValidator.ts';
import type { VisibilityState } from '../game-logic/coverSystem.ts';
import { GAME_CONFIG } from '../game-logic/gameConfig.ts';
import { detectDeviceCapabilities } from '../utils/deviceDetection.ts';

interface MoveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
  flyUp: boolean;
  flyDown: boolean;
  freeze: boolean;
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
  landingNavStep: 'main' | 'choose_mode' | 'multiplayer_options';
  setLandingNavStep: (step: 'main' | 'choose_mode' | 'multiplayer_options') => void;
  showLeaveConfirm: boolean;
  setShowLeaveConfirm: (show: boolean) => void;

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
  redLightWatchingDuration: number;
  setRedLightWatchingDuration: (duration: number) => void;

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

  // Camera angles (radians), perspective mode & pointer lock
  cameraYaw: number;
  cameraPitch: number;
  setCameraRotation: (yaw: number, pitch: number) => void;
  cameraMode: CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => void;
  isPointerLocked: boolean;
  setIsPointerLocked: (locked: boolean) => void;

  // Settings
  settings: GameSettings;
  updateSettings: (newSettings: Partial<GameSettings>) => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  resetSettingsToDefault: () => void;

  // Server & Network
  serverStatus: ServerStatus;
  setServerStatus: (status: Partial<ServerStatus>) => void;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  setConnectionStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;

  // Multiplayer (Phase 3)
  gameMode: GameMode;
  setGameMode: (mode: GameMode) => void;
  resetMultiplayerState: () => void;
  myPlayerId: string | null;
  setMyPlayerId: (id: string | null) => void;
  isHost: boolean;
  setIsHost: (isHost: boolean) => void;
  multiplayerRoom: MultiplayerRoomState | null;
  setMultiplayerRoom: (room: MultiplayerRoomState | null) => void;
  remotePlayers: Record<string, RemotePlayerState>;
  remoteAliveCount: number;
  remoteElimCount: number;
  aliveSpectateTargets: Array<{ id: string; name: string; number: number }>;
  setRemotePlayers: (
    players:
      | Record<string, RemotePlayerState>
      | ((prev: Record<string, RemotePlayerState>) => Record<string, RemotePlayerState>)
  ) => void;
  isSpectating: boolean;
  setIsSpectating: (spectating: boolean) => void;
  isGhost: boolean;
  setIsGhost: (isGhost: boolean) => void;
  ghostNotification: string | null;
  setGhostNotification: (msg: string | null) => void;
  spectateTargetId: string | null;
  setSpectateTargetId: (id: string | null) => void;
  multiplayerResults: MultiplayerMatchResults | null;
  setMultiplayerResults: (results: MultiplayerMatchResults | null) => void;
  recentSniperShots: SniperShotEffect[];
  triggerSniperShot: (
    targetPos: [number, number, number],
    originPos?: [number, number, number]
  ) => void;
  clearSniperShots: () => void;

  // Environmental Cover & Visibility
  playerVisibility: VisibilityState;
  setPlayerVisibility: (vis: VisibilityState) => void;

  // Proximity Freeze Ability (Replacing Grab & Throw)
  isFrozen: boolean;
  frozenUntil: number;
  setIsFrozen: (frozen: boolean, until?: number) => void;
  freezeCooldownUntil: number;
  setFreezeCooldownUntil: (time: number) => void;
  canFreezeTarget: { targetId: string; targetName: string } | null;
  setCanFreezeTarget: (target: { targetId: string; targetName: string } | null) => void;

}

const initialProfile = detectDeviceCapabilities();

const defaultSettings: GameSettings = {
  graphicsQuality: initialProfile.recommendedQuality,
  shadows: initialProfile.recommendedQuality !== 'low',
  pixelRatio: initialProfile.recommendedPixelRatio,
  mouseSensitivity: 1.0,
  invertY: false,
  cameraSmoothing: true,
  cameraDistance: 4.6,
  masterVolume: 80,
  sfxVolume: 85,
  musicVolume: 60,
  showFps: true,
  touchControls: initialProfile.isTouchDevice,
};

export const useGameStore = create<GameState>((set, get) => ({
  screen: 'landing',
  setScreen: (screen) => set({ screen }),
  activeModal: 'none',
  setActiveModal: (activeModal) => set({ activeModal }),
  landingNavStep: 'main',
  setLandingNavStep: (landingNavStep) => set({ landingNavStep }),
  showLeaveConfirm: false,
  setShowLeaveConfirm: (showLeaveConfirm) => set({ showLeaveConfirm }),

  // Phase 2 Game Loop State
  gamePhase: 'WAITING',
  setGamePhase: (gamePhase) => set({ gamePhase }),
  matchTimeRemaining: 180,
  setMatchTimeRemaining: (time) =>
    set((state) => {
      // Only trigger React state updates when the visible second changes (prevents 20-30Hz HUD re-renders)
      if (Math.ceil(time) === Math.ceil(state.matchTimeRemaining) && Math.abs(time - state.matchTimeRemaining) < 1.0) {
        return state;
      }
      return { matchTimeRemaining: time };
    }),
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
  redLightWatchingDuration: 2.75,
  setRedLightWatchingDuration: (redLightWatchingDuration) => set({ redLightWatchingDuration }),

  playerName: getStoredGuestName(),
  setPlayerName: (playerName) => {
    saveStoredGuestName(playerName);
    set({ playerName });
  },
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
    set((state) => {
      const nextVal = typeof val === 'function' ? val(state.stamina) : val;
      // Only trigger React state update on integer percentage change or boundary hit (0 or 100)
      if (Math.round(nextVal) === Math.round(state.stamina) && nextVal > 0 && nextVal < 100) {
        return state;
      }
      return { stamina: nextVal };
    }),
  speed: 0,
  setSpeed: (speed) =>
    set((state) => {
      const peakSpeed = Math.max(state.peakSpeed, speed);
      if (Math.abs(speed - state.speed) < 0.25 && peakSpeed === state.peakSpeed) {
        return state;
      }
      return { speed, peakSpeed };
    }),
  peakSpeed: 0,
  distanceToFinish: 190.0,
  setDistanceToFinish: (dist) =>
    set((state) => {
      // Only trigger React state update if the 0.1m visual precision changes
      if (Math.abs(dist - state.distanceToFinish) < 0.08) {
        return state;
      }
      return { distanceToFinish: dist };
    }),
  hasFinished: false,
  setHasFinished: (hasFinished) => set({ hasFinished }),

  input: {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    flyUp: false,
    flyDown: false,
    freeze: false,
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
        flyUp: false,
        flyDown: false,
        freeze: false,
        joystickX: 0,
        joystickY: 0,
        cameraDeltaX: 0,
        cameraDeltaY: 0,
      },
    }),

  cameraYaw: 0,
  cameraPitch: 0.25,
  setCameraRotation: (cameraYaw, cameraPitch) => set({ cameraYaw, cameraPitch }),
  cameraMode: 'third-person',
  setCameraMode: (cameraMode) => set({ cameraMode }),
  toggleCameraMode: () =>
    set((state) => ({
      cameraMode: state.cameraMode === 'third-person' ? 'first-person' : 'third-person',
    })),
  isPointerLocked: false,
  setIsPointerLocked: (isPointerLocked) => set({ isPointerLocked }),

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
      let pixelRatio = 1.25;
      const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      if (quality === 'low') {
        shadows = false;
        pixelRatio = 1.0;
      } else if (quality === 'medium') {
        shadows = true;
        pixelRatio = Math.min(rawDpr, 1.25);
      } else {
        shadows = true;
        pixelRatio = Math.min(rawDpr, 2.0);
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
  resetSettingsToDefault: () => set({ settings: { ...defaultSettings } }),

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
  connectionStatus: 'disconnected',
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  // Multiplayer (Phase 3)
  gameMode: 'singleplayer',
  setGameMode: (gameMode) => set({ gameMode }),
  resetMultiplayerState: () =>
    set({
      gameMode: 'singleplayer',
      myPlayerId: null,
      isHost: false,
      multiplayerRoom: null,
      remotePlayers: {},
      remoteAliveCount: 0,
      remoteElimCount: 0,
      aliveSpectateTargets: [],
      isSpectating: false,
      isGhost: false,
      ghostNotification: null,
      spectateTargetId: null,
      multiplayerResults: null,
      recentSniperShots: [],
      isFrozen: false,
      frozenUntil: 0,
      canFreezeTarget: null,
      freezeCooldownUntil: 0,
      playerVisibility: 'DIRECTLY_VISIBLE',
      showLeaveConfirm: false,
    }),
  myPlayerId: null,
  setMyPlayerId: (myPlayerId) => set({ myPlayerId }),
  isHost: false,
  setIsHost: (isHost) => set({ isHost }),
  multiplayerRoom: null,
  setMultiplayerRoom: (multiplayerRoom) => set({ multiplayerRoom }),
  remotePlayers: {},
  remoteAliveCount: 0,
  remoteElimCount: 0,
  aliveSpectateTargets: [],
  setRemotePlayers: (val) =>
    set((state) => {
      const nextRemotes = typeof val === 'function' ? val(state.remotePlayers) : val;
      let alive = 0;
      let elim = 0;
      const targets: Array<{ id: string; name: string; number: number }> = [];
      for (const p of Object.values(nextRemotes)) {
        if (p.status === 'alive') {
          alive++;
          targets.push({ id: p.id, name: p.name, number: p.number });
        } else if (p.status === 'eliminated') {
          elim++;
        }
      }

      // Preserve array reference if alive contestants list has not changed (prevents 20Hz GameHUD re-renders)
      let sameTargets = state.aliveSpectateTargets.length === targets.length;
      if (sameTargets) {
        for (let i = 0; i < targets.length; i++) {
          if (state.aliveSpectateTargets[i].id !== targets[i].id) {
            sameTargets = false;
            break;
          }
        }
      }

      return {
        remotePlayers: nextRemotes,
        remoteAliveCount: alive,
        remoteElimCount: elim,
        aliveSpectateTargets: sameTargets ? state.aliveSpectateTargets : targets,
      };
    }),
  isSpectating: false,
  setIsSpectating: (isSpectating) => set({ isSpectating }),
  isGhost: false,
  setIsGhost: (isGhost) => set({ isGhost }),
  ghostNotification: null,
  setGhostNotification: (ghostNotification) => set({ ghostNotification }),
  spectateTargetId: null,
  setSpectateTargetId: (spectateTargetId) => set({ spectateTargetId }),
  multiplayerResults: null,
  setMultiplayerResults: (multiplayerResults) => set({ multiplayerResults }),
  recentSniperShots: [],
  triggerSniperShot: (targetPos, originPos) =>
    set((state) => {
      // Default sniper firing origin: Surveillance doll sensor / chest
      const defaultOrigin: [number, number, number] = [
        0.0,
        4.2,
        GAME_CONFIG.DOLL_Z + 0.8,
      ];
      const origin = originPos || defaultOrigin;
      const newShot: SniperShotEffect = {
        id: `shot_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        origin,
        target: targetPos,
        timestamp: performance.now(),
      };
      // Keep up to 8 recent active shots
      const updated = [...state.recentSniperShots.slice(-7), newShot];
      return { recentSniperShots: updated };
    }),
  clearSniperShots: () => set({ recentSniperShots: [] }),

  // Environmental Cover & Visibility
  playerVisibility: 'DIRECTLY_VISIBLE',
  setPlayerVisibility: (playerVisibility) => set({ playerVisibility }),

  // Proximity Freeze Ability (Replacing Grab & Throw)
  isFrozen: false,
  frozenUntil: 0,
  setIsFrozen: (isFrozen, until = 0) => {
    set({ isFrozen, frozenUntil: until });
    if (isFrozen) {
      // Local safety auto-unfreeze fallback timer (4.1s)
      // Ensures client never gets permanently locked even under severe packet loss
      window.setTimeout(() => {
        const current = get();
        if (current.isFrozen) {
          const now = Date.now() / 1000;
          if (current.frozenUntil <= 0 || now >= current.frozenUntil - 0.1) {
            set({ isFrozen: false, frozenUntil: 0 });
          }
        }
      }, 4100);
    }
  },
  freezeCooldownUntil: 0,
  setFreezeCooldownUntil: (freezeCooldownUntil) => set({ freezeCooldownUntil }),
  canFreezeTarget: null,
  setCanFreezeTarget: (canFreezeTarget) => set({ canFreezeTarget }),
}));
