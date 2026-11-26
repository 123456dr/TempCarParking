// ==== 共用工具 ====

// 2026-11-20 → 2026/11/20
function formatDate(value) {
    return value ? value.replaceAll("-", "/") : "";
}

// 2026-11-20 → 星期五
function getWeekday(value) {
    return "星期" + ["日", "一", "二", "三", "四", "五", "六"][new Date(value + "T00:00").getDay()];
}

// ISO 時間 → 11/19 16:30
function formatDateTime(iso) {
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 把資料填進所有 data-key 的位置
function fillKeys(container, data) {
    container.querySelectorAll("[data-key]").forEach(el => {
        el.textContent = data[el.dataset.key];                     // 一律用 textContent 防 XSS
    });
}

// 狀態代碼 → 中文
const STATUS_TEXT = {
    pending: "待審核",
    approved: "已核准",
    rejected: "已退件",
};