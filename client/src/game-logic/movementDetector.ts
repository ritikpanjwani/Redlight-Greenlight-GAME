import { GAME_CONFIG } from './gameConfig.ts';
import {
  evaluatePlayerVisibility,
  type VisibilityResult,
  type VisibilityState,
} from './coverSystem.ts';

export interface MovementSample {
  x: number;
  y: number;
  z: number;
  speed: number;
  velocityY?: number;
  hasInput: boolean;
  isJumping?: boolean;
  isGrounded?: boolean;
  timestamp: number;
  visibilityResult?: VisibilityResult;
  otherPlayers?: Array<{ id: string; pos: [number, number, number] }>;
}

export interface DetectionResult {
  isMoving: boolean;
  violation: boolean;
  isDetectionArmed: boolean;
  reason?: string;
  measuredSpeed: number;
  displacement: number;
  isJumpViolation?: boolean;
  isConcealed?: boolean;
  visibility?: VisibilityState;
}

export class MovementDetector {
  private lastPosition: { x: number; y: number; z: number } | null = null;
  private armedPosition: { x: number; y: number; z: number } | null = null;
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
    this.armedPosition = null;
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
    this.armedPosition = null;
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
   * Detects:
   * - Horizontal walking, running, and sprinting.
   * - Vertical jumping, takeoff, and remaining airborne.
   * - Avoids false positives from stationary ground contact, camera orbit, or micro jitter.
   *
   * @param sample Current position, speed, velocityY, input, jump state, and timestamp
   * @returns DetectionResult indicating movement status and violation condition
   */
  public evaluate(sample: MovementSample): DetectionResult {
    const now = sample.timestamp;

    // Track 3D displacement from last recorded position
    let horizontalDisplacement = 0;
    let verticalDisplacement = 0;
    let displacement3D = 0;
    if (this.lastPosition !== null) {
      const dx = sample.x - this.lastPosition.x;
      const dy = sample.y - this.lastPosition.y;
      const dz = sample.z - this.lastPosition.z;
      horizontalDisplacement = Math.hypot(dx, dz);
      verticalDisplacement = Math.abs(dy);
      displacement3D = Math.hypot(dx, dy, dz);
    }
    this.lastPosition = { x: sample.x, y: sample.y, z: sample.z };

    // Record armed baseline position at the exact moment surveillance arms
    const isDetectionArmed =
      this.isInRedLight &&
      this.scanningStartTime > 0 &&
      now >= this.detectionActiveTime &&
      (this.surveillanceEndTime === 0 || now < this.surveillanceEndTime);

    if (isDetectionArmed && this.armedPosition === null) {
      this.armedPosition = { x: sample.x, y: sample.y, z: sample.z };
    }

    let vDispFromArm = 0;
    let hDispFromArm = 0;
    if (this.armedPosition !== null) {
      hDispFromArm = Math.hypot(sample.x - this.armedPosition.x, sample.z - this.armedPosition.z);
      vDispFromArm = Math.abs(sample.y - this.armedPosition.y);
    }

    const verticalSpeed = Math.abs(sample.velocityY ?? 0);
    const hasHorizontalVelocity = sample.speed > GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD;
    const hasHorizontalDisplacement = horizontalDisplacement > GAME_CONFIG.MOVEMENT_DISPLACEMENT_THRESHOLD;
    const isHorizontalMoving = hasHorizontalVelocity || hasHorizontalDisplacement;

    // Jumping & Vertical Movement Detection:
    // Distinguish intentional jumping / remaining airborne from resting ground physics:
    const isAirborne = sample.isGrounded === false || sample.y > 0.08;
    const isJumpActive = !!sample.isJumping;
    const isJumpTakeoff = (sample.velocityY !== undefined && sample.velocityY > 1.0) || vDispFromArm > 0.05;
    const hasVerticalVelocity = verticalSpeed > GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD;
    const hasVerticalDisplacement = verticalDisplacement > GAME_CONFIG.MOVEMENT_DISPLACEMENT_THRESHOLD;

    const isVerticalMoving = (
      (isJumpActive && (hasVerticalVelocity || isAirborne || verticalDisplacement > 0.02)) ||
      (isAirborne && (hasVerticalVelocity || hasVerticalDisplacement)) ||
      (isJumpTakeoff && (vDispFromArm > 0.05 || hasVerticalVelocity)) ||
      (hasVerticalDisplacement && (sample.hasInput || sample.y > 0.06) && hasVerticalVelocity)
    );

    const isMoving = isHorizontalMoving || isVerticalMoving;
    const measuredSpeed = Math.max(sample.speed, verticalSpeed);

    // If not in RED_LIGHT, no violation can occur
    if (!this.isInRedLight) {
      return {
        isMoving,
        violation: false,
        isDetectionArmed: false,
        measuredSpeed,
        displacement: displacement3D,
      };
    }

    // Single source of truth evaluation:
    // Detection is armed ONLY after scanning starts + 150ms grace period,
    // and BEFORE surveillance window ends.
    if (!isDetectionArmed) {
      return {
        isMoving,
        violation: false,
        isDetectionArmed: false,
        measuredSpeed,
        displacement: displacement3D,
      };
    }

    // ACTIVE SURVEILLANCE WINDOW: Doll is watching and grace period has elapsed!
    // If movement continues or starts now -> VIOLATION!
    const isHorizontalViolation =
      hasHorizontalVelocity ||
      (hasHorizontalDisplacement && sample.hasInput) ||
      hDispFromArm > GAME_CONFIG.MOVEMENT_DISPLACEMENT_THRESHOLD;
    const isVerticalViolation = isVerticalMoving;

    if (isHorizontalViolation || isVerticalViolation) {
      // Evaluate environmental cover and projected shadow visibility
      const vis =
        sample.visibilityResult ||
        evaluatePlayerVisibility(
          [sample.x, sample.y, sample.z],
          sample.otherPlayers || [],
          true
        );

      // FULLY_CONCEALED: Body and shadow are both hidden from doll surveillance view!
      if (vis.visibility === 'FULLY_CONCEALED') {
        return {
          isMoving: true,
          violation: false,
          isDetectionArmed: true,
          reason: 'Concealed behind environmental cover',
          measuredSpeed,
          displacement: displacement3D,
          isJumpViolation: isVerticalViolation,
          isConcealed: true,
          visibility: 'FULLY_CONCEALED',
        };
      }

      // PLAYER_OCCLUDED: Body blocked by another player; if shadow is NOT exposed, protected
      if (vis.visibility === 'PLAYER_OCCLUDED' && !vis.isShadowVisible) {
        return {
          isMoving: true,
          violation: false,
          isDetectionArmed: true,
          reason: 'Occluded by another contestant',
          measuredSpeed,
          displacement: displacement3D,
          isJumpViolation: isVerticalViolation,
          isConcealed: true,
          visibility: 'PLAYER_OCCLUDED',
        };
      }

      let reason: string;
      if (vis.visibility === 'SHADOW_EXPOSED') {
        reason = `Moving shadow detected by surveillance while behind cover (${(verticalSpeed || sample.speed).toFixed(2)} m/s)`;
      } else if (isVerticalViolation && !isHorizontalViolation) {
        reason = `Jumping detected during surveillance: ${(verticalSpeed || sample.speed).toFixed(2)} m/s (y=${sample.y.toFixed(2)}m, disp=${(vDispFromArm * 100).toFixed(1)}cm)`;
      } else if (hasHorizontalVelocity) {
        reason = `Movement velocity detected: ${sample.speed.toFixed(2)} m/s (Limit: ${GAME_CONFIG.MOVEMENT_VELOCITY_THRESHOLD} m/s)`;
      } else {
        reason = `Displacement detected: ${(horizontalDisplacement * 100).toFixed(1)} cm after doll locked eyes`;
      }

      return {
        isMoving: true,
        violation: true,
        isDetectionArmed: true,
        reason,
        measuredSpeed,
        displacement: displacement3D,
        isJumpViolation: isVerticalViolation,
        isConcealed: false,
        visibility: vis.visibility,
      };
    }

    return {
      isMoving: false,
      violation: false,
      isDetectionArmed: true,
      measuredSpeed,
      displacement: displacement3D,
    };
  }

  public reset() {
    this.lastPosition = null;
    this.armedPosition = null;
    this.scanningStartTime = 0;
    this.detectionActiveTime = 0;
    this.surveillanceEndTime = 0;
    this.isInRedLight = false;
  }
}

export const movementDetector = new MovementDetector();
