import { WS_URL } from '../config.js';

const ROOM_SESSION_KEY = 'arena.room.v1';
const STATE_SEND_HZ = 10;

// Thin WebSocket client.
// - sends local position/health at a fixed rate (not every frame)
// - reconnects automatically with a 3 second delay
// - friends rooms: create/join/ready/start/leave/reconnect with a stored token
export class Network {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.id = null;
    this.connected = false;
    this.name = 'Hero';
    this.closedByUser = false;
    this.reconnectTimer = null;
    this._lastStateSent = 0;
    this.roomSession = this._loadRoomSession();
  }

  _loadRoomSession() {
    try {
      const raw = sessionStorage.getItem(ROOM_SESSION_KEY);
      const data = raw ? JSON.parse(raw) : null;
      if (data && typeof data.code === 'string' && typeof data.token === 'string') return data;
    } catch {
      /* ignore */
    }
    return null;
  }

  setRoomSession(code, token) {
    if (!code || !token) return;
    this.roomSession = { code, token };
    try {
      sessionStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(this.roomSession));
    } catch {
      /* ignore */
    }
  }

  clearRoomSession() {
    this.roomSession = null;
    try {
      sessionStorage.removeItem(ROOM_SESSION_KEY);
    } catch {
      /* ignore */
    }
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
    if (!WS_URL) {
      this.handlers.onStatus?.('offline');
      return;
    }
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
      if (this.roomSession) {
        this.send({
          t: 'reconnect_room',
          code: this.roomSession.code,
          token: this.roomSession.token,
          name: this.name,
        });
      }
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
        case 'room_joined':
        case 'room_rejoined':
          this.setRoomSession(msg.code, msg.token);
          if (msg.type === 'room_joined') this.handlers.onRoomJoined?.(msg);
          else this.handlers.onRoomRejoined?.(msg);
          break;
        case 'room_update':
          this.handlers.onRoomUpdate?.(msg);
          break;
        case 'room_left':
          this.clearRoomSession();
          this.handlers.onRoomLeft?.(msg);
          break;
        case 'room_kicked':
          this.clearRoomSession();
          this.handlers.onRoomKicked?.(msg);
          break;
        case 'room_closed':
          this.clearRoomSession();
          this.handlers.onRoomClosed?.(msg);
          break;
        case 'room_error':
          if (
            msg.code === 'reconnect_failed' ||
            msg.code === 'room_not_found' ||
            msg.action === 'reconnect_room' ||
            msg.action === 'join_room'
          ) {
            if (msg.action !== 'join_room' || msg.code === 'room_not_found') {
              this.clearRoomSession();
            }
          }
          this.handlers.onRoomError?.(msg);
          break;
        case 'match_start':
          this.handlers.onMatchStart?.(msg);
          break;
        case 'session_replaced':
          this.clearRoomSession();
          this.handlers.onSessionReplaced?.(msg);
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
    if (now - this._lastStateSent < 1000 / STATE_SEND_HZ) return;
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

  // ---- friends rooms ----
  createRoom(name) {
    this.name = name || this.name;
    this.send({ t: 'create_room', name: this.name });
  }

  joinRoom(code, name) {
    this.name = name || this.name;
    this.send({ t: 'join_room', code, name: this.name });
  }

  leaveRoom() {
    this.send({ t: 'leave_room' });
  }

  setReady(ready) {
    this.send({ t: 'ready', ready: !!ready });
  }

  startRoomMatch() {
    this.send({ t: 'start_match' });
  }

  resetRoom() {
    this.send({ t: 'reset_room' });
  }

  kickPlayer(playerId) {
    this.send({ t: 'kick_player', player_id: playerId });
  }

  requestRoomState() {
    this.send({ t: 'room_state' });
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
