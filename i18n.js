const SATI_I18N = {
  vi: {
    app_name: "Sati Clock",
    tagline: "Một bầu trời. Một hơi thở.",
    solo: "Offline",
    nearby_group: "Online",
    join_room: "Vào phòng",
    join: "Tham gia",
    leave: "Về Offline",
    settings: "Cài đặt",
    start: "Bắt đầu",
    pause: "Tạm dừng",
    resume: "Tiếp tục",
    end_session: "Kết thúc",
    open_ended: "Tự do",
    nickname: "Biệt danh",
    room_code: "Mã phòng (0000–9999)",
    appearance: "Giao diện",
    language: "Ngôn ngữ",
    text_size: "Cỡ chữ đồng hồ",
    artwork: "Ảnh nền",
    saver_fps: "Tiết kiệm pin (12/6 FPS)",
    reduce_motion: "Giảm chuyển động",
    keep_on: "Giữ màn hình luôn bật",
    meditation_bell: "Chuông mở và đóng phiên",
    show_seconds: "Hiện giây",
    reset_prefs: "Đặt lại cài đặt",
    save: "Lưu",
    note_solo: "Chế độ Offline chạy 100% trên thiết bị, không dùng mạng.",
    note_group: "Chế độ Online dùng WebSocket qua Cloudflare RoomDO (1 người 1 tab, mặc định phòng #0000).",
    namaste_sent: "Đã gửi Namaste!",
    status_meditating: "Đang thiền",
    status_paused: "Tạm dừng",
    status_idle: "Sẵn sàng"
  },
  en: {
    app_name: "Sati Clock",
    tagline: "One sky. One breath.",
    solo: "Offline",
    nearby_group: "Online",
    join_room: "Join room",
    join: "Join",
    leave: "Go Offline",
    settings: "Settings",
    start: "Start",
    pause: "Pause",
    resume: "Resume",
    end_session: "End",
    open_ended: "Open-ended",
    nickname: "Nickname",
    room_code: "Room code (0000–9999)",
    appearance: "Appearance",
    language: "Language",
    text_size: "Timer text size",
    artwork: "Artwork",
    saver_fps: "Battery saver (12/6 FPS)",
    reduce_motion: "Reduce motion",
    keep_on: "Keep screen on",
    meditation_bell: "Opening and closing bell",
    show_seconds: "Show seconds",
    reset_prefs: "Reset local preferences",
    save: "Save",
    note_solo: "Offline runs 100% on this device with no network.",
    note_group: "Online uses WebSocket via Cloudflare RoomDO (1 tab per user, default room #0000).",
    namaste_sent: "Namaste! sent",
    status_meditating: "Meditating",
    status_paused: "Paused",
    status_idle: "Idle"
  }
};

function applyI18n(lang) {
  const dict = SATI_I18N[lang] || SATI_I18N.vi;
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) el.textContent = dict[key];
  });
}
