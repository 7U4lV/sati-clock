const STORAGE_PREFIX = "sati_clock_";
const DEFAULT_PREFS = {
  theme: "gold",
  lang: "vi",
  timerSize: 64,
  art: "pavilion",
  saverFps: true,
  reduceMotion: false,
  keepOn: false,
  bell: true,
  showSeconds: false,
  nickname: "Sky",
  roomCode: "0000",
  mode: "group",
  wsEndpoint: SATI_CLOCK_WS_ENDPOINT
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + "prefs");
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    const nick = String(parsed.nickname || "Sky").trim().slice(0, 16) || "Sky";
    const room = /^[0-9]{4}$/.test(String(parsed.roomCode || "")) ? String(parsed.roomCode) : "0000";
    const size = Math.min(96, Math.max(36, Number(parsed.timerSize) || 64));
    const theme = ["gold", "cream", "green"].includes(parsed.theme) ? parsed.theme : "gold";
    const lang = ["vi", "en"].includes(parsed.lang) ? parsed.lang : "vi";
    const art = ["pavilion", "dots", "none"].includes(parsed.art) ? parsed.art : "pavilion";
    const mode = ["solo", "group", "global"].includes(parsed.mode) ? parsed.mode : "group";
    const wsEndpoint = /^wss?:\/\//i.test(String(parsed.wsEndpoint || "").trim())
      ? String(parsed.wsEndpoint).trim()
      : SATI_CLOCK_WS_ENDPOINT;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      nickname: nick,
      roomCode: room,
      timerSize: size,
      theme,
      lang,
      art,
      mode,
      wsEndpoint
    };
  } catch (_) {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_PREFIX + "prefs", JSON.stringify(prefs));
  } catch (_) {}
}

let prefs = loadPrefs();
let session = { running: false, paused: false, elapsedSec: 0, targetSec: 0, endAt: 0 };
let wakeLock = null;
let audioUnlocked = false;
let lastWsState = "";
let roomCounts = { total: 0, meditating: 0 };
let isPrimaryTab = true;
const bellAudio = new Audio("./assets/meditation_bell.mp3");
bellAudio.preload = "auto";

const wsClient = new SatiClockRoomClient({
  onRoster: (peers) => renderRoster(peers),
  onNamaste: (msg) => showToast(`Namaste · ${msg.from || "peer"}`),
  onStateChange: (st) => {
    lastWsState = st;
    updateStatusLabel(st);
  },
  onDuplicate: () => {
    prefs.mode = "solo";
    applyVisuals();
    showToast(prefs.lang === "en" ? "Moved to another tab (Solo)" : "Đã chuyển sang tab khác (Solo)");
  }
});
const nostrClient = new SatiNostrBridge((ev) => {
  if (ev === "connected" || ev === "disconnected" || ev === "error") {
    lastWsState = ev;
    updateStatusLabel(ev);
  }
});

const el = {
  timer: document.getElementById("timer-display"),
  date: document.getElementById("date-label"),
  status: document.getElementById("status-label"),
  pavilion: document.getElementById("pavilion-img"),
  skyCanvas: document.getElementById("sky-canvas"),
  breathCanvas: document.getElementById("breath-canvas"),
  sheet: document.getElementById("controls-sheet"),
  roster: document.getElementById("room-roster"),
  btnNamaste: document.getElementById("btn-namaste"),
  joinDialog: document.getElementById("join-dialog"),
  settingsDialog: document.getElementById("settings-dialog")
};

const TAB_INSTANCE_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const tabChannel = "BroadcastChannel" in window ? new BroadcastChannel("sati_clock_single_tab") : null;

function claimPrimaryTab(mode, roomCode, nickname) {
  isPrimaryTab = true;
  if (tabChannel) {
    tabChannel.postMessage({
      type: "claim",
      id: TAB_INSTANCE_ID,
      mode,
      roomCode,
      nickname
    });
  }
}

if (tabChannel) {
  tabChannel.addEventListener("message", (ev) => {
    const data = ev.data || {};
    if (data.type === "claim" && data.id !== TAB_INSTANCE_ID) {
      isPrimaryTab = false;
      wsClient.leave();
      nostrClient.disconnect();
      prefs.mode = "solo";
      applyVisuals();
      showToast(prefs.lang === "en" ? "Active in another tab (Solo)" : "Đang hoạt động ở tab khác (Solo)");
    }
  });
}

function unlockAudioOnce() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  bellAudio.play().then(() => {
    bellAudio.pause();
    bellAudio.currentTime = 0;
  }).catch(() => {});
}

