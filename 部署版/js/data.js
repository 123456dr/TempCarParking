// =================================================================
// data.js（部署 DEMO 版）：查詢頁、管理員頁共用的「呼叫伺服器」和「顯示小工具」
//
// 和網頁 DEMO 版最大的差別：
//   網頁 DEMO 版 → 資料存在瀏覽器的 localStorage
//   部署 DEMO 版 → 資料存在伺服器的 data/applications.json，瀏覽器用 fetch 去要
// =================================================================


// 呼叫伺服器的 API，例如 api("POST", "/api/lookup", { plate: "ABC-1234", verify: "678" })
//   method：GET 讀取、POST 新增、PATCH 修改、DELETE 刪除
//   body：要送出的資料（沒有就不填）
// 成功 → 回傳伺服器給的資料；失敗 → 丟出錯誤（error.message 是給使用者看的訊息）
async function api(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const token = sessionStorage.getItem("adminToken");            // 管理員登入後拿到的憑證
    if (token) headers.Authorization = "Bearer " + token;          // 每次都帶給伺服器檢查

    let res;
    try {
        res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch {
        throw new Error("連不到伺服器，請確認 node server.js 正在執行");
    }

    // 回來的不是 JSON → 代表不是用 server.js 開的（例如用 Live Server），API 根本不存在
    if (!(res.headers.get("Content-Type") || "").includes("application/json")) {
        throw new Error("部署 DEMO 版需要伺服器：請在「部署版」資料夾執行 node server.js，再開啟 http://localhost:3000");
    }

    const data = await res.json();
    if (!res.ok) {
        const error = new Error(data.message || "發生錯誤");
        error.status = res.status;                                 // 401 = 沒登入、404 = 找不到……
        throw error;
    }
    return data;
}


// ===== 顯示用小工具（和網頁 DEMO 版一樣） =====

// 狀態代碼 → 中文
const STATUS_TEXT = { pending: "待審核", approved: "已核准", rejected: "已退件", cancelled: "已取消申請" };

// 把申請攤平成「一個活動一筆」
// 資料是兩層的：一筆申請 → 好幾個活動；審核、查詢都以活動為單位，攤平後比較好處理
// 每一筆 = 活動本身的欄位（no、eventName、eventDate、campus、status、vehicles……）
//        + 這張申請的單號、申請人、單位、Email
function flattenEvents(apps) {
    return apps.flatMap(app => app.events.map(ev => ({
        ...ev,
        id: app.id, applicant: app.applicant, unit: app.unit, email: app.email,
    })));
}

// 活動的代號，例如「UT-261201-01・活動 2」
function eventLabel(row) {
    return `${row.id}・活動 ${row.no}`;
}

// 日期格式：2026-12-05 → 2026/12/05
function formatDate(value) {
    return value ? value.replaceAll("-", "/") : "";
}

// 日期 → 星期：2026-12-05 → 星期六
function getWeekday(value) {
    return "星期" + ["日", "一", "二", "三", "四", "五", "六"][new Date(value + "T00:00").getDay()];
}

// 時間格式：2026-11-20T08:00:00.000Z → 11/20 16:00（自動換成台灣時間）
function formatDateTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 把資料填進畫面：找出所有 data-key="xxx" 的元素，填入 data.xxx（textContent 防 XSS）
function fillKeys(container, data) {
    container.querySelectorAll("[data-key]").forEach(el => {
        el.textContent = data[el.dataset.key] ?? "";
    });
}

// 複製模具：拿到 <template id="..."> 裡第一個元素的複製品
function cloneTemplate(id) {
    return document.getElementById(id).content.cloneNode(true).firstElementChild;
}

// 今天的日期，格式和 eventDate 一樣：2026-12-03
function todayString() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// 活動日期比今天早 → 已過期（活動當天不算）；傳入一個活動（或攤平後的一筆）
function isExpired(ev) {
    return ev.eventDate < todayString();
}
