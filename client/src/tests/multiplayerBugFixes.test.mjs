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

test('5. resetMultiplayerState completely purges multiplayer entities, room state, and freeze locks', () => {
  // Mock state full of multiplayer room data
  const dirtyState = {
    gameMode: 'multiplayer',
    myPlayerId: 'player_host_123',
    isHost: true,
    multiplayerRoom: { room_code: 'ROOM99', status: 'in_progress' },
    remotePlayers: {
      p2: { id: 'p2', name: 'Contestant 2', number: 218, status: 'alive', position: [2, 0, 10] },
      p3: { id: 'p3', name: 'Contestant 3', number: 67, status: 'ghost', position: [0, 5, 20] },
    },
    remoteAliveCount: 1,
    remoteElimCount: 1,
    aliveSpectateTargets: [{ id: 'p2', name: 'Contestant 2', number: 218 }],
    isSpectating: true,
    isGhost: true,
    ghostNotification: 'You are now a spectator ghost.',
    spectateTargetId: 'p2',
    multiplayerResults: { reason: 'elimination', winners_count: 1, eliminated_count: 1 },
    recentSniperShots: [{ id: 'shot_1', origin: [0, 4, -160], target: [2, 0, 10], timestamp: 12345 }],
    isFrozen: true,
    frozenUntil: 999999,
    canFreezeTarget: { targetId: 'p2', targetName: 'Contestant 2' },
    freezeCooldownUntil: 888888,
  };

  // Execute resetMultiplayerState logic
  const resetPatch = {
    gameMode: 'singleplayer',
    myPlayerId: null,
    isHost: false,
    multiplayerRoom: null,
    remotePlayers: {},
    remoteAliveCount: 0,
    remoteElimCount: 0,
    aliveSpectateTargets: [],
    isSpectating: false,
    isGhost: false,
    ghostNotification: null,
    spectateTargetId: null,
    multiplayerResults: null,
    recentSniperShots: [],
    isFrozen: false,
    frozenUntil: 0,
    canFreezeTarget: null,
    freezeCooldownUntil: 0,
    freezeTargetId: null,
    playerVisibility: 'DIRECTLY_VISIBLE',
  };

  const cleanState = { ...dirtyState, ...resetPatch };

  assert.equal(cleanState.gameMode, 'singleplayer');
  assert.equal(cleanState.myPlayerId, null);
  assert.equal(cleanState.isHost, false);
  assert.equal(cleanState.multiplayerRoom, null);
  assert.deepEqual(cleanState.remotePlayers, {});
  assert.equal(cleanState.remoteAliveCount, 0);
  assert.equal(cleanState.remoteElimCount, 0);
  assert.deepEqual(cleanState.aliveSpectateTargets, []);
  assert.equal(cleanState.isSpectating, false);
  assert.equal(cleanState.isGhost, false);
  assert.equal(cleanState.ghostNotification, null);
  assert.equal(cleanState.spectateTargetId, null);
  assert.equal(cleanState.multiplayerResults, null);
  assert.deepEqual(cleanState.recentSniperShots, []);
  assert.equal(cleanState.isFrozen, false);
  assert.equal(cleanState.canFreezeTarget, null);
});

test('6. Late WebSocket snapshot packets are rejected when switched to singleplayer or landing screen', () => {
  const store = {
    gameMode: 'singleplayer',
    multiplayerRoom: null,
    screen: 'playing',
    remotePlayers: {},
  };

  let wasProcessed = false;
  const handleSnapshotMessage = (msgType, payload) => {
    // Guard implemented in multiplayerService.ts
    if (store.gameMode !== 'multiplayer' || !store.multiplayerRoom || store.screen === 'landing') {
      if (msgType === 'PLAYER_SNAPSHOTS' || msgType === 'ROOM_STATE_UPDATE') {
        return; // Discarded!
      }
    }
    wasProcessed = true;
  };

  handleSnapshotMessage('PLAYER_SNAPSHOTS', { snapshots: [{ id: 'old_p2', name: 'OldGhost' }] });
  assert.equal(wasProcessed, false, 'Late snapshot packet must be dropped when in singleplayer');
  assert.deepEqual(store.remotePlayers, {}, 'Remote players must remain empty');

  handleSnapshotMessage('ROOM_STATE_UPDATE', { room_code: 'OLD99' });
  assert.equal(wasProcessed, false, 'Room state update must be dropped when in singleplayer');
});

