// =================================================================
// adminPage.js：管理員頁
//
// 這一頁有三個畫面，同一時間只會顯示一個：
//   1. 登入畫面（view-login）：還沒登入時
//   2. 申請清單（view-list）：登入後，網址沒有 ?id=
//   3. 詳細資料（view-detail）：登入後，網址有 ?id=單號
// =================================================================


// ===== 管理員帳號 =====
// 程式裡不存放密碼本身，只存放「密碼經過 PBKDF2 運算後的結果」（稱為雜湊值）。
//   - 同樣的密碼永遠算出同樣的結果，但無法從結果反推回密碼
//   - salt（鹽）：一串隨機值，混進密碼一起算，讓別人無法用事先算好的表格查密碼
//   - iterations（次數）：重複運算 31 萬次，讓猜密碼的人每猜一次都要花很多時間
// 所以程式碼放上 GitHub，別人看得到雜湊值，也很難猜出密碼。
//
// 想換密碼：打開管理員頁，在 F12 的 Console 輸入
//   await makeAdminHash("你的新密碼")
// 把印出來的 salt 和 hash 貼到下面，取代舊的值。密碼請用 12 個字以上、混合大小寫和數字。
const ADMIN_AUTH = {
    user: "admin",
    salt: "59dbf83507ed9ba02dbaa16feec8d0c9",
    iterations: 310000,
    hash: "01ba135b0b938ed1e4577775b7c7334439e72391919e92df1ab4da0de2d12942",
};

// 登入後多久自動登出（分鐘）
const SESSION_MINUTES = 30;

// 讀取網址裡的 ?id=...
// 例如 adminPage.html?id=UT-261120-01 → "UT-261120-01"；沒有的話是 null
const currentId = new URLSearchParams(location.search).get("id");


// 把密碼用 PBKDF2 算成雜湊值（一長串 0～9、a～f 的文字）
// 用的是瀏覽器內建的加密功能 crypto.subtle（只在 https、localhost、127.0.0.1 下可用）
async function hashPassword(password, saltHex, iterations) {
    const toBytes = hex => new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16)));   // 16 進位文字 → 位元組
    const key = await crypto.subtle.importKey(
        "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt: toBytes(saltHex), iterations }, key, 256
    );
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");   // 位元組 → 16 進位文字
}

// 換密碼用的工具：產生新的 salt，算出新密碼的雜湊值，印在 Console
async function makeAdminHash(newPassword) {
    const salt = [...crypto.getRandomValues(new Uint8Array(16))]
        .map(b => b.toString(16).padStart(2, "0")).join("");      // 隨機產生 16 個位元組當作 salt
    const hash = await hashPassword(newPassword, salt, ADMIN_AUTH.iterations);
    console.log("把下面兩行貼到 adminPage.js 的 ADMIN_AUTH 裡：");
    console.log(`salt: "${salt}",`);
    console.log(`hash: "${hash}",`);
}


// ===== 切換畫面：只顯示指定的那一個，其他藏起來 =====
function show(viewId) {
    ["view-login", "view-list", "view-detail"].forEach(id => {
        document.getElementById(id).hidden = id !== viewId;        // 不是指定的畫面 → hidden = true（藏起來）
    });
}


// ===== 登入 / 登出 =====

// 有沒有登入？看 sessionStorage 裡的登入時間，而且還沒超過 SESSION_MINUTES 分鐘
// sessionStorage 和 localStorage 用法一樣，差別是「關掉分頁就會清空」，等於自動登出
function isLoggedIn() {
    const loginAt = Number(sessionStorage.getItem("adminLoginAt"));   // 登入的時間（毫秒）；沒有就是 0
    return loginAt > 0 && Date.now() - loginAt < SESSION_MINUTES * 60 * 1000;
}

// 按下「登入」
document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    const errorEl = document.getElementById("login-error");

    // 錯太多次 → 先暫停
    const wait = lockRemaining("login");
    if (wait > 0) {
        errorEl.textContent = `嘗試次數過多，請 ${wait} 秒後再試`;
        return;
    }

    const user = document.getElementById("login-user").value.trim();
    const pass = document.getElementById("login-pass").value;

    // 把輸入的密碼用同樣的方法算成雜湊值，再和正確的雜湊值比對
    const passHash = await hashPassword(pass, ADMIN_AUTH.salt, ADMIN_AUTH.iterations);
    if (user !== ADMIN_AUTH.user || passHash !== ADMIN_AUTH.hash) {
        recordFailure("login");
        errorEl.textContent = "帳號或密碼錯誤";                     // 不說是帳號錯還是密碼錯，別人就無法分開猜
        return;
    }

    clearFailures("login");
    sessionStorage.setItem("adminLoginAt", Date.now());            // 記下登入時間
    document.getElementById("login-pass").value = "";              // 清掉輸入框裡的密碼
    start();                                                       // 重新判斷要顯示哪個畫面
});

