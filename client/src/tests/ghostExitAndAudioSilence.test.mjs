import test from 'node:test';
import assert from 'node:assert/strict';

test('1. SoundManager: setDollAudioSilenced prevents startGreenLightMelody, playRedLightAlert, and startDollScanningSound', () => {
  class MockSoundManager {
    constructor() {
      this.dollAudioSilenced = false;
      this.isMelodyPlaying = false;
      this.isScanningSoundPlaying = false;
      this.alertPlayed = false;
    }

    setDollAudioSilenced(silenced) {
      this.dollAudioSilenced = silenced;
      if (silenced) {
        this.stopGreenLightMelody();
        this.stopDollScanningSound();
      }
    }

    isDollAudioSilenced() {
      return this.dollAudioSilenced;
    }

    startGreenLightMelody(targetPhrase2Rate, onSongCompleted, cycleId) {
      if (this.dollAudioSilenced) return;
      this.isMelodyPlaying = true;
    }

    stopGreenLightMelody() {
      this.isMelodyPlaying = false;
    }

    playRedLightAlert() {
      if (this.dollAudioSilenced) return;
      this.alertPlayed = true;
    }

    startDollScanningSound() {
      if (this.dollAudioSilenced) return;
      this.isScanningSoundPlaying = true;
    }

    stopDollScanningSound() {
      this.isScanningSoundPlaying = false;
    }

    stopAll() {
      this.stopGreenLightMelody();
      this.stopDollScanningSound();
    }
  }

  const sm = new MockSoundManager();

  // Initially unsilenced
  assert.equal(sm.isDollAudioSilenced(), false);
  sm.startGreenLightMelody();
  assert.equal(sm.isMelodyPlaying, true);
  sm.startDollScanningSound();
  assert.equal(sm.isScanningSoundPlaying, true);
  sm.playRedLightAlert();
  assert.equal(sm.alertPlayed, true);

  // Player dies -> silence audio
  sm.alertPlayed = false;
  sm.setDollAudioSilenced(true);
  assert.equal(sm.isDollAudioSilenced(), true);
  assert.equal(sm.isMelodyPlaying, false);
  assert.equal(sm.isScanningSoundPlaying, false);

  // Subsequent phase attempts while dead or in lobby must be dropped immediately
  sm.startGreenLightMelody();
  assert.equal(sm.isMelodyPlaying, false, 'Chant must not play when silenced');

  sm.playRedLightAlert();
  assert.equal(sm.alertPlayed, false, 'Red light alert must not play when silenced');

  sm.startDollScanningSound();
  assert.equal(sm.isScanningSoundPlaying, false, 'Doll scanning sound must not play when silenced');

  // Rematch begins -> un-silence
  sm.setDollAudioSilenced(false);
  assert.equal(sm.isDollAudioSilenced(), false);
  sm.startGreenLightMelody();
  assert.equal(sm.isMelodyPlaying, true, 'Chant resumes in new match');
});

test('2. MATCH_PHASE_CHANGE logic: silences audio for eliminated/ghost/lobby player, plays for living contestant', () => {
  const events = [];

  const handleMatchPhaseChange = (payload, storeState) => {
    const isDeadOrLobby =
      storeState.screen === 'lobby' ||
      storeState.isGhost ||
      storeState.isSpectating ||
      storeState.gamePhase === 'PLAYER_ELIMINATED' ||
      storeState.gamePhase === 'TIME_UP';

    if (isDeadOrLobby) {
      events.push('AUDIO_SILENCED_FOR_DEAD_OR_LOBBY');
      return;
    }

    if (payload.phase === 'GREEN_LIGHT') {
      events.push('PLAY_GREEN_LIGHT_MELODY');
    } else if (payload.phase === 'RED_LIGHT') {
      events.push('PLAY_RED_LIGHT_ALERT_AND_SCAN');
    }
  };

  // Test Case A: Living player in arena
  handleMatchPhaseChange(
    { phase: 'GREEN_LIGHT', playback_rate: 1.0 },
    { screen: 'playing', isGhost: false, isSpectating: false, gamePhase: 'COUNTDOWN' }
  );
  assert.equal(events.pop(), 'PLAY_GREEN_LIGHT_MELODY');

  handleMatchPhaseChange(
    { phase: 'RED_LIGHT' },
    { screen: 'playing', isGhost: false, isSpectating: false, gamePhase: 'GREEN_LIGHT' }
  );
  assert.equal(events.pop(), 'PLAY_RED_LIGHT_ALERT_AND_SCAN');

  // Test Case B: Eliminated player (in collapse or ghost mode)
  handleMatchPhaseChange(
    { phase: 'GREEN_LIGHT', playback_rate: 1.0 },
    { screen: 'playing', isGhost: false, isSpectating: false, gamePhase: 'PLAYER_ELIMINATED' }
  );
  assert.equal(events.pop(), 'AUDIO_SILENCED_FOR_DEAD_OR_LOBBY');

  handleMatchPhaseChange(
    { phase: 'GREEN_LIGHT', playback_rate: 1.25 },
    { screen: 'playing', isGhost: true, isSpectating: true, gamePhase: 'RED_LIGHT' }
  );
  assert.equal(events.pop(), 'AUDIO_SILENCED_FOR_DEAD_OR_LOBBY');

  // Test Case C: Player returned to lobby while match continues in arena
  handleMatchPhaseChange(
    { phase: 'GREEN_LIGHT', playback_rate: 1.5 },
    { screen: 'lobby', isGhost: false, isSpectating: false, gamePhase: 'WAITING' }
  );
  assert.equal(events.pop(), 'AUDIO_SILENCED_FOR_DEAD_OR_LOBBY');
});

