import type { RoomPreview } from '../types';

function getApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL || 'http://localhost:8001/api';
  if (typeof window !== 'undefined') {
    const isHttps = window.location.protocol === 'https:';
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      try {
        const parsed = new URL(envUrl);
        if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
          parsed.hostname = window.location.hostname;
        }
        if (isHttps && parsed.protocol === 'http:') {
          parsed.protocol = 'https:';
        }
        return parsed.toString();
      } catch {
        const proto = isHttps ? 'https:' : 'http:';
        return `${proto}//${window.location.hostname}:8001/api`;
      }
    } else {
      try {
        const parsed = new URL(envUrl);
        if (isHttps && parsed.protocol === 'http:') {
          parsed.protocol = 'https:';
        }
        return parsed.toString();
      } catch {
        return envUrl;
      }
    }
  }
  return envUrl;
}

const API_BASE = getApiBaseUrl();

export interface HealthCheckResponse {
  status: string;
  service: string;
  version: string;
  timestamp: string;
  active_connections: number;
}

export async function checkServerHealth(): Promise<HealthCheckResponse> {
  const startTime = performance.now();
  const res = await fetch(`${API_BASE}/health`, {
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Server returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const latency = Math.round(performance.now() - startTime);
  return { ...data, latency };
}

export async function fetchAvailableRooms(): Promise<RoomPreview[]> {
  try {
    const res = await fetch(`${API_BASE}/rooms`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
      },
    });
    if (!res.ok) {
      throw new Error(`Failed to load rooms (HTTP ${res.status})`);
    }
    return await res.json();
  } catch (err) {
    console.warn('Failed to fetch rooms from backend:', err);
    throw err;
  }
}

export async function requestCreateRoom(playerName: string, maxPlayers: number = 12, isPublic: boolean = true) {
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
