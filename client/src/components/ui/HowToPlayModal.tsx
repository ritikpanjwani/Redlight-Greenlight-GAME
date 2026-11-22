import React, { useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { X, Eye, ShieldCheck, Flame, Compass, Smartphone, HelpCircle } from 'lucide-react';

export const HowToPlayModal: React.FC = () => {
  const activeModal = useGameStore((state) => state.activeModal);
  const setActiveModal = useGameStore((state) => state.setActiveModal);

  // Keyboard Escape navigation
  useEffect(() => {
    if (activeModal !== 'howToPlay') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal('none');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, setActiveModal]);

  if (activeModal !== 'howToPlay') return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-neutral-900 border border-neutral-700 rounded-3xl shadow-2xl flex flex-col text-neutral-100 max-h-[85vh] sm:max-h-[85vh] overflow-hidden">
        {/* Sticky Header */}
        <header className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900/95 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-white shrink-0 shadow-sm">
              <HelpCircle className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <span className="text-[10px] font-mono text-rose-500 uppercase tracking-widest block font-bold">
                SURVIVAL MANUAL
              </span>
              <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                How to Survive the Arena
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="p-2 rounded-xl border border-neutral-800 bg-neutral-800/60 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-all active:scale-95 cursor-pointer"
            title="Close Manual (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Manual Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <p className="text-xs text-neutral-300 font-mono">
            Master movement, momentum, and timing across the 190-meter danger zone.
          </p>

          <div className="space-y-3.5 text-sm">
            {/* Card 1: Objective */}
            <div className="p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0 mt-0.5">
                <Eye className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-white text-xs sm:text-sm">1. Surveillance Automaton</h4>
                <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                  A massive scanning automaton guards the far end. Move only when its head turns away during GREEN LIGHT. Any physical movement detected during RED LIGHT triggers instant elimination.
                </p>
              </div>
            </div>

            {/* Card 2: Safe Zone */}
            <div className="p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-white text-xs sm:text-sm">2. Cross the Finish Line</h4>
                <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                  The green finish line marks the safe zone. Cross this threshold to secure victory before the round timer expires.
                </p>
              </div>
            </div>

            {/* Card 3: Stamina & Velocity */}
            <div className="p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-600/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-white text-xs sm:text-sm">3. Stamina &amp; Velocity</h4>
                <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                  Hold <kbd className="px-1.5 py-0.5 bg-neutral-800 rounded text-[10px] font-mono text-amber-400">Shift</kbd> (or tap Sprint) to run at high speed. Sprinting drains stamina; stopping regenerates it rapidly.
                </p>
              </div>
            </div>

            {/* Card 4: Proximity Freeze */}
            <div className="p-3.5 bg-neutral-950/80 border border-cyan-800/40 bg-cyan-950/20 rounded-2xl flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0 mt-0.5">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-cyan-200 text-xs sm:text-sm">4. Proximity Freeze Ability (Multiplayer)</h4>
                <p className="text-[11px] text-neutral-300 mt-1 leading-relaxed">
                  Get within 3 meters of an opponent and press <kbd className="px-1.5 py-0.5 bg-neutral-800 rounded text-[10px] font-mono text-cyan-300">E</kbd> or tap Freeze to immobilize them for 4 seconds! (15s cooldown).
                </p>
              </div>
            </div>

            {/* Card 5: Controls */}
            <div className="p-3.5 bg-neutral-950/80 border border-neutral-800 rounded-2xl">
              <h4 className="font-bold text-white text-xs sm:text-sm mb-2.5 flex items-center gap-2">
                <Compass className="w-4 h-4 text-blue-400" />
                <span>Full Control Reference</span>
              </h4>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Forward/Back</span>
                  <span className="text-white font-bold">W / S</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Strafe Left/Right</span>
                  <span className="text-white font-bold">A / D</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Sprint</span>
                  <span className="text-amber-400 font-bold">Shift</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Jump / Fly Up</span>
                  <span className="text-emerald-400 font-bold">Space</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Camera 1P / 3P</span>
                  <span className="text-cyan-400 font-bold">V / C</span>
                </div>
                <div className="p-2 bg-neutral-900 rounded-xl border border-neutral-800 flex justify-between">
                  <span className="text-neutral-400">Pause / Menu</span>
                  <span className="text-red-400 font-bold">ESC</span>
                </div>
              </div>
            </div>

            {/* Mobile Touch Info */}
            <div className="p-3 bg-neutral-950/60 border border-neutral-800 rounded-2xl flex items-center gap-2.5 text-[11px] text-neutral-400 font-mono">
              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Mobile: Dual-thumb layout with virtual joystick on the left, camera swipe on the right, dedicated sprint, jump, and freeze buttons.</span>
            </div>
          </div>
        </main>

        {/* Sticky Footer */}
        <footer className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/90 backdrop-blur-md flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="min-h-[44px] px-6 rounded-xl font-black text-xs uppercase tracking-wider text-black bg-gradient-to-r from-red-500 to-amber-500 hover:brightness-110 transition-all shadow-[0_0_20px_rgba(239,68,68,0.3)] active:scale-95 cursor-pointer"
          >
            Got It, Let&apos;s Play
          </button>
        </footer>
      </div>
    </div>
  );
};
