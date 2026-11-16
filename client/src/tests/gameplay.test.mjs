import test from 'node:test';
import assert from 'node:assert/strict';
import { MovementDetector } from '../game-logic/movementDetector.ts';
import { GAME_CONFIG } from '../game-logic/gameConfig.ts';

test('1. Configuration values check', () => {
  assert.equal(GAME_CONFIG.MATCH_DURATION_SECONDS, 300, 'Match duration should be 300 seconds (5 minutes)');
  assert.equal(GAME_CONFIG.PRE_GAME_COUNTDOWN_SECONDS, 3, 'Pre-game countdown should be 3 seconds');
  assert.equal(GAME_CONFIG.FINISH_LINE_Z, -32.0, 'Finish line should be at Z = -32.0');
  assert.equal(GAME_CONFIG.START_Z, 36.0, 'Start line should be at Z = 36.0');
  assert.ok(GAME_CONFIG.GREEN_LIGHT_MIN_SECONDS >= 5, 'Min green light should be >= 5s');
  assert.ok(GAME_CONFIG.GREEN_LIGHT_MAX_SECONDS <= 12, 'Max green light should be <= 12s');
  assert.ok(GAME_CONFIG.RED_LIGHT_MIN_SECONDS >= 2, 'Min red light should be >= 2s');
  assert.ok(GAME_CONFIG.RED_LIGHT_MAX_SECONDS <= 6, 'Max red light should be <= 6s');
});

test('2. Green Light allows player movement without violation', () => {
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
});

test('3. Red Light grace period allows settling momentum', () => {
  const detector = new MovementDetector();
  const redStartTime = 5000;
  detector.enterRedLight(redStartTime);

  // Sample within grace period (e.g. 100ms after red light) with residual speed
  const sampleInGrace = {
    x: 0,
    y: 0,
    z: 15.02,
    speed: 0.8, // decelerating
    hasInput: false,
    timestamp: redStartTime + 100, // 100ms < 220ms grace
  };

  const result = detector.evaluate(sampleInGrace);
  assert.equal(result.violation, false, 'Deceleration in grace period should not trigger elimination');
});

test('4. Floating point noise and idle physics jitter do not trigger false elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 5000;
  detector.enterRedLight(redStartTime);

  // Baseline sample at end of grace period
  detector.evaluate({
    x: 0.0,
    y: 0.0,
    z: 10.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 300,
  });

  // Micro jitter sample (tiny floating point drift or idle breathing physics)
  const jitterSample = {
    x: 0.0002, // 0.2 mm
    y: 0.0,
    z: 10.0003, // 0.3 mm
    speed: 0.04, // well below threshold of 0.14
    hasInput: false,
    timestamp: redStartTime + 350,
  };

  const result = detector.evaluate(jitterSample);
  assert.equal(result.violation, false, 'Tiny physics jitter must NOT cause elimination');
  assert.equal(result.isMoving, false, 'Player should be detected as stationary');
});

test('5. Camera rotation and mouse look around do NOT cause player movement violation', () => {
  const detector = new MovementDetector();
  const redStartTime = 5000;
  detector.enterRedLight(redStartTime);

  // Baseline position
  detector.evaluate({
    x: 2.5,
    y: 0.0,
    z: -10.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 300,
  });

  // Moving mouse / rotating camera: player's world position (x, y, z) does not change
  const cameraOrbitSample = {
    x: 2.5,
    y: 0.0,
    z: -10.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 400,
  };

  const result = detector.evaluate(cameraOrbitSample);
  assert.equal(result.violation, false, 'Camera rotation alone must never cause elimination');
  assert.equal(result.isMoving, false, 'Player is stationary while looking around');
});

test('6. Actual movement during Red Light triggers immediate elimination violation', () => {
  const detector = new MovementDetector();
  const redStartTime = 5000;
  detector.enterRedLight(redStartTime);

  // Baseline position
  detector.evaluate({
    x: 0,
    y: 0,
    z: 5.0,
    speed: 0,
    hasInput: false,
    timestamp: redStartTime + 300,
  });

  // Player presses W or moves joystick after grace period
  const movingSample = {
    x: 0,
    y: 0,
    z: 4.6,
    speed: 5.2, // Walk speed
    hasInput: true,
    timestamp: redStartTime + 350,
  };

  const result = detector.evaluate(movingSample);
  assert.equal(result.violation, true, 'Actual movement during Red Light MUST trigger elimination');
  assert.ok(result.reason?.includes('Movement velocity detected'), 'Violation should report clear reason');
});

test('7. Finish line distance calculation and victory boundary check', () => {
  // Before finish line
  const beforeFinishZ = -28.0;
  const distBefore = Math.max(0, beforeFinishZ - GAME_CONFIG.FINISH_LINE_Z);
  assert.equal(distBefore, 4.0, 'Distance remaining should be 4.0m');
  assert.equal(beforeFinishZ <= GAME_CONFIG.FINISH_LINE_Z, false, 'Should not be marked as finished before crossing');

  // Exactly at finish line
  const atFinishZ = -32.0;
  const distAt = Math.max(0, atFinishZ - GAME_CONFIG.FINISH_LINE_Z);
  assert.equal(distAt, 0.0, 'Distance should be 0.0m at finish line');
  assert.equal(atFinishZ <= GAME_CONFIG.FINISH_LINE_Z, true, 'Crossing Z = -32.0 must trigger victory');

  // Deep in safe zone
  const pastFinishZ = -36.5;
  assert.equal(pastFinishZ <= GAME_CONFIG.FINISH_LINE_Z, true, 'Past finish line is in safe zone');
});

test('8. Reset restores detector state cleanly', () => {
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
  assert.equal(result.violation, false, 'Reset detector should not have active red light violation');
});