function ringBell() {
  if (!prefs.bell) return;
  bellAudio.currentTime = 0;
  bellAudio.play().catch(() => {});
}

async function syncWakeLock() {
  if (prefs.keepOn && document.visibilityState === "visible" && "wakeLock" in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
    } catch (_) {}
  } else if (wakeLock) {
    try { await wakeLock.release(); } catch (_) {}
    wakeLock = null;
  }
}

function showToast(text) {
  el.status.textContent = text;
}

function renderRoster(peers) {
  const total = peers.length;
  const meditating = peers.filter((p) => p.state === "meditating").length;
  roomCounts = { total, meditating };

  el.roster.classList.remove("hidden");
  const summaryLabel = prefs.lang === "en"
    ? `${total} in room · ${meditating} meditating`
    : `${total} trong phòng · ${meditating} đang thiền`;
  const youLabel = prefs.lang === "en" ? "you" : "bạn";

  const pills = peers.map((p) => {
    const isSelf = p.clientId && p.clientId === wsClient.clientId;
    const tag = isSelf ? ` (${youLabel})` : "";
    return `<span class="peer-pill">${escapeHtml(p.nick || "anon")}${tag} · ${escapeHtml(p.state || "idle")}</span>`;
  });

  el.roster.innerHTML = `<span class="peer-pill">${escapeHtml(summaryLabel)}</span>` + pills.join("");
  updateStatusLabel(lastWsState);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function updateStatusLabel(extra = "") {
  const dict = SATI_I18N[prefs.lang] || SATI_I18N.vi;
  const base = session.running
    ? (session.paused ? dict.status_paused : dict.status_meditating)
    : dict.status_idle;
  const modeTag = prefs.mode === "solo"
    ? dict.solo
    : `${dict[prefs.mode === "group" ? "nearby_group" : "global_mode"]} #${prefs.roomCode}`;
  const countTag = prefs.mode !== "solo" && roomCounts.total > 0
    ? (prefs.lang === "en" ? `${roomCounts.total} online` : `${roomCounts.total} người`)
    : "";
  const parts = [modeTag, base, countTag, extra].filter(Boolean);
  el.status.textContent = parts.join(" · ");
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function applyVisuals() {
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.style.setProperty("--timer-size", `${prefs.timerSize}px`);
  applyI18n(prefs.lang);
  el.pavilion.classList.toggle("hidden", prefs.art !== "pavilion");
  el.skyCanvas.classList.toggle("hidden", prefs.art !== "dots");
  el.btnNamaste.classList.toggle("hidden", prefs.mode !== "group");
  if (prefs.mode === "solo") {
    roomCounts = { total: 0, meditating: 0 };
    el.roster.classList.add("hidden");
  }
  updateStatusLabel(lastWsState);
}

let skyDots = [];
async function initSkyDots() {
  try {
    const res = await fetch("./assets/sky_dots.bin", { cache: "force-cache" });
    if (res.ok) {
      const buf = new Uint8Array(await res.arrayBuffer());
      for (let i = 0; i + 1 < buf.length && skyDots.length < 160; i += 2) {
        skyDots.push({ x: buf[i] / 255, y: buf[i + 1] / 255, a: 0.25 + ((buf[i] ^ buf[i + 1]) % 60) / 100 });
      }
    }
  } catch (_) {}
  if (!skyDots.length) {
    for (let i = 0; i < 90; i++) {
      skyDots.push({ x: Math.random(), y: Math.random(), a: 0.2 + Math.random() * 0.6 });
    }
  }
}

let lastFrame = 0;
let breathPhase = 0;

function drawLoop(now) {
  const sysReduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const reduced = prefs.reduceMotion || sysReduce;
  const targetFps = reduced ? 1 : (prefs.saverFps ? 12 : 30);
  const interval = 1000 / targetFps;

  if (document.visibilityState === "visible" && now - lastFrame >= interval) {
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;

    const w = el.breathCanvas.width = el.breathCanvas.clientWidth;
    const h = el.breathCanvas.height = el.breathCanvas.clientHeight;
    const bctx = el.breathCanvas.getContext("2d");
    bctx.clearRect(0, 0, w, h);

    if (!reduced && session.running && !session.paused) {
      breathPhase = (breathPhase + dt * 0.22) % (Math.PI * 2);
    }
    const ringColor = getComputedStyle(document.documentElement).getPropertyValue("--ring").trim();
    const radius = Math.min(w, h) * 0.26 + (reduced ? 0 : Math.sin(breathPhase) * 14);
    bctx.strokeStyle = ringColor;
    bctx.globalAlpha = 0.35;
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
    bctx.stroke();

    if (prefs.art === "dots") {
      const sw = el.skyCanvas.width = el.skyCanvas.clientWidth;
      const sh = el.skyCanvas.height = el.skyCanvas.clientHeight;
      const sctx = el.skyCanvas.getContext("2d");
      sctx.clearRect(0, 0, sw, sh);
      sctx.fillStyle = ringColor;
      for (const d of skyDots) {
        sctx.globalAlpha = d.a;
        sctx.fillRect(d.x * sw, d.y * sh, 2, 2);
      }
    }
  }
  requestAnimationFrame(drawLoop);
}

setInterval(() => {
  const now = new Date();
  el.date.textContent = now.toLocaleDateString(prefs.lang === "vi" ? "vi-VN" : "en-US", {
    weekday: "long", month: "short", day: "numeric"
  });

  if (session.running && !session.paused) {
    session.elapsedSec += 1;
    if (session.targetSec > 0 && session.elapsedSec >= session.targetSec) {
      endSession(true);
    }
  }
  const shown = session.targetSec > 0 ? Math.max(0, session.targetSec - session.elapsedSec) : session.elapsedSec;
  el.timer.textContent = prefs.showSeconds || session.running ? formatClock(shown) : now.toTimeString().slice(0, 5);
}, 1000);

function startSession() {
  unlockAudioOnce();
  session.running = true;
  session.paused = false;
  session.elapsedSec = 0;
  session.endAt = session.targetSec > 0 ? Date.now() + session.targetSec * 1000 : 0;
  ringBell();
  syncWakeLock();
  updateStatusLabel(lastWsState);
  if (prefs.mode === "group" && isPrimaryTab) wsClient.updateStatus("meditating", session.endAt);
  if (prefs.mode === "global" && isPrimaryTab) nostrClient.connect(prefs.roomCode, prefs.nickname, "meditating", session.endAt);
}

function togglePause() {
  if (!session.running) return;
  session.paused = !session.paused;
  updateStatusLabel(lastWsState);
  if (prefs.mode === "group" && isPrimaryTab) wsClient.updateStatus(session.paused ? "paused" : "meditating", session.endAt);
}

function endSession(completed = false) {
  session.running = false;
  session.paused = false;
  session.elapsedSec = 0;
  session.endAt = 0;
  if (completed) ringBell();
  syncWakeLock();
  updateStatusLabel(lastWsState);
  if (prefs.mode === "group" && isPrimaryTab) wsClient.updateStatus("idle", 0);
}

el.timer.addEventListener("click", () => { unlockAudioOnce(); el.sheet.classList.toggle("hidden"); });
document.getElementById("btn-start").addEventListener("click", startSession);
document.getElementById("btn-pause").addEventListener("click", togglePause);
document.getElementById("btn-end").addEventListener("click", () => endSession(false));

document.querySelectorAll("#duration-presets .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#duration-presets .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    session.targetSec = Number(chip.dataset.sec) || 0;
  });
});

