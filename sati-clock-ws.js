const SATI_CLOCK_WS_ENDPOINT = "wss://sati-clock-ws.tuananh-som2.workers.dev/";

function getTabClientId() {
  const key = "sati_clock_tab_cid";
  try {
    let cid = sessionStorage.getItem(key);
    if (!cid) {
      cid = (crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 32);
      sessionStorage.setItem(key, cid);
    }
    return cid;
  } catch (_) {
    return `tab-${Math.random().toString(36).slice(2, 10)}`;
  }
}

class SatiClockRoomClient {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.ws = null;
    this.endpoint = SATI_CLOCK_WS_ENDPOINT;
    this.clientId = getTabClientId();
    this.roomCode = "0000";
    this.nickname = "Sky";
    this.state = "idle";
    this.endAt = 0;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.lastNamasteAt = 0;
  }

  setEndpoint(url) {
    if (typeof url === "string" && /^wss?:\/\//i.test(url.trim())) {
      this.endpoint = url.trim();
    }
  }

  join({ endpoint, roomCode, nickname, state = "idle", endAt = 0 }) {
    if (endpoint) this.setEndpoint(endpoint);
    this.roomCode = roomCode;
    this.nickname = nickname;
    this.state = state;
    this.endAt = endAt;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this._clearTimer();
    this._connect();
  }

  leave() {
    this.manualClose = true;
    this._clearTimer();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: "leave", room: this.roomCode, clientId: this.clientId }));
        }
        this.ws.close(1000, "left");
      } catch (_) {}
      this.ws = null;
    }
  }

  updateStatus(state, endAt = 0) {
    this.state = state;
    this.endAt = endAt;
    this._send({
      type: "status",
      room: this.roomCode,
      clientId: this.clientId,
      nick: this.nickname,
      state: this.state,
      endAt: this.endAt
    });
  }

  sendNamaste() {
    const now = Date.now();
    if (now - this.lastNamasteAt < 10000) return false;
    this.lastNamasteAt = now;
    this._send({
      type: "namaste",
      room: this.roomCode,
      clientId: this.clientId,
      from: this.nickname,
      ts: now
    });
    return true;
  }

  _connect() {
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
    }
    const url = new URL(this.endpoint);
    url.searchParams.set("room", this.roomCode);
    url.searchParams.set("nick", this.nickname);
    url.searchParams.set("cid", this.clientId);

    const ws = new WebSocket(url.toString());
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.reconnectAttempt = 0;
      this.callbacks.onStateChange?.("connected");
      this._send({
        type: "join",
        room: this.roomCode,
        clientId: this.clientId,
        nick: this.nickname,
        state: this.state,
        endAt: this.endAt
      });
    });

    ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "roster" && Array.isArray(msg.peers)) {
          this.callbacks.onRoster?.(msg.peers);
        } else if (msg.type === "namaste") {
          this.callbacks.onNamaste?.(msg);
        }
      } catch (_) {}
    });

    ws.addEventListener("close", (ev) => {
      this.callbacks.onStateChange?.("disconnected");
      if (ev.code === 4009) {
        this.manualClose = true;
        this.callbacks.onDuplicate?.();
        return;
      }
      if (!this.manualClose) this._scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      this.callbacks.onStateChange?.("error");
    });
  }

  _send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  _scheduleReconnect() {
    this._clearTimer();
    const delay = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempt++));
    this.reconnectTimer = setTimeout(() => this._connect(), delay);
  }

  _clearTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
