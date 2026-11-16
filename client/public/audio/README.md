# LAST STEP — Audio Assets Directory

This directory is designated for external audio assets, including properly licensed recordings of the "Red Light, Green Light" vocal chant.

## Licensed Audio File Configuration

Place your licensed audio recording in this folder:
- **Default Path**: `client/public/audio/green_light_chant.mp3`
- **Supported Formats**: `.mp3`, `.ogg`, `.wav`, `.m4a`
- **Recommended Specs**:
  - Sample Rate: 44.1 kHz or 48 kHz
  - Channels: Stereo or Mono
  - Bitrate: 192–320 kbps MP3 or lossless WAV/OGG
  - Normalization: -14 LUFS (standard web audio loudness)

## Fallback Mechanism
If `green_light_chant.mp3` is absent, the game engine automatically activates the synthesized music-box fallback melody without breaking gameplay or throwing unhandled errors.

## Licensing Compliance
Per project guidelines, do not download or rip copyrighted sound recordings from YouTube or third-party streaming services. Ensure all audio placed here is legally owned, created, or licensed for this game.
