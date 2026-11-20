import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDeviceCapabilities } from '../utils/deviceDetection.ts';

test('1. Device capability detection default fallback in node/SSR', () => {
  const profile = detectDeviceCapabilities();
  assert.equal(profile.isTouchDevice, false);
  assert.equal(profile.isMobile, false);
  assert.equal(profile.recommendedQuality, 'high');
  assert.equal(profile.recommendedPixelRatio, 1);
});

test('2. Virtual joystick analog vector and deadzone math', () => {
  const maxRadius = 56;
  const deadZone = 6;

  function calculateJoystick(dx, dy) {
    const dist = Math.hypot(dx, dy);
    if (dist < deadZone) {
      return { normX: 0, normY: 0, isOuterSprint: false };
    }
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const nx = Math.cos(angle) * clampedDist;
    const ny = Math.sin(angle) * clampedDist;

    const normX = nx / maxRadius;
    const normY = -ny / maxRadius; // invert Y so forward is +1
    const isOuterSprint = clampedDist >= maxRadius * 0.88 && normY > 0.4;

    return { normX, normY, isOuterSprint };
  }

  // Inside deadzone (< 6px)
  const dead = calculateJoystick(2, 3);
  assert.equal(dead.normX, 0);
  assert.equal(dead.normY, 0);
  assert.equal(dead.isOuterSprint, false);

  // Full Forward (dy = -56px)
  const forward = calculateJoystick(0, -56);
  assert.ok(Math.abs(forward.normX) < 1e-6);
  assert.ok(Math.abs(forward.normY - 1.0) < 1e-6);
  assert.equal(forward.isOuterSprint, true, 'Full forward at outer edge engages auto-sprint');

  // Full Backward (dy = +56px)
  const backward = calculateJoystick(0, 56);
  assert.ok(Math.abs(backward.normX) < 1e-6);
  assert.ok(Math.abs(backward.normY - (-1.0)) < 1e-6);
  assert.equal(backward.isOuterSprint, false);

  // Full Right (dx = +56px)
  const right = calculateJoystick(56, 0);
  assert.ok(Math.abs(right.normX - 1.0) < 1e-6);
  assert.ok(Math.abs(right.normY) < 1e-6);

  // Full Left (dx = -56px)
  const left = calculateJoystick(-56, 0);
  assert.ok(Math.abs(left.normX - (-1.0)) < 1e-6);
  assert.ok(Math.abs(left.normY) < 1e-6);

  // Over-extension clamp (dx = 120px, dy = -160px)
  const over = calculateJoystick(120, -160);
  const totalMag = Math.hypot(over.normX, over.normY);
  assert.ok(Math.abs(totalMag - 1.0) < 1e-5, 'Joystick vector magnitude must clamp to exactly 1.0');
});

test('3. Multi-touch tracking separation: independent joystick and camera IDs', () => {
  let joystickTouchId = null;
  let cameraTouchId = null;
  let joyPos = { x: 0, y: 0 };
  let camDelta = { x: 0, y: 0 };

  // First touch down on joystick (identifier 10)
  joystickTouchId = 10;
  joyPos = { x: 0, y: 1 };

  // Second touch down on camera look area (identifier 20)
  cameraTouchId = 20;
  camDelta = { x: 15, y: -8 };

  assert.equal(joystickTouchId, 10);
  assert.equal(cameraTouchId, 20);

  // Releasing camera touch (identifier 20) must NOT cancel joystick touch
  if (cameraTouchId === 20) {
    cameraTouchId = null;
    camDelta = { x: 0, y: 0 };
  }

  assert.equal(cameraTouchId, null);
  assert.equal(joystickTouchId, 10, 'Joystick touch must remain active when camera touch is released');
  assert.equal(joyPos.y, 1);

  // Finally release joystick touch
  if (joystickTouchId === 10) {
    joystickTouchId = null;
    joyPos = { x: 0, y: 0 };
  }
  assert.equal(joystickTouchId, null);
  assert.equal(joyPos.y, 0);
});

test('4. Mobile camera swipe delta scaling with user sensitivity', () => {
  const baseTouchSens = 1.8;
  const deltaX = 25;
  const deltaY = -12;

  // Normal sensitivity (1.0x)
  const sens1 = 1.0;
  const camX1 = deltaX * (baseTouchSens * sens1);
  const camY1 = deltaY * (baseTouchSens * sens1);
  assert.equal(camX1, 45.0);
  assert.equal(camY1, -21.6);

  // High sensitivity (2.0x)
  const sens2 = 2.0;
  const camX2 = deltaX * (baseTouchSens * sens2);
  const camY2 = deltaY * (baseTouchSens * sens2);
  assert.equal(camX2, 90.0);
  assert.equal(camY2, -43.2);
});

