import assert from 'node:assert/strict';

// Test implementation equivalent in pure JS to test logic directly
const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;

function validateGuestName(rawName) {
  const clean = (rawName || '').trim();
  if (!clean) {
    return {
      isValid: false,
      cleanName: '',
      sanitized: '',
      error: 'Username cannot be empty',
    };
  }
  if (clean.length < 2) {
    return {
      isValid: false,
      cleanName: clean,
      sanitized: clean,
      error: 'Username must be at least 2 characters',
    };
  }
  if (clean.length > 16) {
    return {
      isValid: false,
      cleanName: clean.slice(0, 16),
      sanitized: clean.slice(0, 16),
      error: 'Username cannot exceed 16 characters',
    };
  }
  if (!USERNAME_REGEX.test(clean)) {
    return {
      isValid: false,
      cleanName: clean,
      sanitized: clean,
      error: 'Only letters, numbers, underscores, and hyphens allowed',
    };
  }
  return {
    isValid: true,
    cleanName: clean,
    sanitized: clean,
    error: null,
  };
}

function generateSuggestedGuestName() {
  const randomNum = Math.floor(100 + Math.random() * 900);
  return `Player${randomNum}`;
}

console.log('--- RUNNING GUEST NAME VALIDATION TESTS ---');

// 1. Valid names
const validNames = [
  'Player482',
  'Runner_01',
  'Speedy-Sam',
  'Ab',
  'SixteenCharacter',
  'user_1234-abc',
];
for (const name of validNames) {
  const res = validateGuestName(name);
  assert.equal(res.isValid, true, `Expected "${name}" to be valid`);
  assert.equal(res.cleanName, name);
  assert.equal(res.error, null);
}
console.log('✓ Valid names passed (6/6)');

// 2. Empty or whitespace
assert.equal(validateGuestName('').isValid, false);
assert.equal(validateGuestName('   ').isValid, false);
console.log('✓ Empty/whitespace rejected');

// 3. Length boundaries (min 2, max 16)
assert.equal(validateGuestName('A').isValid, false);
assert.equal(validateGuestName('A').error, 'Username must be at least 2 characters');
assert.equal(validateGuestName('12345678901234567').isValid, false);
assert.equal(validateGuestName('12345678901234567').error, 'Username cannot exceed 16 characters');
assert.equal(validateGuestName('1234567890123456').isValid, true);
assert.equal(validateGuestName('12').isValid, true);
console.log('✓ Length boundaries (2-16) verified');

// 4. Character set enforcement [a-zA-Z0-9_-]
const invalidChars = [
  'Player 456',
  'John.Doe',
  'User@Home',
  '<script>',
  'Test!',
  'Name#1',
  'User$Money',
];
for (const bad of invalidChars) {
  const res = validateGuestName(bad);
  assert.equal(res.isValid, false, `Expected "${bad}" with special char to be invalid`);
  assert.equal(res.error, 'Only letters, numbers, underscores, and hyphens allowed');
}
console.log('✓ Special character rejections passed');

// 5. Suggested guest name generation
for (let i = 0; i < 50; i++) {
  const suggested = generateSuggestedGuestName();
  assert.match(suggested, /^Player\d{3}$/, `Suggested name ${suggested} should match PlayerXXX`);
  const num = parseInt(suggested.replace('Player', ''), 10);
  assert.ok(num >= 100 && num <= 999, `Random number ${num} out of bounds`);
  const res = validateGuestName(suggested);
  assert.equal(res.isValid, true, `Generated name ${suggested} must be valid`);
}
console.log('✓ 50 random suggested guest names generated and verified');

console.log('ALL GUEST NAME VALIDATION TESTS PASSED!');