document.getElementById("btn-namaste").addEventListener("click", () => {
  if (!isPrimaryTab) return;
  if (wsClient.sendNamaste()) showToast((SATI_I18N[prefs.lang] || SATI_I18N.vi).namaste_sent);
});

let selectedModalMode = prefs.mode;
document.getElementById("btn-join").addEventListener("click", () => {
  selectedModalMode = prefs.mode;
  document.getElementById("input-nick").value = prefs.nickname;
  document.getElementById("input-room").value = prefs.roomCode;
  syncJoinModalUI();
  el.joinDialog.showModal();
});
document.getElementById("close-join").addEventListener("click", () => el.joinDialog.close());

document.querySelectorAll("#join-dialog .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    selectedModalMode = tab.dataset.mode;
    syncJoinModalUI();
  });
});

function syncJoinModalUI() {
  const dict = SATI_I18N[prefs.lang] || SATI_I18N.vi;
  document.querySelectorAll("#join-dialog .tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === selectedModalMode));
  document.getElementById("room-code-field").classList.toggle("hidden", selectedModalMode === "solo");
  document.getElementById("global-consent-row").classList.toggle("hidden", selectedModalMode !== "global");
  const note = document.getElementById("mode-note");
  note.textContent = selectedModalMode === "group" ? dict.note_group : selectedModalMode === "global" ? dict.note_global : dict.note_solo;
}

document.getElementById("join-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const nick = String(document.getElementById("input-nick").value || "Sky").trim().slice(0, 16) || "Sky";
  const room = /^[0-9]{4}$/.test(document.getElementById("input-room").value) ? document.getElementById("input-room").value : "0000";
  if (selectedModalMode === "global" && !document.getElementById("input-global-consent").checked) return;

  wsClient.leave();
  nostrClient.disconnect();

  prefs.mode = selectedModalMode;
  prefs.nickname = nick;
  prefs.roomCode = room;
  savePrefs(prefs);
  applyVisuals();

  if (prefs.mode === "group") {
    claimPrimaryTab("group", prefs.roomCode, prefs.nickname);
    wsClient.join({
      endpoint: prefs.wsEndpoint || SATI_CLOCK_WS_ENDPOINT,
      roomCode: prefs.roomCode,
      nickname: prefs.nickname,
      state: session.running ? (session.paused ? "paused" : "meditating") : "idle",
      endAt: session.endAt
    });
  } else if (prefs.mode === "global") {
    claimPrimaryTab("global", prefs.roomCode, prefs.nickname);
    nostrClient.connect(prefs.roomCode, prefs.nickname, session.running ? "meditating" : "idle", session.endAt);
  }
  el.joinDialog.close();
});

