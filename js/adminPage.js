// =================================================================
// adminPage.js（部署 DEMO 版）：管理員頁
//
// 這一頁有三個畫面，同一時間只會顯示一個：
//   1. 登入畫面（view-login）：還沒登入時
//   2. 申請清單（view-list）：登入後，網址沒有 ?id=
//   3. 詳細資料（view-detail）：登入後，網址有 ?id=單號（&no=活動編號：直接捲到那個活動）
//
// 一張申請可以有好幾個活動，審核是「以活動為單位」：
//   清單：一個活動一張卡片（同一張申請的活動會分開列出）
//   詳細頁：整張申請的資料 + 每個活動各自的車輛、簽核進度、核准 / 退件按鈕
//
// 和網頁 DEMO 版的差別：
//   帳密存在伺服器的 .env，比對也在 server.js 裡做，這個檔案完全沒有密碼。
//   登入成功後伺服器給一張隨機的「登入憑證」（token），之後每次要資料都帶著它，
//   伺服器檢查憑證有效才給資料，所以在 F12 自己亂加登入紀錄也拿不到任何資料。
// =================================================================

// 讀取網址裡的 ?id=...，例如 adminPage.html?id=UT-261120-01 → "UT-261120-01"；沒有就是 null
const params = new URLSearchParams(location.search);
const currentId = params.get("id");
const currentNo = Number(params.get("no")) || null;                 // 從清單點進來的是第幾個活動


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
const keywordInput = document.getElementById("filter-keyword");   // 搜尋框
let allEvents = [];                                                // 全部活動（申請攤平後，一個活動一筆；篩選時不用重新拿）

// 篩選條件改變 → 記住選擇，並重新顯示清單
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

// 把記住的篩選條件選回去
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
    try {
        allEvents = flattenEvents(await api("GET", "/api/applications"));   // 向伺服器要全部申請（要登入才拿得到），再攤平成一個活動一筆
    } catch (error) {
        return handleError(error);
    }
    show("view-list");
    renderList();
}

// 依照篩選、搜尋、排列方式，把 allEvents 畫成清單（不用重新向伺服器要資料）
// 清單上一張卡片 = 一個活動（審核的單位）
function renderList() {
    // 待審核的排前面，已處理（核准 / 退件 / 取消）的排後面
    const pending = allEvents.filter(ev => ev.status === "pending");
    const done = allEvents.filter(ev => ev.status !== "pending");

    document.getElementById("pending-count").textContent = pending.length;
    document.getElementById("total-count").textContent = allEvents.length;

    // 狀態按鈕下面的數字：全部有幾個活動、每種狀態各有幾個
    filterBar.querySelectorAll("[data-count]").forEach(el => {
        const status = el.dataset.count;
        el.textContent = status === "all" ? allEvents.length : allEvents.filter(ev => ev.status === status).length;
    });

    // 依照篩選條件，只留下符合的活動
    const status = getChecked("status");                           // all / pending / approved / rejected / cancelled
    const expiry = getChecked("expiry");                           // all / active / expired
    const keyword = keywordInput.value.trim().toLowerCase();       // 搜尋框的文字（不分大小寫）
    const shown = [...pending, ...done].filter(ev => {
        const statusOk = status === "all" || ev.status === status;
        const expiryOk = expiry === "all" || (expiry === "expired") === isExpired(ev);
        const keywordOk = !keyword || searchText(ev).includes(keyword);
        return statusOk && expiryOk && keywordOk;                  // 條件都符合才顯示
    });

    const box = document.getElementById("admin-list");
    box.replaceChildren();                                         // 清空舊的卡片

    // 篩選區和清單中間的分隔線：「── 篩選結果 N 個活動 ──」（線是 CSS 畫的）
    const header = document.createElement("p");
    header.className = "list-header";
    header.textContent = `篩選結果 ${shown.length} 個活動`;
    box.appendChild(header);

    if (shown.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-msg";
        empty.textContent = "沒有符合條件的活動";
        box.appendChild(empty);
        return;
    }

    const mode = getChecked("group");                              // status / applicant / plate
    if (mode === "status") {
        shown.forEach(ev => box.appendChild(makeCard(ev)));       // 不分組：待審核在前
        return;
    }

    // 分組：同申請人或同車號放在一起，每一組包在一個有底色、有外框的區塊裡
    let groups = groupEvents(shown, mode);
    // 用車號搜尋時，只留下車號符合的組（一個活動有好幾台車時，其他車號的組就不會一起跑出來）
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
        count.textContent = `${group.events.length} 個活動`;
        title.append(icon, name, count);

        section.appendChild(title);
        group.events.forEach(ev => section.appendChild(makeCard(ev)));
        box.appendChild(section);
    });
}

