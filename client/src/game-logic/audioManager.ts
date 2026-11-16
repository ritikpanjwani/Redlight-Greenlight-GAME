import { GAME_CONFIG, getRandomRange } from './gameConfig';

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

  // Dynamic tempo randomization state
  private currentPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
  private targetPlaybackRate: number = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
  private tempoTimerId: number | null = null;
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
   * and starts dynamic tempo randomization with pitch preservation.
   */
  public startGreenLightMelody() {
    this.initContext();
    this.stopGreenLightMelody();

    // Reset tempo to default initial speed
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
    this.applyPlaybackRate(this.currentPlaybackRate);

    // Priority 1: Play external licensed audio recording if available
    if (this.externalAudioLoaded && this.externalAudio) {
      this.externalAudio.currentTime = 0;
      this.applyPitchPreservation();
      this.updateAudioElementVolume();
      this.externalAudio.play().then(() => {
        this.startDynamicTempoScheduler();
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
    this.startDynamicTempoScheduler();
    this.playNextMelodyNote();
  }

  /**
   * Initializes and starts the dynamic tempo randomizer for Green Light
   */
  private startDynamicTempoScheduler() {
    this.clearTempoTimers();
    this.scheduleNextTempoChange();
  }

  /**
   * Schedules the next tempo change after a randomized interval (2.0 - 5.0 seconds)
   */
  private scheduleNextTempoChange() {
    if (!this.isMelodyPlaying && !this.isExternalAudioPlaying()) return;

    const intervalSec = getRandomRange(
      GAME_CONFIG.AUDIO.TEMPO.INTERVAL_MIN_SECONDS,
      GAME_CONFIG.AUDIO.TEMPO.INTERVAL_MAX_SECONDS
    );

    const setTimer = typeof window !== 'undefined' ? window.setTimeout : setTimeout;
    this.tempoTimerId = setTimer(() => {
      if (!this.isMelodyPlaying && !this.isExternalAudioPlaying()) return;
      this.triggerRandomTempoChange();
      this.scheduleNextTempoChange();
    }, intervalSec * 1000) as unknown as number;
  }

  /**
   * Selects a new tempo from configured presets and initiates smooth ramp
   */
  private triggerRandomTempoChange() {
    if (!this.isMelodyPlaying && !this.isExternalAudioPlaying()) return;

    const presets = GAME_CONFIG.AUDIO.TEMPO.PRESETS;
    // 80% probability to transition to a different tempo, 20% to hold current tempo
    const otherPresets = presets.filter((r) => Math.abs(r - this.targetPlaybackRate) > 0.05);
    const shouldChange = Math.random() < 0.8;
    const nextRate = (shouldChange && otherPresets.length > 0)
      ? otherPresets[Math.floor(Math.random() * otherPresets.length)]
      : this.targetPlaybackRate;

    this.rampTempoTo(nextRate);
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

  private isExternalAudioPlaying(): boolean {
    return !!(this.externalAudio && !this.externalAudio.paused && !this.externalAudio.ended);
  }

  private clearTempoTimers() {
    const clearTimer = typeof window !== 'undefined' ? window.clearTimeout : clearTimeout;
    const clearInt = typeof window !== 'undefined' ? window.clearInterval : clearInterval;

    if (this.tempoTimerId) {
      clearTimer(this.tempoTimerId);
      this.tempoTimerId = null;
    }
    if (this.tempoRampIntervalId) {
      clearInt(this.tempoRampIntervalId);
      this.tempoRampIntervalId = null;
    }
  }

  private playNextMelodyNote() {
    if (!this.isMelodyPlaying || !this.ctx || !this.musicGain) return;

    const freq = this.melodyNotes[this.melodyNoteIndex % this.melodyNotes.length];
    const dur = this.melodyDurations[this.melodyNoteIndex % this.melodyDurations.length];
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

    this.melodyTimeout = window.setTimeout(() => {
      if (this.isMelodyPlaying) {
        this.playNextMelodyNote();
      }
    }, effectiveDur * 1000);
  }

  /**
   * Immediately stops Green Light audio (pauses external audio or cuts off synthesized melody)
   * and clears all tempo timers, resetting speed back to default 1.0x
   */
  public stopGreenLightMelody() {
    // 1. Clear dynamic tempo timers
    this.clearTempoTimers();
    this.currentPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
    this.targetPlaybackRate = GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE;
    this.applyPlaybackRate(GAME_CONFIG.AUDIO.TEMPO.DEFAULT_RATE);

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
      clearTimeout(this.melodyTimeout);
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
   * Uplifting harmonic victory fanfare
   */
  public playVictoryFanfare() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const noteTime = (this.ctx?.currentTime || 0) + idx * 0.14;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, noteTime);

      gain.gain.setValueAtTime(0.25, noteTime);
      gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.6);

      osc.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(noteTime);
      osc.stop(noteTime + 0.65);
    });
  }

  /**
   * Stop all active audio
   */
  public stopAll() {
    this.stopGreenLightMelody();
  }
}

export const soundManager = new SoundManager();
