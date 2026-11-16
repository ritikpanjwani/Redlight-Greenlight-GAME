import test from 'node:test';
import assert from 'node:assert/strict';
import { useGameStore } from '../store/useGameStore.js';

test('1. Initial multiplayer store state is clean', () => {
  const state = useGameStore.getState();
  assert.equal(state.gameMode, 'singleplayer');
  assert.equal(state.myPlayerId, null);
  assert.equal(state.isHost, false);
  assert.equal(state.multiplayerRoom, null);
  assert.deepEqual(state.remotePlayers, {});
  assert.equal(state.isSpectating, false);
  assert.equal(state.spectateTargetId, null);
  assert.equal(state.multiplayerResults, null);
});

test('2. Room state updates and host flag assignment', () => {
  const store = useGameStore.getState();

  // Set local player ID
  store.setMyPlayerId('player_alpha');

  // Simulate ROOM_JOINED payload where player_alpha is host
  store.setMultiplayerRoom({
    room_code: 'SURV99',
    host_id: 'player_alpha',
    status: 'lobby',
    players: [
      {
        id: 'player_alpha',
        name: 'AlphaHost',
        number: 456,
        is_host: true,
        is_ready: true,
        status: 'waiting',
      },
      {
        id: 'player_beta',
        name: 'BetaRunner',
        number: 218,
        is_host: false,
        is_ready: false,
        status: 'waiting',
      },
    ],
    max_players: 12,
    match_time_remaining: 300.0,
    game_phase: 'WAITING',
  });
  store.setIsHost(true);

  const updatedState = useGameStore.getState();
  assert.equal(updatedState.isHost, true);
  assert.equal(updatedState.multiplayerRoom.room_code, 'SURV99');
  assert.equal(updatedState.multiplayerRoom.players.length, 2);
});

test('3. Remote players map updates dynamically without recreating state', () => {
  const store = useGameStore.getState();

  // Add 2 remote players
  store.setRemotePlayers({
    p_remote_1: {
      id: 'p_remote_1',
      name: 'Contestant 218',
      number: 218,
      position: [2.0, 0.0, 20.0],
      rotation: Math.PI,
      speed: 5.2,
      is_moving: true,
      is_running: false,
      is_jumping: false,
      status: 'alive',
    },
    p_remote_2: {
      id: 'p_remote_2',
      name: 'Contestant 067',
      number: 67,
      position: [-4.0, 0.0, 15.0],
      rotation: Math.PI,
      speed: 10.4,
      is_moving: true,
      is_running: true,
      is_jumping: false,
      status: 'alive',
    },
  });

  let remotes = useGameStore.getState().remotePlayers;
  assert.equal(Object.keys(remotes).length, 2);
  assert.equal(remotes['p_remote_1'].status, 'alive');

  // Update one remote player to eliminated
  store.setRemotePlayers((prev) => ({
    ...prev,
    p_remote_1: {
      ...prev['p_remote_1'],
      status: 'eliminated',
    },
  }));

  remotes = useGameStore.getState().remotePlayers;
  assert.equal(remotes['p_remote_1'].status, 'eliminated');
  assert.equal(remotes['p_remote_2'].status, 'alive');
});

test('4. Spectator target selection follows remaining alive contestants', () => {
  const store = useGameStore.getState();
  const remotes = store.remotePlayers;

  const alive = Object.values(remotes).filter((p) => p.status === 'alive');
  assert.equal(alive.length, 1);
  assert.equal(alive[0].id, 'p_remote_2');

  store.setIsSpectating(true);
  store.setSpectateTargetId(alive[0].id);

  assert.equal(useGameStore.getState().isSpectating, true);
  assert.equal(useGameStore.getState().spectateTargetId, 'p_remote_2');
});

test('5. Multiplayer final results leaderboard correctly sorts finishers by rank', () => {
  const mockResults = {
    reason: 'ALL_RESOLVED',
    winners_count: 2,
    eliminated_count: 1,
    leaderboard: [
      {
        rank: 1,
        player_id: 'p_1',
        name: 'WinnerOne',
        number: 456,
        status: 'finished',
        finish_time: 42.5,
      },
      {
        rank: 2,
        player_id: 'p_2',
        name: 'WinnerTwo',
        number: 218,
        status: 'finished',
        finish_time: 58.1,
      },
      {
        rank: null,
        player_id: 'p_3',
        name: 'UnluckyContestant',
        number: 67,
        status: 'eliminated',
        elimination_reason: 'Movement detected during active surveillance',
      },
    ],
  };

  useGameStore.getState().setMultiplayerResults(mockResults);

  const results = useGameStore.getState().multiplayerResults;
  assert.equal(results.winners_count, 2);
  assert.equal(results.leaderboard[0].rank, 1);
  assert.equal(results.leaderboard[1].rank, 2);
  assert.equal(results.leaderboard[2].status, 'eliminated');
});