// 按下「登出」
document.getElementById("btn-logout").addEventListener("click", () => {
    sessionStorage.removeItem("adminLoginAt");                     // 移除登入時間
    location.href = "adminPage.html";                              // 回到沒有 ?id= 的網址
});


// ===== 畫面 2：申請清單（可篩選） =====

const filterBar = document.getElementById("filter-bar");
const keywordInput = document.getElementById("filter-keyword");   // 搜尋框
let allApps = [];                                                  // 從伺服器拿到的全部申請（篩選時不用重新拿）

// 篩選條件改變 → 記住選擇，並重新顯示清單
// 記在 sessionStorage，從詳細頁按「返回清單」回來時，篩選條件還會在
filterBar.addEventListener("change", (event) => {
    if (event.target === keywordInput) return;                     // 搜尋框由下面的 input 事件處理
    sessionStorage.setItem("filterStatus", getChecked("status"));
    sessionStorage.setItem("filterExpiry", getChecked("expiry"));
    sessionStorage.setItem("filterGroup", getChecked("group"));
    renderList();
});

// 搜尋框：每打一個字就重新篩選
keywordInput.addEventListener("input", () => {
    sessionStorage.setItem("filterKeyword", keywordInput.value);
    renderList();
});

// 拿到某一組篩選按鈕目前選中的值，例如 getChecked("status") → "pending"
// 狀態是 radio（找被選中的那一個）；日期、排列方式是下拉選單（直接讀 value）
function getChecked(name) {
    const select = filterBar.querySelector(`select[name="${name}"]`);
    if (select) return select.value;
    return filterBar.querySelector(`input[name="${name}"]:checked`).value;
}

// 把記住的篩選條件選回去（第一次進來沒有記錄，就維持預設的「全部」）
function restoreFilters() {
    ["status", "expiry", "group"].forEach(name => {
        const saved = sessionStorage.getItem("filter" + name[0].toUpperCase() + name.slice(1));   // "status" → "filterStatus"
        if (!saved) return;
        const select = filterBar.querySelector(`select[name="${name}"]`);
        if (select) select.value = saved;                          // 下拉選單：直接設定 value
        const input = filterBar.querySelector(`input[name="${name}"][value="${saved}"]`);
        if (input) input.checked = true;                           // radio：勾選對應的那一個
    });
    keywordInput.value = sessionStorage.getItem("filterKeyword") || "";   // 搜尋框的文字也還原
}

async function showList() {
    show("view-list");
    allApps = await loadAll();                                     // 讀取全部申請
    renderList();
}

// 依照篩選、搜尋、排列方式，把 allApps 畫成清單（不用重新向伺服器要資料）
function renderList() {
    // 待審核的排前面，已處理（核准 / 退件）的排後面
    const pending = allApps.filter(app => app.status === "pending");
    const done = allApps.filter(app => app.status !== "pending");

    document.getElementById("pending-count").textContent = pending.length;
    document.getElementById("total-count").textContent = allApps.length;

    // 狀態按鈕下面的數字：全部有幾筆、每種狀態各有幾筆
    filterBar.querySelectorAll("[data-count]").forEach(el => {
        const status = el.dataset.count;
        el.textContent = status === "all" ? allApps.length : allApps.filter(app => app.status === status).length;
    });

    // 依照篩選條件，只留下符合的申請
    const status = getChecked("status");                           // all / pending / approved / rejected
    const expiry = getChecked("expiry");                           // all / active / expired
    const keyword = keywordInput.value.trim().toLowerCase();       // 搜尋框的文字（不分大小寫）
    const shown = [...pending, ...done].filter(app => {
        const statusOk = status === "all" || app.status === status;
        const expiryOk = expiry === "all" || (expiry === "expired") === isExpired(app);
        const keywordOk = !keyword || searchText(app).includes(keyword);
        return statusOk && expiryOk && keywordOk;                  // 條件都符合才顯示
    });

    const box = document.getElementById("admin-list");
    box.replaceChildren();                                         // 清空舊的卡片

    // 篩選區和清單中間的分隔線：「── 篩選結果 N 筆 ──」（線是 CSS 畫的）
    const header = document.createElement("p");
    header.className = "list-header";
    header.textContent = `篩選結果 ${shown.length} 筆`;
    box.appendChild(header);

    if (shown.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-msg";
        empty.textContent = "沒有符合條件的申請";
        box.appendChild(empty);
        return;
    }

    const mode = getChecked("group");                              // status / applicant / plate
    if (mode === "status") {
        shown.forEach(app => box.appendChild(makeCard(app)));     // 不分組：待審核在前
        return;
    }

    // 分組：同申請人或同車號放在一起，每一組包在一個有底色、有外框的區塊裡
    let groups = groupApps(shown, mode);
    // 用車號搜尋時，只留下車號符合的組（一筆申請有好幾台車時，其他車號的組就不會一起跑出來）
    if (mode === "plate" && keyword && groups.some(g => g.key.toLowerCase().includes(keyword))) {
        groups = groups.filter(g => g.key.toLowerCase().includes(keyword));
    }
    header.textContent += `，分成 ${groups.length} 組`;

    groups.forEach(group => {
        const section = document.createElement("section");        // 一組 = 一個區塊
        section.className = "admin-group";

        const title = document.createElement("h3");
        title.className = "group-title";
        const icon = document.createElement("i");
        icon.className = mode === "applicant" ? "ph ph-user" : "ph ph-car-simple";
        const name = document.createElement("span");
        name.className = "group-name";
        name.textContent = group.title;                            // 名字、Email 是使用者輸入的 → 用 textContent
        const count = document.createElement("span");
        count.className = "group-count";
        count.textContent = `${group.apps.length} 筆`;
        title.append(icon, name, count);

        section.appendChild(title);
        group.apps.forEach(app => section.appendChild(makeCard(app)));
        box.appendChild(section);
    });
}

