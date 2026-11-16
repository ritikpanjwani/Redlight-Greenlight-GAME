import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import type { GraphicsQuality } from '../../types';
import { X, Sliders, Monitor, Volume2, Gamepad2, Check } from 'lucide-react';

export const SettingsModal: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);
  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const setGraphicsQuality = useGameStore((state) => state.setGraphicsQuality);

  if (activeModal !== 'settings') return null;

  const qualityOptions: GraphicsQuality[] = ['low', 'medium', 'high'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl p-6 text-neutral-100 max-h-[90vh] overflow-y-auto">
        {/* Close Button */}
        <button
          onClick={() => setActiveModal('none')}
          className="absolute top-5 right-5 p-1.5 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-white">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-black uppercase tracking-wide text-white">System Settings</h3>
            <p className="text-xs text-neutral-400">Configure graphics, audio, and controller input</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Graphics Settings */}
          <div>
            <div className="flex items-center gap-2 mb-3 text-xs font-mono text-neutral-400 uppercase">
              <Monitor className="w-4 h-4 text-amber-400" />
              <span>Graphics & Rendering</span>
            </div>

            <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-4 space-y-4">
              <div>
                <label className="text-xs text-neutral-300 font-semibold mb-2 block">Quality Preset</label>
                <div className="grid grid-cols-3 gap-2">
                  {qualityOptions.map((q) => (
                    <button
                      key={q}
                      onClick={() => setGraphicsQuality(q)}
                      className={`py-2 px-3 rounded-lg border text-xs font-mono uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                        settings.graphicsQuality === q
                          ? 'border-red-500 bg-red-950/50 text-white font-bold shadow-[0_0_10px_rgba(239,68,68,0.3)]'
                          : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {settings.graphicsQuality === q && <Check className="w-3.5 h-3.5 text-red-400" />}
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <span className="text-xs text-neutral-200 font-medium block">Dynamic Shadows</span>
                  <span className="text-[10px] text-neutral-500">Directional sun and soft shadow maps</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.shadows}
                  onChange={(e) => updateSettings({ shadows: e.target.checked })}
                  className="w-4 h-4 accent-red-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-neutral-200 font-medium block">Performance Overlay</span>
                  <span className="text-[10px] text-neutral-500">Show live FPS and latency indicators</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.showFps}
                  onChange={(e) => updateSettings({ showFps: e.target.checked })}
                  className="w-4 h-4 accent-red-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Controls & Sensitivity */}
          <div>
            <div className="flex items-center gap-2 mb-3 text-xs font-mono text-neutral-400 uppercase">
              <Gamepad2 className="w-4 h-4 text-blue-400" />
              <span>Input & Controls</span>
            </div>

            <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-4 space-y-4">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-xs text-neutral-200 font-medium">Mouse Sensitivity</span>
                  <span className="text-xs font-mono text-amber-400">{settings.mouseSensitivity.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="3.0"
                  step="0.1"
                  value={settings.mouseSensitivity}
                  onChange={(e) => updateSettings({ mouseSensitivity: parseFloat(e.target.value) })}
                  className="w-full accent-blue-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-neutral-200 font-medium block">Invert Vertical Look (Y-Axis)</span>
                  <span className="text-[10px] text-neutral-500">Invert camera pitch movement</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.invertY}
                  onChange={(e) => updateSettings({ invertY: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-neutral-200 font-medium block">Virtual Touch Controls</span>
                  <span className="text-[10px] text-neutral-500">Display mobile on-screen joystick and buttons</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.touchControls}
                  onChange={(e) => updateSettings({ touchControls: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Audio Volume */}
          <div>
            <div className="flex items-center gap-2 mb-3 text-xs font-mono text-neutral-400 uppercase">
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <span>Audio Configuration</span>
            </div>

            <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-neutral-300">Master Volume</span>
                  <span className="font-mono text-emerald-400">{settings.masterVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.masterVolume}
                  onChange={(e) => updateSettings({ masterVolume: Number(e.target.value) })}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-neutral-300">Game Song / Chant Volume</span>
                  <span className="font-mono text-emerald-400">{settings.musicVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.musicVolume}
                  onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-neutral-300">Sound Effects (Footsteps & Ambiance)</span>
                  <span className="font-mono text-emerald-400">{settings.sfxVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.sfxVolume}
                  onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={() => setActiveModal('none')}
          className="w-full mt-6 py-3 rounded-xl font-bold text-sm uppercase tracking-wider text-white bg-neutral-800 hover:bg-neutral-700 transition-all border border-neutral-700"
        >
          Save & Close
        </button>
      </div>
    </div>
  );
};
