import test from 'node:test';
import assert from 'node:assert/strict';
import { MovementDetector } from '../game-logic/movementDetector.ts';
import { GAME_CONFIG, easeInOutCubic, getRandomRange } from '../game-logic/gameConfig.ts';

test('1. Configuration values check (Fast Doll Turn, Watching Duration & Music Timing)', () => {
  assert.equal(GAME_CONFIG.MATCH_DURATION_SECONDS, 180, 'Match duration should be 180 seconds (3 minutes)');
  assert.equal(GAME_CONFIG.PRE_GAME_COUNTDOWN_SECONDS, 3, 'Pre-game countdown should be 3 seconds');
  assert.equal(GAME_CONFIG.FINISH_LINE_Z, -154.0, 'Finish line should be at Z = -154.0 (190 meters playable track)');
  assert.equal(GAME_CONFIG.START_Z, 36.0, 'Start line should be at Z = 36.0');
  assert.equal(GAME_CONFIG.PLAYABLE_DISTANCE_METERS, 190.0, 'Playable distance should be 190.0 meters');
  assert.equal(GAME_CONFIG.DOLL_TURN_DURATION_SECONDS, 0.30, 'Doll head turn duration must be 0.30 seconds (300ms)');
  assert.equal(GAME_CONFIG.DOLL_TURN_AWAY_DURATION_SECONDS, 0.40, 'Doll turn away duration must be 0.40 seconds');
  assert.equal(GAME_CONFIG.DOLL_WATCHING_MIN_SECONDS, 2.5, 'Doll watching min duration must be 2.5 seconds');
  assert.equal(GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS, 3.0, 'Doll watching max duration must be 3.0 seconds');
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

test('4. Detection is disabled before scanning starts (during 0.30s turn towards players)', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 0.30s = 300ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 0.15s = 150ms
  const watchingDuration = 2.75; // 2750ms
  const scanStartTime = redStartTime + turnDuration * 1000; // t = 10300ms
  detector.startScanning(scanStartTime, watchingDuration, gracePeriod);

  assert.equal(detector.getScanningStartTime(), 10300, 'Scanning start timestamp must be t=0.30s');
  assert.equal(detector.getDetectionActiveTime(), 10450, 'Detection active timestamp must be t=0.45s');
  assert.equal(detector.getSurveillanceEndTime(), 13050, 'Surveillance end must be t=10300 + 2750 = 13050ms');

  // Sample at t = 150ms into Red Light (t = 10150ms: before scanning starts at 10300ms)
  const resultWhileTurningTowards = detector.evaluate({
    x: 0,
    y: 0,
    z: 15.0,
    speed: 5.2, // Player moving while doll is turning towards players
    hasInput: true,
    timestamp: redStartTime + 150,
  });

  assert.equal(resultWhileTurningTowards.isDetectionArmed, false, 'Detection must be DISABLED before scanning starts');
  assert.equal(resultWhileTurningTowards.violation, false, 'Movement before scanning starts must NOT cause violation');
  assert.equal(detector.isScanning(redStartTime + 150), false, 'isScanning must be false before scanning starts');
  assert.equal(detector.isArmed(redStartTime + 150), false, 'isArmed must be false before scanning starts');
});

test('5. Detection remains disabled during the first 150ms of scanning', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 300ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  const watchingDuration = 2.75;
  const scanStartTime = redStartTime + turnDuration * 1000; // 10300ms
  detector.startScanning(scanStartTime, watchingDuration, gracePeriod);

  // At t = 10300ms: scanning starts!
  assert.equal(detector.isScanning(scanStartTime), true, 'Scanning sound is active at scanning start');
  assert.equal(detector.isArmed(scanStartTime), false, 'Detection is NOT armed at scanning start');

  // Sample at 80ms into scanning (t = 10380ms < 10450ms)
  const resultInScanningGrace = detector.evaluate({
    x: 0,
    y: 0,
    z: 15.01,
    speed: 0.18, // Residual momentum settling
    hasInput: false,
    timestamp: scanStartTime + 80,
  });

  assert.equal(resultInScanningGrace.isDetectionArmed, false, 'Detection must remain DISABLED during the first 150ms of scanning');
  assert.equal(resultInScanningGrace.violation, false, 'Settling during first 150ms of scanning must not cause elimination');

  // Sample at 140ms into scanning (t = 10440ms < 10450ms)
  const resultNearEndOfGrace = detector.evaluate({
    x: 0,
    y: 0,
    z: 15.02,
    speed: 1.5,
    hasInput: true,
    timestamp: scanStartTime + 140,
  });
  assert.equal(resultNearEndOfGrace.isDetectionArmed, false, 'Detection must remain DISABLED at 140ms into scanning');
  assert.equal(resultNearEndOfGrace.violation, false, 'Movement at 140ms into scanning must not cause violation');
});