// 搜尋用：把一個活動的申請人、Email、單位、活動名稱、單號、校區、車號接成一段文字
function searchText(ev) {
    return [ev.applicant, ev.email, ev.unit, ev.eventName, ev.id, ev.campus, ...ev.vehicles.map(v => v.plate)]
        .join(" ").toLowerCase();
}

// 產生一張清單卡片（一個活動）
function makeCard(ev) {
    const card = cloneTemplate("admin-item-template");
    card.href = `?id=${encodeURIComponent(ev.id)}&no=${ev.no}`;    // 點卡片 → 這張申請的詳細頁，並捲到這個活動
    fillKeys(card, {
        ...ev,
        eventCode: eventLabel(ev),                                 // 例如「UT-261201-01・活動 2」
        statusText: STATUS_TEXT[ev.status],
        date: formatDate(ev.eventDate),
        plates: ev.vehicles.map(v => v.plate).join("、") + `（${ev.vehicles.length} 輛）`,
    });
    card.querySelector(".status-badge").classList.add("status-" + ev.status);   // 狀態標籤的顏色
    card.querySelector(".expired-tag").hidden = !isExpired(ev);                  // 過期才顯示「已過期」
    return card;
}

// 把活動分組
//   applicant：同一個 Email 算同一個申請人（名字可能打錯字，Email 比較準）
//   plate：同一個車號一組；一個活動有好幾台車，就會同時出現在好幾組
function groupEvents(events, mode) {
    const groups = new Map();                                      // 組的代號 → { key, title, events }
    events.forEach(ev => {
        const keys = mode === "applicant" ? [ev.email.toLowerCase()] : ev.vehicles.map(v => v.plate);
        new Set(keys).forEach(key => {                             // Set：同一個活動不會在同一組出現兩次
            if (!groups.has(key)) {
                const title = mode === "applicant" ? `${ev.applicant}（${ev.email}）` : "車號 " + key;
                groups.set(key, { key, title, events: [] });
            }
            groups.get(key).events.push(ev);
        });
    });
    // 活動多的組排前面；每組裡面依活動日期排序
    return [...groups.values()]
        .sort((a, b) => b.events.length - a.events.length || a.title.localeCompare(b.title, "zh-Hant"))
        .map(group => ({ ...group, events: group.events.sort((a, b) => a.eventDate.localeCompare(b.eventDate)) }));
}


// ===== 畫面 3：詳細資料 =====

// 設定時間軸的某一步：state 是 done / current / locked / rejected，圖示和顏色由 CSS 決定
// box 是某個活動的卡片；step 是 submit / review / archive
function setStep(box, step, state, desc) {
    const li = box.querySelector(`[data-step="${step}"]`);
    li.className = "tl-step " + state;
    li.querySelector(".tl-desc").textContent = desc;
}

// 依照一個活動的狀態，設定它的三步簽核進度
function fillTimeline(box, app, ev) {
    setStep(box, "submit", "done", formatDateTime(app.submittedAt) + "（已完成）");
    if (ev.status === "pending") {
        setStep(box, "review", "current", "等待您的批准");
        setStep(box, "archive", "locked", "等待前置作業完成");
    } else if (ev.status === "approved") {
        setStep(box, "review", "done", formatDateTime(ev.reviewedAt) + " 已核准");
        setStep(box, "archive", "done", "已建檔，活動當日可進入校區");
    } else if (ev.status === "cancelled") {
        // 已取消：核准後才撤回 → 審核那步是完成；審核前就撤回 → 審核那步鎖住
        if (ev.reviewedAt) setStep(box, "review", "done", formatDateTime(ev.reviewedAt) + " 已核准");
        else setStep(box, "review", "locked", "申請人在審核前撤回");
        setStep(box, "archive", "rejected", formatDateTime(ev.cancelledAt) + " 申請人已撤回這個活動");
    } else {
        setStep(box, "review", "rejected", formatDateTime(ev.reviewedAt) + " 退件：" + ev.reviewNote);
        setStep(box, "archive", "locked", "這個活動已退件");
    }
}

