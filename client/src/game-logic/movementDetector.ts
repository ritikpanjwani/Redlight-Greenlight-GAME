import { GAME_CONFIG } from './gameConfig';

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
  private detectionActiveTime: number = 0;
  private surveillanceEndTime: number = 0;
  private isInRedLight: boolean = false;

  /**
   * Called when entering RED LIGHT phase.
   * Detection will not arm until the doll finishes turning plus the 150ms settling grace period.
   * Detection is immediately disabled once the surveillance window ends.
   */
  public enterRedLight(
    timestamp: number = performance.now(),
    turnDurationSeconds: number = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS,
    gracePeriodSeconds: number = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS,
    totalRedDurationSeconds: number = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS + GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS
  ) {
    this.isInRedLight = true;
    this.detectionActiveTime = timestamp + (turnDurationSeconds + gracePeriodSeconds) * 1000;
    this.surveillanceEndTime = timestamp + totalRedDurationSeconds * 1000;
    this.lastPosition = null; // Baseline reset
  }

  /**
   * Called when exiting RED LIGHT phase back to GREEN LIGHT
   */
  public exitRedLight() {
    this.isInRedLight = false;
    this.lastPosition = null;
    this.detectionActiveTime = 0;
    this.surveillanceEndTime = 0;
  }

  /**
   * Evaluates current player sample against movement constraints.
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

    // Determine if player has actual physical velocity or displacement
    // Camera rotation and mouse look adjust angles only, leaving (x, y, z) unchanged (displacement = 0).
    // Tiny floating-point physics jitter (< 0.14 m/s, < 0.038m) is filtered out.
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

    // Check if the doll is still turning or in post-turn settling grace period,
    // or if surveillance period has ended and doll is turning away
    const isDetectionArmed =
      now >= this.detectionActiveTime &&
      (this.surveillanceEndTime === 0 || now < this.surveillanceEndTime);

    if (!isDetectionArmed) {
      // Doll is still executing its deliberate 2.5s turn, in 150ms post-turn grace, or surveillance ended
      return {
        isMoving,
        violation: false,
        isDetectionArmed: false,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    // ACTIVE SURVEILLANCE WINDOW: Doll is fully facing contestants and grace period elapsed!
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
    this.detectionActiveTime = 0;
    this.isInRedLight = false;
  }
}

export const movementDetector = new MovementDetector();
