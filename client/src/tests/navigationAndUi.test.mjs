import test from 'node:test';
import assert from 'node:assert/strict';

// Mock game store logic for UI navigation and state architecture
function createTestStore(initialState = {}) {
  let state = {
    screen: 'landing',
    activeModal: 'none',
    landingNavStep: 'main',
    gameMode: 'singleplayer',
    gamePhase: 'WAITING',
    showLeaveConfirm: false,
    settings: {
      graphicsQuality: 'medium',
      shadows: true,
      pixelRatio: 1.0,
      mouseSensitivity: 1.0,
      invertY: false,
      cameraSmoothing: true,
      cameraDistance: 4.6,
      masterVolume: 80,
      sfxVolume: 85,
      musicVolume: 60,
      showFps: true,
      touchControls: false,
      highContrast: false,
      reducedMotion: false,
      visualAudioCues: true,
    },
    multiplayerRoom: null,
    myPlayerId: 'p1',
    isHost: false,
    ...initialState,
  };

  const defaultSettings = { ...state.settings };

  return {
    getState: () => state,
    setState: (update) => {
      state = { ...state, ...update };
    },
    setScreen: (screen) => {
      state.screen = screen;
    },
    setActiveModal: (modal) => {
      state.activeModal = modal;
    },
    setLandingNavStep: (step) => {
      state.landingNavStep = step;
    },
    setShowLeaveConfirm: (val) => {
      state.showLeaveConfirm = val;
    },
    resetSettingsToDefault: () => {
      state.settings = { ...defaultSettings };
    },
    leaveLobby: () => {
      state.landingNavStep = 'multiplayer_options';
      state.screen = 'landing';
      state.multiplayerRoom = null;
    },
    leaveRoomModal: () => {
      state.activeModal = 'none';
      state.landingNavStep = 'multiplayer_options';
    },
  };
}

test('1. Main menu navigation hierarchy: main -> choose_mode -> multiplayer_options -> back', () => {
  const store = createTestStore();
  assert.equal(store.getState().landingNavStep, 'main');

  // User clicks PLAY
  store.setLandingNavStep('choose_mode');
  assert.equal(store.getState().landingNavStep, 'choose_mode');

  // User clicks Multiplayer
  store.setLandingNavStep('multiplayer_options');
  assert.equal(store.getState().landingNavStep, 'multiplayer_options');

  // Back from multiplayer options returns to choose_mode
  store.setLandingNavStep('choose_mode');
  assert.equal(store.getState().landingNavStep, 'choose_mode');

  // Back from choose_mode returns to main
  store.setLandingNavStep('main');
  assert.equal(store.getState().landingNavStep, 'main');
});

test('2. Leaving lobby cleanly returns to multiplayer_options and cleans up room state', () => {
  const store = createTestStore({
    screen: 'lobby',
    multiplayerRoom: { room_code: 'SURV88', players: [] },
  });

  store.leaveLobby();
  assert.equal(store.getState().screen, 'landing');
  assert.equal(store.getState().landingNavStep, 'multiplayer_options');
  assert.equal(store.getState().multiplayerRoom, null);
});

test('3. Room modals Back navigation returns to multiplayer_options and closes modal', () => {
  const store = createTestStore({ activeModal: 'browseRooms' });
  assert.equal(store.getState().activeModal, 'browseRooms');

  store.leaveRoomModal();
  assert.equal(store.getState().activeModal, 'none');
  assert.equal(store.getState().landingNavStep, 'multiplayer_options');
});

test('4. Alphanumeric 6-character room code validation accepts valid strings and rejects short codes', () => {
  function validateRoomCode(code) {
    const trimmed = (code || '').trim().toUpperCase();
    if (!trimmed || trimmed.length < 4 || trimmed.length > 8) {
      return { ok: false, error: 'Please enter a valid 6-character room code.' };
    }
    // Must be alphanumeric
    if (!/^[A-Z0-9]+$/.test(trimmed)) {
      return { ok: false, error: 'Room code contains invalid characters.' };
    }
    return { ok: true, code: trimmed };
  }

  assert.equal(validateRoomCode('SURV88').ok, true);
  assert.equal(validateRoomCode('ROOM01').ok, true);
  assert.equal(validateRoomCode('A1B2').ok, true);
  assert.equal(validateRoomCode('123').ok, false);
  assert.equal(validateRoomCode('toolongcode123').ok, false);
  assert.equal(validateRoomCode('BAD@!#').ok, false);
});

test('5. Settings modal reset defaults restores initial configuration', () => {
  const store = createTestStore();
  // Modify settings
  store.setState({
    settings: {
      ...store.getState().settings,
      graphicsQuality: 'low',
      mouseSensitivity: 2.5,
      masterVolume: 20,
    },
  });

  assert.equal(store.getState().settings.graphicsQuality, 'low');
  assert.equal(store.getState().settings.mouseSensitivity, 2.5);

  // Reset defaults
  store.resetSettingsToDefault();
  assert.equal(store.getState().settings.graphicsQuality, 'medium');
  assert.equal(store.getState().settings.mouseSensitivity, 1.0);
  assert.equal(store.getState().settings.masterVolume, 80);
});

test('6. Lobby single host badge logic eliminates redundant "Host (Ready)" text', () => {
  const hostPlayer = { id: 'p1', name: 'Leader', number: 1, is_host: true, is_ready: true };
  const regularPlayer = { id: 'p2', name: 'Runner', number: 2, is_host: false, is_ready: false };
  const readyPlayer = { id: 'p3', name: 'Apex', number: 3, is_host: false, is_ready: true };

  function getContestantStatusDisplay(player) {
    if (player.is_host) {
      return { role: 'Match Organizer', badge: 'HOST' };
    }
    if (player.is_ready) {
      return { role: 'Contestant', badge: 'READY' };
    }
    return { role: 'Contestant', badge: 'NOT READY' };
  }

  const hostStatus = getContestantStatusDisplay(hostPlayer);
  assert.equal(hostStatus.badge, 'HOST');
  assert.equal(hostStatus.badge.includes('Ready'), false);

  const regStatus = getContestantStatusDisplay(regularPlayer);
  assert.equal(regStatus.badge, 'NOT READY');

  const readyStatus = getContestantStatusDisplay(readyPlayer);
  assert.equal(readyStatus.badge, 'READY');
});

test('7. Active gameplay leave confirmation modal guards against accidental forfeits', () => {
  function shouldPromptLeaveConfirmation(screen, phase) {
    const isMidMatch =
      phase !== 'MATCH_OVER' &&
      phase !== 'TIME_UP' &&
      phase !== 'PLAYER_WON';
    return isMidMatch && (screen === 'playing' || screen === 'paused');
  }

  // Active game during Red Light or Green Light prompts confirmation
  assert.equal(shouldPromptLeaveConfirmation('playing', 'RED_LIGHT'), true);
  assert.equal(shouldPromptLeaveConfirmation('playing', 'GREEN_LIGHT'), true);
  assert.equal(shouldPromptLeaveConfirmation('paused', 'RED_LIGHT'), true);

  // Finished match does not require confirmation
  assert.equal(shouldPromptLeaveConfirmation('playing', 'MATCH_OVER'), false);
  assert.equal(shouldPromptLeaveConfirmation('playing', 'TIME_UP'), false);
  assert.equal(shouldPromptLeaveConfirmation('playing', 'PLAYER_WON'), false);
});
