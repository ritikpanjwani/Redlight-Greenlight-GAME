import { GAME_CONFIG, getRandomRange } from './gameConfig.ts';
import { soundManager } from './audioManager';
import { movementDetector } from './movementDetector';
import { useGameStore } from '../store/useGameStore';

class GameEngine {
  private phaseTimerId: number | null = null;
  private scanTimerId: number | null = null;
  private stopScanTimerId: number | null = null;
  private countdownIntervalId: number | null = null;
  private matchTimerIntervalId: number | null = null;

  private matchRemainingSeconds: number = GAME_CONFIG.MATCH_DURATION_SECONDS;
  private isEngineRunning: boolean = false;
  private greenPhasesSurvived: number = 0;
  private ghostTimeoutId: number | null = null;

  /**
   * Initializes and starts a new match
   */
  public startNewMatch() {
    this.cleanup();
    this.isEngineRunning = true;
    this.greenPhasesSurvived = 0;
    this.matchRemainingSeconds = GAME_CONFIG.MATCH_DURATION_SECONDS;

    // Reset store state and ensure pure singleplayer state isolation
    const store = useGameStore.getState();
    store.resetMultiplayerState();
    store.setGamePhase('COUNTDOWN');
    store.setMatchTimeRemaining(this.matchRemainingSeconds);
    store.setCountdownSeconds(GAME_CONFIG.PRE_GAME_COUNTDOWN_SECONDS);
    store.setPlayerPosition([0, 0, GAME_CONFIG.START_Z]);
    store.setStamina(100);
    store.setSpeed(0);
    store.setDistanceToFinish(GAME_CONFIG.START_Z - GAME_CONFIG.FINISH_LINE_Z);
    store.setHasFinished(false);
    store.setEliminationReason(null);
    store.setIsGhost(false);
    store.setIsSpectating(false);
    store.setGhostNotification(null);
    store.setSpectateTargetId(null);

    movementDetector.reset();
    soundManager.setDollAudioSilenced(false);
    soundManager.stopAll();

    // Begin 3, 2, 1 Countdown
    this.runCountdown(GAME_CONFIG.PRE_GAME_COUNTDOWN_SECONDS);
  }

  /**
   * Pre-game countdown handler
   */
  private runCountdown(secondsLeft: number) {
    const store = useGameStore.getState();
    store.setCountdownSeconds(secondsLeft);
    soundManager.playCountdownBeep(secondsLeft === 0);

    if (secondsLeft <= 0) {
      // Countdown finished -> Start First Green Light and Match Timer!
      this.beginActiveMatch();
      return;
    }

    this.countdownIntervalId = window.setTimeout(() => {
      if (!this.isEngineRunning) return;
      this.runCountdown(secondsLeft - 1);
    }, 1000);
  }

  /**
   * Starts the 5-minute match timer and kicks off GREEN LIGHT
   */
  private beginActiveMatch() {
    this.startMatchTimer();
    this.transitionToGreenLight();
  }

  /**
   * Match countdown timer ticker (5:00 countdown)
   */
  private startMatchTimer() {
    if (this.matchTimerIntervalId) clearInterval(this.matchTimerIntervalId);

    this.matchTimerIntervalId = window.setInterval(() => {
      if (!this.isEngineRunning) return;

      const store = useGameStore.getState();
      const currentPhase = store.gamePhase;

      // Only tick if match is actively in progress
      if (currentPhase !== 'GREEN_LIGHT' && currentPhase !== 'RED_LIGHT') {
        return;
      }

      this.matchRemainingSeconds = Math.max(0, this.matchRemainingSeconds - 0.2);
      store.setMatchTimeRemaining(this.matchRemainingSeconds);

      if (this.matchRemainingSeconds <= 0) {
        this.triggerTimeUp();
      }
    }, 200);
  }

  /**
   * Transitions to GREEN LIGHT phase
   */
  public transitionToGreenLight() {
    if (!this.isEngineRunning) return;

    this.clearPhaseTimer();
    soundManager.stopDollScanningSound();
    const store = useGameStore.getState();
    store.setGamePhase('GREEN_LIGHT');
    movementDetector.exitRedLight();

    // Randomize Phrase 2 playback rate between 0.75x and 1.75x [0.75, 1.0, 1.25, 1.50, 1.75]
    // Phrase 1 ("Mugunghwa kkochi") is always 1.0x (2.08s)
    // Phrase 2 ("pieot seumnida") is 2.36s / rate
    // The supplied recording plays exactly ONCE per Green Light cycle
    const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
    const phrase2Rate = presets[Math.floor(Math.random() * presets.length)];

    // Exact duration for one complete two-phrase playback
    const singingDuration =
      GAME_CONFIG.AUDIO.LINE_1_DURATION_SEC +
      (GAME_CONFIG.AUDIO.LINE_2_BASE_DURATION_SEC / phrase2Rate);
    const duration = Math.round(singingDuration * 100) / 100;

    // Start single melody playback with callback when song finishes
    soundManager.startGreenLightMelody(phrase2Rate, () => {
      if (!this.isEngineRunning) return;
      if (useGameStore.getState().gamePhase === 'GREEN_LIGHT') {
        this.greenPhasesSurvived++;
        this.transitionToRedLight();
      }
    });

    this.phaseTimerId = window.setTimeout(() => {
      if (!this.isEngineRunning) return;
      if (useGameStore.getState().gamePhase === 'GREEN_LIGHT') {
        this.greenPhasesSurvived++;
        this.transitionToRedLight();
      }
    }, duration * 1000);
  }

