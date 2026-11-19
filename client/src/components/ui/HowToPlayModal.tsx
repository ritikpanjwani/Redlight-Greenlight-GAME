import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { X, Eye, ShieldCheck, Flame, Compass, Smartphone } from 'lucide-react';

export const HowToPlayModal: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);

  if (activeModal !== 'howToPlay') return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-neutral-900 border border-neutral-700 rounded-2xl shadow-2xl p-5 sm:p-6 text-neutral-100 max-h-[90dvh] overflow-y-auto">
        {/* Close Button */}
        <button
          onClick={() => setActiveModal('none')}
          className="absolute top-5 right-5 p-1.5 rounded-lg border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-6">
          <span className="text-xs font-mono text-red-500 uppercase tracking-widest block font-bold">
            SURVIVAL MANUAL
          </span>
          <h3 className="text-2xl font-black uppercase tracking-tight text-white mt-1">
            How to Survive the Arena
          </h3>
          <p className="text-xs text-neutral-400 mt-1">
            Master movement, momentum, and timing across the 190-meter danger zone.
          </p>
        </div>

        <div className="space-y-4 text-sm">
          {/* Card 1: Objective */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-lg bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0 mt-0.5">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">1. Surveillance Automaton</h4>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                A massive scanning automaton guards the far end. Move only when its head turns away during GREEN LIGHT. Any physical movement detected during RED LIGHT triggers instant elimination.
              </p>
            </div>
          </div>

          {/* Card 2: Safe Zone */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">2. Cross the Finish Line</h4>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                The green finish line marks the safe zone. Cross this threshold to secure victory before the round timer expires.
              </p>
            </div>
          </div>

          {/* Card 3: Stamina & Sprint */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-lg bg-amber-600/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">3. Stamina & Velocity</h4>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                Hold <kbd className="px-1.5 py-0.5 bg-neutral-800 rounded text-[11px] font-mono text-amber-400">Shift</kbd> (or tap Sprint) to run at high speed. Sprinting drains your energy bar; walking or stopping regenerates it rapidly.
              </p>
            </div>
          </div>

          {/* Card 4: Controls */}
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-xl">
            <h4 className="font-bold text-white text-sm mb-3 flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-400" />
              <span>Full Control Reference</span>
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Move Forward/Back</span>
                <span className="text-white font-bold">W / S</span>
              </div>
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Strafe Left/Right</span>
                <span className="text-white font-bold">A / D</span>
              </div>
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Sprint</span>
                <span className="text-amber-400 font-bold">Shift</span>
              </div>
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Jump</span>
                <span className="text-emerald-400 font-bold">Space</span>
              </div>
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Orbit Camera</span>
                <span className="text-blue-400 font-bold">Mouse Drag / Move</span>
              </div>
              <div className="p-2.5 bg-neutral-900 rounded-lg border border-neutral-800 flex justify-between">
                <span className="text-neutral-400">Pause / Menu</span>
                <span className="text-red-400 font-bold">ESC</span>
              </div>
            </div>
          </div>

          {/* Mobile Info */}
          <div className="p-3 bg-neutral-950/60 border border-neutral-800 rounded-xl flex items-center gap-2.5 text-xs text-neutral-400">
            <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Mobile: Dual-thumb layout with virtual joystick on the left, camera swipe on the right, dedicated sprint toggle, jump, and ghost flight ascend/descend.</span>
          </div>
        </div>

        <button
          onClick={() => setActiveModal('none')}
          className="w-full mt-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 transition-all shadow-[0_0_20px_rgba(239,68,68,0.3)]"
        >
          Got It, Let's Play
        </button>
      </div>
    </div>
  );
};
