// =================================================================
// adminPage.js（部署 DEMO 版）：管理員頁
//
// 這一頁有三個畫面，同一時間只會顯示一個：
//   1. 登入畫面（view-login）：還沒登入時
//   2. 申請清單（view-list）：登入後，網址沒有 ?id=
//   3. 詳細資料（view-detail）：登入後，網址有 ?id=單號
//
// 和網頁 DEMO 版的差別：
//   帳密存在伺服器的 .env，比對也在 server.js 裡做，這個檔案完全沒有密碼。
//   登入成功後伺服器給一張隨機的「登入憑證」（token），之後每次要資料都帶著它，
//   伺服器檢查憑證有效才給資料，所以在 F12 自己亂加登入紀錄也拿不到任何資料。
// =================================================================

// 讀取網址裡的 ?id=...，例如 adminPage.html?id=UT-261120-01 → "UT-261120-01"；沒有就是 null
const currentId = new URLSearchParams(location.search).get("id");


// ===== 切換畫面：只顯示指定的那一個 =====
function show(viewId) {
    ["view-login", "view-list", "view-detail"].forEach(id => {
        document.getElementById(id).hidden = id !== viewId;
    });
}

// 伺服器回答「請先登入」（401）→ 丟掉舊憑證、回到登入畫面
// 其他錯誤 → 跳出訊息
function handleError(error) {
    if (error.status === 401) {
        sessionStorage.removeItem("adminToken");
        document.getElementById("login-error").textContent = "登入已過期，請重新登入";
        show("view-login");
        return;
    }
    alert(error.message);
}


// ===== 登入 / 登出 =====

// 按下「登入」
document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    const errorEl = document.getElementById("login-error");
    errorEl.textContent = "";

    try {
        const { token } = await api("POST", "/api/login", {
            user: document.getElementById("login-user").value.trim(),
            pass: document.getElementById("login-pass").value,
        });
        sessionStorage.setItem("adminToken", token);               // 存起來，之後每次呼叫 API 都會帶上
        document.getElementById("login-pass").value = "";          // 清掉輸入框裡的密碼
        start();
    } catch (error) {
        errorEl.textContent = error.message;                       // 「帳號或密碼錯誤」或「請 60 秒後再試」
    }
});

// 按下「登出」：請伺服器作廢憑證，再清掉自己存的那份
document.getElementById("btn-logout").addEventListener("click", async () => {
    try {
        await api("POST", "/api/logout");
    } catch {
        // 伺服器關掉了也沒關係，照樣登出
    }
    sessionStorage.removeItem("adminToken");
    location.href = "adminPage.html";                              // 回到沒有 ?id= 的網址
});


// ===== 畫面 2：申請清單（可篩選） =====

const filterBar = document.getElementById("filter-bar");

// 篩選條件改變 → 記住選擇，並重新顯示清單
filterBar.addEventListener("change", () => {
    sessionStorage.setItem("filterStatus", getChecked("status"));
    sessionStorage.setItem("filterExpiry", getChecked("expiry"));
    showList();
});

// 拿到某一組篩選按鈕目前選中的值，例如 getChecked("status") → "pending"
function getChecked(name) {
    return filterBar.querySelector(`input[name="${name}"]:checked`).value;
}

// 把記住的篩選條件選回去
function restoreFilters() {
    ["status", "expiry"].forEach(name => {
        const saved = sessionStorage.getItem("filter" + name[0].toUpperCase() + name.slice(1));   // "status" → "filterStatus"
        const input = filterBar.querySelector(`input[name="${name}"][value="${saved}"]`);
        if (input) input.checked = true;
    });
}

async function showList() {
    let list;
    try {
        list = await api("GET", "/api/applications");              // 向伺服器要全部申請（要登入才拿得到）
    } catch (error) {
        return handleError(error);
    }
    show("view-list");

    // 待審核的排前面，已處理（核准 / 退件）的排後面
    const pending = list.filter(app => app.status === "pending");
    const done = list.filter(app => app.status !== "pending");

    document.getElementById("pending-count").textContent = pending.length;
    document.getElementById("total-count").textContent = list.length;

    // 依照篩選條件，只留下符合的申請
    const status = getChecked("status");                           // all / pending / approved / rejected
    const expiry = getChecked("expiry");                           // all / active / expired
    const shown = [...pending, ...done].filter(app => {
        const statusOk = status === "all" || app.status === status;
        const expiryOk = expiry === "all" || (expiry === "expired") === isExpired(app);
        return statusOk && expiryOk;                               // 兩個條件都符合才顯示
    });

    const box = document.getElementById("admin-list");
    box.replaceChildren();
    if (shown.length === 0) {
        box.innerHTML = '<p class="empty-msg">沒有符合條件的申請</p>';   // 寫死的文字，用 innerHTML 是安全的
    }

    shown.forEach(app => {
        const card = cloneTemplate("admin-item-template");
        card.href = "?id=" + encodeURIComponent(app.id);           // 點卡片 → 前往這筆的詳細頁
        fillKeys(card, {
            ...app,
            statusText: STATUS_TEXT[app.status],
            date: formatDate(app.eventDate),
            vehicleCount: app.vehicles.length,
        });
        card.querySelector(".status-badge").classList.add("status-" + app.status);
        card.querySelector(".expired-tag").hidden = !isExpired(app);
        box.appendChild(card);
    });
}