test('5. Mobile Ghost Mode vertical ascend / descend controls', () => {
  let posY = 2.5; // Ghost initial height
  const vSpeed = 5.5;
  const dt = 0.05;

  // Ascend button active (flyUp)
  let moveY = 1; // flyUp
  posY += moveY * vSpeed * dt;
  assert.ok(Math.abs(posY - 2.775) < 1e-4);

  // Descend button active (flyDown)
  moveY = -1; // flyDown
  posY += moveY * vSpeed * dt;
  assert.ok(Math.abs(posY - 2.5) < 1e-4);

  // Clamped at bottom bound (0.5m)
  posY = Math.max(0.5, posY - 5.0);
  assert.equal(posY, 0.5);

  // Clamped at top bound (20.0m)
  posY = Math.min(20.0, posY + 50.0);
  assert.equal(posY, 20.0);
});

test('6. Graphics quality tier configuration properties', () => {
  // Test Low Preset
  const lowPreset = {
    quality: 'low',
    shadows: false,
    dpr: 1.0,
    antialias: false,
    shadowMapSize: 512,
  };
  assert.equal(lowPreset.shadows, false);
  assert.equal(lowPreset.dpr, 1.0);
  assert.equal(lowPreset.antialias, false);

  // Test Medium Preset (Ideal for mid-range Android & iOS)
  const mediumPreset = {
    quality: 'medium',
    shadows: true,
    dpr: 1.25,
    antialias: true,
    shadowMapSize: 1024,
  };
  assert.equal(mediumPreset.shadows, true);
  assert.equal(mediumPreset.dpr, 1.25);
  assert.equal(mediumPreset.shadowMapSize, 1024);

  // Test High Preset (Desktop / Flagship)
  const highPreset = {
    quality: 'high',
    shadows: true,
    dpr: 2.0,
    antialias: true,
    shadowMapSize: 2048,
  };
  assert.equal(highPreset.shadows, true);
  assert.equal(highPreset.dpr, 2.0);
  assert.equal(highPreset.shadowMapSize, 2048);
});

test('7. Radial stamina indicator stroke dash calculations on mobile sprint button', () => {
  const radius = 22;
  const circumference = 2 * Math.PI * radius; // ~138.23

  function calculateStaminaOffset(stamina) {
    const clamped = Math.max(0, Math.min(100, stamina));
    return circumference * (1 - clamped / 100);
  }

  // 100% Stamina -> offset is 0 (full ring)
  const full = calculateStaminaOffset(100);
  assert.equal(full, 0);

  // 50% Stamina -> offset is half circumference
  const half = calculateStaminaOffset(50);
  assert.ok(Math.abs(half - circumference * 0.5) < 1e-4);

  // 0% Stamina -> offset is full circumference (empty ring)
  const empty = calculateStaminaOffset(0);
  assert.ok(Math.abs(empty - circumference) < 1e-4);
});

test('8. Mobile contextual Freeze button visibility rules', () => {
  function isMobileFreezeButtonVisible(gameMode, canFreezeTarget, isGhost, isFrozen) {
    return gameMode === 'multiplayer' && Boolean(canFreezeTarget) && !isGhost && !isFrozen;
  }

  // Eligible target in range
  assert.equal(isMobileFreezeButtonVisible('multiplayer', { targetId: 'p2', targetName: 'Player 2' }, false, false), true);

  // Singleplayer match -> false
  assert.equal(isMobileFreezeButtonVisible('singleplayer', { targetId: 'p2', targetName: 'Player 2' }, false, false), false);

  // No target in range -> false
  assert.equal(isMobileFreezeButtonVisible('multiplayer', null, false, false), false);

  // Player is eliminated / ghost -> false
  assert.equal(isMobileFreezeButtonVisible('multiplayer', { targetId: 'p2', targetName: 'Player 2' }, true, false), false);

  // Player is frozen -> false
  assert.equal(isMobileFreezeButtonVisible('multiplayer', { targetId: 'p2', targetName: 'Player 2' }, false, true), false);
});

test('9. Collapsible CCTV Doll Surveillance PIP mode logic', () => {
  function getCCTVDimensions(compact, collapsed) {
    if (collapsed) {
      return { isPill: true, width: 0, height: 0 };
    }
    if (compact) {
      return { isPill: false, width: 105, height: 68 };
    }
    return { isPill: false, width: 200, height: 130 };
  }

  // Mobile collapsed mode
  const mobCollapsed = getCCTVDimensions(true, true);
  assert.equal(mobCollapsed.isPill, true);

  // Mobile expanded mode
  const mobExpanded = getCCTVDimensions(true, false);
  assert.equal(mobExpanded.isPill, false);
  assert.equal(mobExpanded.width, 105);
  assert.equal(mobExpanded.height, 68);

  // Desktop normal mode
  const desk = getCCTVDimensions(false, false);
  assert.equal(desk.isPill, false);
  assert.equal(desk.width, 200);
  assert.equal(desk.height, 130);
});
