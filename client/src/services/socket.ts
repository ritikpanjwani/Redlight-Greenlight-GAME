function getWebSocketUrl(): string {
  const envUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:8001/api/ws';
  if (typeof window !== 'undefined') {
    const isHttps = window.location.protocol === 'https:';
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      try {
        const parsed = new URL(envUrl);
        if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
          parsed.hostname = window.location.hostname;
        }
        if (isHttps && parsed.protocol === 'ws:') {
          parsed.protocol = 'wss:';
        }
        return parsed.toString();
      } catch {
        const proto = isHttps ? 'wss:' : 'ws:';
        return `${proto}//${window.location.hostname}:8001/api/ws`;
      }
    } else {
      try {
        const parsed = new URL(envUrl);
        if (isHttps && parsed.protocol === 'ws:') {
          parsed.protocol = 'wss:';
        }
        return parsed.toString();
      } catch {
        return envUrl;
      }
    }
  }
  return envUrl;
}

const WS_BASE = getWebSocketUrl();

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
            this.notifyStatus();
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
    this._connectionState = newState;
    this.notifyStatus();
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

  private notifyStatus() {
    const isConn = this._connectionState === 'connected';
    if (this.onStatusChange) {
      this.onStatusChange(isConn, this._ping);
    }
    if (this.onConnectionStateChange) {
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