// ===== 畫面 3：詳細資料 =====

// 設定時間軸的某一步：state 是 done / current / locked / rejected，圖示和顏色由 CSS 決定
function setStep(id, state, desc) {
    const step = document.getElementById(id);
    step.className = "tl-step " + state;
    step.querySelector(".tl-desc").textContent = desc;
}

async function showDetail() {
    let app;
    try {
        app = await api("GET", "/api/applications/" + encodeURIComponent(currentId));
    } catch (error) {
        if (error.status === 404) {                                // 找不到 → 回到清單
            alert(error.message);
            return location.replace("adminPage.html");
        }
        return handleError(error);
    }
    show("view-detail");

    // ① 填入文字資料
    fillKeys(document.getElementById("view-detail"), {
        ...app,
        idText: "單號：" + app.id,
        unitApplicant: app.unit + " / " + app.applicant,
        dateCampus: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）於 " + app.campus,
        remark: app.remark || "（無）",
        vehicleTitle: "車輛清單（" + app.vehicles.length + " 輛）",
    });

    // ② 車輛：每台車產生一行
    const vehicleBox = document.getElementById("detail-vehicles");
    vehicleBox.replaceChildren();
    app.vehicles.forEach(v => {
        const li = cloneTemplate("vehicle-line-template");
        fillKeys(li, { plate: v.plate, sub: `${v.owner}（${v.phone}）${v.entryTime} 進入` });
        vehicleBox.appendChild(li);
    });

    // ③ 簽名：只有 PNG 圖片格式才顯示
    const img = document.getElementById("detail-signature");
    const signature = app.signature || "";
    img.hidden = !signature.startsWith("data:image/png;base64,");
    document.getElementById("no-signature").hidden = !img.hidden;
    if (!img.hidden) img.src = signature;

    // ④ 簽核進度時間軸
    setStep("tl-submit", "done", formatDateTime(app.submittedAt) + "（已完成）");
    if (app.status === "pending") {
        setStep("tl-review", "current", "等待您的批准");
        setStep("tl-archive", "locked", "等待前置作業完成");
    } else if (app.status === "approved") {
        setStep("tl-review", "done", formatDateTime(app.reviewedAt) + " 已核准");
        setStep("tl-archive", "done", "已建檔，活動當日可進入校區");
    } else {
        setStep("tl-review", "rejected", formatDateTime(app.reviewedAt) + " 退件：" + app.reviewNote);
        setStep("tl-archive", "locked", "申請已退件");
    }

    // ⑤ 只有待審核的申請才顯示「退件 / 核准」按鈕
    document.getElementById("review-actions").hidden = app.status !== "pending";
}


// ===== 審核：status 是 "approved"（核准）或 "rejected"（退件） =====
async function review(status) {
    let note = "";
    if (status === "rejected") {
        note = prompt("請輸入退件原因：");
        if (note === null) return;                                 // 按了「取消」
    } else if (!confirm("確定核准這筆申請？")) {
        return;
    }

    try {
        // 空白的退件原因交給伺服器檢查，會回傳「退件一定要填寫原因」
        await api("PATCH", "/api/applications/" + encodeURIComponent(currentId), { status, note });
    } catch (error) {
        handleError(error);
    }
    showDetail();                                                  // 重新抓最新狀態
}

document.getElementById("btn-approve").addEventListener("click", () => review("approved"));
document.getElementById("btn-reject").addEventListener("click", () => review("rejected"));


// ===== 啟動：決定要顯示哪個畫面 =====
function start() {
    if (!sessionStorage.getItem("adminToken")) return show("view-login");   // 沒有憑證 → 登入畫面
    restoreFilters();
    if (currentId) {
        showDetail();
    } else {
        showList();
    }
}

start();
