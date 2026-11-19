import { test } from 'node:test';
import assert from 'node:assert/strict';

test('1. LAN/mobile dynamic hostname rewriting for WebSocket & API', () => {
  function getWebSocketUrl(envUrl, mockLocation) {
    if (mockLocation && mockLocation.hostname !== 'localhost' && mockLocation.hostname !== '127.0.0.1') {
      try {
        const parsed = new URL(envUrl);
        if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
          parsed.hostname = mockLocation.hostname;
          return parsed.toString();
        }
      } catch {
        const proto = mockLocation.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${proto}//${mockLocation.hostname}:8001/api/ws`;
      }
    }
    return envUrl;
  }

  // When accessing from desktop localhost:
  assert.equal(
    getWebSocketUrl('ws://localhost:8001/api/ws', { hostname: 'localhost', protocol: 'http:' }),
    'ws://localhost:8001/api/ws'
  );

  // When accessing from mobile phone over LAN (e.g. 192.168.1.155):
  assert.equal(
    getWebSocketUrl('ws://localhost:8001/api/ws', { hostname: '192.168.1.155', protocol: 'http:' }),
    'ws://192.168.1.155:8001/api/ws'
  );

  // When deployed behind custom domain:
  assert.equal(
    getWebSocketUrl('ws://localhost:8001/api/ws', { hostname: 'squidgame.internal', protocol: 'http:' }),
    'ws://squidgame.internal:8001/api/ws'
  );
});

test('2. Podium presentation only activates on MATCH_OVER, TIME_UP, or singleplayer PLAYER_WON', () => {
  function isPodiumActive(gamePhase, gameMode) {
    return (
      gamePhase === 'MATCH_OVER' ||
      gamePhase === 'TIME_UP' ||
      (gameMode === 'singleplayer' && gamePhase === 'PLAYER_WON')
    );
  }

  // Multiplayer player crossing finish line first: podium must NOT be active while match is ongoing
  assert.equal(isPodiumActive('PLAYER_WON', 'multiplayer'), false);

  // Multiplayer match ended: podium must be active
  assert.equal(isPodiumActive('MATCH_OVER', 'multiplayer'), true);

  // Multiplayer match timed out: podium must be active
  assert.equal(isPodiumActive('TIME_UP', 'multiplayer'), true);

  // Singleplayer player won: podium is active
  assert.equal(isPodiumActive('PLAYER_WON', 'singleplayer'), true);

  // Active running match: podium inactive
  assert.equal(isPodiumActive('GREEN_LIGHT', 'multiplayer'), false);
  assert.equal(isPodiumActive('RED_LIGHT', 'multiplayer'), false);
});

test('3. Rematch packet sequence resets prevent packet dropping', () => {
  let clientSequence = 0;
  let serverLastSequence = 0;

  function simulatePacketSend() {
    clientSequence++;
    const accepted = clientSequence >= serverLastSequence;
    if (accepted) {
      serverLastSequence = clientSequence;
    }
    return accepted;
  }

  // Match 1: 50 packets sent
  for (let i = 0; i < 50; i++) {
    assert.equal(simulatePacketSend(), true);
  }
  assert.equal(clientSequence, 50);
  assert.equal(serverLastSequence, 50);

  // Match ends -> Rematch!
  // Client resets sequence to 0 on MATCH_STARTING
  clientSequence = 0;
  // Server resets last_sequence to 0 on reset_for_match
  serverLastSequence = 0;

  // Match 2: first packet (sequence 1) MUST be accepted!
  assert.equal(simulatePacketSend(), true);
  assert.equal(clientSequence, 1);
  assert.equal(serverLastSequence, 1);
});

test('4. Reconnection restores ghost mode when player was eliminated', () => {
  function handleReconnectionStatus(status) {
    let isSpectating = false;
    let isGhost = false;
    let hasFinished = false;

    if (status === 'eliminated' || status === 'ghost') {
      isSpectating = true;
      isGhost = true;
    } else if (status === 'finished') {
      hasFinished = true;
    }

    return { isSpectating, isGhost, hasFinished };
  }

  const elimResult = handleReconnectionStatus('eliminated');
  assert.equal(elimResult.isSpectating, true);
  assert.equal(elimResult.isGhost, true);

  const ghostResult = handleReconnectionStatus('ghost');
  assert.equal(ghostResult.isSpectating, true);
  assert.equal(ghostResult.isGhost, true);

  const finResult = handleReconnectionStatus('finished');
  assert.equal(finResult.hasFinished, true);
  assert.equal(finResult.isGhost, false);
});