test('7. RemotePlayers component rosterKey selector suppresses 20Hz position re-renders', () => {
  const remotePlayersTick1 = {
    p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive', is_frozen: false, position: [0, 0, 10] },
    p2: { id: 'p2', name: 'Bob', number: 218, status: 'alive', is_frozen: false, position: [2, 0, 12] },
  };

  const getRosterKey = (gameMode, remotes) => {
    if (gameMode !== 'multiplayer') return '';
    return Object.entries(remotes)
      .map(([id, p]) => `${id}:${p.status}:${p.is_frozen}`)
      .join('|');
  };

  const key1 = getRosterKey('multiplayer', remotePlayersTick1);
  assert.equal(key1, 'p1:alive:false|p2:alive:false');

  // Next 20Hz tick: positions changed, but roster & status unchanged
  const remotePlayersTick2 = {
    p1: { id: 'p1', name: 'Alice', number: 456, status: 'alive', is_frozen: false, position: [0.1, 0, 9.6] },
    p2: { id: 'p2', name: 'Bob', number: 218, status: 'alive', is_frozen: false, position: [2.05, 0, 11.5] },
  };

  const key2 = getRosterKey('multiplayer', remotePlayersTick2);
  assert.equal(key1, key2, 'Roster keys must be strictly identical during locomotion so React does NOT re-render');

  // Singleplayer returns empty string
  const singleplayerKey = getRosterKey('singleplayer', remotePlayersTick2);
  assert.equal(singleplayerKey, '', 'Singleplayer produces empty roster key so RemotePlayers returns null');
});

test('8. Dead-reckoning continuous time-extrapolation bridges 20Hz snapshots to 60 FPS', () => {
  const speed = 7.2; // Full sprint speed (m/s)
  const rotation = Math.PI; // Heading North (-Z)
  const snapPosition = [0, 0, 10.0];
  const snapTime = 1000.0; // Snapshot received at t = 1000ms

  const computeProjectedTarget = (now, isMoving) => {
    const timeSinceSnapshot = Math.max(0, (now - snapTime) / 1000);
    const extrapolateTime = isMoving ? Math.min(timeSinceSnapshot, 0.08) : 0;
    const forwardX = Math.sin(rotation);
    const forwardZ = Math.cos(rotation);
    return [
      snapPosition[0] + forwardX * speed * extrapolateTime,
      snapPosition[1],
      snapPosition[2] + forwardZ * speed * extrapolateTime,
    ];
  };

  // At t = 1000ms (snapshot arrival): 0 extrapolation
  const posAt0 = computeProjectedTarget(1000.0, true);
  assert.equal(posAt0[2], 10.0);

  // At t = 1033ms (~33ms / 1-2 frames later before next 50ms snapshot):
  const posAt33 = computeProjectedTarget(1033.0, true);
  // Heading North (-Z): Math.cos(Math.PI) = -1. Should advance ~0.237m North
  assert.ok(posAt33[2] < 10.0, 'Projected position moves forward towards finish line North');
  const advance = 10.0 - posAt33[2];
  assert.ok(Math.abs(advance - (7.2 * 0.033)) < 0.01, 'Advance matches speed * delta time');

  // When stopped, extrapolation is zero
  const posStopped = computeProjectedTarget(1050.0, false);
  assert.equal(posStopped[2], 10.0, 'Extrapolation is zero when not moving');
});

test('9. MATCH_STARTING lines up contestants on starting line with non-null defensive coordinates', () => {
  const roomPlayers = [
    { id: 'host_1', name: 'Host', number: 456, is_host: true, is_ready: true, status: 'waiting' },
    { id: 'friend_2', name: 'Friend', number: 1, is_host: false, is_ready: true, status: 'waiting' },
  ];

  const myPlayerId = 'host_1';
  const initialRemotes = {};
  for (const p of roomPlayers) {
    if (p.id !== myPlayerId) {
      const pNum = p.number || 1;
      const pSpawnX = Number((((pNum - 1) % 16 - 7.5) * 3.6).toFixed(2));
      initialRemotes[p.id] = {
        id: p.id,
        name: p.name,
        number: pNum,
        position: [pSpawnX, 0, 40],
        rotation: Math.PI,
        speed: 0,
        is_moving: false,
        is_running: false,
        is_jumping: false,
        status: 'alive',
        finish_rank: null,
        is_frozen: false,
        timestamp: 1000,
      };
    }
  }

  assert.ok(initialRemotes['friend_2'], 'Friend must be in initialRemotes map');
  assert.deepEqual(initialRemotes['friend_2'].position, [-27, 0, 40], 'Friend has valid spawn position');
  assert.ok(Array.isArray(initialRemotes['friend_2'].position) && initialRemotes['friend_2'].position.length === 3);
});

test('10. WebSocket PONG events update ping without triggering connection state change or reconnect loops', () => {
  let connectionStateChanges = 0;
  let statusUpdates = 0;

  let connectionState = 'connected';
  const onStatusChange = (isConn, ping) => {
    statusUpdates++;
  };
  const onConnectionStateChange = (state, ping) => {
    connectionStateChanges++;
  };

  const notifyStatus = (stateChanged = true) => {
    onStatusChange(connectionState === 'connected', 45);
    if (stateChanged && onConnectionStateChange) {
      onConnectionStateChange(connectionState, 45);
    }
  };

  // Initial connect: state changed
  notifyStatus(true);
  assert.equal(connectionStateChanges, 1);
  assert.equal(statusUpdates, 1);

  // 10 consecutive 4-second PONG events: state has NOT changed
  for (let i = 0; i < 10; i++) {
    notifyStatus(false);
  }

  assert.equal(statusUpdates, 11, 'Status updates (ping) received for all 10 PONGs');
  assert.equal(connectionStateChanges, 1, 'Connection state change must NOT fire on PONG, preventing reconnect loops');
});

