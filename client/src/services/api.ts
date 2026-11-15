import type { RoomPreview } from '../types';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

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
    const res = await fetch(`${API_BASE}/rooms`);
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.warn('Failed to fetch rooms from backend:', err);
    return [];
  }
}

export async function requestCreateRoom(playerName: string, maxPlayers: number = 12) {
  const res = await fetch(`${API_BASE}/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player_name: playerName, max_players: maxPlayers }),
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
