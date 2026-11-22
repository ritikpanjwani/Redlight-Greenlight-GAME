import type { RoomPreview } from '../types';

/**
 * Checks whether a hostname is a private local area network (LAN) IP.
 */
export function isPrivateLanHostname(hostname: string): boolean {
  return (
    /^192\.168\.\d+\.\d+$/.test(hostname) ||
    /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname) ||
    hostname.endsWith('.local')
  );
}

/**
 * Robustly normalizes and resolves the API base URL for both development and production.
 * Handles:
 * - Runtime configuration overrides (window.__LAST_STEP_CONFIG__.apiUrl)
 * - Build-time environment variables (import.meta.env.VITE_API_URL)
 * - Relative paths (e.g., "/api" or "/api/")
 * - Automatic HTTPS protocol upgrade to prevent mixed-content blocking
 * - Avoids disastrous localhost-to-public-domain port rewrites (e.g. domain.com:8001)
 * - Trailing slash trimming
 */
export function normalizeApiBaseUrl(
  rawEnvUrl?: string,
  loc: { protocol?: string; hostname?: string; origin?: string } = typeof window !== 'undefined' ? window.location : {}
): string {
  // 1. Check runtime override, then passed env, then Vite env
  let raw = (rawEnvUrl || '').trim();
  if (!raw && typeof window !== 'undefined') {
    raw = ((window as any).__LAST_STEP_CONFIG__?.apiUrl || (window as any).__API_URL__ || '').trim();
  }
  if (!raw) {
    try {
      raw = (import.meta.env.VITE_API_URL || '').trim();
    } catch {
      raw = '';
    }
  }

  const clientProtocol = loc.protocol || 'http:';
  const clientHostname = loc.hostname || 'localhost';
  const clientOrigin = loc.origin || `${clientProtocol}//${clientHostname}`;
  const isClientHttps = clientProtocol === 'https:';
  const isClientLocal = clientHostname === 'localhost' || clientHostname === '127.0.0.1';
  const isClientLan = isPrivateLanHostname(clientHostname);

  // 2. If no URL configured at all
  if (!raw) {
    if (isClientLocal) {
      return 'http://localhost:8001/api';
    }
    if (isClientLan) {
      return `${clientProtocol}//${clientHostname}:8001/api`;
    }
    // Deployed production environment: default to same-origin /api (reverse-proxy / unified host)
    return `${clientOrigin}/api`;
  }

  // 3. If relative path (e.g. "/api" or "/api/v1")
  if (raw.startsWith('/')) {
    const cleanPath = raw.replace(/\/+$/, '');
    return `${clientOrigin}${cleanPath}`;
  }

  // 4. If full absolute URL
  try {
    const parsed = new URL(raw);
    const targetIsLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

    // Prevent mixed content: If client is HTTPS, upgrade remote backend HTTP to HTTPS
    if (isClientHttps && parsed.protocol === 'http:' && !targetIsLocal) {
      parsed.protocol = 'https:';
    }

    // Only rewrite localhost if the client is explicitly accessing via a private LAN IP (mobile testing)
    // NEVER rewrite when the client is on a public deployed domain (e.g. vercel.app, render.com)
    if (targetIsLocal) {
      if (isClientLan) {
        parsed.hostname = clientHostname;
        if (isClientHttps) parsed.protocol = 'https:';
      } else if (!isClientLocal) {
        // Client is on a deployed public domain (e.g. laststep.vercel.app)
        // A hardcoded localhost fallback must NOT point to publicdomain.com:8001!
        // Default to same-origin /api
        return `${clientOrigin}/api`;
      }
    }

    // Ensure pathname ends with /api if not present
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname.endsWith('/api')) {
      pathname = pathname ? `${pathname}/api` : '/api';
    }
    parsed.pathname = pathname;

    // Remove any trailing slash from the resulting URL
    return (parsed.origin + parsed.pathname).replace(/\/+$/, '');
  } catch {
    // Fallback: strip trailing slashes
    return raw.replace(/\/+$/, '');
  }
}

export const API_BASE = normalizeApiBaseUrl();

export interface HealthCheckResponse {
  status: string;
  service: string;
  version: string;
  timestamp: string;
  active_connections: number;
  latency?: number;
}

export async function checkServerHealth(timeoutMs: number = 5000): Promise<HealthCheckResponse> {
  const startTime = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE}/health`, {
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const latency = Math.round(performance.now() - startTime);
    return { ...data, latency };
  } catch (err: any) {
    if (err.name === 'AbortError') {
      throw new Error(`Health check timed out after ${timeoutMs}ms (target: ${API_BASE}/health)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAvailableRooms(timeoutMs: number = 8000): Promise<RoomPreview[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE}/rooms`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
      },
    });

    if (!res.ok) {
      if (res.status === 404) {
        throw new Error(`Rooms endpoint not found (404) at ${API_BASE}/rooms. Please verify backend deployment.`);
      }
      if (res.status >= 500) {
        throw new Error(`Game server error (HTTP ${res.status}). The service may be restarting.`);
      }
      throw new Error(`Failed to load rooms (HTTP ${res.status})`);
    }

    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new Error('Unexpected response format from rooms server');
    }
    return data;
  } catch (err: any) {
    if (err.name === 'AbortError') {
      throw new Error(`Connection timed out after ${timeoutMs / 1000}s. The game server may still be waking up.`);
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You appear to be offline. Please verify your internet connection.');
    }
    if (err.message === 'Failed to fetch' || err.name === 'TypeError') {
      throw new Error(
        `Unable to reach game server at ${API_BASE}. The backend may still be spinning up or CORS permissions may need updating.`
      );
    }
    console.warn('Failed to fetch rooms from backend:', err);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function requestCreateRoom(
  playerName: string,
  maxPlayers: number = 12,
  isPublic: boolean = true
) {
  const res = await fetch(`${API_BASE}/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player_name: playerName, max_players: maxPlayers, is_public: isPublic }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to create room' }));
    throw new Error(err.detail || 'Failed to create room');
  }
  return await res.json();
}

export async function requestJoinRoom(roomCode: string, playerName: string) {
  const res = await fetch(`${API_BASE}/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room_code: roomCode, player_name: playerName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to join room' }));
    throw new Error(err.detail || 'Failed to join room');
  }
  return await res.json();
}
