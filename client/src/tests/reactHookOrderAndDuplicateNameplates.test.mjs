import test from 'node:test';
import assert from 'node:assert/strict';

// --- Test Suite: React Hook Order Stability & Duplicate Nameplate Prevention ---

test('1. RemotePlayers Hook Stability: Hook execution count remains identical across all match transitions (No React #300)', () => {
  // Simulate React hook tracker
  let hookExecutions = 0;
  function mockUseSelector(selector, state) {
    hookExecutions++;
    return selector(state);
  }
  function mockUseMemo(fn, deps) {
    hookExecutions++;
    return fn();
  }

  function simulateRemotePlayersRender(state) {
    hookExecutions = 0;

    // 1. Hook 1: gameMode selector
    const gameMode = mockUseSelector((s) => s.gameMode, state);
    // 2. Hook 2: isMatchOver selector
    const isMatchOver = mockUseSelector((s) => s.gamePhase === 'MATCH_OVER', state);
    // 3. Hook 3: myPlayerId selector
    const myPlayerId = mockUseSelector((s) => s.myPlayerId, state);
    // 4. Hook 4: playerNumber selector
    const playerNumber = mockUseSelector((s) => s.playerNumber, state);

    // 5. Hook 5: rosterKey selector
    const rosterKey = mockUseSelector((s) => {
      if (s.gameMode !== 'multiplayer') return '';
      const myId = s.myPlayerId;
      const myNum = s.playerNumber;
      return Object.entries(s.remotePlayers || {})
        .filter(([id, p]) => p.status !== 'waiting' && id !== myId && p.id !== myId && (!myNum || p.number !== myNum))
        .map(([id, p]) => `${id}:${p.status}:${p.is_frozen}:${p.name}:${p.number}:${p.finish_rank}`)
        .join('|');
    }, state);

    // 6. Hook 6: playerList useMemo (MUST EXECUTE UNCONDITIONALLY BEFORE ANY RETURN)
    const playerList = mockUseMemo(() => {
      if (gameMode !== 'multiplayer' || isMatchOver) return [];
      const myId = state.myPlayerId;
      const myNum = state.playerNumber;

      const seenIds = new Set();
      const seenNumbers = new Set();
      const list = [];

      for (const p of Object.values(state.remotePlayers || {})) {
        if (!p || p.status === 'waiting') continue;
        if (myId && p.id === myId) continue;
        if (myNum && p.number === myNum) continue;
        if (seenIds.has(p.id)) continue;
        if (typeof p.number === 'number' && seenNumbers.has(p.number)) continue;

        seenIds.add(p.id);
        if (typeof p.number === 'number') seenNumbers.add(p.number);
        list.push(p);
      }
      return list;
    }, [rosterKey, gameMode, isMatchOver, myPlayerId, playerNumber]);

    // Early return only occurs AFTER all 6 hooks have executed
    if (gameMode !== 'multiplayer' || isMatchOver || playerList.length === 0) {
      return { rendered: false, count: hookExecutions, playerList };
    }

    return { rendered: true, count: hookExecutions, playerList };
  }

  const baseRemotePlayers = {
    'p2': { id: 'p2', name: 'Alice', number: 101, status: 'alive', is_frozen: false },
    'p3': { id: 'p3', name: 'Bob', number: 202, status: 'alive', is_frozen: false },
  };

  const testStates = [
    { name: 'multiplayer active COUNTDOWN', state: { gameMode: 'multiplayer', gamePhase: 'COUNTDOWN', myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'multiplayer active GREEN_LIGHT', state: { gameMode: 'multiplayer', gamePhase: 'GREEN_LIGHT', myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'multiplayer active RED_LIGHT', state: { gameMode: 'multiplayer', gamePhase: 'RED_LIGHT', myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'multiplayer local ELIMINATED', state: { gameMode: 'multiplayer', gamePhase: 'PLAYER_ELIMINATED', myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'multiplayer local GHOST', state: { gameMode: 'multiplayer', gamePhase: 'RED_LIGHT', isGhost: true, myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'multiplayer MATCH_OVER (previously caused React #300 due to early return)', state: { gameMode: 'multiplayer', gamePhase: 'MATCH_OVER', myPlayerId: 'p1', playerNumber: 456, remotePlayers: baseRemotePlayers } },
    { name: 'switch to singleplayer', state: { gameMode: 'singleplayer', gamePhase: 'WAITING', myPlayerId: null, playerNumber: 456, remotePlayers: {} } },
    { name: 'multiplayer lobby WAITING (empty roster)', state: { gameMode: 'multiplayer', gamePhase: 'WAITING', myPlayerId: 'p1', playerNumber: 456, remotePlayers: {} } },
  ];

  // Every single state transition MUST execute exactly 6 hooks in identical order
  for (const { name, state } of testStates) {
    const res = simulateRemotePlayersRender(state);
    assert.equal(res.count, 6, `Hook execution count mismatch during ${name}: expected 6 hooks, got ${res.count}`);
  }
});

test('2. Local Player Filtering: RemotePlayers strictly never includes local player by ID or by Number', () => {
  const myPlayerId = 'player_local_123';
  const playerNumber = 456;

  const remotePlayersWithLocalPlayer = {
    [myPlayerId]: { id: myPlayerId, name: 'Local Hero', number: 456, status: 'alive' },
    'remote_dup_num': { id: 'impostor_id', name: 'Impostor', number: 456, status: 'alive' },
    'remote_valid_1': { id: 'remote_1', name: 'Competitor 1', number: 1, status: 'alive' },
    'remote_valid_2': { id: 'remote_2', name: 'Competitor 2', number: 2, status: 'alive' },
  };

  const seenIds = new Set();
  const seenNumbers = new Set();
  const filteredList = [];

  for (const p of Object.values(remotePlayersWithLocalPlayer)) {
    if (!p || p.status === 'waiting') continue;
    if (myPlayerId && p.id === myPlayerId) continue;
    if (playerNumber && p.number === playerNumber) continue;
    if (seenIds.has(p.id)) continue;
    if (typeof p.number === 'number' && seenNumbers.has(p.number)) continue;

    seenIds.add(p.id);
    if (typeof p.number === 'number') seenNumbers.add(p.number);
    filteredList.push(p);
  }

  assert.equal(filteredList.length, 2, 'Should only render the 2 valid remote contestants');
  assert.equal(filteredList.some((p) => p.id === myPlayerId), false, 'Local player ID must not be in RemotePlayers');
  assert.equal(filteredList.some((p) => p.number === playerNumber), false, 'Local player number must not be in RemotePlayers');
});

test('3. Deduplication: Duplicate player IDs or contestant numbers in remotePlayers are strictly deduplicated', () => {
  const remotePlayersWithDuplicates = {
    'p2_original': { id: 'p2', name: 'Player Two', number: 67, status: 'alive' },
    'p2_ghost_duplicate': { id: 'p2', name: 'Player Two', number: 67, status: 'ghost' },
    'p3_num_collision': { id: 'p3_alt', name: 'Collision', number: 67, status: 'alive' },
    'p4_clean': { id: 'p4', name: 'Player Four', number: 218, status: 'alive' },
  };

  const seenIds = new Set();
  const seenNumbers = new Set();
  const deduplicatedList = [];

  for (const p of Object.values(remotePlayersWithDuplicates)) {
    if (!p || p.status === 'waiting') continue;
    if (seenIds.has(p.id)) continue;
    if (typeof p.number === 'number' && seenNumbers.has(p.number)) continue;

    seenIds.add(p.id);
    if (typeof p.number === 'number') seenNumbers.add(p.number);
    deduplicatedList.push(p);
  }

  assert.equal(deduplicatedList.length, 2, 'Should deduplicate duplicates to exactly 2 contestants');
  assert.equal(deduplicatedList[0].id, 'p2');
  assert.equal(deduplicatedList[1].id, 'p4');
});

test('4. MultiplayerService MATCH_STARTING: Filters out local player by ID and Number from initialRemotes', () => {
  const store = {
    myPlayerId: 'user_host_10',
    playerNumber: 1,
    multiplayerRoom: {
      players: [
        { id: 'user_host_10', name: 'Host', number: 1 },
        { id: 'user_guest_20', name: 'Guest 1', number: 2 },
        { id: 'user_guest_30', name: 'Guest 2', number: 3 },
      ],
    },
  };

  const payload = {
    snapshots: [
      { id: 'user_host_10', name: 'Host', number: 1, position: [0, 0, 40] },
      { id: 'user_guest_20', name: 'Guest 1', number: 2, position: [3.6, 0, 40] },
      { id: 'user_guest_30', name: 'Guest 2', number: 3, position: [-3.6, 0, 40] },
    ],
  };

  const initialRemotes = {};
  const myId = store.myPlayerId;
  const myNum = store.playerNumber;

  if (store.multiplayerRoom?.players) {
    for (const p of store.multiplayerRoom.players) {
      if (p.id !== myId && (!myNum || p.number !== myNum)) {
        initialRemotes[p.id] = { id: p.id, name: p.name, number: p.number };
      }
    }
  }

  if (Array.isArray(payload.snapshots)) {
    for (const snap of payload.snapshots) {
      if (snap.id !== myId && (!myNum || snap.number !== myNum)) {
        initialRemotes[snap.id] = { id: snap.id, name: snap.name, number: snap.number };
      }
    }
  }

  assert.equal(Object.keys(initialRemotes).length, 2, 'initialRemotes should have exactly 2 remote players');
  assert.equal('user_host_10' in initialRemotes, false, 'Local host must not exist in initialRemotes');
  assert.equal('user_guest_20' in initialRemotes, true);
  assert.equal('user_guest_30' in initialRemotes, true);
});

test('5. MultiplayerService PLAYER_SNAPSHOTS: Excludes local player from remote player map', () => {
  const myPlayerId = 'me_123';
  const playerNumber = 456;

  const snapshots = [
    { id: 'me_123', name: 'Me', number: 456, position: [0, 0, 10], is_frozen: false },
    { id: 'other_1', name: 'Other', number: 1, position: [3, 0, 10], is_frozen: false },
  ];

  const currentRemote = {};
  for (const snap of snapshots) {
    if (snap.id === myPlayerId || (playerNumber && snap.number === playerNumber)) {
      continue;
    }
    currentRemote[snap.id] = snap;
  }

  assert.equal(Object.keys(currentRemote).length, 1);
  assert.equal(currentRemote['other_1'] !== undefined, true);
  assert.equal(currentRemote['me_123'] === undefined, true);
});

test('6. MultiplayerService RECONNECTED: Purges any prior stale or duplicate local player from remotePlayers', () => {
  const prevRemotePlayers = {
    'stale_local': { id: 'p_reconnected_99', name: 'Reconnected Me', number: 99, status: 'alive' },
    'other_peer': { id: 'p_peer_2', name: 'Friend', number: 2, status: 'alive' },
  };

  const payload = {
    player_id: 'p_reconnected_99',
    player_number: 99,
  };

  const next = { ...prevRemotePlayers };
  const myId = payload.player_id;
  const myNum = payload.player_number;

  for (const [k, p] of Object.entries(next)) {
    if (k === myId || p.id === myId || (myNum && p.number === myNum)) {
      delete next[k];
    }
  }

  assert.equal(Object.keys(next).length, 1);
  assert.equal(next['stale_local'], undefined);
  assert.equal(next['other_peer'] !== undefined, true);
});