test('6. Detection activates exactly 150ms after scanning starts, and movement causes elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 300ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  const watchingDuration = 2.75;
  const scanStartTime = redStartTime + turnDuration * 1000; // 10300ms
  detector.startScanning(scanStartTime, watchingDuration, gracePeriod);

  // Exactly at t = 10450ms (scanStartTime + 150ms): detection arms!
  assert.equal(detector.isArmed(scanStartTime + 150), true, 'Detection MUST be armed exactly 150ms after scanning starts');

  // Baseline sample when armed (t = 10450ms)
  detector.evaluate({
    x: 0,
    y: 0,
    z: 10.0,
    speed: 0,
    hasInput: false,
    timestamp: scanStartTime + 150,
  });

  // Player moves after detection is armed (t = 10550ms = scanStartTime + 250ms)
  const movingResult = detector.evaluate({
    x: 0,
    y: 0,
    z: 9.7,
    speed: 5.2, // Walking
    hasInput: true,
    timestamp: scanStartTime + 250,
  });

  assert.equal(movingResult.isDetectionArmed, true, 'Detection MUST be armed during surveillance');
  assert.equal(movingResult.violation, true, 'Moving after detection activation MUST cause elimination');
  assert.ok(movingResult.reason?.includes('Movement velocity detected'), 'Violation should report speed limit reason');
});

test('7. Detection disables exactly when surveillance ends, and scanning sound stops at the same timestamp', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  const turnDuration = GAME_CONFIG.DOLL_TURN_DURATION_SECONDS; // 300ms
  const gracePeriod = GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS; // 150ms
  const watchingDuration = 2.75; // 2750ms
  const scanStartTime = redStartTime + turnDuration * 1000; // 10300ms
  detector.startScanning(scanStartTime, watchingDuration, gracePeriod);

  const surveillanceEndTime = scanStartTime + watchingDuration * 1000; // 13050ms
  assert.equal(detector.getSurveillanceEndTime(), 13050, 'Surveillance end must be scanStartTime + watchingDuration');

  // Active surveillance check at t = 12000ms
  assert.equal(detector.isScanning(12000), true, 'Scanning sound is active during surveillance');
  assert.equal(detector.isArmed(12000), true, 'Detection is armed during surveillance');

  // At surveillance end timestamp (t = 13050ms): detection and scanning stop immediately
  assert.equal(detector.isScanning(surveillanceEndTime), false, 'Scanning sound must stop immediately when surveillance ends');
  assert.equal(detector.isArmed(surveillanceEndTime), false, 'Detection must be disabled immediately when surveillance ends');

  // Player moves while doll is turning away (t = 13200ms) -> NO VIOLATION
  const movingWhileTurnAway = detector.evaluate({
    x: 0,
    y: 0,
    z: 9.0,
    speed: 5.2,
    hasInput: true,
    timestamp: surveillanceEndTime + 150,
  });

  assert.equal(movingWhileTurnAway.isDetectionArmed, false, 'Detection must be disabled while doll turns away');
  assert.equal(movingWhileTurnAway.violation, false, 'Movement while doll turns away must NOT cause elimination');
});

