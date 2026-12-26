import type { ClientSignalRequest, ServerSignalEvent } from './protocol';

const KEEPALIVE_INTERVAL_MS = 240_000;

export interface SignalingHandlers {
  onEvent: (event: ServerSignalEvent) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

/** Manages the AWS API Gateway WebSocket connection used for WebRTC signaling and fallback relay. */
export class SignalingClient {
  private socket: WebSocket | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private closedManually = false;

  /** Opens a WebSocket connection to the configured signaling endpoint. */
  async connect(url: string, handlers: SignalingHandlers): Promise<void> {
    this.close();
    this.closedManually = false;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      this.socket = ws;

      const handleOpen = (): void => {
        ws.removeEventListener('error', handleInitError);
        this.startKeepalive();
        resolve();
      };

      const handleInitError = (): void => {
        ws.removeEventListener('open', handleOpen);
        reject(new Error('Impossibile collegarsi al server di connessione. Riprova tra poco.'));
      };

      ws.addEventListener('open', handleOpen, { once: true });
      ws.addEventListener('error', handleInitError, { once: true });

      ws.addEventListener('message', (msg) => {
        this.handleRawMessage(msg.data, handlers);
      });

      ws.addEventListener('close', () => {
        this.stopKeepalive();
        if (!this.closedManually) {
          handlers.onClose();
        }
      });

      ws.addEventListener('error', () => {
        if (!this.closedManually && ws.readyState === WebSocket.OPEN) {
          handlers.onError('Errore di rete sul canale di connessione.');
        }
      });
    });
  }

  /** Returns true when the underlying WebSocket is currently open. */
  isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  /** Sends a typed signaling request if the WebSocket is currently open. */
  send(request: ClientSignalRequest): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(request));
    return true;
  }

  /** Closes the WebSocket cleanly and stops keepalive pings. */
  close(): void {
    this.closedManually = true;
    this.stopKeepalive();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  /** Parses an incoming JSON signaling frame into a typed `ServerSignalEvent`. */
  private handleRawMessage(raw: unknown, handlers: SignalingHandlers): void {
    if (typeof raw !== 'string') {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as ServerSignalEvent;
      handlers.onEvent(parsed);
    } catch {
      handlers.onError('Ricevuto messaggio di connessione non valido.');
    }
  }

  /** Sends periodic pings to stay well under API Gateway's 10-minute idle timeout. */
  private startKeepalive(): void {
    this.stopKeepalive();
    this.keepaliveTimer = setInterval(() => {
      this.send({ action: 'ping' });
    }, KEEPALIVE_INTERVAL_MS);
  }

  /** Clears the keepalive timer if active. */
  private stopKeepalive(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }
}