document.getElementById("btn-leave-room").addEventListener("click", () => {
  wsClient.leave();
  nostrClient.disconnect();
  prefs.mode = "solo";
  savePrefs(prefs);
  applyVisuals();
  el.joinDialog.close();
});

document.getElementById("btn-settings").addEventListener("click", () => {
  document.getElementById("sel-theme").value = prefs.theme;
  document.getElementById("sel-lang").value = prefs.lang;
  document.getElementById("rng-size").value = prefs.timerSize;
  document.getElementById("sel-art").value = prefs.art;
  document.getElementById("chk-saver").checked = prefs.saverFps;
  document.getElementById("chk-reduce-motion").checked = prefs.reduceMotion;
  document.getElementById("chk-keep-on").checked = prefs.keepOn;
  document.getElementById("chk-bell").checked = prefs.bell;
  document.getElementById("chk-seconds").checked = prefs.showSeconds;
  const wsInput = document.getElementById("input-ws-url");
  if (wsInput) wsInput.value = prefs.wsEndpoint || SATI_CLOCK_WS_ENDPOINT;
  el.settingsDialog.showModal();
});
document.getElementById("close-settings").addEventListener("click", () => el.settingsDialog.close());

document.getElementById("btn-save-settings").addEventListener("click", () => {
  prefs.theme = document.getElementById("sel-theme").value;
  prefs.lang = document.getElementById("sel-lang").value;
  prefs.timerSize = Math.min(96, Math.max(36, Number(document.getElementById("rng-size").value) || 64));
  prefs.art = document.getElementById("sel-art").value;
  prefs.saverFps = document.getElementById("chk-saver").checked;
  prefs.reduceMotion = document.getElementById("chk-reduce-motion").checked;
  prefs.keepOn = document.getElementById("chk-keep-on").checked;
  prefs.bell = document.getElementById("chk-bell").checked;
  prefs.showSeconds = document.getElementById("chk-seconds").checked;
  const wsInput = document.getElementById("input-ws-url");
  const wsUrl = wsInput ? wsInput.value.trim() : "";
  if (/^wss?:\/\//i.test(wsUrl)) prefs.wsEndpoint = wsUrl;
  savePrefs(prefs);
  applyVisuals();
  syncWakeLock();
  el.settingsDialog.close();
});

document.getElementById("btn-reset-prefs").addEventListener("click", () => {
  try { localStorage.removeItem(STORAGE_PREFIX + "prefs"); } catch (_) {}
  prefs = { ...DEFAULT_PREFS };
  applyVisuals();
  el.settingsDialog.close();
});

document.addEventListener("visibilitychange", () => { syncWakeLock(); });
window.addEventListener("beforeunload", () => { wsClient.leave(); nostrClient.disconnect(); });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

applyVisuals();
initSkyDots();
requestAnimationFrame(drawLoop);

if (prefs.mode === "group") {
  claimPrimaryTab("group", prefs.roomCode, prefs.nickname);
  wsClient.join({
    endpoint: prefs.wsEndpoint || SATI_CLOCK_WS_ENDPOINT,
    roomCode: prefs.roomCode,
    nickname: prefs.nickname,
    state: "idle",
    endAt: 0
  });
} else if (prefs.mode === "global") {
  claimPrimaryTab("global", prefs.roomCode, prefs.nickname);
  nostrClient.connect(prefs.roomCode, prefs.nickname, "idle", 0);
}