// 搜尋用：把一筆申請的申請人、Email、單位、活動、單號、車號接成一段文字
function searchText(app) {
    return [app.applicant, app.email, app.unit, app.eventName, app.id, ...app.vehicles.map(v => v.plate)]
        .join(" ").toLowerCase();
}

// 產生一張清單卡片
function makeCard(app) {
    const card = cloneTemplate("admin-item-template");
    card.href = "?id=" + encodeURIComponent(app.id);               // 點卡片 → 前往這筆的詳細頁
    fillKeys(card, {
        ...app,
        statusText: STATUS_TEXT[app.status],
        date: formatDate(app.eventDate),
        plates: app.vehicles.map(v => v.plate).join("、") + `（${app.vehicles.length} 輛）`,
    });
    card.querySelector(".status-badge").classList.add("status-" + app.status);   // 狀態標籤的顏色
    card.querySelector(".expired-tag").hidden = !isExpired(app);                 // 過期才顯示「已過期」
    return card;
}

// 把申請分組
//   applicant：同一個 Email 算同一個申請人（名字可能打錯字，Email 比較準）
//   plate：同一個車號一組；一筆申請有好幾台車，就會同時出現在好幾組
function groupApps(apps, mode) {
    const groups = new Map();                                      // 組的代號 → { key, title, apps }
    apps.forEach(app => {
        const keys = mode === "applicant" ? [app.email.toLowerCase()] : app.vehicles.map(v => v.plate);
        new Set(keys).forEach(key => {                             // Set：同一筆申請不會在同一組出現兩次
            if (!groups.has(key)) {
                const title = mode === "applicant" ? `${app.applicant}（${app.email}）` : "車號 " + key;
                groups.set(key, { key, title, apps: [] });
            }
            groups.get(key).apps.push(app);
        });
    });
    // 筆數多的組排前面；每組裡面依活動日期排序
    return [...groups.values()]
        .sort((a, b) => b.apps.length - a.apps.length || a.title.localeCompare(b.title, "zh-Hant"))
        .map(group => ({ ...group, apps: group.apps.sort((a, b) => a.eventDate.localeCompare(b.eventDate)) }));
}


// ===== 畫面 3：詳細資料 =====

// 設定時間軸的某一步：state 是 done / current / locked / rejected
// 圓圈裡的圖示和顏色，由 CSS 依照這個 class 自動決定
function setStep(id, state, desc) {
    const step = document.getElementById(id);
    step.className = "tl-step " + state;
    step.querySelector(".tl-desc").textContent = desc;
}

