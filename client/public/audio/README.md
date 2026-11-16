# LAST STEP — Audio Assets Directory

This directory is designated for external audio assets, including properly licensed recordings of the "Red Light, Green Light" vocal chant.

## Two-Phrase Musical System (Phase 2.3)

The Green Light tune is divided into two distinct musical sections:
1. **Line 1 (First Phrase)**: Always plays at the original, familiar slow tempo (`1.0x`). It is never randomized and remains consistent across every match.
2. **Line 2 (Second Phrase)**: Dynamically changes playback speed (~`0.75x`, `1.0x`, `1.25x`, `1.50x`) on every repetition with pitch preservation.

### Option A: Single Continuous Audio File (Recommended)
Place your complete recording here:
- **Path**: `client/public/audio/green_light_chant.mp3`
- Configure timestamps in `client/src/game-logic/gameConfig.ts`:
  ```ts
  PHRASE_BOUNDARIES: {
    LINE_1_START_SEC: 0.0,
    LINE_1_END_SEC: 2.55, // Timestamp where phrase 1 ends and phrase 2 begins
    LINE_2_START_SEC: 2.55,
    LINE_2_END_SEC: 5.15, // Timestamp where phrase 2 ends and tune loops
  }
  ```

### Option B: Separate Segment Files
If your recording is pre-split into separate stems:
- **Line 1 Path**: `client/public/audio/green_light_line_1.mp3`
- **Line 2 Path**: `client/public/audio/green_light_line_2.mp3`

### Audio Specifications
- **Supported Formats**: `.mp3`, `.ogg`, `.wav`, `.m4a`
- **Sample Rate**: 44.1 kHz or 48 kHz
- **Channels**: Stereo or Mono
- **Bitrate**: 192–320 kbps MP3 or lossless WAV/OGG
- **Normalization**: -14 LUFS

## Fallback Mechanism
If external licensed files are absent, the game engine automatically activates the synthesized music-box chime fallback with exact two-phrase control (Line 1 locked at 1.0x, Line 2 randomly changing speed with pitch preservation), ensuring gameplay is 100% playable out-of-the-box.

## Licensing Compliance
Per project guidelines, do not download or rip copyrighted sound recordings from YouTube or third-party streaming services. Ensure all audio placed here is legally owned, created, or licensed for this game.