  /**
   * Transitions to RED LIGHT phase
   */
  public transitionToRedLight() {
    if (!this.isEngineRunning) return;

    this.clearPhaseTimer();
    const now = performance.now();
    const store = useGameStore.getState();
    store.setGamePhase('RED_LIGHT');
    store.setRedLightTurnStartTime(now);

    // Immediately stop singing, ensure scanning sound is quiet during turn, and sound alarm cue
    soundManager.stopGreenLightMelody();
    soundManager.stopDollScanningSound();
    soundManager.playRedLightAlert();

    // Watching surveillance window strictly between 2.5 and 3.0 seconds (target average: 2.75s)
    const watchingDuration = getRandomRange(
      GAME_CONFIG.DOLL_WATCHING_MIN_SECONDS,
      GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS
    );
    const clampedWatching = Math.min(
      GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS,
      Math.max(GAME_CONFIG.DOLL_WATCHING_MIN_SECONDS, watchingDuration)
    );
    store.setRedLightWatchingDuration(clampedWatching);

    // Complete Red Light period = turn (0.30s) + surveillance (2.5–3.0s) + turn away (0.40s)
    const totalRedDuration =
      GAME_CONFIG.DOLL_TURN_DURATION_SECONDS +
      clampedWatching +
      GAME_CONFIG.DOLL_TURN_AWAY_DURATION_SECONDS;

    // 1. Scanning-start timestamp is the single source of truth for the 150ms grace period
    const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 0.30s (300ms)
    const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 0.15s (150ms)
    const scanningStart = now + turnDuration * 1000; // t = 0.30s

    // Configure movement detector anchored on scanningStart
    // Detection remains DISABLED before scanning starts (t < 0.30s) and during the first 150ms of scanning (t < 0.45s)
    // Detection activates at t = 0.45s and disables when surveillance ends (t = scanningStart + clampedWatching)
    movementDetector.startScanning(scanningStart, clampedWatching, gracePeriod);

    // 2. Schedule electronic scanning sound to start immediately when doll finishes turning (at t = 0.30s)
    this.scanTimerId = window.setTimeout(() => {
      this.scanTimerId = null;
      if (!this.isEngineRunning) return;
      const currentPhase = useGameStore.getState().gamePhase;
      if (currentPhase === 'RED_LIGHT') {
        soundManager.startDollScanningSound();
      }
    }, turnDuration * 1000);

    // 3. Schedule scanning sound to stop immediately at the exact surveillance-end timestamp
    this.stopScanTimerId = window.setTimeout(() => {
      this.stopScanTimerId = null;
      if (!this.isEngineRunning) return;
      soundManager.stopDollScanningSound();
    }, (turnDuration + clampedWatching) * 1000);

    // 4. Transition to Green Light when doll finishes 0.40s turn away
    this.phaseTimerId = window.setTimeout(() => {
      this.phaseTimerId = null;
      if (!this.isEngineRunning) return;
      soundManager.stopDollScanningSound();
      this.transitionToGreenLight();
    }, totalRedDuration * 1000);
  }

  /**
   * Eliminates player due to movement detection violation
   */
  public eliminatePlayer(reason: string) {
    if (!this.isEngineRunning) return;

    const store = useGameStore.getState();
    if (store.gamePhase === 'PLAYER_ELIMINATED' || store.gamePhase === 'PLAYER_WON') {
      return; // Already resolved
    }

    this.clearPhaseTimer();
    this.stopMatchTimer();

    store.setGamePhase('PLAYER_ELIMINATED');
    store.setEliminationReason(reason);
    store.setSpeed(0);

    store.triggerSniperShot(store.playerPosition, [0.0, 4.2, GAME_CONFIG.DOLL_Z + 0.8]);
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    soundManager.playEliminationSound();

    // Transition to Ghost Mode after natural collapse animation completes (1.4s)
    if (this.ghostTimeoutId) clearTimeout(this.ghostTimeoutId);
    this.ghostTimeoutId = window.setTimeout(() => {
      this.ghostTimeoutId = null;
      const current = useGameStore.getState();
      if (current.gamePhase === 'PLAYER_ELIMINATED' && this.isEngineRunning && current.screen === 'playing') {
        current.setIsGhost(true);
        current.setIsSpectating(true);
        current.setGhostNotification('ELIMINATED — GHOST MODE ACTIVATED');
      }
    }, 1400);

    // Record stats
    const elapsed = GAME_CONFIG.MATCH_DURATION_SECONDS - this.matchRemainingSeconds;
    store.setMatchStats({
      elapsedSeconds: elapsed,
      distanceRemaining: store.distanceToFinish,
      peakSpeed: store.peakSpeed,
      averageSpeed: Math.max(0.1, (GAME_CONFIG.START_Z - store.playerPosition[2]) / Math.max(1, elapsed)),
      eliminationReason: reason,
      greenPhasesSurvived: this.greenPhasesSurvived,
    });
  }

