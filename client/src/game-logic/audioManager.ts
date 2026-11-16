import { GAME_CONFIG } from './gameConfig';

/**
 * Audio System for LAST STEP
 * Supports externally supplied licensed audio recordings for Green Light chant,
 * with graceful fallback to synthesized melodic chimes, dynamic tempo randomization
 * with pitch preservation, plus original synthesized alarms, elimination shocks,
 * and victory fanfare.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Volume state
  private masterVolumePct: number = 80;
  private musicVolumePct: number = 60;
  private sfxVolumePct: number = 85;

  // External audio playback
  private externalAudio: HTMLAudioElement | null = null;
  private externalAudioLoaded: boolean = false;
  private isCheckingExternalAudio: boolean = false;

  // Fallback synthesized melody state
  private melodyTimeout: number | null = null;
  private isMelodyPlaying: boolean = false;
  private melodyNoteIndex: number = 0;

  // Dynamic two-phrase tempo state
  // 1 = First Line (always 1.0x steady tempo), 2 = Second Line (randomized tempo)
  private currentPhrase: 1 | 2 = 1;
  private phraseCheckIntervalId: number | null = null;
  private currentPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
  private targetPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
  private tempoRampIntervalId: number | null = null;

  // Fallback original haunting music box melody frequencies (Hz)
  private readonly melodyNotes: number[] = [
    329.63, // E4
    392.0,  // G4
    440.0,  // A4
    493.88, // B4
    587.33, // D5
    523.25, // C5
    493.88, // B4
    440.0,  // A4
    392.0,  // G4
    329.63, // E4
    349.23, // F4
    329.63, // E4
  ];

  private readonly melodyDurations: number[] = [
    0.35, 0.35, 0.35, 0.5, 0.4, 0.35, 0.35, 0.45, 0.35, 0.35, 0.4, 0.7,
  ];

  constructor() {
    this.checkExternalAudioSupport();
  }

  /**
   * Probes for external licensed audio file at GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH
   */
  private checkExternalAudioSupport() {
    if (typeof window === 'undefined' || this.isCheckingExternalAudio) return;
    this.isCheckingExternalAudio = true;

    try {
      const audio = new Audio();
      audio.src = GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH;
      audio.preload = 'metadata';
      audio.loop = true;

      audio.oncanplaythrough = () => {
        this.externalAudio = audio;
        this.externalAudioLoaded = true;
        this.applyPitchPreservation();
        this.updateAudioElementVolume();
        console.log(`[AudioManager] External audio loaded from ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH}`);
      };

      audio.onerror = () => {
        this.externalAudioLoaded = false;
        this.externalAudio = null;
        console.log(
          `[AudioManager] No external audio at ${GAME_CONFIG.AUDIO.LICENSED_CHANT_PATH}. Using synthesized fallback melody.`
        );
      };
    } catch {
      this.externalAudioLoaded = false;
    }
  }

  private initContext() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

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

  private updateAudioElementVolume() {
    if (this.externalAudio) {
      const masterFrac = Math.max(0, Math.min(1, this.masterVolumePct / 100));
      const musicFrac = Math.max(0, Math.min(1, this.musicVolumePct / 100));
      this.externalAudio.volume = masterFrac * musicFrac;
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
   * - First Line: ALWAYS plays at original, steady 1.0x tempo.
   * - Second Line: dynamically and unpredictably changes playback speed.
   */
  public startGreenLightMelody() {
    this.initContext();
    this.stopGreenLightMelody();

    // Line 1 always starts at the original steady 1.0x tempo
    this.currentPhrase = 1;
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.applyPlaybackRate(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);

    // Priority 1: Play external licensed audio recording if available
    if (this.externalAudioLoaded && this.externalAudio) {
      this.externalAudio.currentTime = 0;
      this.applyPitchPreservation();
      this.updateAudioElementVolume();
      this.externalAudio.play().then(() => {
        this.startExternalPhraseTracking();
      }).catch((err) => {
        console.warn('[AudioManager] External audio autoplay blocked or failed. Falling back to synth:', err);
        this.startSynthesizedFallback();
      });
      return;
    }

    // Priority 2: Fallback to synthesized melody
    this.startSynthesizedFallback();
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
      // Line 2 completed: loop back to Line 1
      else if (this.currentPhrase === 2) {
        if (curTime >= boundaries.LINE_2_END_SEC || curTime < boundaries.LINE_1_END_SEC) {
          this.currentPhrase = 1;
          this.rampTempoTo(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);
          if (curTime >= boundaries.LINE_2_END_SEC) {
            this.externalAudio.currentTime = boundaries.LINE_1_START_SEC;
          }
        }
      }
    }, 35) as unknown as number;
  }

  private stopExternalPhraseTracking() {
    const clearInt = typeof window !== 'undefined' ? window.clearInterval : clearInterval;
    if (this.phraseCheckIntervalId) {
      clearInt(this.phraseCheckIntervalId);
      this.phraseCheckIntervalId = null;
    }
  }

  /**
   * Selects a random tempo preset for Line 2 and initiates smooth ramp
   */
  public selectRandomLine2Tempo() {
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
   * Applies pitch preservation flags to external HTMLAudioElement
   */
  private applyPitchPreservation() {
    if (this.externalAudio) {
      this.externalAudio.preservesPitch = true;
      (this.externalAudio as any).mozPreservesPitch = true;
      (this.externalAudio as any).webkitPreservesPitch = true;
    }
  }

  /**
   * Applies current playback rate to external audio element
   */
  private applyPlaybackRate(rate: number) {
    if (this.externalAudio) {
      try {
        this.externalAudio.playbackRate = rate;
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

    // Two-phrase boundary control in synthesized melody:
    // Notes 0..5 = Line 1 (ALWAYS 1.0x steady tempo)
    // Notes 6..11 = Line 2 (Dynamic random tempo)
    if (noteIdx === 0) {
      this.currentPhrase = 1;
      this.rampTempoTo(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);
    } else if (noteIdx === 6) {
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

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.01, now);

    noteGain.gain.setValueAtTime(0, now);
    noteGain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    noteGain.gain.exponentialRampToValueAtTime(0.001, now + effectiveDur * 1.1);

    osc1.connect(noteGain);
    osc2.connect(noteGain);
    noteGain.connect(this.musicGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + effectiveDur * 1.2);
    osc2.stop(now + effectiveDur * 1.2);

    const setTimer = typeof window !== 'undefined' ? window.setTimeout : setTimeout;
    this.melodyTimeout = setTimer(() => {
      if (this.isMelodyPlaying) {
        this.playNextMelodyNote();
      }
    }, effectiveDur * 1000) as unknown as number;
  }

  /**
   * Immediately stops Green Light audio (pauses external audio or cuts off synthesized melody)
   * and clears phrase tracking, resetting rate back to 1.0x
   */
  public stopGreenLightMelody() {
    // 1. Clear dynamic tempo timers
    this.clearTempoTimers();
    this.currentPhrase = 1;
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE;
    this.applyPlaybackRate(GAME_CONFIG.AUDIO.TEMPO.LINE_1_RATE);

    // 2. Stop external audio
    if (this.externalAudio) {
      try {
        this.externalAudio.pause();
        this.externalAudio.currentTime = 0;
      } catch {}
    }

    // 3. Stop synthesized fallback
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
   * Sharp alarm / servo cue sounded when doll starts turning to RED LIGHT
   */
  public playRedLightAlert() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.35);

    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.42);

    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(140, now);
    clickGain.gain.setValueAtTime(0.3, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    click.connect(clickGain);
    clickGain.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.18);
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
   * Shockwave elimination hit
   */
  public playEliminationSound() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;

    const bass = this.ctx.createOscillator();
    const bassGain = this.ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(180, now);
    bass.frequency.exponentialRampToValueAtTime(30, now + 0.6);

    bassGain.gain.setValueAtTime(0.65, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    bass.connect(bassGain);
    bassGain.connect(this.sfxGain);

    bass.start(now);
    bass.stop(now + 0.75);
  }

  /**
   * Stop all active audio
   */
  public stopAll() {
    this.stopGreenLightMelody();
  }
}

export const soundManager = new SoundManager();
