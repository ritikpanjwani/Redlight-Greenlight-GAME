import test from 'node:test';
import assert from 'node:assert/strict';
import { MovementDetector } from '../game-logic/movementDetector.ts';
import { GAME_CONFIG, easeInOutCubic } from '../game-logic/gameConfig.ts';

test('1. Configuration values check (Phase 2.1)', () => {
  assert.equal(GAME_CONFIG.MATCH_DURATION_SECONDS, 300, 'Match duration should be 300 seconds (5 minutes)');
  assert.equal(GAME_CONFIG.PRE_GAME_COUNTDOWN_SECONDS, 3, 'Pre-game countdown should be 3 seconds');
  assert.equal(GAME_CONFIG.FINISH_LINE_Z, -32.0, 'Finish line should be at Z = -32.0');
  assert.equal(GAME_CONFIG.START_Z, 36.0, 'Start line should be at Z = 36.0');
  assert.ok(GAME_CONFIG.DOLL_TURN_DURATION_SECONDS >= 1.2 && GAME_CONFIG.DOLL_TURN_DURATION_SECONDS <= 1.5, 'Doll turn duration must be between 1.2 and 1.5 seconds');
  assert.equal(GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS, 0.15, 'Post-turn settling grace period must be 150ms (0.15s)');
  assert.equal(GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH, '/audio/green_light_chant.mp3', 'Licensed audio asset path should be configured');
});

test('2. Doll rotation cubic easing calculation', () => {
  assert.equal(easeInOutCubic(0), 0, 'Start progress must be 0');
  assert.equal(easeInOutCubic(1), 1, 'End progress must be 1');
  assert.equal(easeInOutCubic(0.5), 0.5, 'Midpoint must be 0.5');
  // S-curve check: initial acceleration is gentle (t=0.1 -> 4 * 0.001 = 0.004)
  assert.ok(easeInOutCubic(0.1) < 0.1, 'Easing should start gently');
  assert.ok(easeInOutCubic(0.9) > 0.9, 'Easing should decelerate smoothly at apex');
});

test('3. Green Light allows player movement without violation', () => {
  const detector = new MovementDetector();
  detector.exitRedLight(); // Ensure Green Light state

  // Simulate sprinting at full speed during Green Light
  const result = detector.evaluate({
    x: 0,
    y: 0,
    z: 20,
    speed: 10.5,
    hasInput: true,
    timestamp: 1000,
  });

  assert.equal(result.isMoving, true, 'Player should be detected as moving');
  assert.equal(result.violation, false, 'No violation should occur during Green Light');
  assert.equal(result.isDetectionArmed, false, 'Detection should not be armed during Green Light');
});

test('4. Detection does NOT activate before the doll finishes turning', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 1.35s = 1350ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 0.15s = 150ms
  detector.enterRedLight(redStartTime, turnDuration, gracePeriod);

  // Sample at t = 600ms (doll is only midway through turning)
  const resultWhileTurning = detector.evaluate({
    x: 0,
    y: 0,
    z: 15.0,
    speed: 3.5, // Player slowing down as music stopped
    hasInput: false,
    timestamp: redStartTime + 600,
  });

  assert.equal(resultWhileTurning.isDetectionArmed, false, 'Detection must NOT be armed while doll is turning');
  assert.equal(resultWhileTurning.violation, false, 'No violation during turn motion');
});

test('5. Detection does NOT activate during the 150ms post-turn settling grace period', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 1350ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  detector.enterRedLight(redStartTime, turnDuration, gracePeriod);

  // Doll finished turn at 1350ms; sample at 1420ms (in 150ms grace window, before 1500ms)
  const resultInPostTurnGrace = detector.evaluate({
    x: 0,
    y: 0,
    z: 15.01,
    speed: 0.18, // Slight remaining momentum settling
    hasInput: false,
    timestamp: redStartTime + 1420,
  });

  assert.equal(resultInPostTurnGrace.isDetectionArmed, false, 'Detection must NOT be armed in post-turn grace period');
  assert.equal(resultInPostTurnGrace.violation, false, 'Settling in post-turn grace must not cause elimination');
});

test('6. Detection ARMS after doll turn + grace period, and active movement causes elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 1350ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  detector.enterRedLight(redStartTime, turnDuration, gracePeriod);

  // Baseline sample when armed (t = 1520ms > 1500ms)
  detector.evaluate({
    x: 0,
    y: 0,
    z: 10.0,
    speed: 0,
    hasInput: false,
    timestamp: redStartTime + 1520,
  });

  // Player moves after detection is armed (t = 1600ms)
  const movingResult = detector.evaluate({
    x: 0,
    y: 0,
    z: 9.7,
    speed: 5.2, // Walking
    hasInput: true,
    timestamp: redStartTime + 1600,
  });

  assert.equal(movingResult.isDetectionArmed, true, 'Detection MUST be armed after turn + grace period');
  assert.equal(movingResult.violation, true, 'Moving after detection activation MUST cause elimination');
  assert.ok(movingResult.reason?.includes('Movement velocity detected'), 'Violation should report clear speed reason');
});

test('7. Movement during the turn that continues past the detection window is caught immediately', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 1350ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  detector.enterRedLight(redStartTime, turnDuration, gracePeriod);

  // Player ran during turn and never stopped
  detector.evaluate({
    x: 0,
    y: 0,
    z: 14.0,
    speed: 5.2,
    hasInput: true,
    timestamp: redStartTime + 1200, // during turn: no violation yet
  });

  // Player keeps running as detection arms (t = 1550ms > 1500ms)
  const continuedMoveResult = detector.evaluate({
    x: 0,
    y: 0,
    z: 12.0,
    speed: 5.2,
    hasInput: true,
    timestamp: redStartTime + 1550,
  });

  assert.equal(continuedMoveResult.isDetectionArmed, true);
  assert.equal(continuedMoveResult.violation, true, 'Continuing movement past the detection window must be caught');
});

test('8. Camera rotation, mouse orbit, and physics jitter do NOT cause false elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  detector.enterRedLight(redStartTime, 1.35, 0.15);

  // Establish baseline when armed
  detector.evaluate({
    x: 1.5,
    y: 0.0,
    z: 8.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 1600,
  });

  // Camera look / mouse orbit: world coordinates (x, y, z) unchanged, velocity 0
  const cameraMoveSample = {
    x: 1.5,
    y: 0.0,
    z: 8.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 1800,
  };

  const cameraResult = detector.evaluate(cameraMoveSample);
  assert.equal(cameraResult.isDetectionArmed, true);
  assert.equal(cameraResult.violation, false, 'Camera rotation alone must NEVER cause elimination');

  // Tiny physics jitter (floating point drift < 0.14 m/s)
  const jitterSample = {
    x: 1.5002,
    y: 0.0,
    z: 8.0003,
    speed: 0.04, // well below threshold
    hasInput: false,
    timestamp: redStartTime + 1900,
  };

  const jitterResult = detector.evaluate(jitterSample);
  assert.equal(jitterResult.violation, false, 'Micro physics jitter must NOT cause elimination');
});

test('9. Reset clears detector and resets timers cleanly', () => {
  const detector = new MovementDetector();
  detector.enterRedLight(1000);
  detector.reset();

  const sample = {
    x: 0,
    y: 0,
    z: 0,
    speed: 5.0,
    hasInput: true,
    timestamp: 2000,
  };

  const result = detector.evaluate(sample);
  assert.equal(result.violation, false, 'Reset detector must not retain old red light state');
});
