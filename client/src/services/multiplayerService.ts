import { socketClient } from './socket';
import { useGameStore } from '../store/useGameStore';
import { soundManager } from '../game-logic/audioManager';
import { movementDetector } from '../game-logic/movementDetector';
import { GAME_CONFIG } from '../game-logic/gameConfig';
import type { RemotePlayerState } from '../types';

export class MultiplayerService {
  private unsubscribeSocket: (() => void) | null = null;
  private isInitialized = false;
  private lastTransformSentTime = 0;
  private transformThrottleMs = 33; // ~30Hz client update rate matching server tick rate
  private sequence = 0;
  private matchGeneration = 0;
  private reconnectToken: string | null = null;
  private scanTimerId: number | null = null;
  private stopScanTimerId: number | null = null;
  private joinPromiseResolvers: {
    resolve: () => void;
    reject: (err: Error) => void;
    timerId: number;
  } | null = null;

  public init() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    this.unsubscribeSocket = socketClient.subscribe((data: any) => {
      this.handleSocketMessage(data);
    });

    let previousState: string = 'disconnected';
    socketClient.onConnectionStateChange = (state, ping) => {
      const store = useGameStore.getState();
      store.setConnectionStatus(state);
      store.setServerStatus({ connected: state === 'connected', pingMs: ping });

      if (state === 'connected' && (previousState === 'reconnecting' || previousState === 'disconnected')) {
        // Auto-reconnect if previously in room with secure reconnect token
        const roomCode = store.multiplayerRoom?.room_code;
        const myPlayerId = store.myPlayerId;
        if (roomCode && myPlayerId && this.reconnectToken) {
          console.log('[MultiplayerService] Attempting automatic reconnection to room', roomCode);
          socketClient.send({
            type: 'RECONNECT_ROOM',
            payload: {
              room_code: roomCode,
              player_id: myPlayerId,
              reconnect_token: this.reconnectToken,
            },
          });
        }
      }
      previousState = state;
    };
  }

  public cleanup() {
    if (this.unsubscribeSocket) {
      this.unsubscribeSocket();
      this.unsubscribeSocket = null;
    }
    if (this.scanTimerId !== null) {
      window.clearTimeout(this.scanTimerId);
      this.scanTimerId = null;
    }
    if (this.stopScanTimerId !== null) {
      window.clearTimeout(this.stopScanTimerId);
      this.stopScanTimerId = null;
    }
    soundManager.stopAll();
    this.isInitialized = false;
  }

  public async createRoom(playerName: string, maxPlayers: number = 12, isPublic: boolean = false): Promise<void> {
    await socketClient.ensureConnected();
    const store = useGameStore.getState();
    store.setPlayerName(playerName);

    return new Promise<void>((resolve, reject) => {
      if (this.joinPromiseResolvers) {
        clearTimeout(this.joinPromiseResolvers.timerId);
        this.joinPromiseResolvers = null;
      }
      const timerId = window.setTimeout(() => {
        if (this.joinPromiseResolvers) {
          this.joinPromiseResolvers.reject(new Error('Connection timed out while creating room.'));
          this.joinPromiseResolvers = null;
        }
      }, 8000);
      this.joinPromiseResolvers = { resolve, reject, timerId };

      socketClient.send({
        type: 'CREATE_ROOM',
        payload: {
          player_name: playerName,
          max_players: maxPlayers,
          is_public: isPublic,
        },
      });
    });
  }

  public async joinRoom(roomCode: string, playerName: string): Promise<void> {
    await socketClient.ensureConnected();
    const store = useGameStore.getState();
    store.setPlayerName(playerName);

    return new Promise<void>((resolve, reject) => {
      if (this.joinPromiseResolvers) {
        clearTimeout(this.joinPromiseResolvers.timerId);
        this.joinPromiseResolvers = null;
      }
      const timerId = window.setTimeout(() => {
        if (this.joinPromiseResolvers) {
          this.joinPromiseResolvers.reject(new Error('Connection timed out while joining room.'));
          this.joinPromiseResolvers = null;
        }
      }, 8000);
      this.joinPromiseResolvers = { resolve, reject, timerId };

      socketClient.send({
        type: 'JOIN_ROOM',
        payload: {
          room_code: roomCode.trim().toUpperCase(),
          player_name: playerName,
        },
      });
    });
  }

  public setReady(isReady: boolean) {
    socketClient.send({
      type: 'SET_READY',
      payload: { is_ready: isReady },
    });
  }

  public setRoomVisibility(isPublic: boolean): void {
    if (!socketClient.isConnected) return;
    socketClient.send({
      type: 'SET_ROOM_VISIBILITY',
      payload: { is_public: isPublic },
    });
  }

  public sendFreezeRequest(targetId: string): void {
    if (!socketClient.isConnected) return;
    socketClient.send({
      type: 'FREEZE_REQUEST',
      payload: { target_id: targetId },
    });
  }

  public updatePlayerName(newName: string): void {
    const store = useGameStore.getState();
    store.setPlayerName(newName);

    if (socketClient.isConnected) {
      socketClient.send({
        type: 'UPDATE_NAME',
        payload: { player_name: newName },
      });
    }
  }

  public startMatch() {
    socketClient.send({
      type: 'START_MATCH',
      payload: {},
    });
  }

  public leaveRoom() {
    this.reconnectToken = null;
    this.lastTransformSentTime = 0;
    this.sequence = 0;
    movementDetector.exitRedLight();
    const store = useGameStore.getState();
    // 1. Immediately reset multiplayer state and switch UI to landing screen (instant responsiveness)
    store.resetMultiplayerState();
    store.setScreen('landing');
    store.setActiveModal('none');

    // 2. Clear any active scanning timers
    if (this.scanTimerId) {
      clearTimeout(this.scanTimerId);
      this.scanTimerId = null;
    }
    if (this.stopScanTimerId) {
      clearTimeout(this.stopScanTimerId);
      this.stopScanTimerId = null;
    }
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();

    // 3. Notify backend safely
    if (socketClient.isConnected) {
      socketClient.send({
        type: 'LEAVE_ROOM',
        payload: {},
      });
    }
  }

  public returnToLobby() {
    movementDetector.exitRedLight();
    const store = useGameStore.getState();
    // 1. Reset client match states and return to lobby screen
    store.setScreen('lobby');
    store.setGamePhase('WAITING');
    store.setIsSpectating(false);
    store.setIsGhost(false);
    store.setGhostNotification(null);
    store.setSpectateTargetId(null);
    store.setHasFinished(false);
    store.setStamina(100);
    store.setSpeed(0);
    store.setEliminationReason(null);
    store.setMultiplayerResults(null);
    store.setActiveModal('none');
    store.setIsFrozen(false, 0);
    store.setFreezeCooldownUntil(0);
    store.setCanFreezeTarget(null);
    store.setRemotePlayers({});

    // 2. Clear any active scanning timers
    if (this.scanTimerId) {
      clearTimeout(this.scanTimerId);
      this.scanTimerId = null;
    }
    if (this.stopScanTimerId) {
      clearTimeout(this.stopScanTimerId);
      this.stopScanTimerId = null;
    }
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    soundManager.stopAll();

    // 3. Notify backend that player has returned to lobby
    if (socketClient.isConnected) {
      socketClient.send({
        type: 'RETURN_TO_LOBBY',
        payload: {},
      });
    }
  }

  public requestRematch() {
    const store = useGameStore.getState();
    if (store.screen === 'playing' && store.gamePhase !== 'MATCH_OVER') {
      console.warn('[MultiplayerService] Rematch is only available after the match finishes and players return to the lobby.');
      return;
    }
    socketClient.send({
      type: 'REMATCH_REQUEST',
      payload: {},
    });
  }

  public sendTransform(
    posXOrPos: [number, number, number] | number,
    rotOrY: number,
    speedOrZ: number,
    isMovingOrRot?: number | boolean,
    isRunningOrSpeed?: number | boolean,
    isJumpingOrIsMoving?: boolean,
    isGroundedOrIsRunning?: boolean,
    argJumping?: boolean,
    argGrounded?: boolean
  ) {
    const now = performance.now();
    if (now - this.lastTransformSentTime < this.transformThrottleMs) {
      return;
    }
    this.lastTransformSentTime = now;
    this.sequence++;

    let pos: [number, number, number];
    let rot: number;
    let speed: number;
    let isMoving: boolean;
    let isRunning: boolean;
    let isJumping: boolean;
    let isGrounded: boolean;

    if (Array.isArray(posXOrPos)) {
      pos = [
        Math.round(posXOrPos[0] * 100) / 100,
        Math.round(posXOrPos[1] * 100) / 100,
        Math.round(posXOrPos[2] * 100) / 100,
      ];
      rot = Math.round(rotOrY * 1000) / 1000;
      speed = Math.round(speedOrZ * 100) / 100;
      isMoving = Boolean(isMovingOrRot);
      isRunning = Boolean(isRunningOrSpeed);
      isJumping = Boolean(isJumpingOrIsMoving);
      isGrounded = isGroundedOrIsRunning !== undefined ? Boolean(isGroundedOrIsRunning) : true;
    } else {
      pos = [
        Math.round(posXOrPos * 100) / 100,
        Math.round(rotOrY * 100) / 100,
        Math.round(speedOrZ * 100) / 100,
      ];
      rot = Math.round((isMovingOrRot as number) * 1000) / 1000;
      speed = Math.round((isRunningOrSpeed as number) * 100) / 100;
      isMoving = Boolean(isJumpingOrIsMoving);
      isRunning = Boolean(isGroundedOrIsRunning);
      isJumping = Boolean(argJumping);
      isGrounded = argGrounded !== undefined ? Boolean(argGrounded) : true;
    }

    socketClient.send({
      type: 'PLAYER_UPDATE',
      payload: {
        position: pos,
        rotation: rot,
        speed,
        is_moving: isMoving,
        is_running: isRunning,
        is_jumping: isJumping,
        is_grounded: isGrounded,
        timestamp: now,
        sequence: this.sequence,
        match_generation: this.matchGeneration,
      },
    });
  }

  private handleSocketMessage(data: any) {
    const type = data.type;
    const payload = data.payload || {};
    const store = useGameStore.getState();

    // Guard: Discard all in-flight gameplay events if client is not in multiplayer mode or no room active
    if (store.gameMode !== 'multiplayer' || !store.multiplayerRoom || store.screen === 'landing') {
      if (
        type === 'PLAYER_SNAPSHOTS' ||
        type === 'ROOM_STATE_UPDATE' ||
        type === 'PHASE_CHANGE' ||
        type === 'PLAYER_ELIMINATED' ||
        type === 'GHOST_MODE_ACTIVATED' ||
        type === 'MATCH_OVER' ||
        type === 'PLAYER_FROZEN' ||
        type === 'PLAYER_UNFROZEN' ||
        type === 'PLAYER_JOINED' ||
        type === 'PLAYER_LEFT'
      ) {
        return;
      }
    }

    switch (type) {
      case 'ROOM_JOINED': {
        if (this.joinPromiseResolvers) {
          clearTimeout(this.joinPromiseResolvers.timerId);
          this.joinPromiseResolvers.resolve();
          this.joinPromiseResolvers = null;
        }
        if (payload.reconnect_token) {
          this.reconnectToken = payload.reconnect_token;
        }
        if (payload.match_generation !== undefined) {
          this.matchGeneration = payload.match_generation;
        }
        store.setGameMode('multiplayer');
        store.setMyPlayerId(payload.player_id);
        store.setIsHost(payload.is_host);
        store.setPlayerNumber(payload.player_number || 456);
        store.setMultiplayerRoom(payload.room_state);
        store.setScreen('lobby');
        store.setActiveModal('none');
        break;
      }

      case 'RECONNECTED': {
        if (payload.reconnect_token) {
          this.reconnectToken = payload.reconnect_token;
        }
        if (payload.match_generation !== undefined) {
          this.matchGeneration = payload.match_generation;
        }
        store.setGameMode('multiplayer');
        store.setMyPlayerId(payload.player_id);
        store.setIsHost(payload.is_host);
        store.setPlayerNumber(payload.player_number || 456);
        store.setMultiplayerRoom(payload.room_state);
        store.setGamePhase(payload.game_phase);
        store.setMatchTimeRemaining(payload.match_time_remaining);

        // Sanitize remotePlayers: strictly purge any entry matching reconnected local player
        store.setRemotePlayers((prev) => {
          const next = { ...prev };
          const myId = payload.player_id;
          const myNum = payload.player_number;
          for (const [k, p] of Object.entries(next)) {
            if (k === myId || p.id === myId || (myNum && p.number === myNum)) {
              delete next[k];
            }
          }
          return next;
        });
        if (payload.status === 'eliminated' || payload.status === 'ghost') {
          store.setIsSpectating(true);
          store.setIsGhost(true);
          soundManager.setDollAudioSilenced(true);
          soundManager.stopAll();
        } else if (payload.status === 'finished') {
          store.setHasFinished(true);
        }

        // Restore freeze status upon reconnection
        if (payload.is_frozen && payload.frozen_until) {
          store.setIsFrozen(true, payload.frozen_until);
        } else {
          store.setIsFrozen(false, 0);
        }

        if (payload.room_state.status === 'in_progress' || payload.room_state.status === 'countdown') {
          store.setScreen('playing');
        } else {
          store.setScreen('lobby');
        }

        const isPlayerAlive = payload.status === 'alive';
        if (!isPlayerAlive || payload.room_state.status !== 'in_progress') {
          soundManager.setDollAudioSilenced(true);
          soundManager.stopAll();
        }

        // Mid-match Red Light state restoration on reconnection (DOLL-003) - only for living contestants in arena
        if (isPlayerAlive && payload.game_phase === 'RED_LIGHT') {
          soundManager.stopGreenLightMelody();
          const roomState = payload.room_state;
          const serverNow = payload.server_time || Date.now() / 1000;
          const scanStart = roomState?.scanning_start_time;
          const survEnd = roomState?.surveillance_end_time;
          const localNow = performance.now();

          const elapsedSec = payload.phase_elapsed_seconds ?? (scanStart ? serverNow - (scanStart - GAME_CONFIG.DOLL_TURN_DURATION_SECONDS) : 0);
          const localTurnStart = localNow - (elapsedSec * 1000);
          store.setRedLightTurnStartTime(localTurnStart);
          const watchingDur = survEnd && scanStart ? Math.max(2.5, survEnd - scanStart) : 2.75;
          store.setRedLightWatchingDuration(watchingDur);

          if (scanStart && survEnd) {
            const timeToScan = (scanStart - serverNow) * 1000;
            const timeToSurvEnd = (survEnd - serverNow) * 1000;

            if (serverNow >= scanStart && serverNow < survEnd) {
              // Reconnected during active scanning window
              soundManager.startDollScanningSound();
              if (this.stopScanTimerId) clearTimeout(this.stopScanTimerId);
              this.stopScanTimerId = window.setTimeout(() => {
                this.stopScanTimerId = null;
                soundManager.stopDollScanningSound();
              }, Math.max(0, timeToSurvEnd));
            } else if (serverNow < scanStart) {
              // Reconnected during 0.30s doll turn towards players
              if (this.scanTimerId) clearTimeout(this.scanTimerId);
              this.scanTimerId = window.setTimeout(() => {
                this.scanTimerId = null;
                if (useGameStore.getState().gamePhase === 'RED_LIGHT') {
                  soundManager.startDollScanningSound();
                }
              }, Math.max(0, timeToScan));

              if (this.stopScanTimerId) clearTimeout(this.stopScanTimerId);
              this.stopScanTimerId = window.setTimeout(() => {
                this.stopScanTimerId = null;
                soundManager.stopDollScanningSound();
              }, Math.max(0, timeToSurvEnd));
            } else {
              soundManager.stopDollScanningSound();
            }

            const localScanStart = localNow + timeToScan;
            const gracePer = payload.grace_period !== undefined ? payload.grace_period : 0.0;
            movementDetector.startScanning(localScanStart, watchingDur, gracePer);
          }
        }

        console.log('[MultiplayerService] Reconnected successfully to room', payload.room_state.room_code);
        break;
      }

      case 'ROOM_STATE_UPDATE': {
        // Discard stale room updates if player has left to landing screen
        if (!store.multiplayerRoom || store.screen === 'landing') {
          break;
        }
        if (payload.match_generation !== undefined) {
          this.matchGeneration = payload.match_generation;
        }
        store.setMultiplayerRoom(payload);
        if (payload.host_id) {
          store.setIsHost(payload.host_id === store.myPlayerId);
        }
        break;
      }

      case 'PLAYER_JOINED': {
        if (store.multiplayerRoom && store.screen !== 'landing') {
          store.setMultiplayerRoom(payload.room_state);
          if (payload.room_state?.host_id) {
            store.setIsHost(payload.room_state.host_id === store.myPlayerId);
          }
        }
        break;
      }

      case 'PLAYER_LEFT': {
        if (store.multiplayerRoom && store.screen !== 'landing') {
          store.setMultiplayerRoom(payload.room_state);
        }
        if (payload.new_host_id) {
          store.setIsHost(payload.new_host_id === store.myPlayerId);
        }
        // Remove from remote players map if present
        if (payload.player_id) {
          store.setRemotePlayers((prev) => {
            const next = { ...prev };
            delete next[payload.player_id];
            return next;
          });
        }
        break;
      }

      case 'ROOM_LEFT': {
        if (store.screen === 'lobby') {
          store.setScreen('landing');
        }
        store.setMultiplayerRoom(null);
        break;
      }

      case 'MATCH_STARTING': {
        this.sequence = 0;
        this.lastTransformSentTime = 0;
        if (payload.match_generation !== undefined) {
          if (payload.match_generation < this.matchGeneration) {
            console.warn(`[Multiplayer] Dropping stale MATCH_STARTING from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
            break;
          }
          this.matchGeneration = payload.match_generation;
        }
        movementDetector.exitRedLight();
        soundManager.stopAll();
        soundManager.setDollAudioSilenced(false);
        store.setGameMode('multiplayer');
        store.setScreen('playing');
        store.setGamePhase('COUNTDOWN');
        store.setCountdownSeconds(payload.countdown_seconds);
        store.setDistanceToFinish(GAME_CONFIG.START_Z - GAME_CONFIG.FINISH_LINE_Z);
        const myNumber = store.playerNumber || 1;
        const spawnX = Number((((myNumber - 1) % 16 - 7.5) * 3.6).toFixed(2));
        store.setPlayerPosition([spawnX, 0, GAME_CONFIG.START_Z]);
        store.setStamina(100);
        store.setSpeed(0);
        store.setIsSpectating(false);
        store.setIsGhost(false);
        store.setGhostNotification(null);
        store.setSpectateTargetId(null);
        store.setHasFinished(false);
        store.setEliminationReason(null);
        store.setMatchStats(null);
        store.setMultiplayerResults(null);
        store.setActiveModal('none');

        // Line up all contestants on the starting line with authoritative spawn coordinates
        const initialRemotes: Record<string, any> = {};
        const myId = store.myPlayerId;
        const myNum = store.playerNumber;
        if (store.multiplayerRoom?.players) {
          for (const p of store.multiplayerRoom.players) {
            if (p.id !== myId && (!myNum || p.number !== myNum)) {
              const pNum = p.number || 1;
              const pSpawnX = Number((((pNum - 1) % 16 - 7.5) * 3.6).toFixed(2));
              initialRemotes[p.id] = {
                id: p.id,
                name: p.name,
                number: pNum,
                position: [pSpawnX, 0, GAME_CONFIG.START_Z],
                rotation: Math.PI,
                speed: 0,
                is_moving: false,
                is_running: false,
                is_jumping: false,
                status: 'alive',
                finish_rank: null,
                is_frozen: false,
                timestamp: performance.now(),
              };
            }
          }
        }
        if (Array.isArray(payload.snapshots)) {
          const now = performance.now();
          for (const snap of payload.snapshots) {
            if (snap.id !== myId && (!myNum || snap.number !== myNum)) {
              initialRemotes[snap.id] = {
                id: snap.id,
                name: snap.name,
                number: snap.number,
                position: snap.position || [0, 0, GAME_CONFIG.START_Z],
                rotation: snap.rotation ?? Math.PI,
                speed: snap.speed ?? 0,
                is_moving: snap.is_moving ?? false,
                is_running: snap.is_running ?? false,
                is_jumping: snap.is_jumping ?? false,
                status: snap.status ?? 'alive',
                finish_rank: snap.finish_rank ?? null,
                is_frozen: snap.is_frozen ?? false,
                timestamp: now,
              };
            }
          }
        }
        store.setRemotePlayers(initialRemotes);

        soundManager.playCountdownBeep(payload.countdown_seconds === 0);
        break;
      }

      case 'MATCH_PHASE_CHANGE': {
        if (payload.match_generation !== undefined) {
          if (payload.match_generation < this.matchGeneration) {
            console.warn(`[Multiplayer] Dropping stale MATCH_PHASE_CHANGE from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
            break;
          }
          this.matchGeneration = payload.match_generation;
        }
        const nextPhase = payload.phase;
        store.setGamePhase(nextPhase);

        if (this.scanTimerId !== null) {
          window.clearTimeout(this.scanTimerId);
          this.scanTimerId = null;
        }
        if (this.stopScanTimerId !== null) {
          window.clearTimeout(this.stopScanTimerId);
          this.stopScanTimerId = null;
        }

        // If player is dead, spectating, in ghost mode, or already in the lobby:
        // Do NOT trigger any doll audio, scanning sounds, or audio timers for this eliminated player!
        const isDeadOrLobby =
          store.screen === 'lobby' ||
          store.isGhost ||
          store.isSpectating ||
          store.gamePhase === 'PLAYER_ELIMINATED' ||
          store.gamePhase === 'TIME_UP';

        if (isDeadOrLobby) {
          soundManager.setDollAudioSilenced(true);
          soundManager.stopAll();
          break;
        }

        if (nextPhase === 'GREEN_LIGHT') {
          soundManager.stopDollScanningSound();
          movementDetector.exitRedLight();
          soundManager.startGreenLightMelody(payload.playback_rate);
        } else if (nextPhase === 'RED_LIGHT') {
          soundManager.stopGreenLightMelody();
          soundManager.stopDollScanningSound();
          soundManager.playRedLightAlert();
          
          const redLightStartLocal = performance.now();
          store.setRedLightTurnStartTime(redLightStartLocal);
          
          const turnDur = payload.turn_duration ?? GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 0.30s (300ms)
          const gracePer = payload.grace_period !== undefined ? payload.grace_period : 0.0; // 0.0s in multiplayer: scanning sound and detection arm simultaneously
          const watchingDur = payload.watching_duration || 2.75;
          store.setRedLightWatchingDuration(watchingDur);

          // Calculate authoritative scanning start timestamp as the single source of truth for grace period
          let scanDelayMs = turnDur * 1000;
          if (payload.scanning_start_time && payload.server_time) {
            const timeUntilScan = (payload.scanning_start_time - payload.server_time) * 1000;
            scanDelayMs = Math.max(0, timeUntilScan);
          }
          const scanningStartTimestamp = redLightStartLocal + scanDelayMs;

          // 1. Arm movement detector anchored strictly on scanningStartTimestamp
          // Detection remains DISABLED before scanning start and for the first 150ms of scanning.
          // Detection activates at scanningStartTimestamp + 150ms and disables when surveillance ends.
          movementDetector.startScanning(
            scanningStartTimestamp,
            watchingDur,
            gracePer
          );

          // 2. Schedule scanning sound to start immediately when doll finishes 0.30s turn
          this.scanTimerId = window.setTimeout(() => {
            this.scanTimerId = null;
            if (useGameStore.getState().gamePhase === 'RED_LIGHT') {
              soundManager.startDollScanningSound();
            }
          }, scanDelayMs);

          // 3. Schedule scanning sound to stop immediately at exact surveillance-end timestamp
          const totalSurveillanceMs = scanDelayMs + watchingDur * 1000;
          this.stopScanTimerId = window.setTimeout(() => {
            this.stopScanTimerId = null;
            soundManager.stopDollScanningSound();
          }, totalSurveillanceMs);
        }
        break;
      }

      case 'PLAYER_SNAPSHOTS': {
        if (store.gameMode !== 'multiplayer' || !store.multiplayerRoom || store.screen === 'landing' || store.screen === 'lobby') {
          break;
        }
        if (payload.match_generation !== undefined) {
          if (payload.match_generation < this.matchGeneration) {
            break;
          }
          if (payload.match_generation > this.matchGeneration) {
            this.matchGeneration = payload.match_generation;
          }
        }

        const now = performance.now();
        const snapshots = payload.snapshots || [];
        store.setMatchTimeRemaining(payload.match_time_remaining || store.matchTimeRemaining);

        const currentRemote: Record<string, RemotePlayerState> = {};
        const myId = store.myPlayerId;
        const myNum = store.playerNumber;
        for (const snap of snapshots) {
          if (snap.id === myId || (myNum && snap.number === myNum)) {
            // Authoritative server state reconciliation for local player freeze status
            if (!snap.is_frozen && store.isFrozen) {
              store.setIsFrozen(false, 0);
            }
            continue;
          }
          currentRemote[snap.id] = {
            id: snap.id,
            name: snap.name,
            number: snap.number,
            position: snap.position,
            rotation: snap.rotation,
            speed: snap.speed,
            is_moving: snap.is_moving,
            is_running: snap.is_running,
            is_jumping: snap.is_jumping,
            status: snap.status,
            finish_rank: snap.finish_rank,
            is_frozen: snap.is_frozen ?? false,
            timestamp: now,
          };
        }
        store.setRemotePlayers(currentRemote);
        break;
      }

      case 'PLAYER_ELIMINATED': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          console.warn(`[Multiplayer] Dropping stale PLAYER_ELIMINATED from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
          break;
        }
        const targetPos: [number, number, number] = payload.elimination_position
          ? [payload.elimination_position[0], payload.elimination_position[1], payload.elimination_position[2]]
          : (payload.player_id === store.myPlayerId
              ? store.playerPosition
              : (store.remotePlayers[payload.player_id]?.position || [0, 0, 0]));

        const shotOrigin: [number, number, number] = payload.shot_origin
          ? [payload.shot_origin[0], payload.shot_origin[1], payload.shot_origin[2]]
          : [0.0, 4.2, GAME_CONFIG.DOLL_Z + 0.8];

        store.triggerSniperShot(targetPos, shotOrigin);
        soundManager.playEliminationSound();

        const isLocalPlayer = payload.player_id === store.myPlayerId || (store.playerNumber && payload.player_number === store.playerNumber);
        if (isLocalPlayer) {
          // Local player eliminated: set phase and reason, stop chant, but do NOT set isGhost yet!
          // Ghost mode activates when GHOST_MODE_ACTIVATED is received from server after collapse
          store.setGamePhase('PLAYER_ELIMINATED');
          store.setEliminationReason(payload.reason);
          store.setSpeed(0);
          soundManager.setDollAudioSilenced(true);
          soundManager.stopGreenLightMelody();
          soundManager.stopDollScanningSound();
          if (this.scanTimerId !== null) {
            window.clearTimeout(this.scanTimerId);
            this.scanTimerId = null;
          }
          if (this.stopScanTimerId !== null) {
            window.clearTimeout(this.stopScanTimerId);
            this.stopScanTimerId = null;
          }
        } else {
          // Remote player eliminated: set status to 'eliminated' so collapse animation plays
          store.setRemotePlayers((prev) => {
            if (!prev[payload.player_id]) return prev;
            return {
              ...prev,
              [payload.player_id]: {
                ...prev[payload.player_id],
                status: 'eliminated',
              },
            };
          });
        }
        break;
      }

      case 'GHOST_MODE_ACTIVATED': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          console.warn(`[Multiplayer] Dropping stale GHOST_MODE_ACTIVATED from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
          break;
        }
        // Guard: Only activate Ghost Mode if client is actively playing and in an eliminated or time_up phase
        const isEliminatedPhase = store.gamePhase === 'PLAYER_ELIMINATED' || store.gamePhase === 'TIME_UP';
        if (store.screen !== 'playing' || !isEliminatedPhase) {
          console.warn(`[Multiplayer] Stale GHOST_MODE_ACTIVATED ignored in screen ${store.screen}, phase ${store.gamePhase}`);
          break;
        }

        const isLocalPlayer = payload.player_id === store.myPlayerId || (store.playerNumber && payload.player_number === store.playerNumber);
        if (isLocalPlayer) {
          soundManager.setDollAudioSilenced(true);
          soundManager.stopAll();
          if (this.scanTimerId !== null) {
            window.clearTimeout(this.scanTimerId);
            this.scanTimerId = null;
          }
          if (this.stopScanTimerId !== null) {
            window.clearTimeout(this.stopScanTimerId);
            this.stopScanTimerId = null;
          }
          store.setIsGhost(true);
          store.setIsSpectating(true);
          store.setGhostNotification('ELIMINATED — GHOST MODE ACTIVATED');
        } else {
          store.setRemotePlayers((prev) => {
            if (!prev[payload.player_id]) return prev;
            return {
              ...prev,
              [payload.player_id]: {
                ...prev[payload.player_id],
                status: 'ghost',
                position: payload.position
                  ? [payload.position[0], payload.position[1] || 2.5, payload.position[2]]
                  : prev[payload.player_id].position,
              },
            };
          });
        }
        break;
      }

      case 'PLAYER_FINISHED': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          console.warn(`[Multiplayer] Dropping stale PLAYER_FINISHED from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
          break;
        }
        const isLocalPlayer = payload.player_id === store.myPlayerId || (store.playerNumber && payload.player_number === store.playerNumber);
        if (isLocalPlayer) {
          store.setGamePhase('PLAYER_WON');
          store.setHasFinished(true);
        } else {
          store.setRemotePlayers((prev) => {
            if (!prev[payload.player_id]) return prev;
            return {
              ...prev,
              [payload.player_id]: {
                ...prev[payload.player_id],
                status: 'finished',
                finish_rank: payload.rank,
              },
            };
          });
        }
        break;
      }

      case 'MATCH_ENDED': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          console.warn(`[Multiplayer] Dropping stale MATCH_ENDED from gen ${payload.match_generation} (current: ${this.matchGeneration})`);
          break;
        }
        if (this.scanTimerId !== null) {
          window.clearTimeout(this.scanTimerId);
          this.scanTimerId = null;
        }
        if (this.stopScanTimerId !== null) {
          window.clearTimeout(this.stopScanTimerId);
          this.stopScanTimerId = null;
        }
        soundManager.setDollAudioSilenced(true);
        soundManager.stopAll();
        store.setGamePhase('MATCH_OVER');
        store.setMultiplayerResults(payload);
        if (store.screen !== 'lobby') {
          store.setActiveModal('multiplayerResults');
        }
        break;
      }

      case 'ROOM_RESET': {
        this.sequence = 0;
        this.lastTransformSentTime = 0;
        if (payload.match_generation !== undefined) {
          this.matchGeneration = payload.match_generation;
        }
        if (this.scanTimerId !== null) {
          window.clearTimeout(this.scanTimerId);
          this.scanTimerId = null;
        }
        if (this.stopScanTimerId !== null) {
          window.clearTimeout(this.stopScanTimerId);
          this.stopScanTimerId = null;
        }
        soundManager.setDollAudioSilenced(true);
        soundManager.stopAll();
        store.setMultiplayerRoom(payload);
        if (payload.host_id) {
          store.setIsHost(payload.host_id === store.myPlayerId);
        }
        store.setScreen('lobby');
        store.setGamePhase('WAITING');
        store.setIsSpectating(false);
        store.setIsGhost(false);
        store.setGhostNotification(null);
        store.setSpectateTargetId(null);
        store.setHasFinished(false);
        store.setStamina(100);
        store.setSpeed(0);
        store.setEliminationReason(null);
        store.setDistanceToFinish(GAME_CONFIG.START_Z - GAME_CONFIG.FINISH_LINE_Z);
        store.setRemotePlayers({});
        store.setMultiplayerResults(null);
        store.setActiveModal('none');
        store.setIsFrozen(false, 0);
        store.setFreezeCooldownUntil(0);
        store.setCanFreezeTarget(null);
        break;
      }

      case 'PLAYER_FROZEN': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          break;
        }
        const myId = store.myPlayerId;
        if (payload.target_id === myId) {
          store.setIsFrozen(true, payload.frozen_until);
        }
        if (payload.attacker_id === myId) {
          store.setFreezeCooldownUntil(performance.now() + 15000);
        }
        store.setRemotePlayers((prev) => {
          if (!prev[payload.target_id]) return prev;
          return {
            ...prev,
            [payload.target_id]: {
              ...prev[payload.target_id],
              is_frozen: true,
            },
          };
        });
        break;
      }

      case 'PLAYER_UNFROZEN': {
        if (payload.match_generation !== undefined && payload.match_generation < this.matchGeneration) {
          break;
        }
        const myId = store.myPlayerId;
        if (payload.target_id === myId) {
          store.setIsFrozen(false, 0);
        }
        store.setRemotePlayers((prev) => {
          if (!prev[payload.target_id]) return prev;
          return {
            ...prev,
            [payload.target_id]: {
              ...prev[payload.target_id],
              is_frozen: false,
            },
          };
        });
        break;
      }



      case 'ERROR': {
        const errorMsg = payload.message || "Room doesn't exist.";
        console.warn('[Multiplayer Error]', errorMsg);
        if (this.joinPromiseResolvers) {
          clearTimeout(this.joinPromiseResolvers.timerId);
          this.joinPromiseResolvers.reject(new Error(errorMsg));
          this.joinPromiseResolvers = null;
        }
        break;
      }
    }
  }
}

export const multiplayerService = new MultiplayerService();