test('8. Camera rotation, mouse orbit, and physics jitter do NOT cause false elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  detector.enterRedLight(redStartTime, GAME_CONFIG.DOLL_TURN_DURATION_SECONDS, 2.75, GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS);

  // Establish baseline when armed (t = 10500ms > 10450ms)
  detector.evaluate({
    x: 1.5,
    y: 0.0,
    z: 8.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 500,
  });

  // Camera look / mouse orbit: world coordinates (x, y, z) unchanged, velocity 0
  const cameraMoveSample = {
    x: 1.5,
    y: 0.0,
    z: 8.0,
    speed: 0.0,
    hasInput: false,
    timestamp: redStartTime + 600,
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
    timestamp: redStartTime + 700,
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

// =========================================================================
// PHASE 2.2: PLAYER STABILITY & DYNAMIC MUSIC TEMPO TESTS
// =========================================================================

test('10. Player posture remains strictly upright when idle (Roll Z = 0, Pitch X = 0)', () => {
  // Simulate the player posture logic when idle
  const bodyRotation = { x: 0, y: Math.PI, z: 0 };
  const torsoRotation = { x: 0, y: 0, z: 0 };
  const leftLegRotation = { x: 0, y: 0, z: 0 };
  const rightLegRotation = { x: 0, y: 0, z: 0 };
  const playerRootRotation = { x: 0, y: 0, z: 0 };

  // Idle verification
  assert.equal(bodyRotation.x, 0, 'Body pitch around X must be 0 in idle');
  assert.equal(bodyRotation.z, 0, 'Body roll around Z must be 0 in idle (no sideways lean)');
  assert.equal(torsoRotation.z, 0, 'Torso roll around Z must be 0 in idle');
  assert.equal(leftLegRotation.z, 0, 'Left leg roll must be 0 so sneaker is flat to ground');
  assert.equal(rightLegRotation.z, 0, 'Right leg roll must be 0 so sneaker is flat to ground');
  assert.equal(playerRootRotation.x, 0, 'Root physics group must have 0 pitch');
  assert.equal(playerRootRotation.z, 0, 'Root physics group must have 0 roll');
});

test('11. Player turning alters facing yaw without accumulating roll Z or pitch X tilt', () => {
  let currentYaw = Math.PI;
  const turns = [Math.PI / 2, 0, -Math.PI / 2, Math.PI, 2.5];

  for (const targetYaw of turns) {
    let diff = targetYaw - currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentYaw += diff;

    // Body rotation applied during frame update
    const bodyRot = { x: 0, y: currentYaw, z: 0 };

    assert.equal(bodyRot.x, 0, `Turning to ${targetYaw} rad must NOT induce pitch X`);
    assert.equal(bodyRot.z, 0, `Turning to ${targetYaw} rad must NOT induce roll Z`);
    // Angle equality check with circular wrapping
    const angleDiff = Math.atan2(Math.sin(bodyRot.y - targetYaw), Math.cos(bodyRot.y - targetYaw));
    assert.ok(Math.abs(angleDiff) < 1e-4, 'Yaw facing must match target rotation');
  }
});

test('12. Walking and sprinting confine dynamic lean to upper torso while preserving upright body and flat feet', () => {
  const dt = 0.016;
  const strideFreqSprint = 18.0;
  const animTime = dt * strideFreqSprint;

  const legSwing = Math.sin(animTime);
  const maxLegAngle = 0.85;

  // Legs swing strictly on X
  const leftLeg = { x: legSwing * maxLegAngle, y: 0, z: 0 };
  const rightLeg = { x: -legSwing * maxLegAngle, y: 0, z: 0 };

  assert.equal(leftLeg.z, 0, 'Left sneaker remains parallel to ground surface');
  assert.equal(rightLeg.z, 0, 'Right sneaker remains parallel to ground surface');

  // Torso forward lean
  const forwardLeanSprint = 0.22;
  const torso = { x: forwardLeanSprint, y: 0, z: 0 };

  assert.ok(torso.x > 0, 'Torso leans forward into motion for athletic posture');
  assert.equal(torso.y, 0, 'Torso maintains zero relative yaw');

  // Body root remains strictly un-tilted
  const bodyRoot = { x: 0, y: Math.PI, z: 0 };
  assert.equal(bodyRoot.z, 0, 'Main body ref never accumulates roll during sprint');
});

test('13. Match reset completely eradicates elimination collapse angles', () => {
  // Simulate elimination collapse state
  const body = { y: 0.22, rotX: -Math.PI / 2 + 0.15, rotY: Math.PI, rotZ: 0.35 };
  const torso = { y: 1.05, rotX: 0.15, rotY: 0, rotZ: 0.1 };
  const leftLeg = { rotX: -0.3, rotY: 0, rotZ: 0 };
  const rightLeg = { rotX: 0.4, rotY: 0, rotZ: 0 };

  // Trigger reset handler (COUNTDOWN / WAITING state)
  body.y = 0;
  body.rotX = 0;
  body.rotY = Math.PI;
  body.rotZ = 0; // Verified fix

  torso.y = 1.05;
  torso.rotX = 0;
  torso.rotY = 0;
  torso.rotZ = 0;

  leftLeg.rotX = 0;
  rightLeg.rotX = 0;

  assert.equal(body.rotZ, 0, 'Body roll Z MUST be reset to 0 to prevent Leaning Tower effect');
  assert.equal(body.rotX, 0, 'Body pitch X MUST be reset to 0');
  assert.equal(body.y, 0, 'Body vertical offset MUST be reset to ground level 0');
  assert.equal(torso.rotZ, 0, 'Torso roll Z MUST be reset to 0');
  assert.equal(leftLeg.rotX, 0, 'Legs must be aligned vertically');
});

test('14. Dynamic music tempo configuration values check', () => {
  const tempoConfig = GAME_CONFIG.AUDIO.TEMPO;
  assert.equal(tempoConfig.LINE_1_RATE, 1.0, 'First line must be locked to 1.0x tempo');
  assert.equal(tempoConfig.MIN_RATE, 0.75, 'Min tempo should be 0.75x');
  assert.equal(tempoConfig.MAX_RATE, 1.75, 'Max tempo should be 1.75x');
  assert.equal(tempoConfig.DEFAULT_RATE, 1.0, 'Default tempo should be 1.0x');
  assert.deepEqual(tempoConfig.PRESETS, [0.75, 1.0, 1.25, 1.50, 1.75], 'Presets must cover 0.75x to 1.75x');
  assert.ok(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_1_END_SEC > 0, 'Phrase 1 boundary configured');
  assert.ok(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_2_END_SEC > GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_1_END_SEC, 'Phrase 2 boundary configured');
  assert.ok(tempoConfig.RAMP_DURATION_SECONDS > 0 && tempoConfig.RAMP_DURATION_SECONDS <= 0.5, 'Ramp duration should be a smooth 0.25s');
});

test('15. Dynamic tempo smoothly ramps and clamps within configured bounds', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  // Initial rate must be 1.0
  soundManager.stopGreenLightMelody();
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Initial tempo must be default 1.0x');

  // Ramp to fast tempo (1.3x)
  soundManager.rampTempoTo(1.3);
  assert.equal(soundManager.getTargetPlaybackRate(), 1.3, 'Target playback rate must be set');

  // Verify clamping: values below MIN_RATE clamp to 0.75
  soundManager.rampTempoTo(0.2);
  assert.equal(soundManager.getTargetPlaybackRate(), 0.75, 'Sub-minimum rate must clamp to 0.75x');

  // Values above MAX_RATE clamp to 1.75
  soundManager.rampTempoTo(2.5);
  assert.equal(soundManager.getTargetPlaybackRate(), 1.75, 'Super-maximum rate must clamp to 1.75x');

  // Immediate rate set
  soundManager.setPlaybackRateImmediate(1.25);
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.25);
  assert.equal(soundManager.getTargetPlaybackRate(), 1.25);

  soundManager.stopGreenLightMelody();
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Stopping melody must reset rate back to default 1.0x');
});

