# LAST STEP — Audio Assets Directory

This directory is designated for externally supplied, properly licensed audio assets for **LAST STEP**, specifically the Korean "Red Light, Green Light" vocal chant:
**"Mugunghwa kkochi pieot seumnida"** (무궁화 꽃이 피었습니다).

> **Reference Recording**: [YouTube Reference](https://youtu.be/9jcHItQvKIQ?si=uxTBT5ABz3viYnV1)  
> *Note: In strict compliance with copyright, licensing, and repository guidelines, audio is never automatically extracted, downloaded, or ripped from YouTube or streaming services. The project owner or licensee must supply the authorized audio file directly.*

---

## Two-Phrase Musical Structure

The chant consists of 10 distinct syllables divided into two functional gameplay phrases:
1. **Line 1 (Phrase 1)**: *"Mu - gung - hwa  kko - chi"* (무궁화 꽃이) — **Always plays at the original, familiar 1.0x steady tempo**. This phrase is never randomized.
2. **Line 2 (Phrase 2)**: *"pi - eot - seum - ni - da"* (피었습니다) — **Randomly selects from [0.75x, 1.0x, 1.25x, 1.50x]** on successive repetitions, with pitch preservation.

---

## Supported Asset Configurations

### Option A: Single Continuous Audio File (Recommended)
Place your complete authorized recording at:
- **Path**: `client/public/audio/green_light_chant.mp3`
- Calibrate the phrase boundary timestamps in `client/src/game-logic/gameConfig.ts`:
  ```ts
  PHRASE_BOUNDARIES: {
    LINE_1_START_SEC: 0.0,
    LINE_1_END_SEC: 2.10, // Timestamp where phrase 1 ("Mugunghwa kkochi") ends
    LINE_2_START_SEC: 2.10,
    LINE_2_END_SEC: 4.35, // Timestamp where phrase 2 ("pieot seumnida") ends
  }
  ```

### Option B: Separate Stem Files
If your recording is pre-split into separate stems:
- **Line 1 Path**: `client/public/audio/green_light_line_1.mp3` (Line 1 chant stem)
- **Line 2 Path**: `client/public/audio/green_light_line_2.mp3` (Line 2 chant stem)

The audio engine automatically detects and sequences these stems without requiring manual timestamp configuration.

---

## Audio Technical Specifications
- **Format**: `.mp3`, `.ogg`, `.wav`, `.m4a`
- **Sample Rate**: 44.1 kHz or 48 kHz
- **Channels**: Stereo or Mono
- **Bitrate**: 192–320 kbps MP3 or uncompressed WAV
- **Target Loudness**: -14 LUFS (broadcast normalized)

---

## Fallback Mechanism
If no authorized audio file has been placed in this directory, the game automatically activates the built-in Web Audio synthesizer. The synthesizer plays the **exact 10 notes** of the traditional "Mugunghwa kkochi pieot seumnida" chant:
- **Line 1 (Phrase 1)**: G4 (392Hz) - G4 (392Hz) - A4 (440Hz) - G4 (392Hz) - E4 (329.63Hz) locked at 1.0x.
- **Line 2 (Phrase 2)**: A4 (440Hz) - G4 (392Hz) - E4 (329.63Hz) - D4 (293.66Hz) - C4 (261.63Hz) with dynamic randomized tempos (`0.75x`, `1.0x`, `1.25x`, `1.50x`) and pitch preservation.
- Non-musical SFX (doll mechanical servo turns, countdown beeps, bass elimination impacts) remain fully active on independent audio channels.
