import { GAME_CONFIG } from './gameConfig';

/**
 * Audio System for LAST STEP
 * Supports externally supplied licensed audio recordings for Green Light chant,
 * with graceful fallback to synthesized melodic chimes, plus original synthesized
 * alarms, elimination shocks, and victory fanfare.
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
   */
  public startGreenLightMelody() {
    this.initContext();
    this.stopGreenLightMelody();

    // Priority 1: Play external licensed audio recording if available
    if (this.externalAudioLoaded && this.externalAudio) {
      this.externalAudio.currentTime = 0;
      this.updateAudioElementVolume();
      this.externalAudio.play().catch((err) => {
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
    this.playNextMelodyNote();
  }

  private playNextMelodyNote() {
    if (!this.isMelodyPlaying || !this.ctx || !this.musicGain) return;

    const freq = this.melodyNotes[this.melodyNoteIndex % this.melodyNotes.length];
    const dur = this.melodyDurations[this.melodyNoteIndex % this.melodyDurations.length];
    this.melodyNoteIndex++;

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
    noteGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 1.1);

    osc1.connect(noteGain);
    osc2.connect(noteGain);
    noteGain.connect(this.musicGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur * 1.2);
    osc2.stop(now + dur * 1.2);

    this.melodyTimeout = window.setTimeout(() => {
      if (this.isMelodyPlaying) {
        this.playNextMelodyNote();
      }
    }, dur * 1000);
  }

  /**
   * Immediately stops Green Light audio (pauses external audio or cuts off synthesized melody)
   */
  public stopGreenLightMelody() {
    // 1. Stop external audio
    if (this.externalAudio) {
      try {
        this.externalAudio.pause();
        this.externalAudio.currentTime = 0;
      } catch {}
    }

    // 2. Stop synthesized fallback
    this.isMelodyPlaying = false;
    if (this.melodyTimeout) {
      clearTimeout(this.melodyTimeout);
      this.melodyTimeout = null;
    }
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
