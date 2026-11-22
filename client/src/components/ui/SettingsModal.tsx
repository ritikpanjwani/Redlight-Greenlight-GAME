import React, { useState, useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import type { GraphicsQuality } from '../../types';
import {
  X,
  Sliders,
  Monitor,
  Volume2,
  Gamepad2,
  Check,
  RotateCcw,
  Eye,
} from 'lucide-react';

type SettingsTab = 'graphics' | 'controls' | 'audio' | 'accessibility';

export const SettingsModal: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const setGraphicsQuality = useGameStore((state) => state.setGraphicsQuality);
  const resetSettingsToDefault = useGameStore((state) => state.resetSettingsToDefault);

  const [activeTab, setActiveTab] = useState<SettingsTab>('graphics');
  const [resetNotice, setResetNotice] = useState(false);

  // Keyboard Escape navigation
  useEffect(() => {
    if (activeModal !== 'settings') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal('none');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, setActiveModal]);

  if (activeModal !== 'settings') return null;

  const qualityOptions: GraphicsQuality[] = ['low', 'medium', 'high'];

  const handleResetDefaults = () => {
    resetSettingsToDefault();
    setResetNotice(true);
    setTimeout(() => setResetNotice(false), 2000);
  };

  const handleClose = () => {
    setActiveModal('none');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-neutral-900 border border-neutral-700 rounded-3xl shadow-2xl flex flex-col text-neutral-100 max-h-[85vh] sm:max-h-[85vh] overflow-hidden">
        {/* 1. STICKY MODAL HEADER */}
        <header className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900/95 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-white shrink-0 shadow-sm">
              <Sliders className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                System Settings
              </h3>
              <p className="text-xs text-neutral-400">
                Configure graphics, camera, audio and accessibility
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-xl border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all active:scale-95 cursor-pointer"
            title="Close Settings (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* 2. STICKY TAB NAVIGATION BAR */}
        <nav className="flex items-center border-b border-neutral-800 bg-neutral-950/60 px-3 sm:px-5 shrink-0 overflow-x-auto gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('graphics')}
            className={`min-h-[44px] px-3.5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'graphics'
                ? 'border-emerald-500 text-emerald-400 bg-emerald-950/20'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Monitor className="w-4 h-4" />
            <span>Graphics</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('controls')}
            className={`min-h-[44px] px-3.5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'controls'
                ? 'border-blue-500 text-blue-400 bg-blue-950/20'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
            <span>Camera &amp; Controls</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`min-h-[44px] px-3.5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'audio'
                ? 'border-rose-500 text-rose-400 bg-rose-950/20'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>Audio</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('accessibility')}
            className={`min-h-[44px] px-3.5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'accessibility'
                ? 'border-amber-500 text-amber-400 bg-amber-950/20'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Accessibility</span>
          </button>
        </nav>

        {/* 3. INDEPENDENT SCROLLING TAB CONTENT BODY */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* TAB 1: GRAPHICS & RENDERING */}
          {activeTab === 'graphics' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Quality Preset */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono uppercase tracking-wider text-neutral-300 font-bold block">
                    Quality Preset
                  </label>
                  <span className="text-[11px] font-mono text-emerald-400 uppercase font-semibold">
                    {settings.graphicsQuality}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {qualityOptions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setGraphicsQuality(q)}
                      className={`min-h-[44px] py-2 px-3 rounded-xl border text-xs font-mono uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        settings.graphicsQuality === q
                          ? 'border-emerald-500 bg-emerald-950/50 text-white font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                          : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:text-white hover:border-neutral-700'
                      }`}
                    >
                      {settings.graphicsQuality === q && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-neutral-500 font-mono">
                  Controls texture resolution, shadow maps, geometry LOD and render pixel ratio.
                </p>
              </div>

              {/* Dynamic Shadows Toggle */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Dynamic Sun Shadows</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Real-time directional shadows on arena floor
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.shadows}
                    onChange={(e) => updateSettings({ shadows: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {/* Performance Overlay Toggle */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Performance Overlay</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Display live FPS counter and server round-trip latency
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.showFps}
                    onChange={(e) => updateSettings({ showFps: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>
          )}

          {/* TAB 2: CAMERA & CONTROLS */}
          {activeTab === 'controls' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Mouse Sensitivity Slider */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-neutral-200 font-semibold">Mouse &amp; Look Sensitivity</span>
                  <span className="text-xs font-mono text-blue-400 font-bold">
                    {settings.mouseSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="3.0"
                  step="0.1"
                  value={settings.mouseSensitivity}
                  onChange={(e) => updateSettings({ mouseSensitivity: parseFloat(e.target.value) })}
                  className="w-full accent-blue-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-neutral-500 font-mono">
                  <span>Slow (0.2x)</span>
                  <span>Standard (1.0x)</span>
                  <span>Fast (3.0x)</span>
                </div>
              </div>

              {/* Default Camera Distance Slider */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-neutral-200 font-semibold">Default Orbit Camera Distance</span>
                  <span className="text-xs font-mono text-blue-400 font-bold">
                    {(settings.cameraDistance || 4.6).toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min="2.5"
                  max="8.0"
                  step="0.1"
                  value={settings.cameraDistance || 4.6}
                  onChange={(e) => updateSettings({ cameraDistance: parseFloat(e.target.value) })}
                  className="w-full accent-blue-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-neutral-500 font-mono">
                  <span>Close (2.5m)</span>
                  <span>Default (4.6m)</span>
                  <span>Wide Arena (8.0m)</span>
                </div>
              </div>

              {/* Camera Smoothing Toggle */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Camera Smoothing</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Fluid orbit interpolation and anti-jitter damping
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.cameraSmoothing !== false}
                    onChange={(e) => updateSettings({ cameraSmoothing: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {/* Invert Vertical Look */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Invert Vertical Look (Y-Axis)</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Invert vertical camera pitch movement
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.invertY}
                    onChange={(e) => updateSettings({ invertY: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {/* Virtual Touch Controls Toggle */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Virtual Touch Controls</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    On-screen thumb joystick and action touch buttons
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.touchControls}
                    onChange={(e) => updateSettings({ touchControls: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: AUDIO CONFIGURATION */}
          {activeTab === 'audio' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Master Volume */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-neutral-200 font-semibold">Master Audio Volume</span>
                  <span className="text-xs font-mono text-rose-400 font-bold">{settings.masterVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.masterVolume}
                  onChange={(e) => updateSettings({ masterVolume: Number(e.target.value) })}
                  className="w-full accent-rose-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                />
              </div>

              {/* Music / Chant Volume */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-neutral-200 font-semibold">Game Song / Chant Volume</span>
                  <span className="text-xs font-mono text-rose-400 font-bold">{settings.musicVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.musicVolume}
                  onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
                  className="w-full accent-rose-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                />
              </div>

              {/* Sound Effects Volume */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-neutral-200 font-semibold">Sound Effects (Steps &amp; Ambiance)</span>
                  <span className="text-xs font-mono text-rose-400 font-bold">{settings.sfxVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.sfxVolume}
                  onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })}
                  className="w-full accent-rose-500 cursor-pointer h-2 bg-neutral-800 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* TAB 4: ACCESSIBILITY */}
          {activeTab === 'accessibility' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* High Contrast UI */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">High Contrast UI</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Enhance text legibility, card borders, and HUD readability
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={!!settings.highContrast}
                    onChange={(e) => updateSettings({ highContrast: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>

              {/* Reduced Camera Motion */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Reduced Camera Motion</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Dampen high-velocity camera sway and sudden transition shakes
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={!!settings.reducedMotion}
                    onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>

              {/* Visual Surveillance Cues */}
              <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between min-h-[56px]">
                <div>
                  <span className="text-xs text-neutral-200 font-semibold block">Visual Surveillance Cues</span>
                  <span className="text-[11px] text-neutral-400 font-mono">
                    Prominent screen flash and colored borders accompanying audio chants
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                  <input
                    type="checkbox"
                    checked={settings.visualAudioCues !== false}
                    onChange={(e) => updateSettings({ visualAudioCues: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[4px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>
            </div>
          )}
        </main>

        {/* 4. STICKY MODAL FOOTER */}
        <footer className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/90 backdrop-blur-md flex items-center justify-between shrink-0 gap-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="min-h-[44px] px-4 rounded-xl font-mono text-xs text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Restore Recommended Default Settings"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{resetNotice ? 'Defaults Restored!' : 'Reset Defaults'}</span>
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] px-6 rounded-xl font-bold text-xs uppercase tracking-wider text-black bg-emerald-400 hover:bg-emerald-300 transition-all active:scale-95 shadow-md shadow-emerald-950/40 flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4 text-black" />
            <span>Save &amp; Close</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