  /**
   * Handles player reaching finish line safely
   */
  public winMatch() {
    if (!this.isEngineRunning) return;

    const store = useGameStore.getState();
    if (store.gamePhase === 'PLAYER_WON' || store.gamePhase === 'PLAYER_ELIMINATED') {
      return;
    }

    this.clearPhaseTimer();
    this.stopMatchTimer();

    store.setGamePhase('PLAYER_WON');
    store.setHasFinished(true);
    store.setSpeed(0);

    // Stop all audio immediately upon winning (no separate musical fanfare per Phase 2.3)
    soundManager.stopAll();

    const elapsed = GAME_CONFIG.MATCH_DURATION_SECONDS - this.matchRemainingSeconds;
    store.setMatchStats({
      elapsedSeconds: elapsed,
      distanceRemaining: 0,
      peakSpeed: store.peakSpeed,
      averageSpeed: Math.max(0.1, (GAME_CONFIG.START_Z - GAME_CONFIG.FINISH_LINE_Z) / Math.max(1, elapsed)),
      greenPhasesSurvived: this.greenPhasesSurvived,
    });
  }

  /**
   * Handles match timer expiring (5 minutes elapsed)
   */
  public triggerTimeUp() {
    if (!this.isEngineRunning) return;

    const store = useGameStore.getState();
    if (store.gamePhase === 'PLAYER_WON' || store.gamePhase === 'PLAYER_ELIMINATED') {
      return;
    }

    this.clearPhaseTimer();
    this.stopMatchTimer();

    store.setGamePhase('TIME_UP');
    store.setSpeed(0);

    store.triggerSniperShot(store.playerPosition, [0.0, 4.2, GAME_CONFIG.DOLL_Z + 0.8]);
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    soundManager.playEliminationSound();

    // Transition to Ghost Mode after natural collapse animation completes (1.4s)
    if (this.ghostTimeoutId) clearTimeout(this.ghostTimeoutId);
    this.ghostTimeoutId = window.setTimeout(() => {
      this.ghostTimeoutId = null;
      const current = useGameStore.getState();
      if (current.gamePhase === 'TIME_UP' && this.isEngineRunning && current.screen === 'playing') {
        current.setIsGhost(true);
        current.setIsSpectating(true);
        current.setGhostNotification('TIME EXPIRED — GHOST MODE ACTIVATED');
      }
    }, 1400);

    store.setMatchStats({
      elapsedSeconds: GAME_CONFIG.MATCH_DURATION_SECONDS,
      distanceRemaining: store.distanceToFinish,
      peakSpeed: store.peakSpeed,
      averageSpeed: Math.max(0.1, (GAME_CONFIG.START_Z - store.playerPosition[2]) / GAME_CONFIG.MATCH_DURATION_SECONDS),
      eliminationReason: 'Three-minute match time expired before reaching safe zone.',
      greenPhasesSurvived: this.greenPhasesSurvived,
    });
  }

  private clearPhaseTimer() {
    if (this.phaseTimerId) {
      clearTimeout(this.phaseTimerId);
      this.phaseTimerId = null;
    }
    if (this.scanTimerId) {
      clearTimeout(this.scanTimerId);
      this.scanTimerId = null;
    }
    if (this.stopScanTimerId) {
      clearTimeout(this.stopScanTimerId);
      this.stopScanTimerId = null;
    }
  }

  private stopMatchTimer() {
    if (this.matchTimerIntervalId) {
      clearInterval(this.matchTimerIntervalId);
      this.matchTimerIntervalId = null;
    }
  }

  /**
   * Completely resets engine, stopping all audio, timers, and callbacks
   */
  public cleanup() {
    this.isEngineRunning = false;
    this.clearPhaseTimer();
    this.stopMatchTimer();
    if (this.countdownIntervalId) {
      clearTimeout(this.countdownIntervalId);
      this.countdownIntervalId = null;
    }
    if (this.ghostTimeoutId) {
      clearTimeout(this.ghostTimeoutId);
      this.ghostTimeoutId = null;
    }
    soundManager.setDollAudioSilenced(true);
    soundManager.stopAll();
    movementDetector.reset();
  }
}

export const gameEngine = new GameEngine();
