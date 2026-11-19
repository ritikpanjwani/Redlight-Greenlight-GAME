/**
 * Centralized Game Configuration for LAST STEP
 * Contains all gameplay tuning parameters, timings, thresholds, and physics constants.
 */

export const GAME_CONFIG = {
  // Match Timing
  MATCH_DURATION_SECONDS: 180, // Exactly 3 minutes (180 seconds) total match time
  PRE_GAME_COUNTDOWN_SECONDS: 3, // 3, 2, 1 countdown

  // Green Light Duration Range (Seconds - calibrated for single playback of the 2-phrase chant)
  // Phrase 1 (2.08s at 1.0x) + Phrase 2 (2.36s at 0.75x..1.75x) -> 3.43s to 5.23s
  GREEN_LIGHT_MIN_SECONDS: 3.43,
  GREEN_LIGHT_MAX_SECONDS: 5.23,

  // Doll Turn Timings (Authoritative: 0.30s turn towards players, 0.40s turn away)
  DOLL_TURN_DURATION_SECONDS: 0.30, // Fast mechanical 180° turn towards contestants (0.30 seconds / 300ms)
  DOLL_TURN_AWAY_DURATION_SECONDS: 0.40, // Smooth turn away towards tree (0.40 seconds / 400ms)

  // Doll Watching Duration Range (Seconds - strictly 2.5s to 3.0s, target average: 2.75s)
  DOLL_WATCHING_MIN_SECONDS: 2.5,
  DOLL_WATCHING_MAX_SECONDS: 3.0,

  // Red Light Duration Range (Seconds - includes doll turn + surveillance + turn away)
  // Turn (0.30s) + Watching (2.5–3.0s) + Turn Away (0.40s) = 3.20s–3.70s total
  RED_LIGHT_MIN_SECONDS: 3.2,
  RED_LIGHT_MAX_SECONDS: 3.7,

  // Movement Detection during RED LIGHT
  POST_TURN_GRACE_PERIOD_SECONDS: 0.15, // 150ms settling grace period AFTER turn completes
  MOVEMENT_VELOCITY_THRESHOLD: 0.14, // Minimum velocity (m/s) considered active movement
  MOVEMENT_DISPLACEMENT_THRESHOLD: 0.038, // Minimum distance change per frame (m) to eliminate

  // Audio Configuration (Supplied Original Chant and Scanning Sound Integration)
  AUDIO: {
    LICENSED_CHANT_PATH: '/audio/green_light_chant.mp3',
    FALLBACK_SYNTHESIZER_ENABLED: false, // Disabled as primary audio; supplied recording is primary
    // Separate audio paths for Line 1 and Line 2 stems
    LINE_1_AUDIO_PATH: '/audio/green_light_line_1.mp3',
    LINE_2_AUDIO_PATH: '/audio/green_light_line_2.mp3',
    // Dedicated isolated scanning sound for surveillance window
    SCANNING_AUDIO_PATH: '/audio/doll_scanning.mp3',
    // Exact measured phrase boundaries (seconds) from the supplied MP3 recording
    LINE_1_DURATION_SEC: 2.08, // "Mugunghwa kkochi" (always 1.0x steady tempo)
    LINE_2_BASE_DURATION_SEC: 2.36, // "pieot seumnida" (dynamic random tempo between 0.75x and 1.75x)
    FULL_CHANT_BASE_DURATION_SEC: 4.44, // Complete single singing cycle at 1.0x
    PHRASE_BOUNDARIES: {
      LINE_1_START_SEC: 0.0,
      LINE_1_END_SEC: 2.08, // Actual boundary where Phrase 1 ends and Phrase 2 begins
      LINE_2_START_SEC: 2.08,
      LINE_2_END_SEC: 4.44, // Actual boundary where Phrase 2 ends
    },
    TEMPO: {
      LINE_1_RATE: 1.0, // First line ALWAYS plays at original, steady 1.0x tempo
      MIN_RATE: 0.75, // Slow playback speed
      MAX_RATE: 1.75, // Fast playback speed (up to 1.75x)
      DEFAULT_RATE: 1.0, // Normal playback speed
      PRESETS: [0.75, 1.0, 1.25, 1.50, 1.75] as const, // Configurable speed levels for Line 2
      RAMP_DURATION_SECONDS: 0.25, // Smooth playback-rate transition time between phrases
    },
  },

  // Track Dimensions (190 meters playable distance, expanded 68m breadth)
  START_Z: 36.0,
  FINISH_LINE_Z: -154.0, // Crossing <= -154.0 wins the trial (36 - (-154) = 190.0m total track)
  PLAYABLE_DISTANCE_METERS: 190.0,
  ARENA_MIN_X: -31.5,
  ARENA_MAX_X: 31.5,
  ARENA_WIDTH: 68.0,
  WALL_WEST_X: -34.0,
  WALL_EAST_X: 34.0,
  ARENA_MIN_Z: -166.5, // Before North wall at -169
  ARENA_MAX_Z: 40.5, // Before South wall at +43
  WALL_NORTH_Z: -169.0,
  WALL_SOUTH_Z: 43.0,
  DOLL_Z: -164.0,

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
