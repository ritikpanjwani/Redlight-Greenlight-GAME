/**
 * Centralized Game Configuration for LAST STEP
 * Contains all gameplay tuning parameters, timings, thresholds, and physics constants.
 */

export const GAME_CONFIG = {
  // Match Timing
  MATCH_DURATION_SECONDS: 300, // 5 minutes total match time
  PRE_GAME_COUNTDOWN_SECONDS: 3, // 3, 2, 1 countdown

  // Green Light Duration Range (Seconds)
  GREEN_LIGHT_MIN_SECONDS: 5.5,
  GREEN_LIGHT_MAX_SECONDS: 11.0,

  // Red Light Duration Range (Seconds - includes doll turn + surveillance)
  RED_LIGHT_MIN_SECONDS: 3.5,
  RED_LIGHT_MAX_SECONDS: 6.0,

  // Doll Turn Timings (Phase 2.1 Polish)
  DOLL_TURN_DURATION_SECONDS: 1.35, // Deliberate 180° turn towards contestants (Target: 1.2–1.5s)
  DOLL_TURN_AWAY_DURATION_SECONDS: 1.1, // Smooth turn away towards tree

  // Movement Detection during RED LIGHT
  POST_TURN_GRACE_PERIOD_SECONDS: 0.15, // 150ms settling grace period AFTER turn completes
  MOVEMENT_VELOCITY_THRESHOLD: 0.14, // Minimum velocity (m/s) considered active movement
  MOVEMENT_DISPLACEMENT_THRESHOLD: 0.038, // Minimum distance change per frame (m) to eliminate

  // Audio Configuration
  AUDIO: {
    LICENSED_CHANT_PATH: '/audio/green_light_chant.mp3',
    FALLBACK_SYNTHESIZER_ENABLED: true,
    TEMPO: {
      MIN_RATE: 0.75, // Slow playback speed
      MAX_RATE: 1.50, // Very fast playback speed
      DEFAULT_RATE: 1.0, // Normal playback speed
      PRESETS: [0.75, 1.0, 1.25, 1.50] as const, // Configurable speed levels: slow, normal, fast, very fast
      INTERVAL_MIN_SECONDS: 2.0, // Minimum tempo change interval
      INTERVAL_MAX_SECONDS: 5.0, // Maximum tempo change interval
      RAMP_DURATION_SECONDS: 0.35, // Smooth playback-rate transition time
    },
  },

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

/**
 * Smooth Cubic Easing for natural, deliberate mechanical doll rotation
 */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