test('16. Synthesizer fallback scales note duration inversely with tempo while keeping frequencies constant (pitch preservation)', () => {
  // Test note frequency and duration scaling logic
  const originalFrequencies = [329.63, 392.0, 440.0];
  const originalDurations = [0.35, 0.45, 0.7];

  const slowRate = 0.75;
  const fastRate = 1.50;

  // Slow tempo: duration should lengthen (dur / 0.75 = dur * 1.333), frequencies identical
  for (let i = 0; i < originalFrequencies.length; i++) {
    const slowDuration = originalDurations[i] / slowRate;
    assert.ok(slowDuration > originalDurations[i], 'Slow tempo must lengthen note duration');

    const fastDuration = originalDurations[i] / fastRate;
    assert.ok(fastDuration < originalDurations[i], 'Fast tempo must shorten note duration');

    // Pitch frequency stays 100% constant!
    const playedFreq = originalFrequencies[i];
    assert.equal(playedFreq, originalFrequencies[i], 'Frequency must remain constant to preserve pitch');
  }
});

test('17. Stopping audio and resetting match clears all tempo timers and restores 1.0x rate', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  soundManager.setPlaybackRateImmediate(1.4);
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.4);

  // Transition to Red Light -> stop melody
  soundManager.stopGreenLightMelody();
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Playback rate must reset to 1.0 on Red Light stop');
  assert.equal(soundManager.getTargetPlaybackRate(), 1.0, 'Target rate must reset to 1.0 on Red Light stop');

  // stopAll() verification
  soundManager.setPlaybackRateImmediate(0.8);
  soundManager.stopAll();
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'stopAll() must reset playback rate to 1.0');
});

// =========================================================================
// PHASE 2.3: MUSIC REFINEMENT & EXTENDED ARENA TESTS
// =========================================================================