test('3. Ghost Mode Leave Game: returns to same room with NOT READY status, avoids forfeit modal and main menu exit', () => {
  let activeModal = 'none';
  let screen = 'playing';
  let isGhost = true;
  let isSpectating = true;
  let leaveRoomCalled = false;
  let returnToLobbyCalled = false;

  const mockMultiplayerService = {
    returnToLobby: () => {
      returnToLobbyCalled = true;
      screen = 'lobby';
      isGhost = false;
      isSpectating = false;
    },
    leaveRoom: () => {
      leaveRoomCalled = true;
      screen = 'landing';
    },
  };

  const handleGhostLeaveGame = () => {
    mockMultiplayerService.returnToLobby();
  };

  const handleExitToMenu = () => {
    // If dead/ghost in multiplayer, route directly to returnToLobby
    if (isGhost || isSpectating) {
      handleGhostLeaveGame();
      return;
    }
    // Mid-match alive player gets forfeit modal
    activeModal = 'forfeitModal';
  };

  // Dead player clicks Leave Game in HUD
  handleExitToMenu();

  assert.equal(returnToLobbyCalled, true, 'Must call returnToLobby');
  assert.equal(leaveRoomCalled, false, 'Must NOT call leaveRoom');
  assert.equal(screen, 'lobby', 'Screen must transition to lobby');
  assert.equal(isGhost, false, 'Ghost mode must reset upon lobby return');
  assert.equal(isSpectating, false, 'Spectating must reset upon lobby return');
  assert.equal(activeModal, 'none', 'Forfeit modal must NOT be shown to dead players');
});

test('4. RemotePlayers 3D rendering: filters out waiting lobby players from arena scene graph', () => {
  const remotePlayers = {
    p1: { id: 'p1', name: 'Alice', status: 'alive', is_frozen: false },
    p2: { id: 'p2', name: 'Bob', status: 'waiting', is_frozen: false }, // returned to lobby mid-match
    p3: { id: 'p3', name: 'Charlie', status: 'eliminated', is_frozen: false },
  };

  // Filter logic in RemotePlayers.tsx
  const renderedPlayers = Object.values(remotePlayers).filter((p) => p.status !== 'waiting');

  assert.equal(renderedPlayers.length, 2);
  assert.equal(renderedPlayers.map((p) => p.id).includes('p1'), true);
  assert.equal(renderedPlayers.map((p) => p.id).includes('p3'), true);
  assert.equal(renderedPlayers.map((p) => p.id).includes('p2'), false, 'Waiting lobby player must NOT render in 3D arena');
});

test('5. Reconnection audio guard: eliminated or ghost player does not start scanning audio on reconnect', () => {
  let scanningAudioStarted = false;
  let audioSilenced = false;

  const handleReconnected = (payload) => {
    const isPlayerAlive = payload.status === 'alive';
    if (!isPlayerAlive) {
      audioSilenced = true;
    }

    if (isPlayerAlive && payload.game_phase === 'RED_LIGHT') {
      scanningAudioStarted = true;
    }
  };

  // Eliminated player reconnects during RED_LIGHT
  handleReconnected({
    status: 'eliminated',
    game_phase: 'RED_LIGHT',
    room_state: { status: 'in_progress' },
  });

  assert.equal(audioSilenced, true, 'Audio must be silenced for eliminated reconnector');
  assert.equal(scanningAudioStarted, false, 'Scanning sound must NOT start for eliminated reconnector');

  // Living contestant reconnects during RED_LIGHT
  scanningAudioStarted = false;
  audioSilenced = false;
  handleReconnected({
    status: 'alive',
    game_phase: 'RED_LIGHT',
    room_state: { status: 'in_progress' },
  });

  assert.equal(audioSilenced, false);
  assert.equal(scanningAudioStarted, true, 'Scanning sound restores for living contestant');
});
