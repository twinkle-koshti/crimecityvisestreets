import { CONFIG, WS_URL } from '../config.js';

// Thin WebSocket client.
// - sends local position/health at a fixed rate (not every frame)
// - reconnects automatically with a 3 second delay
export class Network {
  constructor(handlers) {
    this.handlers = handlers; // onStatus, onWelcome, onJoin, onState, onName, onAttack, onPvpHit, onLeave
    this.ws = null;
    this.id = null;
    this.connected = false;
    this.name = 'Hero';
    this.closedByUser = false;
    this.reconnectTimer = null;
    this._lastStateSent = 0;
  }

  connect(name) {
    if (name) this.name = name;
    this.closedByUser = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.join(this.name);
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) return;
    this._open();
  }

  _open() {
    this.handlers.onStatus?.('connecting');
    try {
      this.ws = new WebSocket(WS_URL);
    } catch {
      this._scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this.handlers.onStatus?.('online');
      this.join(this.name);
    };

    this.ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (msg.type) {
        case 'welcome':
          this.id = msg.id;
          this.handlers.onWelcome?.(msg);
          break;
        case 'join':
          this.handlers.onJoin?.(msg);
          break;
        case 'leave':
          this.handlers.onLeave?.(msg);
          break;
        case 'state':
          this.handlers.onState?.(msg);
          break;
        case 'name':
          this.handlers.onName?.(msg);
          break;
        case 'attack':
          this.handlers.onAttack?.(msg);
          break;
        case 'pvphit':
          this.handlers.onPvpHit?.(msg);
          break;
        default:
          break;
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.handlers.onStatus?.('offline');
      if (!this.closedByUser) this._scheduleReconnect();
    };

    this.ws.onerror = () => {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  _scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.closedByUser) this._open();
    }, 3000);
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  join(name) {
    this.name = name || this.name;
    this.send({ t: 'join', name: this.name });
  }

  sendState(position, rot, hp, anim) {
    const now = performance.now();
    if (now - this._lastStateSent < 1000 / CONFIG.net.sendHz) return;
    this._lastStateSent = now;
    const r2 = (v) => Math.round(v * 100) / 100;
    this.send({
      t: 'state',
      p: [r2(position.x), r2(position.y), r2(position.z)],
      r: r2(rot),
      hp: Math.round(hp),
      a: anim,
    });
  }

  sendAttack(kind) {
    this.send({ t: 'attack', kind });
  }

  close() {
    this.closedByUser = true;
    clearTimeout(this.reconnectTimer);
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }
}