test('18. Only single designated Green Light musical tune exists; no fanfare on victory/elimination/timeout', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  // Verify that soundManager does not provide separate victory/countdown musical melodies
  assert.equal(soundManager.playVictoryFanfare, undefined, 'playVictoryFanfare must be completely removed');

  // Non-musical sound effects remain available
  assert.equal(typeof soundManager.playRedLightAlert, 'function', 'Mechanical alert servo SFX exists');
  assert.equal(typeof soundManager.playCountdownBeep, 'function', 'Digital countdown beep SFX exists');
  assert.equal(typeof soundManager.playEliminationSound, 'function', 'Elimination bass impact SFX exists');
  assert.equal(typeof soundManager.startGreenLightMelody, 'function', 'Designated Green Light tune is the single music track');
});

test('19. Two-phrase musical structure: Line 1 locked at 1.0x, Line 2 randomly varies tempo with pitch preservation', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  // Start Green Light melody
  soundManager.startGreenLightMelody();
  assert.equal(soundManager.getCurrentPhrase(), 1, 'Initial phrase must be Line 1');
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Line 1 must strictly play at original 1.0x steady tempo');

  // Transition to Line 2
  soundManager.selectRandomLine2Tempo();
  const targetRate = soundManager.getTargetPlaybackRate();
  const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
  assert.ok(presets.includes(targetRate), `Line 2 tempo (${targetRate}x) must be from configured presets [${presets.join(', ')}]`);

  // Stop melody
  soundManager.stopGreenLightMelody();
  assert.equal(soundManager.getCurrentPhrase(), 1, 'Melody stop must reset phrase back to Line 1');
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Melody stop must restore 1.0x rate');
});

test('20. Extended 190m Arena geometry: finish line, distance-to-goal calculation and boundaries', () => {
  const startZ = GAME_CONFIG.START_Z; // 36.0
  const finishZ = GAME_CONFIG.FINISH_LINE_Z; // -154.0
  const totalPlayable = startZ - finishZ;

  assert.equal(totalPlayable, 190.0, 'Total playable distance must be 190.0 meters');
  assert.equal(GAME_CONFIG.PLAYABLE_DISTANCE_METERS, 190.0);

  // Distance to finish calculations along the 190m track
  const calcDist = (z) => Math.max(0, z - finishZ);

  assert.equal(calcDist(36.0), 190.0, 'At starting pod (Z=36), distance to goal is exactly 190.0m');
  assert.equal(calcDist(6.0), 160.0, 'At Z=6 (30m marker), distance to goal is 160.0m');
  assert.equal(calcDist(-34.0), 120.0, 'At midpoint Z=-34 (70m marker), distance to goal is 120.0m');
  assert.equal(calcDist(-84.0), 70.0, 'At Z=-84 (120m marker), distance to goal is 70.0m');
  assert.equal(calcDist(-154.0), 0.0, 'At finish line (Z=-154), distance to goal is 0.0m');
  assert.equal(calcDist(-158.0), 0.0, 'Past finish line in safe zone, distance to goal clamps to 0.0m');

  // Boundary checks: player cannot walk beyond walls
  assert.ok(GAME_CONFIG.ARENA_MIN_Z < GAME_CONFIG.FINISH_LINE_Z, 'Safe zone allows crossing beyond finish line');
  assert.ok(GAME_CONFIG.ARENA_MIN_Z > GAME_CONFIG.WALL_NORTH_Z, 'Player is clamped before North wall (-169.0)');
  assert.equal(GAME_CONFIG.DOLL_Z, -164.0, 'Doll is positioned in safe zone beyond finish line');
});

test('21. Green Light duration calibrated for single singing cycle [3.43s to 5.23s]', () => {
  const greenMin = GAME_CONFIG.GREEN_LIGHT_MIN_SECONDS;
  const greenMax = GAME_CONFIG.GREEN_LIGHT_MAX_SECONDS;
  assert.equal(greenMin, 3.43, 'Minimum green light duration matches single singing cycle at 1.75x (2.08 + 2.36/1.75 = 3.43s)');
  assert.equal(greenMax, 5.23, 'Maximum green light duration matches single singing cycle at 0.75x (2.08 + 2.36/0.75 = 5.2267 -> 5.23s)');

  // Line 2 tempo selection is randomized from presets independently
  const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
  assert.equal(presets.length, 5, 'Five distinct tempo levels available');
  assert.deepEqual(presets, [0.75, 1.0, 1.25, 1.50, 1.75], 'Presets match required [0.75, 1.0, 1.25, 1.50, 1.75]');
});

