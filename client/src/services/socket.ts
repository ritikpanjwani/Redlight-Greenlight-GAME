import { isPrivateLanHostname } from './api.ts';

/**
 * Robustly normalizes and resolves the WebSocket gateway URL for development and production.
 */
export function normalizeWebSocketUrl(
  rawEnvUrl?: string,
  loc: { protocol?: string; hostname?: string; host?: string } = typeof window !== 'undefined' ? window.location : {}
): string {
  // 1. Check runtime override, then passed env, then Vite env
  let raw = (rawEnvUrl || '').trim();
  if (!raw && typeof window !== 'undefined') {
    raw = ((window as any).__LAST_STEP_CONFIG__?.wsUrl || (window as any).__WS_URL__ || '').trim();
  }
  if (!raw) {
    try {
      raw = (import.meta.env.VITE_WS_URL || '').trim();
    } catch {
      raw = '';
    }
  }

  const clientProtocol = loc.protocol || 'http:';
  const clientHostname = loc.hostname || 'localhost';
  const clientHost = loc.host || `${clientHostname}:8001`;
  const isClientHttps = clientProtocol === 'https:';
  const wsProto = isClientHttps ? 'wss:' : 'ws:';
  const isClientLocal = clientHostname === 'localhost' || clientHostname === '127.0.0.1';
  const isClientLan = isPrivateLanHostname(clientHostname);

  // 2. If no URL configured at all
  if (!raw) {
    if (isClientLocal) {
      return 'ws://localhost:8001/api/ws';
    }
    if (isClientLan) {
      return `${wsProto}//${clientHostname}:8001/api/ws`;
    }
    // Deployed production environment: default to same-origin /api/ws
    return `${wsProto}//${clientHost}/api/ws`;
  }

  // 3. If relative path (e.g. "/api/ws")
  if (raw.startsWith('/')) {
    const cleanPath = raw.replace(/\/+$/, '');
    return `${wsProto}//${clientHost}${cleanPath}`;
  }

  // 4. If full URL (convert http/https to ws/wss if user provided HTTP URL)
  try {
    let wsUrl = raw;
    if (wsUrl.startsWith('http://')) wsUrl = 'ws://' + wsUrl.slice(7);
    else if (wsUrl.startsWith('https://')) wsUrl = 'wss://' + wsUrl.slice(8);

    const parsed = new URL(wsUrl);
    const targetIsLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

    // Upgrade to wss: if client is on https: and target is not localhost
    if (isClientHttps && parsed.protocol === 'ws:' && !targetIsLocal) {
      parsed.protocol = 'wss:';
    }

    // Only rewrite localhost for private LAN IPs
    if (targetIsLocal) {
      if (isClientLan) {
        parsed.hostname = clientHostname;
        if (isClientHttps) parsed.protocol = 'wss:';
      } else if (!isClientLocal) {
        // Client is on a deployed public domain; do not point to publicdomain.com:8001
        return `${wsProto}//${clientHost}/api/ws`;
      }
    }

    // Ensure pathname ends with /ws
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname.endsWith('/ws')) {
      pathname = pathname.endsWith('/api') ? `${pathname}/ws` : `${pathname}/api/ws`;
    }
    parsed.pathname = pathname;

    return (parsed.origin.replace(/^http/, 'ws') + parsed.pathname).replace(/\/+$/, '');
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

export const WS_BASE = normalizeWebSocketUrl();

export type ConnectionState = 'connected' | 'reconnecting' | 'disconnected';

type MessageHandler = (data: any) => void;

class GameSocketClient {
  private ws: WebSocket | null = null;
  private messageHandlers: Set<MessageHandler> = new Set();
  private reconnectTimeout: number | null = null;
  private pingInterval: number | null = null;
  private lastPingSentTime: number = 0;
  private _ping: number = 0;
  private _connectionState: ConnectionState = 'disconnected';
  private reconnectAttempts: number = 0;
  private manualDisconnect: boolean = false;

  public onStatusChange?: (connected: boolean, ping: number) => void;
  public onConnectionStateChange?: (state: ConnectionState, ping: number) => void;

  public connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.manualDisconnect = false;
    this.setState('reconnecting');

    try {
      this.ws = new WebSocket(WS_BASE);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setState('connected');
        this.startPingLoop();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'PONG') {
            this._ping = Math.round(performance.now() - this.lastPingSentTime);
            this.notifyStatus(false);
          }
          this.messageHandlers.forEach((handler) => handler(data));
        } catch (e) {
          console.warn('Socket message parse error', e);
        }
      };

      this.ws.onclose = () => {
        this.cleanup();
        if (this.manualDisconnect) {
          this.setState('disconnected');
        } else {
          this.setState('reconnecting');
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = () => {
        if (!this.manualDisconnect) {
          this.setState('reconnecting');
        }
      };
    } catch {
      this.cleanup();
      if (!this.manualDisconnect) {
        this.setState('reconnecting');
        this.scheduleReconnect();
      }
    }
  }

  private setState(newState: ConnectionState) {
    const changed = this._connectionState !== newState;
    this._connectionState = newState;
    this.notifyStatus(changed);
  }

  private startPingLoop() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.lastPingSentTime = performance.now();
        this.ws.send(JSON.stringify({ type: 'PING', payload: Date.now() }));
      }
    }, 4000);
  }

  private notifyStatus(connectionStateChanged: boolean = true) {
    const isConn = this._connectionState === 'connected';
    if (this.onStatusChange) {
      this.onStatusChange(isConn, this._ping);
    }
    if (connectionStateChanged && this.onConnectionStateChange) {
      this.onConnectionStateChange(this._connectionState, this._ping);
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectAttempts++;
    // Exponential backoff between 1.5s and 8.0s
    const delay = Math.min(8000, 1500 * Math.pow(1.3, this.reconnectAttempts - 1));
    this.reconnectTimeout = window.setTimeout(() => {
      this.connect();
    }, delay);
  }

  private cleanup() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  public async ensureConnected(): Promise<void> {
    if (this._connectionState === 'connected' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    this.connect();
    return new Promise((resolve) => {
      if (this._connectionState === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const check = window.setInterval(() => {
        if (this._connectionState === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
          clearInterval(check);
          resolve();
        }
      }, 50);
      window.setTimeout(() => {
        clearInterval(check);
        resolve();
      }, 3000);
    });
  }

  public subscribe(handler: MessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  public send(data: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(typeof data === 'string' ? data : JSON.stringify(data));
    }
  }

  public disconnect() {
    this.manualDisconnect = true;
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.cleanup();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setState('disconnected');
  }

  public get isConnected(): boolean {
    return this._connectionState === 'connected';
  }

  public get connectionState(): ConnectionState {
    return this._connectionState;
  }

  public get ping(): number {
    return this._ping;
  }
}

export const socketClient = new GameSocketClient();
