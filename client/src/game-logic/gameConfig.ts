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

  // Doll Turn Timings
  DOLL_TURN_DURATION_SECONDS: 2.5, // Deliberate 180° turn towards contestants (approximately 2.5s)
  DOLL_TURN_AWAY_DURATION_SECONDS: 2.0, // Smooth turn away towards tree

  // Doll Watching Duration Range (Seconds - strictly 2.5s to 3.0s, target average: 2.75s)
  DOLL_WATCHING_MIN_SECONDS: 2.5,
  DOLL_WATCHING_MAX_SECONDS: 3.0,

  // Red Light Duration Range (Seconds - includes doll turn + surveillance)
  // Turn (2.5s) + Watching (2.5–3.0s) = 5.0–5.5s
  RED_LIGHT_MIN_SECONDS: 5.0,
  RED_LIGHT_MAX_SECONDS: 5.5,

  // Movement Detection during RED LIGHT
  POST_TURN_GRACE_PERIOD_SECONDS: 0.15, // 150ms settling grace period AFTER turn completes
  MOVEMENT_VELOCITY_THRESHOLD: 0.14, // Minimum velocity (m/s) considered active movement
  MOVEMENT_DISPLACEMENT_THRESHOLD: 0.038, // Minimum distance change per frame (m) to eliminate

  // Audio Configuration (Phase 3.1 - Exact Two-Phrase "Mugunghwa kkochi pieot seumnida" Chant)
  AUDIO: {
    LICENSED_CHANT_PATH: '/audio/green_light_chant.mp3',
    FALLBACK_SYNTHESIZER_ENABLED: true,
    // Separate audio paths for Line 1 and Line 2 if supplied as distinct recordings
    LINE_1_AUDIO_PATH: '/audio/green_light_line_1.mp3',
    LINE_2_AUDIO_PATH: '/audio/green_light_line_2.mp3',
    // Configurable phrase boundaries (seconds) calibrated for "Mugunghwa kkochi pieot seumnida"
    PHRASE_BOUNDARIES: {
      LINE_1_START_SEC: 0.0,
      LINE_1_END_SEC: 2.10, // End of phrase 1 ("Mugunghwa kkochi") / start of phrase 2
      LINE_2_START_SEC: 2.10,
      LINE_2_END_SEC: 4.35, // End of phrase 2 ("pieot seumnida") / loop point
    },
    TEMPO: {
      LINE_1_RATE: 1.0, // First line ALWAYS plays at original, steady 1.0x tempo
      MIN_RATE: 0.75, // Slow playback speed
      MAX_RATE: 1.50, // Very fast playback speed
      DEFAULT_RATE: 1.0, // Normal playback speed
      PRESETS: [0.75, 1.0, 1.25, 1.50] as const, // Configurable speed levels for Line 2
      RAMP_DURATION_SECONDS: 0.25, // Smooth playback-rate transition time between phrases
    },
  },

  // Track Dimensions (Phase 2.3 - Doubled Arena: 140 meters playable distance)
  START_Z: 36.0,
  FINISH_LINE_Z: -104.0, // Crossing <= -104.0 wins the trial (36 - (-104) = 140.0m total track)
  PLAYABLE_DISTANCE_METERS: 140.0,
  ARENA_MIN_X: -17.2,
  ARENA_MAX_X: 17.2,
  ARENA_MIN_Z: -116.5, // Before North wall at -119
  ARENA_MAX_Z: 40.5, // Before South wall at +43
  WALL_NORTH_Z: -119.0,
  WALL_SOUTH_Z: 43.0,
  DOLL_Z: -114.0,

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