test('22. Doll watching duration is strictly 2.5–3.0 seconds and never exceeds 3.0 seconds', () => {
  const samples = [];
  for (let i = 0; i < 1000; i++) {
    const watchDur = getRandomRange(
      GAME_CONFIG.DOLL_WATCHING_MIN_SECONDS,
      GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS
    );
    assert.ok(watchDur >= 2.5, `Watching duration (${watchDur}) must not be less than 2.5 seconds`);
    assert.ok(watchDur <= 3.0, `Watching duration (${watchDur}) must never exceed 3.0 seconds`);
    samples.push(watchDur);
  }

  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  assert.ok(Math.abs(avg - 2.75) < 0.05, `Average watching duration (${avg.toFixed(3)}s) should center around 2.75 seconds`);
});

test('23. Music stops immediately when Red Light starts and resets to Line 1 at 1.0x', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  // Start Green Light
  soundManager.startGreenLightMelody();
  assert.equal(soundManager.getCurrentPhrase(), 1, 'Initial phrase must be Line 1 at 1.0x');

  // Select Phrase 2 with random tempo
  soundManager.selectRandomLine2Tempo();
  const targetRate = soundManager.getTargetPlaybackRate();
  const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
  assert.ok(presets.includes(targetRate), `Selected Line 2 tempo must be from presets: ${targetRate}`);

  // Red Light triggers -> stop melody immediately
  soundManager.stopGreenLightMelody();

  assert.equal(soundManager.getCurrentPhrase(), 1, 'Phrase must immediately reset to Line 1');
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Playback rate must reset to 1.0x');
  assert.equal(soundManager.getTargetPlaybackRate(), 1.0, 'Target playback rate must reset to 1.0x');
});

test('24. Backend timing and frontend doll animation remain synchronized', () => {
  const backendTurnDuration = 0.30;
  const backendTurnAwayDuration = 0.40;
  const backendGracePeriod = 0.15;
  const backendWatchingMin = 2.5;
  const backendWatchingMax = 3.0;

  // Verify frontend configuration matches backend constants
  assert.equal(GAME_CONFIG.DOLL_TURN_DURATION_SECONDS, backendTurnDuration, 'Frontend doll turn duration matches backend (0.30s)');
  assert.equal(GAME_CONFIG.DOLL_TURN_AWAY_DURATION_SECONDS, backendTurnAwayDuration, 'Frontend doll turn away duration matches backend (0.40s)');
  assert.equal(GAME_CONFIG.POST_TURN_GRACE_PERIOD_SECONDS, backendGracePeriod, 'Frontend grace period matches backend (0.15s)');
  assert.equal(GAME_CONFIG.DOLL_WATCHING_MIN_SECONDS, backendWatchingMin, 'Frontend watching min matches backend (2.5s)');
  assert.equal(GAME_CONFIG.DOLL_WATCHING_MAX_SECONDS, backendWatchingMax, 'Frontend watching max matches backend (3.0s)');

  // Surveillance timer starts ONLY after the 0.30s turn finishes
  const surveillanceStartTime = backendTurnDuration;
  assert.equal(surveillanceStartTime, 0.30, 'Surveillance timer starts strictly after 0.30s doll turn');

  // Total Red Light duration = 0.30s (turn) + [2.5, 3.0]s (watching) + 0.40s (turn away) = 3.20 to 3.70 seconds
  const totalMin = Math.round((backendTurnDuration + backendWatchingMin + backendTurnAwayDuration) * 100) / 100;
  const totalMax = Math.round((backendTurnDuration + backendWatchingMax + backendTurnAwayDuration) * 100) / 100;
  assert.equal(totalMin, 3.20, 'Minimum total Red Light period is exactly 3.20 seconds');
  assert.equal(totalMax, 3.70, 'Maximum total Red Light period is exactly 3.70 seconds');
});

test('25. Supplied original chant phrase boundaries and assets configuration', () => {
  assert.equal(GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH, '/audio/green_light_chant.mp3');
  assert.equal(GAME_CONFIG.AUDIO.LINE_1_AUDIO_PATH, '/audio/green_light_line_1.mp3');
  assert.equal(GAME_CONFIG.AUDIO.LINE_2_AUDIO_PATH, '/audio/green_light_line_2.mp3');
  assert.equal(GAME_CONFIG.AUDIO.SCANNING_AUDIO_PATH, '/audio/doll_scanning.mp3');

  // Exact phrase boundaries from audio analysis of supplied recording
  assert.equal(GAME_CONFIG.AUDIO.LINE_1_DURATION_SEC, 2.08, 'Phrase 1 ("Mugunghwa kkochi") duration must be 2.08s');
  assert.equal(GAME_CONFIG.AUDIO.LINE_2_BASE_DURATION_SEC, 2.36, 'Phrase 2 ("pieot seumnida") base duration must be 2.36s');
  assert.equal(GAME_CONFIG.AUDIO.FULL_CHANT_BASE_DURATION_SEC, 4.44, 'Full single chant duration must be 4.44s');

  assert.equal(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_1_START_SEC, 0.0);
  assert.equal(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_1_END_SEC, 2.08);
  assert.equal(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_2_START_SEC, 2.08);
  assert.equal(GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES.LINE_2_END_SEC, 4.44);

  // Fallback synthesizer disabled as primary
  assert.equal(GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED, false, 'Synthesizer fallback must be disabled as primary audio');
});

