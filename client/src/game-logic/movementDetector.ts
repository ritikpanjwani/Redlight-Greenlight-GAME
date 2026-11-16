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
  reason?: string;
  measuredSpeed: number;
  displacement: number;
}

export class MovementDetector {
  private lastPosition: { x: number; z: number } | null = null;
  private redLightStartTime: number = 0;
  private isInRedLight: boolean = false;

  /**
   * Called when entering RED LIGHT phase
   */
  public enterRedLight(timestamp: number = performance.now()) {
    this.isInRedLight = true;
    this.redLightStartTime = timestamp;
    this.lastPosition = null; // Reset baseline
  }

  /**
   * Called when exiting RED LIGHT phase
   */
  public exitRedLight() {
    this.isInRedLight = false;
    this.lastPosition = null;
  }

  /**
   * Evaluates current player sample against movement constraints.
   *
   * @param sample Current position, speed, and timestamp
   * @returns DetectionResult indicating if movement occurred and if it constitutes a fatal violation
   */
  public evaluate(sample: MovementSample): DetectionResult {
    const now = sample.timestamp;

    // Calculate displacement from last recorded position
    let displacement = 0;
    if (this.lastPosition !== null) {
      const dx = sample.x - this.lastPosition.x;
      const dz = sample.z - this.lastPosition.z;
      displacement = Math.hypot(dx, dz);
    }
    this.lastPosition = { x: sample.x, z: sample.z };

    // Determine if player has active physical motion
    // (velocity above threshold OR per-frame position displacement above threshold OR active movement keys while not at rest)
    const hasVelocity = sample.speed > GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD;
    const hasDisplacement = displacement > GAME_CONFIG.MOVEMENT_DISPLACEMENT_THRESHOLD;
    const isMoving = hasVelocity || hasDisplacement;

    // If not in RED_LIGHT, no violation can occur
    if (!this.isInRedLight) {
      return {
        isMoving,
        violation: false,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    // Check grace period (allows slight momentum deceleration right after transition)
    const elapsedSinceRed = (now - this.redLightStartTime) / 1000;
    const inGracePeriod = elapsedSinceRed < GAME_CONFIG.DETECTION_GRACE_PERIOD_SECONDS;

    if (inGracePeriod) {
      return {
        isMoving,
        violation: false,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    // Active movement during RED LIGHT after grace period -> VIOLATION!
    if (hasVelocity || (hasDisplacement && sample.hasInput)) {
      const reason = hasVelocity
        ? `Movement velocity detected: ${sample.speed.toFixed(2)} m/s (Limit: ${GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD} m/s)`
        : `Displacement detected: ${(displacement * 100).toFixed(1)} cm during active surveillance`;

      return {
        isMoving: true,
        violation: true,
        reason,
        measuredSpeed: sample.speed,
        displacement,
      };
    }

    return {
      isMoving: false,
      violation: false,
      measuredSpeed: sample.speed,
      displacement,
    };
  }

  public reset() {
    this.lastPosition = null;
    this.redLightStartTime = 0;
    this.isInRedLight = false;
  }
}

export const movementDetector = new MovementDetector();
