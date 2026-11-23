import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home, ChevronDown, ChevronUp } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { multiplayerService } from '../../services/multiplayerService';
import { soundManager } from '../../game-logic/audioManager';
import { gameEngine } from '../../game-logic/gameEngine';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught error in component tree:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReturnToMenu = () => {
    try {
      soundManager.stopAll();
      multiplayerService.leaveRoom();
      gameEngine.cleanup();
      const store = useGameStore.getState();
      store.resetMultiplayerState();
      store.setGameMode('singleplayer');
      store.setGamePhase('WAITING');
      store.setScreen('landing');
      store.setLandingNavStep('main');
    } catch (e) {
      console.error('[ErrorBoundary] Error during return-to-menu cleanup:', e);
    }

    if (this.props.onReset) {
      this.props.onReset();
    }
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      const title = this.props.fallbackTitle || 'Arena System Disruption';
      const errorMessage = this.state.error?.message || 'An unexpected rendering or network anomaly occurred.';

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#0b0d11] text-white select-none overflow-y-auto">
          {/* Ambient red hazard glow */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(225,29,72,0.18)_0%,_transparent_70%)] pointer-events-none" />

          <div className="relative w-full max-w-lg bg-neutral-900/95 border-2 border-rose-500/60 rounded-2xl p-6 sm:p-8 shadow-[0_0_50px_rgba(225,29,72,0.35)] backdrop-blur-xl flex flex-col items-center text-center">
            {/* Squid Game Symbol Badge & Warning Icon */}
            <div className="flex items-center gap-2 mb-3">
              <span className="font-mono text-xs tracking-widest text-rose-400 font-bold uppercase">
                ○ △ □ LAST STEP SYSTEM DEFENSE
              </span>
            </div>

            <div className="w-16 h-16 rounded-2xl bg-rose-950/70 border border-rose-500/50 flex items-center justify-center mb-4 shadow-[0_0_25px_rgba(244,63,94,0.4)] animate-pulse">
              <AlertTriangle className="w-8 h-8 text-rose-400" />
            </div>

            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-neutral-100 mb-2">
              {title}
            </h1>

            <p className="text-xs sm:text-sm text-neutral-300 font-mono leading-relaxed mb-6 max-w-sm">
              The arena encountered a critical runtime exception during match synchronization. No contestant data was lost.
            </p>

            {/* Error Message Pill */}
            <div className="w-full bg-neutral-950/80 border border-neutral-800 rounded-xl p-3 mb-5 text-left">
              <span className="text-[10px] font-mono uppercase text-neutral-500 block mb-1">
                Diagnostic Exception:
              </span>
              <p className="text-xs font-mono text-rose-300 break-words leading-tight">
                {errorMessage}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <button
                type="button"
                onClick={this.handleReturnToMenu}
                className="flex-1 py-3 px-4 rounded-xl font-bold font-mono text-xs uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/50 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Return to Menu</span>
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 py-3 px-4 rounded-xl font-bold font-mono text-xs uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Game</span>
              </button>
            </div>

            {/* Technical Stack Details Accordion */}
            {this.state.errorInfo && (
              <div className="w-full mt-4 text-left">
                <button
                  type="button"
                  onClick={() => this.setState({ showDetails: !this.state.showDetails })}
                  className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-500 hover:text-neutral-300 transition-colors mx-auto cursor-pointer"
                >
                  <span>{this.state.showDetails ? 'Hide Stack Trace' : 'View Technical Details'}</span>
                  {this.state.showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {this.state.showDetails && (
                  <pre className="mt-2 p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-[10px] font-mono text-neutral-400 overflow-x-auto max-h-36 whitespace-pre-wrap leading-tight">
                    {this.state.error?.stack}
                    {'\n\nComponent Stack:\n'}
                    {this.state.errorInfo.componentStack}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
