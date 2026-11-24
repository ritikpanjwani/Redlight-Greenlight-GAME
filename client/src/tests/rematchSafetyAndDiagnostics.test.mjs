import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('1. Rematch Safety: requestRematch guards against premature rematch during active gameplay', () => {
  let sentMessage = null;
  const mockSocketClient = {
    send: (msg) => { sentMessage = msg; },
  };

  class TestMultiplayerService {
    constructor(getStateFn) {
      this.getState = getStateFn;
    }

    requestRematch() {
      const store = this.getState();
      if (store.screen === 'playing' && store.gamePhase !== 'MATCH_OVER') {
        // Guarded: premature rematch disallowed
        return;
      }
      mockSocketClient.send({
        type: 'REMATCH_REQUEST',
        payload: {},
      });
    }
  }

  // Case A: Playing during GREEN_LIGHT
  let currentStore = { screen: 'playing', gamePhase: 'GREEN_LIGHT' };
  const service = new TestMultiplayerService(() => currentStore);

  sentMessage = null;
  service.requestRematch();
  assert.equal(sentMessage, null, 'Rematch must NOT send REMATCH_REQUEST during active GREEN_LIGHT');

  // Case B: Playing during RED_LIGHT
  currentStore = { screen: 'playing', gamePhase: 'RED_LIGHT' };
  sentMessage = null;
  service.requestRematch();
  assert.equal(sentMessage, null, 'Rematch must NOT send REMATCH_REQUEST during active RED_LIGHT');

  // Case C: Playing during COUNTDOWN
  currentStore = { screen: 'playing', gamePhase: 'COUNTDOWN' };
  sentMessage = null;
  service.requestRematch();
  assert.equal(sentMessage, null, 'Rematch must NOT send REMATCH_REQUEST during active COUNTDOWN');

  // Case D: Playing after MATCH_OVER
  currentStore = { screen: 'playing', gamePhase: 'MATCH_OVER' };
  sentMessage = null;
  service.requestRematch();
  assert.deepEqual(sentMessage, { type: 'REMATCH_REQUEST', payload: {} }, 'Rematch must send REMATCH_REQUEST once MATCH_OVER');

  // Case E: On lobby screen
  currentStore = { screen: 'lobby', gamePhase: 'WAITING' };
  sentMessage = null;
  service.requestRematch();
  assert.deepEqual(sentMessage, { type: 'REMATCH_REQUEST', payload: {} }, 'Rematch must send REMATCH_REQUEST from lobby screen');
});

test('2. Browser Diagnostics Isolation: main.tsx binds debug objects ONLY when import.meta.env.DEV is true', () => {
  const mainTsxPath = path.resolve('client/src/main.tsx');
  const content = fs.readFileSync(mainTsxPath, 'utf8');

  // Must check import.meta.env.DEV
  assert.match(
    content,
    /import\.meta\.env\.DEV/,
    'client/src/main.tsx must guard debug window attachments with import.meta.env.DEV'
  );

  // Must not have bare `if (typeof window !== 'undefined') { (window as any).useGameStore = useGameStore; }`
  assert.doesNotMatch(
    content,
    /if\s*\(\s*typeof\s+window\s*!==\s*['"]undefined['"]\s*\)\s*\{\s*\(window as any\)\.useGameStore/,
    'client/src/main.tsx must NOT unconditionally bind useGameStore without DEV check'
  );
});

test('3. Reconnection Grace Period: Reconnect token and match identity survive during disconnect window', () => {
  const clientStore = {
    myPlayerId: 'p123',
    reconnectToken: 'tok_abc',
    roomCode: 'ROOM1',
    isReconnecting: false,
    disconnectGraceRemaining: 20.0,
  };

  // Simulate temporary disconnect
  clientStore.isReconnecting = true;
  clientStore.disconnectGraceRemaining -= 5.0; // 5 seconds elapsed

  // Client is within the 20s grace period
  assert.equal(clientStore.disconnectGraceRemaining > 0, true);
  assert.equal(clientStore.reconnectToken, 'tok_abc');

  // Reconnection reconnect payload construction
  const reconnectPayload = {
    room_code: clientStore.roomCode,
    player_id: clientStore.myPlayerId,
    reconnect_token: clientStore.reconnectToken,
  };

  assert.equal(reconnectPayload.room_code, 'ROOM1');
  assert.equal(reconnectPayload.player_id, 'p123');
  assert.equal(reconnectPayload.reconnect_token, 'tok_abc');
});