async function showDetail() {
    // 在全部申請中，找出單號和網址相同的那一筆
    const app = (await loadAll()).find(item => item.id === currentId);
    if (!app) {
        alert("找不到這筆申請，可能單號有誤");
        return location.replace("adminPage.html");                 // 回到清單（replace：不留在「上一頁」紀錄裡）
    }
    show("view-detail");

    // ① 填入文字資料
    fillKeys(document.getElementById("view-detail"), {
        ...app,
        idText: "單號：" + app.id,
        unitApplicant: app.unit + " / " + app.applicant,
        dateCampus: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）於 " + app.campus,
        remark: app.remark || "（無）",                             // 沒有備註就顯示（無）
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

    // ③ 簽名：只有內容是 PNG 圖片格式才顯示，避免顯示被竄改的奇怪內容
    const img = document.getElementById("detail-signature");
    const signature = app.signature || "";                         // 沒有簽名欄位時當作空字串，避免出錯
    img.hidden = !signature.startsWith("data:image/png;base64,");
    document.getElementById("no-signature").hidden = !img.hidden;  // 圖片藏起來時，才顯示「（未簽名）」
    if (!img.hidden) img.src = signature;

    // ④ 簽核進度時間軸
    setStep("tl-submit", "done", formatDateTime(app.submittedAt) + "（已完成）");
    if (app.status === "pending") {
        setStep("tl-review", "current", "等待您的批准");
        setStep("tl-archive", "locked", "等待前置作業完成");
    } else if (app.status === "approved") {
        setStep("tl-review", "done", formatDateTime(app.reviewedAt) + " 已核准");
        setStep("tl-archive", "done", "已建檔，活動當日可進入校區");
    } else if (app.status === "cancelled") {
        // 已取消：核准後才撤回 → 審核那步是完成；審核前就撤回 → 審核那步鎖住
        if (app.reviewedAt) setStep("tl-review", "done", formatDateTime(app.reviewedAt) + " 已核准");
        else setStep("tl-review", "locked", "申請人在審核前撤回");
        setStep("tl-archive", "rejected", formatDateTime(app.cancelledAt) + " 申請人已撤回申請");
    } else {
        setStep("tl-review", "rejected", formatDateTime(app.reviewedAt) + " 退件：" + app.reviewNote);
        setStep("tl-archive", "locked", "申請已退件");
    }

    // ⑤ 只有待審核的申請才顯示「退件 / 核准」按鈕
    document.getElementById("review-actions").hidden = app.status !== "pending";
}


// ===== 審核：status 是 "approved"（核准）或 "rejected"（退件） =====
async function review(status) {
    if (!isLoggedIn()) return start();                             // 登入已過期 → 回到登入畫面

    let note = "";                                                 // 退件原因

    if (status === "rejected") {
        note = prompt("請輸入退件原因：");                          // 跳出輸入框
        if (note === null) return;                                 // 按了「取消」
        if (!note.trim()) return alert("退件一定要填寫原因");
    } else if (!confirm("確定核准這筆申請？")) {
        return;                                                    // 核准前再確認一次，按取消就不做
    }

    const list = await loadAll();
    const app = list.find(item => item.id === currentId);

    // 審核前再檢查一次：這筆可能剛好被申請人撤回，或已經在其他分頁審核過了
    if (!app || app.status !== "pending") {
        alert("這筆申請已審核過或已被申請人撤回，畫面將更新");
        return showDetail();
    }

    // find 找到的 app 就是 list 裡的那個物件本身，所以改 app，list 也一起改了
    app.status = status;
    app.reviewedAt = new Date().toISOString();                     // 記錄審核時間
    app.reviewNote = note.trim();
    saveAll(list);                                                 // 整份存回 localStorage

    // 模擬寄信：審核結果同時寄給申請人和管理員（mail.js）
    const approved = status === "approved";
    sendMail(status, [app.email, ADMIN_EMAIL], `【臨時停車申請】申請${approved ? "已核准" : "已退件"}（單號 ${app.id}）`, [
        `${app.applicant} 您好：`,
        approved ? "您的臨時停車申請已審核通過，活動當日請依登記的時間進入校區。" : `您的臨時停車申請已退件，原因：${app.reviewNote}`,
        "",
        ...appSummary(app),
        "",
        "（此信同時寄給管理員留存）",
    ]);
    showDetail();                                                  // 重新顯示最新狀態
}

document.getElementById("btn-approve").addEventListener("click", () => review("approved"));
document.getElementById("btn-reject").addEventListener("click", () => review("rejected"));


// ===== 啟動：決定要顯示哪個畫面 =====
function start() {
    if (!isLoggedIn()) return show("view-login");                  // 沒登入（或超過時間）→ 只能看到登入畫面
    restoreFilters();                                              // 把上次選的篩選條件選回去
    if (currentId) {
        showDetail();                                              // 網址有 ?id= → 詳細資料
    } else {
        showList();                                                // 沒有 → 申請清單
    }
}

start();
