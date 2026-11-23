import { GAME_CONFIG } from './gameConfig.ts';

/**
 * Audio System for LAST STEP
 * Supports externally supplied licensed audio recordings for Green Light chant,
 * with graceful fallback to synthesized melodic chimes, dynamic tempo randomization
 * with pitch preservation, plus original synthesized alarms, elimination shocks,
 * and victory fanfare.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Gunshot concurrency & stamina audio tracking (AUDIO-002, GAME-004)
  private recentGunshotTimestamps: number[] = [];
  private cachedNoiseBuffer: AudioBuffer | null = null;
  private lastBreathingSoundTime: number = 0;

  // Volume state
  private masterVolumePct: number = 80;
  private musicVolumePct: number = 60;
  private sfxVolumePct: number = 85;

  // External audio playback (Supplied original recording and scanning sound)
  private externalAudio: HTMLAudioElement | null = null;
  private externalAudioLoaded: boolean = false;
  private externalLine1Audio: HTMLAudioElement | null = null;
  private externalLine2Audio: HTMLAudioElement | null = null;
  private externalStemsLoaded: boolean = false;
  private scanningAudio: HTMLAudioElement | null = null;
  private scanningAudioLoaded: boolean = false;
  private isScanningSoundPlaying: boolean = false;
  private isCheckingExternalAudio: boolean = false;
  private isStemPlaying: boolean = false;
  private isSingingPlaying: boolean = false;
  private audioLoadingError: string | null = null;
  private currentPlaybackCycleId: number = 0;
  private onSongCompletedCallback: (() => void) | null = null;
  private dollAudioSilenced: boolean = false;

  // Fallback synthesized melody state
  private melodyTimeout: number | null = null;
  private isMelodyPlaying: boolean = false;
  private melodyNoteIndex: number = 0;

  // Dynamic two-phrase tempo state
  // 1 = First Line ("Mugunghwa kkochi", always 1.0x steady tempo)
  // 2 = Second Line ("pieot seumnida", randomized tempo between 0.75x and 1.75x)
  private currentPhrase: 1 | 2 = 1;
  private phraseCheckIntervalId: number | null = null;
  private currentPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
  private targetPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
  private forcedPhrase2Rate: number | null = null;
  private tempoRampIntervalId: number | null = null;

  // Exact 10-syllable "Mugunghwa kkochi pieot seumnida" (무궁화 꽃이 피었습니다) chant melody
  // Reference: https://youtu.be/9jcHItQvKIQ?si=uxTBT5ABz3viYnV1
  // Phrase 1 (Line 1): Mu(G4) - gung(G4) - hwa(A4) - kko(G4) - chi(E4)  [Notes 0..4, always 1.0x tempo]
  // Phrase 2 (Line 2): pi(A4) - eot(G4) - seum(E4) - ni(D4) - da(C4)    [Notes 5..9, dynamic random tempo]
  private readonly melodyNotes: number[] = [
    392.00, // Mu   (G4)
    392.00, // gung (G4)
    440.00, // hwa  (A4)
    392.00, // kko  (G4)
    329.63, // chi  (E4)
    440.00, // pi   (A4)
    392.00, // eot  (G4)
    329.63, // seum (E4)
    293.66, // ni   (D4)
    261.63, // da   (C4)
  ];

  private readonly melodyDurations: number[] = [
    0.35, // Mu
    0.35, // gung
    0.45, // hwa
    0.35, // kko
    0.55, // chi (end of Phrase 1)
    0.30, // pi
    0.30, // eot
    0.30, // seum
    0.35, // ni
    0.85, // da (end of Phrase 2)
  ];

  constructor() {
    this.checkExternalAudioSupport();
    this.checkScanningAudioSupport();

    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlockAudio();
        window.removeEventListener('pointerdown', unlockHandler);
        window.removeEventListener('keydown', unlockHandler);
        window.removeEventListener('touchstart', unlockHandler);
      };
      window.addEventListener('pointerdown', unlockHandler, { once: true, passive: true });
      window.addEventListener('keydown', unlockHandler, { once: true, passive: true });
      window.addEventListener('touchstart', unlockHandler, { once: true, passive: true });
    }
  }

  /**
   * Unlocks AudioContext and primes HTMLAudioElements during user interaction gestures
   */
  public unlockAudio() {
    this.initContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.externalAudio && this.externalAudio.paused && !this.isSingingPlaying) {
      const p = this.externalAudio.play();
      if (p) {
        p.then(() => {
          if (!this.isSingingPlaying) {
            this.externalAudio?.pause();
            if (this.externalAudio) this.externalAudio.currentTime = 0;
          }
        }).catch(() => {});
      }
    }
  }

  /**
   * Probes for external authorized audio files:
   * 1. Option A: Single file at GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH
   * 2. Option B: Split stems at LINE_1_AUDIO_PATH and LINE_2_AUDIO_PATH
   */
  private checkExternalAudioSupport() {
    if (typeof window === 'undefined' || this.isCheckingExternalAudio) return;
    this.isCheckingExternalAudio = true;

    try {
      // 1. Probe single continuous audio file
      const audio = new Audio();
      audio.src = GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH;
      audio.preload = 'auto';
      audio.loop = false; // Strictly single playback: never loop!
      this.externalAudio = audio;

      const onLoaded = () => {
        this.externalAudioLoaded = true;
        this.applyPitchPreservation();
        this.updateAudioElementVolume();
        console.log(`[AudioManager] External audio loaded from ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH}`);
      };

      audio.addEventListener('canplay', onLoaded, { once: true });
      audio.addEventListener('canplaythrough', onLoaded, { once: true });
      audio.addEventListener('loadeddata', onLoaded, { once: true });

      audio.onerror = () => {
        const errCode = audio.error ? audio.error.code : 0;
        console.warn(`[AudioManager] External audio loading issue: code ${errCode}`);
        if (errCode === 4) { // MEDIA_ERR_SRC_NOT_SUPPORTED
          this.externalAudioLoaded = false;
          this.externalAudio = null;
          this.probeSplitStems();
        }
      };

      audio.load();
    } catch {
      this.externalAudioLoaded = false;
      this.probeSplitStems();
    }
  }

  /**
   * Probes for isolated electronic doll scanning sound
   */
  private checkScanningAudioSupport() {
    if (typeof window === 'undefined') return;
    try {
      const scanAudio = new Audio();
      scanAudio.src = GAME_CONFIG.AUDIO.SCANNING_AUDIO_PATH;
      scanAudio.preload = 'auto';
      scanAudio.loop = true;
      this.scanningAudio = scanAudio;

      const onLoaded = () => {
        this.scanningAudioLoaded = true;
        this.updateAudioElementVolume();
        console.log(`[AudioManager] Doll scanning audio loaded from ${GAME_CONFIG.AUDIO.SCANNING_AUDIO_PATH}`);
      };

      scanAudio.addEventListener('canplay', onLoaded, { once: true });
      scanAudio.addEventListener('canplaythrough', onLoaded, { once: true });
      scanAudio.addEventListener('loadeddata', onLoaded, { once: true });

      scanAudio.onerror = (e) => {
        const errCode = scanAudio.error ? scanAudio.error.code : 0;
        if (errCode === 4) {
          this.scanningAudioLoaded = false;
          this.scanningAudio = null;
          this.audioLoadingError = `Failed to load doll scanning audio from ${GAME_CONFIG.AUDIO.SCANNING_AUDIO_PATH}`;
          console.error(`[AudioManager] ${this.audioLoadingError}`, e);
        }
      };

      scanAudio.load();
    } catch (err) {
      this.scanningAudioLoaded = false;
      console.error('[AudioManager] Error probing doll scanning audio:', err);
    }
  }

  private probeSplitStems() {
    if (typeof window === 'undefined') return;
    try {
      const line1 = new Audio();
      const line2 = new Audio();
      line1.src = GAME_CONFIG.AUDIO.LINE_1_AUDIO_PATH;
      line2.src = GAME_CONFIG.AUDIO.LINE_2_AUDIO_PATH;
      line1.preload = 'auto';
      line2.preload = 'auto';
      this.externalLine1Audio = line1;
      this.externalLine2Audio = line2;

      let loaded1 = false;
      let loaded2 = false;

      const checkBoth = () => {
        if (loaded1 && loaded2) {
          this.externalStemsLoaded = true;
          this.applyPitchPreservation();
          this.updateAudioElementVolume();
          console.log('[AudioManager] External split stems loaded successfully (Line 1 & Line 2)');
        }
      };

      line1.addEventListener('canplay', () => { loaded1 = true; checkBoth(); }, { once: true });
      line2.addEventListener('canplay', () => { loaded2 = true; checkBoth(); }, { once: true });
      line1.addEventListener('loadeddata', () => { loaded1 = true; checkBoth(); }, { once: true });
      line2.addEventListener('loadeddata', () => { loaded2 = true; checkBoth(); }, { once: true });

      line1.onerror = (e) => {
        this.externalStemsLoaded = false;
        if (!GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
          this.audioLoadingError = `Primary recording failed to load from ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH} and stems. Synthesizer fallback is disabled.`;
          console.error(`[AudioManager] ${this.audioLoadingError}`, e);
        } else {
          console.log(
            `[AudioManager] No external authorized recording found at ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH} or stem paths. Using synthesized exact "Mugunghwa kkochi pieot seumnida" melody.`
          );
        }
      };
      line2.onerror = (e) => {
        this.externalStemsLoaded = false;
        if (!GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
          this.audioLoadingError = `Primary recording stem 2 failed to load from ${GAME_CONFIG.AUDIO.LINE_2_AUDIO_PATH}.`;
          console.error(`[AudioManager] ${this.audioLoadingError}`, e);
        }
      };

      line1.load();
      line2.load();
    } catch (err) {
      this.externalStemsLoaded = false;
      console.error('[AudioManager] Error probing split stems:', err);
    }
  }

  private initContext() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master output dynamics compressor to prevent clipping on concurrent gunshots (AUDIO-002)
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(30, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.25, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);

      this.updateVolumes(this.masterVolumePct, this.musicVolumePct, this.sfxVolumePct);
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public resumeContext(): Promise<void> {
    this.initContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      return this.ctx.resume();
    }
    return Promise.resolve();
  }

  private updateAudioElementVolume() {
    const masterFrac = Math.max(0, Math.min(1, this.masterVolumePct / 100));
    const musicFrac = Math.max(0, Math.min(1, this.musicVolumePct / 100));
    const sfxFrac = Math.max(0, Math.min(1, this.sfxVolumePct / 100));
    const vol = masterFrac * musicFrac;
    if (this.externalAudio) {
      this.externalAudio.volume = vol;
    }
    if (this.externalLine1Audio) {
      this.externalLine1Audio.volume = vol;
    }
    if (this.externalLine2Audio) {
      this.externalLine2Audio.volume = vol;
    }
    if (this.scanningAudio) {
      // Balanced electronic surveillance radar hum
      this.scanningAudio.volume = Math.max(0, Math.min(1, masterFrac * sfxFrac * 0.9));
    }
  }

  public updateVolumes(masterPct: number, musicPct: number, sfxPct: number) {
    this.masterVolumePct = masterPct;
    this.musicVolumePct = musicPct;
    this.sfxVolumePct = sfxPct;

    this.updateAudioElementVolume();

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, masterPct / 100)), now);
    }
    if (this.musicGain) {
      this.musicGain.gain.setValueAtTime(Math.max(0, Math.min(1, musicPct / 100)), now);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setValueAtTime(Math.max(0, Math.min(1, sfxPct / 100)), now);
    }
  }

  /**
   * Starts playing the Green Light tune (either licensed recording or synthesized fallback)
   * with two distinct musical sections:
   * - First Line ("Mugunghwa kkochi"): ALWAYS plays at original, steady 1.0x tempo.
   * - Second Line ("pieot seumnida"): dynamically and unpredictably changes playback speed.
   *
   * Plays the song strictly ONCE per Green Light cycle (never loops).
   * Prevents duplicate playback from React re-renders or repeated WebSocket events.
   */
  public startGreenLightMelody(
    targetPhrase2Rate?: number,
    onSongCompleted?: () => void,
    cycleId?: number
  ) {
    // If doll audio is silenced for this player (e.g. eliminated, ghost, or in lobby), drop immediately
    if (this.dollAudioSilenced) {
      return;
    }

    // Prevent duplicate audio playback for the same cycle
    if (
      typeof cycleId === 'number' &&
      cycleId === this.currentPlaybackCycleId &&
      (this.isStemPlaying || (this.externalAudio && !this.externalAudio.paused))
    ) {
      console.log(`[AudioManager] Duplicate startGreenLightMelody ignored for cycle ${cycleId}`);
      return;
    }

    this.currentPlaybackCycleId = typeof cycleId === 'number' ? cycleId : this.currentPlaybackCycleId + 1;
    this.onSongCompletedCallback = onSongCompleted || null;

    this.initContext();
    this.stopGreenLightMelody();
    // Scanning and singing must never overlap
    this.stopDollScanningSound();

    this.forcedPhrase2Rate = typeof targetPhrase2Rate === 'number' ? targetPhrase2Rate : null;

    // Line 1 always starts at the original steady 1.0x tempo
    this.currentPhrase = 1;
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.applyPlaybackRate(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);

    // Option A: Play external single continuous audio file if available
    if (this.externalAudio) {
      this.isSingingPlaying = true;
      this.externalAudio.loop = false;
      this.externalAudio.currentTime = 0;
      this.applyPitchPreservation();
      this.updateAudioElementVolume();

      this.externalAudio.onended = () => {
        this.handleSongFinished();
      };

      this.externalAudio.play().then(() => {
        this.startExternalPhraseTracking();
      }).catch((err) => {
        if (err.name === 'AbortError') return;
        console.warn('[AudioManager] External audio autoplay blocked or failed. Checking stems:', err);
        if (this.externalStemsLoaded && this.externalLine1Audio && this.externalLine2Audio) {
          this.startSplitStemsPlayback();
        } else if (GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
          this.startSynthesizedFallback();
        } else {
          console.error('[AudioManager] Cannot play Green Light chant: supplied recording playback failed and synthesizer fallback is disabled.', err);
        }
      });
      return;
    }

    // Option B: Play external split stem audio files (Line 1 & Line 2) if available
    if (this.externalStemsLoaded && this.externalLine1Audio && this.externalLine2Audio) {
      this.startSplitStemsPlayback();
      return;
    }

    // Option C: Fallback to synthesized melody ONLY if explicitly enabled
    if (GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
      this.startSynthesizedFallback();
    } else {
      console.error(
        `[AudioManager] Cannot play Green Light melody: Primary recording not loaded from ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH} or stem paths, and synthesizer fallback is disabled.`
      );
    }
  }

  /**
   * Invoked when the single playback of the 2-phrase song has completed.
   * Immediately stops singing audio and notifies listeners.
   */
  private handleSongFinished() {
    this.stopGreenLightMelody();
    if (this.onSongCompletedCallback) {
      const cb = this.onSongCompletedCallback;
      this.onSongCompletedCallback = null;
      cb();
    }
  }

  /**
   * Plays external split stems: Line 1 at 1.0x, seamlessly transitioning to Line 2 at random tempo
   */
  private startSplitStemsPlayback() {
    if (!this.externalLine1Audio || !this.externalLine2Audio) {
      if (GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
        this.startSynthesizedFallback();
      }
      return;
    }
    this.isStemPlaying = true;
    this.applyPitchPreservation();
    this.updateAudioElementVolume();
    this.playLine1Stem();
  }

  private playLine1Stem() {
    if (!this.externalLine1Audio || !this.isStemPlaying) return;
    this.currentPhrase = 1;
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.externalLine1Audio.loop = false;
    this.externalLine1Audio.playbackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.externalLine1Audio.currentTime = 0;

    this.externalLine1Audio.onended = () => {
      if (this.isStemPlaying) {
        this.playLine2Stem();
      }
    };

    this.externalLine1Audio.play().catch((err) => {
      console.warn('[AudioManager] Line 1 stem play blocked:', err);
      if (GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
        this.startSynthesizedFallback();
      }
    });
  }

  private playLine2Stem() {
    if (!this.externalLine2Audio || !this.isStemPlaying) return;
    this.currentPhrase = 2;
    this.selectRandomLine2Tempo();
    const chosenRate = this.targetPlaybackRate;
    this.externalLine2Audio.loop = false;
    this.externalLine2Audio.playbackRate = chosenRate;
    this.externalLine2Audio.currentTime = 0;

    // Line 2 finished: song is complete! DO NOT loop back to Line 1!
    this.externalLine2Audio.onended = () => {
      this.handleSongFinished();
    };

    this.externalLine2Audio.play().catch((err) => {
      console.warn('[AudioManager] Line 2 stem play blocked:', err);
      if (GAME_CONFIG.AUDIO.FALLBACK_SYNTHESIZER_ENABLED) {
        this.startSynthesizedFallback();
      }
    });
  }

  private startSynthesizedFallback() {
    this.isMelodyPlaying = true;
    this.melodyNoteIndex = 0;
    this.currentPhrase = 1;
    this.playNextMelodyNote();
  }

  /**
   * Tracks playback progress of external recording across configured phrase boundaries:
   * - Line 1: [0.0 to LINE_1_END_SEC] at 1.0x
   * - Line 2: [LINE_1_END_SEC to LINE_2_END_SEC] at randomized tempo
   * Stops immediately when Line 2 completes (single playback).
   */
  private startExternalPhraseTracking() {
    this.stopExternalPhraseTracking();
    const setInt = typeof window !== 'undefined' ? window.setInterval : setInterval;
    const boundaries = GAME_CONFIG.AUDIO.PHRASE_BOUNDARIES;

    this.phraseCheckIntervalId = setInt(() => {
      if (!this.externalAudio || this.externalAudio.paused) return;

      const curTime = this.externalAudio.currentTime;

      // Transition from Line 1 to Line 2
      if (this.currentPhrase === 1 && curTime >= boundaries.LINE_1_END_SEC) {
        this.currentPhrase = 2;
        this.selectRandomLine2Tempo();
      }
      // Line 2 completed: Stop immediately! Do not loop!
      else if (this.currentPhrase === 2 && curTime >= boundaries.LINE_2_END_SEC) {
        this.handleSongFinished();
      }
    }, 25) as unknown as number;
  }

  private stopExternalPhraseTracking() {
    const clearInt = typeof window !== 'undefined' ? window.clearInterval : clearInterval;
    if (this.phraseCheckIntervalId) {
      clearInt(this.phraseCheckIntervalId);
      this.phraseCheckIntervalId = null;
    }
  }

  /**
   * Selects a random tempo preset for Line 2 (or uses forced rate) and initiates smooth ramp
   */
  public selectRandomLine2Tempo(forcedRate?: number) {
    if (typeof forcedRate === 'number') {
      this.rampTempoTo(forcedRate);
      return;
    }
    if (this.forcedPhrase2Rate !== null) {
      this.rampTempoTo(this.forcedPhrase2Rate);
      return;
    }
    const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
    // Prefer selecting a different tempo from current to keep rhythm unpredictable
    const otherPresets = presets.filter((r) => Math.abs(r - this.targetPlaybackRate) > 0.05);
    const chosen = otherPresets.length > 0
      ? otherPresets[Math.floor(Math.random() * otherPresets.length)]
      : presets[Math.floor(Math.random() * presets.length)];

    this.rampTempoTo(chosen);
  }

  /**
   * Smoothly interpolates playback rate over RAMP_DURATION_SECONDS to prevent audible pops/clicks
   */
  public rampTempoTo(targetRate: number) {
    const clampedRate = Math.max(
      GAME_CONFIG.AUDIO.TEMPO.MIN_RATE,
      Math.min(GAME_CONFIG.AUDIO.TEMPO.MAX_RATE, targetRate)
    );
    this.targetPlaybackRate = clampedRate;
    const startRate = this.currentPlaybackRate;
    const durationMs = GAME_CONFIG.AUDIO.TEMPO.RAMP_DURATION_SECONDS * 1000;
    const startTime = performance.now();

    const clearInt = typeof window !== 'undefined' ? window.clearInterval : clearInterval;
    const setInt = typeof window !== 'undefined' ? window.setInterval : setInterval;

    if (this.tempoRampIntervalId) {
      clearInt(this.tempoRampIntervalId);
      this.tempoRampIntervalId = null;
    }

    this.tempoRampIntervalId = setInt(() => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Smooth sinusoidal interpolation
      const smoothProgress = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;

      const newRate = startRate + (clampedRate - startRate) * smoothProgress;
      this.currentPlaybackRate = newRate;
      this.applyPlaybackRate(newRate);

      if (progress >= 1) {
        if (this.tempoRampIntervalId) {
          clearInt(this.tempoRampIntervalId);
          this.tempoRampIntervalId = null;
        }
      }
    }, 25) as unknown as number;
  }

  /**
   * Applies pitch preservation flags to all external HTMLAudioElements
   */
  private applyPitchPreservation() {
    const applyTo = (el: HTMLAudioElement | null) => {
      if (!el) return;
      el.preservesPitch = true;
      (el as any).mozPreservesPitch = true;
      (el as any).webkitPreservesPitch = true;
    };
    applyTo(this.externalAudio);
    applyTo(this.externalLine1Audio);
    applyTo(this.externalLine2Audio);
  }

  /**
   * Applies current playback rate to active external audio elements
   */
  private applyPlaybackRate(rate: number) {
    if (this.externalAudio) {
      try {
        this.externalAudio.playbackRate = rate;
        this.applyPitchPreservation();
      } catch {}
    }
    if (this.externalLine2Audio && this.currentPhrase === 2) {
      try {
        this.externalLine2Audio.playbackRate = rate;
        this.applyPitchPreservation();
      } catch {}
    }
  }

  public getCurrentPhrase(): 1 | 2 {
    return this.currentPhrase;
  }

  private clearTempoTimers() {
    this.stopExternalPhraseTracking();
    const clearInt = typeof window !== 'undefined' ? window.clearInterval : clearInterval;

    if (this.tempoRampIntervalId) {
      clearInt(this.tempoRampIntervalId);
      this.tempoRampIntervalId = null;
    }
  }

  private playNextMelodyNote() {
    if (!this.isMelodyPlaying || !this.ctx || !this.musicGain) return;

    const noteIdx = this.melodyNoteIndex % this.melodyNotes.length;

    // Two-phrase boundary control for "Mugunghwa kkochi pieot seumnida":
    // Notes 0..4 = Phrase 1 ("Mugunghwa kkochi", 5 syllables) -> STRICTLY 1.0x steady tempo
    // Notes 5..9 = Phrase 2 ("pieot seumnida", 5 syllables)   -> Dynamic random tempo [0.75, 1.0, 1.25, 1.50, 1.75]
    if (noteIdx === 0) {
      this.currentPhrase = 1;
      this.rampTempoTo(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);
    } else if (noteIdx === 5) {
      this.currentPhrase = 2;
      this.selectRandomLine2Tempo();
    }

    const freq = this.melodyNotes[noteIdx];
    const dur = this.melodyDurations[noteIdx];
    this.melodyNoteIndex++;

    // Scale note duration inversely by current playback rate to accelerate/decelerate melody
    // while keeping note frequencies (pitches) 100% constant and preserved
    const effectiveDur = dur / Math.max(0.2, this.currentPlaybackRate);
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    // Haunting childlike music-box chime synthesis matching vocal phrasing
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.005, now);

    noteGain.gain.setValueAtTime(0, now);
    noteGain.gain.linearRampToValueAtTime(0.3, now + 0.02);
    noteGain.gain.exponentialRampToValueAtTime(0.001, now + effectiveDur * 1.08);

    osc1.connect(noteGain);
    osc2.connect(noteGain);
    noteGain.connect(this.musicGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + effectiveDur * 1.15);
    osc2.stop(now + effectiveDur * 1.15);

    const isLastNote = noteIdx === this.melodyNotes.length - 1;
    const setTimer = typeof window !== 'undefined' ? window.setTimeout : setTimeout;
    this.melodyTimeout = setTimer(() => {
      if (!this.isMelodyPlaying) return;
      if (isLastNote) {
        this.handleSongFinished();
      } else {
        this.playNextMelodyNote();
      }
    }, effectiveDur * 1000) as unknown as number;
  }

  /**
   * Immediately stops Green Light audio (pauses external audio or cuts off synthesized melody)
   * and clears phrase tracking, resetting rate back to 1.0x
   */
  public stopGreenLightMelody() {
    this.isSingingPlaying = false;
    this.forcedPhrase2Rate = null;
    // 1. Clear dynamic tempo timers
    this.clearTempoTimers();
    this.currentPhrase = 1;
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.applyPlaybackRate(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);

    // 2. Stop single external audio
    if (this.externalAudio) {
      try {
        this.externalAudio.pause();
        this.externalAudio.currentTime = 0;
      } catch {}
    }

    // 3. Stop split stem audios
    this.isStemPlaying = false;
    if (this.externalLine1Audio) {
      try {
        this.externalLine1Audio.pause();
        this.externalLine1Audio.currentTime = 0;
        this.externalLine1Audio.onended = null;
      } catch {}
    }
    if (this.externalLine2Audio) {
      try {
        this.externalLine2Audio.pause();
        this.externalLine2Audio.currentTime = 0;
        this.externalLine2Audio.onended = null;
      } catch {}
    }

    // 4. Stop synthesized fallback
    this.isMelodyPlaying = false;
    if (this.melodyTimeout) {
      const clearTimer = typeof window !== 'undefined' ? window.clearTimeout : clearTimeout;
      clearTimer(this.melodyTimeout);
      this.melodyTimeout = null;
    }
  }

  /**
   * Public getters and testing methods
   */
  public getCurrentPlaybackRate(): number {
    return this.currentPlaybackRate;
  }

  public getTargetPlaybackRate(): number {
    return this.targetPlaybackRate;
  }

  public setPlaybackRateImmediate(rate: number) {
    const clamped = Math.max(
      GAME_CONFIG.AUDIO.TEMPO.MIN_RATE,
      Math.min(GAME_CONFIG.AUDIO.TEMPO.MAX_RATE, rate)
    );
    this.currentPlaybackRate = clamped;
    this.targetPlaybackRate = clamped;
    this.applyPlaybackRate(clamped);
  }

  /**
   * Sharp alarm and mechanical servo cue sounded when doll starts turning to RED LIGHT
   */
  public playRedLightAlert() {
    if (this.dollAudioSilenced) return;
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;

    // 1. Mechanical servo whine during head rotation
    const servo = this.ctx.createOscillator();
    const servoGain = this.ctx.createGain();

    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(520, now);
    servo.frequency.exponentialRampToValueAtTime(180, now + 0.45);

    servoGain.gain.setValueAtTime(0.35, now);
    servoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    servo.connect(servoGain);
    servoGain.connect(this.sfxGain);

    servo.start(now);
    servo.stop(now + 0.52);

    // 2. High-tension mechanical click / gear ratchet
    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(880, now);
    click.frequency.exponentialRampToValueAtTime(220, now + 0.12);
    clickGain.gain.setValueAtTime(0.28, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    click.connect(clickGain);
    clickGain.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.16);

    // 3. Second click locking head orientation
    const lock = this.ctx.createOscillator();
    const lockGain = this.ctx.createGain();
    lock.type = 'triangle';
    lock.frequency.setValueAtTime(160, now + 0.1);
    lockGain.gain.setValueAtTime(0, now);
    lockGain.gain.setValueAtTime(0.3, now + 0.1);
    lockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    lock.connect(lockGain);
    lockGain.connect(this.sfxGain);
    lock.start(now + 0.1);
    lock.stop(now + 0.3);
  }

  /**
   * Countdown beeps (3, 2, 1, GO)
   */
  public playCountdownBeep(isFinal: boolean = false) {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = isFinal ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isFinal ? 880 : 440, now);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.5 : 0.25));

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + (isFinal ? 0.52 : 0.28));
  }

  /**
   * Authentic sniper rifle crack audio with concurrency limiter (AUDIO-002):
   * 1. High-frequency supersonic noise burst transient (bullet whip / muzzle crack)
   * 2. Sharp mechanical punch transient
   * 3. Deep low-frequency shockwave boom / resonant sub-bass tail
   */
  public playEliminationSound() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    // Concurrency limiter: max 3 gunshot voices within 200ms (AUDIO-002)
    const nowMs = performance.now();
    this.recentGunshotTimestamps = this.recentGunshotTimestamps.filter((t) => nowMs - t < 200);
    if (this.recentGunshotTimestamps.length >= 3) {
      return; // Cap simultaneous gunshot bursts to avoid audio distortion
    }
    this.recentGunshotTimestamps.push(nowMs);

    const now = this.ctx.currentTime;

    // 1. Supersonic rifle crack: High-frequency noise burst transient (0.08s)
    try {
      if (!this.cachedNoiseBuffer || this.cachedNoiseBuffer.sampleRate !== this.ctx.sampleRate) {
        const bufferSize = Math.floor(this.ctx.sampleRate * 0.1);
        this.cachedNoiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = this.cachedNoiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = Math.random() * 2 - 1;
        }
      }

      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = this.cachedNoiseBuffer;

      // Bandpass filter centered at 2800 Hz to simulate high-velocity supersonic crack
      const bandpass = this.ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(2800, now);
      bandpass.Q.setValueAtTime(1.8, now);

      const crackGain = this.ctx.createGain();
      crackGain.gain.setValueAtTime(1.0, now);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

      whiteNoise.connect(bandpass);
      bandpass.connect(crackGain);
      crackGain.connect(this.sfxGain);

      whiteNoise.start(now);
      whiteNoise.stop(now + 0.09);
    } catch {}

    // 2. High-speed projectile whip / mechanical blast transient (800Hz -> 90Hz sweep)
    const punch = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(820, now);
    punch.frequency.exponentialRampToValueAtTime(95, now + 0.06);

    punchGain.gain.setValueAtTime(0.7, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    punch.connect(punchGain);
    punchGain.connect(this.sfxGain);
    punch.start(now);
    punch.stop(now + 0.08);

    // 3. Deep reverberant shockwave boom (160Hz -> 28Hz sub-bass decay over 0.75s)
    const bass = this.ctx.createOscillator();
    const bassGain = this.ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(160, now);
    bass.frequency.exponentialRampToValueAtTime(28, now + 0.65);

    bassGain.gain.setValueAtTime(0.85, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

    bass.connect(bassGain);
    bassGain.connect(this.sfxGain);

    bass.start(now);
    bass.stop(now + 0.8);
  }

  /**
   * Starts playing the dedicated electronic doll scanning sound during surveillance.
   * Plays after doll finishes turning towards contestants.
   * Stops immediately when surveillance window ends.
   */
  public startDollScanningSound() {
    if (this.dollAudioSilenced) return;
    this.initContext();
    if (this.isScanningSoundPlaying) {
      return; // Already playing: avoid duplicate audio playback or glitchy restarts
    }
    // Scanning sound and singing chant must NEVER overlap
    this.stopGreenLightMelody();

    if (this.scanningAudio) {
      try {
        this.scanningAudio.currentTime = 0;
        this.scanningAudio.loop = true;
        this.updateAudioElementVolume();
        this.scanningAudio.play().then(() => {
          this.isScanningSoundPlaying = true;
        }).catch((err) => {
          if (err.name === 'AbortError') return;
          console.warn('[AudioManager] Doll scanning audio play blocked or failed:', err);
          this.isScanningSoundPlaying = false;
        });
      } catch (err) {
        console.warn('[AudioManager] Error starting doll scanning audio:', err);
      }
    } else {
      if (this.audioLoadingError) {
        console.error('[AudioManager] Cannot play scanning sound:', this.audioLoadingError);
      }
    }
  }

  /**
   * Stops playing the electronic doll scanning sound immediately.
   */
  public stopDollScanningSound() {
    this.isScanningSoundPlaying = false;
    if (this.scanningAudio) {
      try {
        this.scanningAudio.pause();
        this.scanningAudio.currentTime = 0;
      } catch {}
    }
  }

  public isScanningPlaying(): boolean {
    return this.isScanningSoundPlaying;
  }

  public hasSuppliedChantLoaded(): boolean {
    return this.externalAudioLoaded || this.externalStemsLoaded || (this.externalAudio !== null && this.externalAudio.readyState >= 1);
  }

  public hasScanningAudioLoaded(): boolean {
    return this.scanningAudioLoaded || (this.scanningAudio !== null && this.scanningAudio.readyState >= 1);
  }

  /**
   * Audible heavy breathing cue when player stamina drops below 25% (GAME-004)
   */
  public playLowStaminaBreathing() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const nowMs = performance.now();
    if (nowMs - this.lastBreathingSoundTime < 1100) return; // Rate-limit breathing pulse
    this.lastBreathingSoundTime = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.linearRampToValueAtTime(80, now + 0.35);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(350, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.55);
  }

  public getAudioLoadingError(): string | null {
    return this.audioLoadingError;
  }

  /**
   * Toggles complete silencing of doll audio (chant, servo alerts, and scanning).
   * Used when player dies, spectates, or returns to the lobby so living players continue
   * their synchronized audio while the eliminated player experiences zero doll sound.
   */
  public setDollAudioSilenced(silenced: boolean) {
    this.dollAudioSilenced = silenced;
    if (silenced) {
      this.stopGreenLightMelody();
      this.stopDollScanningSound();
    }
  }

  public isDollAudioSilenced(): boolean {
    return this.dollAudioSilenced;
  }

  /**
   * Stop all active audio (singing melody and surveillance scanning sound)
   */
  public stopAll() {
    this.stopGreenLightMelody();
    this.stopDollScanningSound();
  }
}

export const soundManager = new SoundManager();
