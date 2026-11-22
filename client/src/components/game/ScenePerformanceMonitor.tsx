import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';

export interface PerformanceMetricsReport {
  currentFps: number;
  minFps: number;
  avgFps: number;
  currentFrameTimeMs: number;
  maxFrameTimeMs: number;
  p95FrameTimeMs: number;
  p99FrameTimeMs: number;
  worstFrameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometriesCount: number;
  texturesCount: number;
  compiledProgramsCount: number;
  totalShaderCompilations: number;
  totalProgramLinks: number;
  eliminationTransition: {
    recorded: boolean;
    frameTimeMs: number;
    fps: number;
    shaderCompilesDuring: number;
  };
  matchOverTransition: {
    recorded: boolean;
    frameTimeMs: number;
    fps: number;
    shaderCompilesDuring: number;
  };
}

declare global {
  interface Window {
    __LAST_STEP_PERF__?: {
      shaderCompileCount: number;
      programLinkCount: number;
      getReport: () => PerformanceMetricsReport;
      resetMinMax: () => void;
    };
  }
}

// Global hook to intercept WebGL shader compilation events once
if (typeof window !== 'undefined' && !window.__LAST_STEP_PERF__) {
  const perfData = {
    shaderCompileCount: 0,
    programLinkCount: 0,
    getReport: () => ({} as PerformanceMetricsReport),
    resetMinMax: () => {},
  };
  window.__LAST_STEP_PERF__ = perfData;

  const origCompileShader = WebGLRenderingContext.prototype.compileShader;
  WebGLRenderingContext.prototype.compileShader = function (shader: WebGLShader) {
    if (window.__LAST_STEP_PERF__) {
      window.__LAST_STEP_PERF__.shaderCompileCount++;
    }
    return origCompileShader.call(this, shader);
  };

  const origLinkProgram = WebGLRenderingContext.prototype.linkProgram;
  WebGLRenderingContext.prototype.linkProgram = function (program: WebGLProgram) {
    if (window.__LAST_STEP_PERF__) {
      window.__LAST_STEP_PERF__.programLinkCount++;
    }
    return origLinkProgram.call(this, program);
  };

  // Also hook WebGL2 if available
  if (typeof WebGL2RenderingContext !== 'undefined') {
    const origCompileShader2 = WebGL2RenderingContext.prototype.compileShader;
    WebGL2RenderingContext.prototype.compileShader = function (shader: WebGLShader) {
      if (window.__LAST_STEP_PERF__) {
        window.__LAST_STEP_PERF__.shaderCompileCount++;
      }
      return origCompileShader2.call(this, shader);
    };

    const origLinkProgram2 = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (program: WebGLProgram) {
      if (window.__LAST_STEP_PERF__) {
        window.__LAST_STEP_PERF__.programLinkCount++;
      }
      return origLinkProgram2.call(this, program);
    };
  }
}

