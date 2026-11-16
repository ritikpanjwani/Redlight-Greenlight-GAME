/**
 * Web Audio API Sound Synthesizer for LAST STEP
 * Provides 100% original, copyright-free sound design, music box melodies,
 * alarm sirens, elimination shocks, and victory fanfare.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Melody playback state
  private melodyTimeout: number | null = null;
  private isMelodyPlaying: boolean = false;
  private melodyNoteIndex: number = 0;

  // Original eerie music box melody note frequencies (Hz)
  // Non-copyrighted original haunting lullaby sequence
  private readonly melodyNotes: number[] = [
    329.63, // E4
    392.00, // G4
    440.00, // A4
    493.88, // B4
    587.33, // D5
    523.25, // C5
    493.88, // B4
    440.00, // A4
    392.00, // G4
    329.63, // E4
    349.23, // F4
    329.63, // E4
  ];

  private readonly melodyDurations: number[] = [
    0.35, 0.35, 0.35, 0.5, 0.4, 0.35, 0.35, 0.45, 0.35, 0.35, 0.4, 0.7,
  ];

  private initContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master output
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      // Music sub-bus
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);

      // SFX sub-bus
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);

      this.updateVolumes(80, 60, 85);
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public updateVolumes(masterPct: number, musicPct: number, sfxPct: number) {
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
   * Starts playing the haunting music-box melody during GREEN LIGHT
   */
  public startGreenLightMelody() {
    this.initContext();
    this.stopGreenLightMelody();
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

    // Dual-oscillator for music-box bell timbre (fundamental + harmonic)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.01, now); // slight detuned chime octave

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
   * Immediately stops Green Light singing
   */
  public stopGreenLightMelody() {
    this.isMelodyPlaying = false;
    if (this.melodyTimeout) {
      clearTimeout(this.melodyTimeout);
      this.melodyTimeout = null;
    }
  }

  /**
   * Sharp ominous alarm / mechanical servo whine when turning to RED LIGHT
   */
  public playRedLightAlert() {
    this.initContext();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;

    // High alarm pulse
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

    // Mechanical servo click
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

    // Heavy bass drop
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

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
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