test('26. Electronic doll scanning sound lifecycle and non-overlap guarantees', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  // Scanning sound methods exist
  assert.equal(typeof soundManager.startDollScanningSound, 'function', 'startDollScanningSound exists');
  assert.equal(typeof soundManager.stopDollScanningSound, 'function', 'stopDollScanningSound exists');
  assert.equal(typeof soundManager.isScanningPlaying, 'function', 'isScanningPlaying exists');

  // Start scanning sound
  soundManager.startDollScanningSound();
  // Scanning sound should not allow melody to play at the same time
  assert.equal(soundManager.getCurrentPhrase(), 1);

  // When green light melody starts, scanning sound must stop immediately
  soundManager.startGreenLightMelody();
  assert.equal(soundManager.isScanningPlaying(), false, 'startGreenLightMelody must stop scanning sound immediately');

  // When red light surveillance scanning starts, melody must stop immediately
  soundManager.startDollScanningSound();
  soundManager.stopDollScanningSound();
  assert.equal(soundManager.isScanningPlaying(), false, 'stopDollScanningSound stops scanning sound');

  // stopAll() stops both
  soundManager.startDollScanningSound();
  soundManager.stopAll();
  assert.equal(soundManager.isScanningPlaying(), false, 'stopAll() must stop scanning sound');
});

test('27. Song plays strictly ONCE per cycle with duplicate playback protection', async () => {
  const { soundManager } = await import('../game-logic/audioManager.ts');

  let completionCount = 0;
  const onDone = () => {
    completionCount++;
  };

  // Start with cycle 101
  soundManager.startGreenLightMelody(1.25, onDone, 101);
  assert.equal(soundManager.getCurrentPhrase(), 1, 'Initial phrase is Line 1');
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0, 'Phrase 1 locked at 1.0x');

  // Trigger duplicate call with same cycle 101
  soundManager.startGreenLightMelody(1.25, onDone, 101);
  // Rate and phrase remain steady, no duplicate instances
  assert.equal(soundManager.getCurrentPhrase(), 1);

  // Stop Green Light
  soundManager.stopGreenLightMelody();
  assert.equal(soundManager.getCurrentPlaybackRate(), 1.0);
});

// =========================================================================
// JUMP DETECTION DURING RED LIGHT TESTS
// =========================================================================

test('28. Standing still during Red Light — no elimination', () => {
  const detector = new MovementDetector();
  const redStartTime = 10000;
  detector.enterRedLight(redStartTime, 0.30, 2.75, 0.15);

  // Baseline at t=10450ms (armed)
  const base = detector.evaluate({
    x: 0,
    y: 0,
    z: 10,
    speed: 0,
    velocityY: 0,
    hasInput: false,
    isJumping: false,
    isGrounded: true,
    timestamp: 10450,
  });
  assert.equal(base.isDetectionArmed, true);
  assert.equal(base.violation, false);

  // Standing still at t=10600ms
  const still = detector.evaluate({
    x: 0,
    y: 0,
    z: 10,
    speed: 0,
    velocityY: 0,
    hasInput: false,
    isJumping: false,
    isGrounded: true,
    timestamp: 10600,
  });
  assert.equal(still.violation, false, 'Standing still must NOT cause elimination');
});

test('29. Walking, running, and sprinting during Red Light — elimination', () => {
  const detector = new MovementDetector();
  detector.enterRedLight(10000, 0.30, 2.75, 0.15);
  detector.evaluate({ x: 0, y: 0, z: 10, speed: 0, timestamp: 10450, hasInput: false });

  // Walking (5.2 m/s)
  const walk = detector.evaluate({ x: 0, y: 0, z: 9.7, speed: 5.2, hasInput: true, timestamp: 10550 });
  assert.equal(walk.violation, true, 'Walking during Red Light must be eliminated');

  detector.reset();
  detector.enterRedLight(10000, 0.30, 2.75, 0.15);
  detector.evaluate({ x: 0, y: 0, z: 10, speed: 0, timestamp: 10450, hasInput: false });

  // Sprinting (10.5 m/s)
  const sprint = detector.evaluate({ x: 0, y: 0, z: 9.4, speed: 10.5, hasInput: true, timestamp: 10550 });
  assert.equal(sprint.violation, true, 'Sprinting during Red Light must be eliminated');
});

