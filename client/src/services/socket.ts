const WS_BASE = import.meta.env.VITE_WS_URL || 'ws://localhost:8000/api/ws';

type MessageHandler = (data: any) => void;

class GameSocketClient {
  private ws: WebSocket | null = null;
  private messageHandlers: Set<MessageHandler> = new Set();
  private reconnectTimeout: number | null = null;
  private pingInterval: number | null = null;
  private lastPingSentTime: number = 0;
  private _ping: number = 0;
  private _connected: boolean = false;

  public onStatusChange?: (connected: boolean, ping: number) => void;

  public connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      this.ws = new WebSocket(WS_BASE);

      this.ws.onopen = () => {
        this._connected = true;
        this.notifyStatus();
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
        this._connected = false;
        this.cleanup();
        this.notifyStatus();
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        this._connected = false;
        this.notifyStatus();
      };
    } catch (e) {
      this._connected = false;
      this.notifyStatus();
      this.scheduleReconnect();
    }
  }

  private startPingLoop() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.lastPingSentTime = performance.now();
        this.ws.send(JSON.stringify({ type: 'PING', payload: Date.now() }));
      }
    }, 5000);
  }

  private notifyStatus() {
    if (this.onStatusChange) {
      this.onStatusChange(this._connected, this._ping);
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = window.setTimeout(() => {
      this.connect();
    }, 4000);
  }

  private cleanup() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  public async ensureConnected(): Promise<void> {
    if (this._connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    this.connect();
    return new Promise((resolve) => {
      if (this._connected && this.ws?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const check = window.setInterval(() => {
        if (this._connected && this.ws?.readyState === WebSocket.OPEN) {
          clearInterval(check);
          resolve();
        }
      }, 50);
      // Timeout after 3s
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
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.cleanup();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  public get isConnected(): boolean {
    return this._connected;
  }

  public get ping(): number {
    return this._ping;
  }
}

export const socketClient = new GameSocketClient();