// 顯示一張申請的詳細資料；focusNo：要捲到、標示出來的活動編號
async function showDetail(focusNo = currentNo) {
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

    // ① 申請人的資料（整張申請共用）
    fillKeys(document.getElementById("view-detail"), {
        ...app,
        title: app.applicant + " 的申請",
        idText: `單號：${app.id}・共 ${app.events.length} 個活動`,
        unitApplicant: app.unit + " / " + app.applicant,
        submittedText: formatDateTime(app.submittedAt),
        remark: app.remark || "（無）",
    });

    // ② 每個活動一張卡：活動資料、車輛、簽核進度、審核按鈕
    const box = document.getElementById("detail-events");
    box.replaceChildren();
    app.events.forEach(ev => {
        const card = cloneTemplate("detail-event-template");
        card.dataset.no = ev.no;                                   // 審核按鈕靠這個知道是第幾個活動
        fillKeys(card, {
            ...ev,
            eventTitle: `活動 ${ev.no}：${ev.eventName}`,
            statusText: STATUS_TEXT[ev.status],
            dateText: formatDate(ev.eventDate) + "（" + getWeekday(ev.eventDate) + "）" + (isExpired(ev) ? "・已過期" : ""),
            vehicleTitle: "車輛清單（" + ev.vehicles.length + " 輛）",
        });
        card.querySelector(".status-badge").classList.add("status-" + ev.status);

        const list = card.querySelector(".vehicle-lines");
        ev.vehicles.forEach(v => {
            const li = cloneTemplate("vehicle-line-template");
            fillKeys(li, { plate: v.plate, sub: `${v.owner}（${v.phone}）${v.entryTime} 進入` });
            list.appendChild(li);
        });

        fillTimeline(card, app, ev);
        card.querySelector(".review-actions").hidden = ev.status !== "pending";   // 只有待審核的活動才能審
        box.appendChild(card);
    });

    // ③ 簽名：只有 PNG 圖片格式才顯示
    const img = document.getElementById("detail-signature");
    const signature = app.signature || "";
    img.hidden = !signature.startsWith("data:image/png;base64,");
    document.getElementById("no-signature").hidden = !img.hidden;
    if (!img.hidden) img.src = signature;

    // ④ 從清單點進來的那個活動：外框亮起來，並捲到那裡
    const focused = focusNo && box.querySelector(`.detail-event[data-no="${focusNo}"]`);
    if (focused) {
        focused.classList.add("focused");
        focused.scrollIntoView({ block: "start" });
    }
}


// ===== 審核某個活動：status 是 "approved"（核准）或 "rejected"（退件） =====
async function review(no, status) {
    let note = "";
    if (status === "rejected") {
        note = prompt(`請輸入活動 ${no} 的退件原因：`);
        if (note === null) return;                                 // 按了「取消」
    } else if (!confirm(`確定核准活動 ${no}？（同一張申請的其他活動不受影響）`)) {
        return;
    }

    try {
        // 網址：/api/applications/單號/events/活動編號；空白的退件原因交給伺服器檢查
        const result = await api("PATCH", `/api/applications/${encodeURIComponent(currentId)}/events/${no}`, { status, note });
        showMailToasts(result.mails);                              // 右下角跳出寄給申請人和管理員的通知
    } catch (error) {
        handleError(error);
    }
    showDetail(no);                                                // 重新抓最新狀態，並停在剛剛審核的活動
}

// 審核按鈕是 JS 產生的（每個活動一組）→ 監聽外層（事件委派）
document.getElementById("detail-events").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-action]");
    if (!btn) return;
    review(Number(btn.closest(".detail-event").dataset.no), btn.dataset.action);
});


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
