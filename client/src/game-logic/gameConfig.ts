/**
 * Centralized Game Configuration for LAST STEP
 * Contains all gameplay tuning parameters, timings, thresholds, and physics constants.
 */

export const GAME_CONFIG = {
  // Match Timing
  MATCH_DURATION_SECONDS: 300, // 5 minutes total match time
  PRE_GAME_COUNTDOWN_SECONDS: 3, // 3, 2, 1 countdown

  // Green Light Duration Range (Seconds)
  GREEN_LIGHT_MIN_SECONDS: 5.0,
  GREEN_LIGHT_MAX_SECONDS: 10.5,

  // Red Light Duration Range (Seconds)
  RED_LIGHT_MIN_SECONDS: 2.8,
  RED_LIGHT_MAX_SECONDS: 5.5,

  // Doll Rotation Speed (Radians per second during transition)
  DOLL_TURN_SPEED_TO_RED: 5.5, // Rapid, menacing turn towards players
  DOLL_TURN_SPEED_TO_GREEN: 2.5, // Deliberate turn away towards tree

  // Movement Detection during RED LIGHT
  DETECTION_GRACE_PERIOD_SECONDS: 0.22, // 220ms grace period after RED triggers to settle momentum
  MOVEMENT_VELOCITY_THRESHOLD: 0.14, // Minimum velocity (m/s) considered active movement
  MOVEMENT_DISPLACEMENT_THRESHOLD: 0.038, // Minimum distance change per frame (m) to eliminate

  // Track Dimensions
  START_Z: 36.0,
  FINISH_LINE_Z: -32.0, // Crossing <= -32.0 wins the trial
  ARENA_MIN_X: -17.2,
  ARENA_MAX_X: 17.2,
  ARENA_MIN_Z: -43.2,
  ARENA_MAX_Z: 40.5,

  // Player Physics
  WALK_SPEED: 5.2,
  SPRINT_SPEED: 10.5,
  JUMP_IMPULSE: 7.8,
  GRAVITY: 22.0,
  STAMINA_DRAIN_PER_SEC: 24.0,
  STAMINA_RECOVER_PER_SEC: 16.0,
} as const;

/**
 * Returns a pseudo-random floating point number between min and max (inclusive)
 */
export function getRandomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