export const ScenePerformanceMonitor: React.FC = () => {
  const { gl } = useThree();
  const gamePhase = useGameStore((state) => state.gamePhase);

  const prevPhaseRef = useRef(gamePhase);
  const frameTimesRef = useRef<number[]>([]);
  const minFpsRef = useRef<number>(120);
  const maxFrameTimeRef = useRef<number>(0);

  const lastShaderCountRef = useRef(0);
  const eliminationTransitionRef = useRef({
    recorded: false,
    frameTimeMs: 0,
    fps: 0,
    shaderCompilesDuring: 0,
  });
  const matchOverTransitionRef = useRef({
    recorded: false,
    frameTimeMs: 0,
    fps: 0,
    shaderCompilesDuring: 0,
  });

  const lastTimeRef = useRef(performance.now());

  useFrame(() => {
    const now = performance.now();
    const dtMs = now - lastTimeRef.current;
    lastTimeRef.current = now;

    if (dtMs > 0 && dtMs < 500) {
      const fps = 1000 / dtMs;
      frameTimesRef.current.push(dtMs);
      if (frameTimesRef.current.length > 300) {
        frameTimesRef.current.shift();
      }

      if (frameTimesRef.current.length >= 10) {
        if (fps < minFpsRef.current) minFpsRef.current = Math.round(fps);
        if (dtMs > maxFrameTimeRef.current) maxFrameTimeRef.current = Math.round(dtMs * 10) / 10;
      }

      const totalShaders = window.__LAST_STEP_PERF__?.shaderCompileCount || 0;

      // Track transition to PLAYER_ELIMINATED
      if (
        (gamePhase === 'PLAYER_ELIMINATED' || gamePhase === 'RED_LIGHT') &&
        prevPhaseRef.current !== gamePhase &&
        !eliminationTransitionRef.current.recorded
      ) {
        if (gamePhase === 'PLAYER_ELIMINATED') {
          eliminationTransitionRef.current = {
            recorded: true,
            frameTimeMs: Math.round(dtMs * 10) / 10,
            fps: Math.round(fps),
            shaderCompilesDuring: totalShaders - lastShaderCountRef.current,
          };
        }
      }

      // Track transition to MATCH_OVER / TIME_UP
      if (
        (gamePhase === 'MATCH_OVER' || gamePhase === 'TIME_UP') &&
        prevPhaseRef.current !== gamePhase &&
        !matchOverTransitionRef.current.recorded
      ) {
        matchOverTransitionRef.current = {
          recorded: true,
          frameTimeMs: Math.round(dtMs * 10) / 10,
          fps: Math.round(fps),
          shaderCompilesDuring: totalShaders - lastShaderCountRef.current,
        };
      }

      lastShaderCountRef.current = totalShaders;
      prevPhaseRef.current = gamePhase;
    }
  });

  useEffect(() => {
    if (!window.__LAST_STEP_PERF__) return;

    window.__LAST_STEP_PERF__.resetMinMax = () => {
      frameTimesRef.current = [];
      minFpsRef.current = 120;
      maxFrameTimeRef.current = 0;
      eliminationTransitionRef.current = {
        recorded: false,
        frameTimeMs: 0,
        fps: 0,
        shaderCompilesDuring: 0,
      };
      matchOverTransitionRef.current = {
        recorded: false,
        frameTimeMs: 0,
        fps: 0,
        shaderCompilesDuring: 0,
      };
    };

    window.__LAST_STEP_PERF__.getReport = (): PerformanceMetricsReport => {
      const times = frameTimesRef.current;
      const sortedTimes = [...times].sort((a, b) => a - b);
      const count = sortedTimes.length;
      const avgDt = count > 0 ? times.reduce((a, b) => a + b, 0) / count : 16.6;
      const currentDt = count > 0 ? times[count - 1] : 16.6;
      const p95 = count > 0 ? sortedTimes[Math.floor(count * 0.95)] : currentDt;
      const p99 = count > 0 ? sortedTimes[Math.floor(count * 0.99)] : currentDt;
      const worst = count > 0 ? sortedTimes[count - 1] : currentDt;

      const programs = (gl.info as any).programs;
      const progCount = Array.isArray(programs) ? programs.length : 0;

      return {
        currentFps: Math.round(1000 / currentDt),
        minFps: Math.min(minFpsRef.current, Math.round(1000 / currentDt)),
        avgFps: Math.round(1000 / avgDt),
        currentFrameTimeMs: Math.round(currentDt * 10) / 10,
        maxFrameTimeMs: maxFrameTimeRef.current,
        p95FrameTimeMs: Math.round(p95 * 10) / 10,
        p99FrameTimeMs: Math.round(p99 * 10) / 10,
        worstFrameTimeMs: Math.round(worst * 10) / 10,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometriesCount: gl.info.memory.geometries,
        texturesCount: gl.info.memory.textures,
        compiledProgramsCount: progCount,
        totalShaderCompilations: window.__LAST_STEP_PERF__?.shaderCompileCount || 0,
        totalProgramLinks: window.__LAST_STEP_PERF__?.programLinkCount || 0,
        eliminationTransition: { ...eliminationTransitionRef.current },
        matchOverTransition: { ...matchOverTransitionRef.current },
      };
    };

    // Mirror telemetry into a DOM element for test automation inspection
    const el = document.getElementById('last-step-perf-telemetry') || document.createElement('div');
    el.id = 'last-step-perf-telemetry';
    el.style.display = 'none';
    if (!el.parentElement) {
      document.body.appendChild(el);
    }

    const intervalId = window.setInterval(() => {
      if (window.__LAST_STEP_PERF__?.getReport) {
        const report = window.__LAST_STEP_PERF__.getReport();
        const str = JSON.stringify(report);
        el.setAttribute('data-report', str);
        el.textContent = str;
      }
    }, 150);

    return () => {
      window.clearInterval(intervalId);
      el.remove();
    };
  }, [gl]);

  return null;
};
