import { GAME_CONFIG } from './gameConfig.ts';

export interface MovementSample {
  x: number;
  y: number;
  z: number;
  speed: number;
  hasInput: boolean;
  timestamp: number;
}

export interface DetectionResult {
  isMoving: boolean;
  violation: boolean;
  isDetectionArmed: boolean;
  reason?: string;
  measuredSpeed: number;
  displacement: number;
}

export class MovementDetector {
  private lastPosition: { x: number; z: number } | null = null;
  private scanningStartTime: number = 0;
  private detectionActiveTime: number = 0;
  private surveillanceEndTime: number = 0;
  private isInRedLight: boolean = false;

  /**
   * Primary entry point when surveillance scanning begins.
   * The scanning-start timestamp is the single source of truth for the 150ms grace period.
   *
   * @param scanStartTime Exact timestamp when scanning sound starts (t = 0.30s)
   * @param watchingDurationSeconds Total surveillance duration (2.5s - 3.0s, measured from scanning start)
   * @param gracePeriodSeconds Grace period duration (strictly 0.15s / 150ms after scanning starts)
   */
  public startScanning(
    scanStartTime: number = performance.now(),
    watchingDurationSeconds: number = GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS,
    gracePeriodSeconds: number = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS
  ) {
    this.isInRedLight = true;
    this.scanningStartTime = scanStartTime;
    // Movement detection remains DISABLED for exactly 0.15 seconds after scanning starts (activates at t = 0.45s)
    this.detectionActiveTime = scanStartTime + gracePeriodSeconds * 1000;
    // Total surveillance continues for 2.5–3.0s measured from scanning start (disables immediately when surveillance ends)
    this.surveillanceEndTime = scanStartTime + watchingDurationSeconds * 1000;
    this.lastPosition = null; // Baseline reset
  }

  /**
   * Convenience wrapper called at the start of RED LIGHT phase (t = 0.00s).
   * Projects scanning-start timestamp at t = 0.30s (after doll finishes turning towards players).
   */
  public enterRedLight(
    timestamp: number = performance.now(),
    turnDurationSeconds: number = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS,
    watchingDurationSeconds: number = GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS,
    gracePeriodSeconds: number = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS
  ) {
    const scanStartTime = timestamp + turnDurationSeconds * 1000;
    this.startScanning(scanStartTime, watchingDurationSeconds, gracePeriodSeconds);
  }

  /**
   * Called when exiting RED LIGHT phase back to GREEN LIGHT.
   * Completely clears all detection state and timers.
   */
  public exitRedLight() {
    this.isInRedLight = false;
    this.lastPosition = null;
    this.scanningStartTime = 0;
    this.detectionActiveTime = 0;
    this.surveillanceEndTime = 0;
  }

  /**
   * Timestamp queries for external verification and synchronization
   */
  public getScanningStartTime(): number {
    return this.scanningStartTime;
  }

  public getDetectionActiveTime(): number {
    return this.detectionActiveTime;
  }

  public getSurveillanceEndTime(): number {
    return this.surveillanceEndTime;
  }

  /**
   * Checks whether the scanning sound period is currently active
   */
  public isScanning(timestamp: number = performance.now()): boolean {
    return (
      this.isInRedLight &&
      this.scanningStartTime > 0 &&
      timestamp >= this.scanningStartTime &&
      (this.surveillanceEndTime === 0 || timestamp < this.surveillanceEndTime)
    );
  }

  /**
   * Checks whether movement detection is currently armed
   * Detection is armed strictly between detectionActiveTime (scanStartTime + 150ms) and surveillanceEndTime
   */
  public isArmed(timestamp: number = performance.now()): boolean {
    return (
      this.isInRedLight &&
      this.detectionActiveTime > 0 &&
      timestamp >= this.detectionActiveTime &&
      (this.surveillanceEndTime === 0 || timestamp < this.surveillanceEndTime)
    );
  }

  /**
   * Evaluates current player sample against movement constraints.
   *
   * Sequence rules:
   * 1. Disabled before scanning starts (doll turning towards players, t < 0.30s).
   * 2. Disabled during the first 150ms of scanning (settling grace window, t < 0.45s).
   * 3. Activates at t = 0.45s (scanStartTime + 150ms) for the remaining surveillance duration.
   * 4. Disables immediately when surveillance ends (t >= surveillanceEndTime).
   *
   * @param sample Current position, speed, input, and timestamp
   * @returns DetectionResult indicating movement status and violation condition
   */
  public evaluate(sample: MovementSample): DetectionResult {
    const now = sample.timestamp;

    // Track displacement from last recorded position
    let displacement = 0;
    if (this.lastPosition !== null) {
      const dx = sample.x - this.lastPosition.x;
      const dz = sample.z - this.lastPosition.z;
      displacement = Math.hypot(dx, dz);
    }
    this.lastPosition = { x: sample.x, z: sample.z };

    const hasVelocity = sample.speed > GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD;
    const hasDisplacement = displacement > GAME_CONFIG.MOVEMENT_DISPLACEMENT_THRESHOLD;
    const isMoving = hasVelocity || hasDisplacement;

    // If not in RED_LIGHT, no violation can occur
    if (!this.isInRedLight) {
      return {
        isMoving,
        violation: false,
        isDetectionArmed: false,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    // Single source of truth evaluation:
    // Detection is armed ONLY after scanning starts + 150ms grace period,
    // and BEFORE surveillance window ends.
    const isDetectionArmed =
      this.scanningStartTime > 0 &&
      now >= this.detectionActiveTime &&
      (this.surveillanceEndTime === 0 || now < this.surveillanceEndTime);

    if (!isDetectionArmed) {
      return {
        isMoving,
        violation: false,
        isDetectionArmed: false,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    // ACTIVE SURVEILLANCE WINDOW: Doll is watching and grace period has elapsed!
    // If movement continues or starts now -> VIOLATION!
    if (hasVelocity || (hasDisplacement && sample.hasInput)) {
      const reason = hasVelocity
        ? `Movement velocity detected: ${sample.speed.toFixed(2)} m/s (Limit: ${GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD} m/s)`
        : `Displacement detected: ${(displacement * 100).toFixed(1)} cm after doll locked eyes`;

      return {
        isMoving: true,
        violation: true,
        isDetectionArmed: true,
        reason,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    return {
      isMoving: false,
      violation: false,
      isDetectionArmed: true,
      measuredSpeed: sample.speed,
      displacement,
    };
  }

  public reset() {
    this.lastPosition = null;
    this.scanningStartTime = 0;
    this.detectionActiveTime = 0;
    this.surveillanceEndTime = 0;
    this.isInRedLight = false;
  }
}

export const movementDetector = new MovementDetector();