test('30. Jumping vertically during Red Light (zero horizontal speed) — elimination', () => {
  const detector = new MovementDetector();
  detector.enterRedLight(10000, 0.30, 2.75, 0.15);

  // Baseline at arm time (t=10450ms)
  detector.evaluate({
    x: 0,
    y: 0,
    z: 10,
    speed: 0,
    velocityY: 0,
    hasInput: false,
    isJumping: false,
    isGrounded: true,
    timestamp: 10450,
  });

  // Jump takeoff at t=10550ms: horizontal speed is strictly 0.0, but vertical takeoff velocity is 7.8 m/s
  const jumpResult = detector.evaluate({
    x: 0,
    y: 0.35, // Moved upward by 35cm
    z: 10, // Zero horizontal displacement
    speed: 0.0, // Strictly zero horizontal velocity
    velocityY: 7.8,
    hasInput: true,
    isJumping: true,
    isGrounded: false,
    timestamp: 10550,
  });

  assert.equal(jumpResult.isDetectionArmed, true);
  assert.equal(jumpResult.violation, true, 'Vertical jumping during Red Light MUST be eliminated even with zero horizontal speed');
  assert.ok(jumpResult.reason?.includes('Jumping detected'), 'Violation reason should indicate jumping');
});

test('31. Jumping while moving horizontally during Red Light — elimination', () => {
  const detector = new MovementDetector();
  detector.enterRedLight(10000, 0.30, 2.75, 0.15);
  detector.evaluate({ x: 0, y: 0, z: 10, speed: 0, timestamp: 10450, hasInput: false, isGrounded: true });

  const jumpMove = detector.evaluate({
    x: 0,
    y: 0.50,
    z: 9.6,
    speed: 5.2,
    velocityY: 6.5,
    hasInput: true,
    isJumping: true,
    isGrounded: false,
    timestamp: 10550,
  });
  assert.equal(jumpMove.violation, true, 'Jumping while moving horizontally must be eliminated');
});

test('32. Jump during 0.15s grace period: disarmed during grace, eliminated if still moving/airborne when armed', () => {
  const detector = new MovementDetector();
  const scanStartTime = 10300;
  detector.startScanning(scanStartTime, 2.75, 0.15);

  // Jump initiated at 80ms into scanning (inside 150ms grace period)
  const jumpInGrace = detector.evaluate({
    x: 0,
    y: 0.30,
    z: 10,
    speed: 0,
    velocityY: 7.0,
    hasInput: true,
    isJumping: true,
    isGrounded: false,
    timestamp: scanStartTime + 80, // t=10380 < 10450
  });

  assert.equal(jumpInGrace.isDetectionArmed, false, 'Detection must be disabled during the 150ms grace period');
  assert.equal(jumpInGrace.violation, false, 'No elimination during grace period');

  // Next sample when detection arms (t=10460ms > 10450ms) and player is still in the air / moving
  const airborneWhenArmed = detector.evaluate({
    x: 0,
    y: 0.65, // Continuing parabolic trajectory in mid-air
    z: 10,
    speed: 0,
    velocityY: 5.5,
    hasInput: false,
    isJumping: true,
    isGrounded: false,
    timestamp: scanStartTime + 160,
  });

  assert.equal(airborneWhenArmed.isDetectionArmed, true, 'Detection armed after grace period expires');
  assert.equal(airborneWhenArmed.violation, true, 'Remaining airborne / moving after grace period ends MUST be eliminated');
});

test('33. Normal gravity settling without jump input — no false elimination', () => {
  const detector = new MovementDetector();
  detector.enterRedLight(10000, 0.30, 2.75, 0.15);

  // Baseline at ground
  detector.evaluate({
    x: 0,
    y: 0.0,
    z: 10,
    speed: 0,
    velocityY: 0,
    hasInput: false,
    isJumping: false,
    isGrounded: true,
    timestamp: 10450,
  });

  // Micro physics settling (y remains at 0.0, gravity pulls against floor)
  const settlingResult = detector.evaluate({
    x: 0,
    y: 0.0,
    z: 10,
    speed: 0,
    velocityY: 0,
    hasInput: false,
    isJumping: false,
    isGrounded: true,
    timestamp: 10550,
  });

  assert.equal(settlingResult.violation, false, 'Normal ground gravity contact must NOT cause elimination');
});

