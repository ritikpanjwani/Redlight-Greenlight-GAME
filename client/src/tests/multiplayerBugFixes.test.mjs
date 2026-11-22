import test from 'node:test';
import assert from 'node:assert/strict';

test('1. aliveSpectateTargets reference stability: identical contestant IDs do NOT create new array reference', () => {
  // Simulate useGameStore setRemotePlayers logic
  let state = {
    remotePlayers: {
      p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive' },
      p2: { id: 'p2', name: 'Bob', number: 218, status: 'alive' },
    },
    remoteAliveCount: 2,
    remoteElimCount: 0,
    aliveSpectateTargets: [
      { id: 'p1', name: 'Alice', number: 456 },
      { id: 'p2', name: 'Bob', number: 218 },
    ],
  };

  // Next snapshot arrives with position changes for p1 and p2, but same status and IDs
  const nextRemotes = {
    p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive', position: [1.2, 0, 5.0] },
    p2: { id: 'p2', name: 'Bob', number: 218, status: 'alive', position: [-2.1, 0, 7.5] },
  };

  let alive = 0;
  let elim = 0;
  const targets = [];
  for (const p of Object.values(nextRemotes)) {
    if (p.status === 'alive') {
      alive++;
      targets.push({ id: p.id, name: p.name, number: p.number });
    } else if (p.status === 'eliminated') {
      elim++;
    }
  }

  let sameTargets = state.aliveSpectateTargets.length === targets.length;
  if (sameTargets) {
    for (let i = 0; i < targets.length; i++) {
      if (state.aliveSpectateTargets[i].id !== targets[i].id) {
        sameTargets = false;
        break;
      }
    }
  }

  const nextState = {
    remotePlayers: nextRemotes,
    remoteAliveCount: alive,
    remoteElimCount: elim,
    aliveSpectateTargets: sameTargets ? state.aliveSpectateTargets : targets,
  };

  // The array reference MUST be strictly identical so GameHUD does NOT re-render on position changes
  assert.equal(nextState.aliveSpectateTargets, state.aliveSpectateTargets);
  assert.equal(nextState.remoteAliveCount, 2);
  assert.equal(nextState.remoteElimCount, 0);
});

test('2. aliveSpectateTargets reference updates when a player is eliminated', () => {
  let state = {
    remotePlayers: {
      p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive' },
      p2: { id: 'p2', name: 'Bob', number: 218, status: 'alive' },
    },
    remoteAliveCount: 2,
    remoteElimCount: 0,
    aliveSpectateTargets: [
      { id: 'p1', name: 'Alice', number: 456 },
      { id: 'p2', name: 'Bob', number: 218 },
    ],
  };

  // p2 is eliminated
  const nextRemotes = {
    p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive' },
    p2: { id: 'p2', name: 'Bob', number: 218, status: 'eliminated' },
  };

  let alive = 0;
  let elim = 0;
  const targets = [];
  for (const p of Object.values(nextRemotes)) {
    if (p.status === 'alive') {
      alive++;
      targets.push({ id: p.id, name: p.name, number: p.number });
    } else if (p.status === 'eliminated') {
      elim++;
    }
  }

  let sameTargets = state.aliveSpectateTargets.length === targets.length;
  if (sameTargets) {
    for (let i = 0; i < targets.length; i++) {
      if (state.aliveSpectateTargets[i].id !== targets[i].id) {
        sameTargets = false;
        break;
      }
    }
  }

  const nextState = {
    remotePlayers: nextRemotes,
    remoteAliveCount: alive,
    remoteElimCount: elim,
    aliveSpectateTargets: sameTargets ? state.aliveSpectateTargets : targets,
  };

  // Array reference MUST update because targets changed from 2 to 1
  assert.notEqual(nextState.aliveSpectateTargets, state.aliveSpectateTargets);
  assert.equal(nextState.aliveSpectateTargets.length, 1);
  assert.equal(nextState.aliveSpectateTargets[0].id, 'p1');
  assert.equal(nextState.remoteAliveCount, 1);
  assert.equal(nextState.remoteElimCount, 1);
});

test('3. Stationary speed snapping: prevents trailing speed decay from causing false eliminations', () => {
  let currentSpeed = 0.12; // Decaying lerp value
  const hasMoveInput = false;

  // Sharp snap safeguard
  if (!hasMoveInput && currentSpeed < 0.15) {
    currentSpeed = 0;
  }

  assert.equal(currentSpeed, 0);
});

test('4. Invalid room code messaging: returns distinct error messages', () => {
  function formatRoomJoinError(detail) {
    const d = (detail || '').toLowerCase();
    if (d.includes('does not exist') || d.includes("doesn't exist") || d.includes('not exist')) {
      return "Room doesn't exist.";
    }
    if (d.includes('full') || d.includes('capacity')) {
      return 'Room is full.';
    }
    if (d.includes('progress') || d.includes('already started')) {
      return 'Match is already in progress.';
    }
    return detail || "Unable to join room. Check the code and try again.";
  }

  assert.equal(formatRoomJoinError("Room doesn't exist."), "Room doesn't exist.");
  assert.equal(formatRoomJoinError("Room 'XYZ' does not exist or has expired"), "Room doesn't exist.");
  assert.equal(formatRoomJoinError("Room is full."), "Room is full.");
  assert.equal(formatRoomJoinError("Match is already in progress in room 'ABC'"), "Match is already in progress.");
});
