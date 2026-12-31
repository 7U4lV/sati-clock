class SatiNostrBridge {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.socket = null;
    this.relayUrl = "wss://relay.damus.io";
  }

  connect(roomCode, nickname, state, endAt) {
    this.disconnect();
    try {
      const ws = new WebSocket(this.relayUrl);
      this.socket = ws;
      ws.addEventListener("open", () => {
        const subId = "sati-" + roomCode;
        ws.send(JSON.stringify(["REQ", subId, { "#r": [roomCode], limit: 50 }]));
        ws.send(JSON.stringify(["EVENT", {
          kind: 20001,
          created_at: Math.floor(Date.now() / 1000),
          tags: [["r", roomCode], ["n", nickname], ["s", state], ["e", String(endAt)]],
          content: "sati-clock",
          pubkey: "0".repeat(64)
        }]));
        this.onEvent?.("connected");
      });
      ws.addEventListener("message", (ev) => {
        this.onEvent?.("message", ev.data);
      });
      ws.addEventListener("close", () => this.onEvent?.("disconnected"));
      ws.addEventListener("error", () => this.onEvent?.("error"));
    } catch (_) {
      this.onEvent?.("error");
    }
  }

  disconnect() {
    if (this.socket) {
      try { this.socket.close(); } catch (_) {}
      this.socket = null;
    }
  }
}
