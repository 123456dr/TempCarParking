// =================================================================
// adminPage.js：管理員頁
//
// 這一頁有三個畫面，同一時間只會顯示一個：
//   1. 登入畫面（view-login）：還沒登入時
//   2. 申請清單（view-list）：登入後，網址沒有 ?id=
//   3. 詳細資料（view-detail）：登入後，網址有 ?id=單號（&no=活動編號：直接捲到那個活動）
//
// 申請清單裡有兩個分頁：
//   申請審核：一個活動一張卡片，可搜尋、篩選、分組
//   停車名冊：選一天或一段日期，一台車一列的表格，可列印、匯出 Excel（CSV）
//
// 一張申請可以有好幾個活動，審核是「以活動為單位」：
//   清單：一個活動一張卡片（同一張申請的活動會分開列出）
//   詳細頁：整張申請的資料 + 每個活動各自的車輛、簽核進度、核准 / 退件按鈕
// =================================================================


// ===== 管理員帳號 =====
// 程式裡不存放密碼本身，只存放「密碼經過 PBKDF2 運算後的結果」（稱為雜湊值）。
//   - 同樣的密碼永遠算出同樣的結果，但無法從結果反推回密碼
//   - salt（鹽）：一串隨機值，混進密碼一起算，讓別人無法用事先算好的表格查密碼
//   - iterations（次數）：重複運算 31 萬次，讓猜密碼的人每猜一次都要花很多時間
const ADMIN_AUTH = {
    user: "admin",
    salt: "868718e20252e9b6236e32742e61a596",
    iterations: 310000,
    hash: "3bb1dbb3fe05fd4518bc4c25922074d794f1e2be3d676b7f45658a725909427a",
};

// 登入後多久自動登出（分鐘）
const SESSION_MINUTES = 30;

// 讀取網址裡的 ?id=...
// 例如 adminPage.html?id=UT-261120-01 → "UT-261120-01"；沒有的話是 null
const params = new URLSearchParams(location.search);
const currentId = params.get("id");
const currentNo = Number(params.get("no")) || null;                 // 從清單點進來的是第幾個活動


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

// 示範用：點到帳號或密碼任一欄，就自動帶入預設的帳號密碼（不會自動登入，還是要自己按「登入」）
// 欄位裡的 placeholder 也寫著 admin / aaa，老師或組員一看就知道怎麼登入
function fillDemoLogin() {
    const user = document.getElementById("login-user");
    const pass = document.getElementById("login-pass");
    if (user.value || pass.value) return;                          // 已經自己輸入了 → 不覆蓋
    user.value = "admin";
    pass.value = "aaa";
}
document.getElementById("login-user").addEventListener("focus", fillDemoLogin);
document.getElementById("login-pass").addEventListener("focus", fillDemoLogin);

// 按下「登出」
document.getElementById("btn-logout").addEventListener("click", () => {
    sessionStorage.removeItem("adminLoginAt");                     // 移除登入時間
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
    allEvents = flattenEvents(await loadAll());                    // 讀取全部申請，再攤平成一個活動一筆
    show("view-list");
    renderList();
    restoreRoster();
    renderRoster();
    showTab(sessionStorage.getItem("adminTab") || "review");       // 回到上次看的分頁
}


// ===== 分頁：申請審核 / 停車名冊 =====
function showTab(name) {
    document.querySelectorAll(".admin-tabs [data-tab]").forEach(btn => {
        const selected = btn.dataset.tab === name;
        btn.setAttribute("aria-selected", selected);               // 選中的分頁底下有一條線（CSS）
        document.getElementById("tab-" + btn.dataset.tab).hidden = !selected;
    });
    sessionStorage.setItem("adminTab", name);
}

document.querySelector(".admin-tabs").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-tab]");
    if (btn) showTab(btn.dataset.tab);
});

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


// ===== 停車名冊：選日期 → 一台車一列的表格，可列印、匯出 Excel =====
// 給負責單位（警衛室、停車場）用：當天有哪些車會進來、幾點、哪個校區，一眼看完、方便抄寫

const rosterBar = document.getElementById("roster-bar");
const rosterFrom = document.getElementById("roster-from");
const rosterTo = document.getElementById("roster-to");
const rosterCampus = document.getElementById("roster-campus");
const rosterStatus = document.getElementById("roster-status");

// Date → "2026-12-18"（用電腦的時區，不用 toISOString，不然台灣早上 8 點前會變成前一天）
function toDateValue(date) {
    const pad = n => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// "2026-12-18" 加減幾天
function addDays(value, days) {
    const date = new Date(value + "T00:00");
    date.setDate(date.getDate() + days);
    return toDateValue(date);
}

function rosterMode() {
    return rosterBar.querySelector('input[name="roster-mode"]:checked').value;   // day / range
}

// 目前選的日期範圍：單日模式時，開始和結束是同一天；選反了就自動對調
function rosterRange() {
    const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value);   // 年份打錯（例如 5 位數）就當作沒填
    const from = valid(rosterFrom.value) ? rosterFrom.value : toDateValue(new Date());
    let to = rosterMode() === "range" && valid(rosterTo.value) ? rosterTo.value : from;
    return from <= to ? [from, to] : [to, from];
}

// 名冊的資料：符合日期、校區、狀態的活動 → 攤平成「一台車一列」，依日期、校區、時間、車號排序
function rosterRows() {
    const [from, to] = rosterRange();
    const campus = rosterCampus.value;
    const statuses = rosterStatus.value === "all" ? null : rosterStatus.value.split(",");
    return allEvents
        .filter(ev => ev.eventDate >= from && ev.eventDate <= to)          // 日期是 yyyy-mm-dd，可以直接比大小
        .filter(ev => campus === "all" || ev.campus === campus)
        .filter(ev => !statuses || statuses.includes(ev.status))
        .flatMap(ev => ev.vehicles.map(v => ({ ...v, ev })))
        .sort((a, b) => a.ev.eventDate.localeCompare(b.ev.eventDate)
            || a.ev.campus.localeCompare(b.ev.campus, "zh-Hant")
            || a.entryTime.localeCompare(b.entryTime)
            || a.plate.localeCompare(b.plate));
}

// 表格的欄位：標題、從一列資料拿值的方法
const ROSTER_COLUMNS = [
    { title: "日期", get: r => `${formatDate(r.ev.eventDate)}（${getWeekday(r.ev.eventDate).slice(2)}）` },
    { title: "校區", get: r => r.ev.campus },
    { title: "進入時間", get: r => r.entryTime },
    { title: "車號", get: r => r.plate, className: "col-plate" },
    { title: "車主", get: r => r.owner },
    { title: "車主電話", get: r => r.phone },
    { title: "活動名稱", get: r => r.ev.eventName },
    { title: "申請單位", get: r => r.ev.unit },
    { title: "申請人", get: r => r.ev.applicant },
    { title: "單號", get: r => eventLabel(r.ev) },
    { title: "狀態", get: r => STATUS_TEXT[r.ev.status] },
];

function renderRoster() {
    const [from, to] = rosterRange();
    const rows = rosterRows();
    const box = document.getElementById("roster-result");
    box.replaceChildren();

    // 分隔線上的文字：「2026/12/18（星期五）共 3 輛車」
    const dayText = value => `${formatDate(value)}（${getWeekday(value)}）`;
    document.getElementById("roster-summary").textContent =
        (from === to ? dayText(from) : `${dayText(from)} 至 ${dayText(to)}`) + `・共 ${rows.length} 輛車`;

    if (rows.length === 0) {
        const empty = document.createElement("div");
        empty.className = "card roster-empty";
        empty.textContent = "這段期間沒有符合條件的停車資料";
        // 幫忙找「下一個有資料的日子」，按一下就跳過去
        const next = nextRosterDate(to);
        if (next) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn-outline-sm";
            btn.textContent = `跳到下一個有停車的日子：${dayText(next)}`;
            btn.addEventListener("click", () => {
                rosterFrom.value = next;
                if (rosterMode() === "range") rosterTo.value = addDays(next, 6);
                saveRoster();
                renderRoster();
            });
            empty.append(document.createElement("br"), btn);
        }
        box.appendChild(empty);
        return;
    }

    const table = document.createElement("table");
    table.className = "roster-table";
    const headRow = table.createTHead().insertRow();
    ["#", ...ROSTER_COLUMNS.map(col => col.title)].forEach(title => {
        const th = document.createElement("th");
        th.textContent = title;
        headRow.appendChild(th);
    });

    const body = table.createTBody();
    let lastDate = "";
    let no = 0;
    rows.forEach(row => {
        // 日期範圍：換到新的一天時，先插一列「2026/12/18（星期五） 3 輛」
        if (from !== to && row.ev.eventDate !== lastDate) {
            lastDate = row.ev.eventDate;
            no = 0;
            const dayRow = body.insertRow();
            dayRow.className = "roster-day-row";
            const cell = dayRow.insertCell();
            cell.colSpan = ROSTER_COLUMNS.length + 1;
            cell.textContent = dayText(lastDate);
            const count = document.createElement("span");
            count.className = "day-count";
            count.textContent = `${rows.filter(r => r.ev.eventDate === lastDate).length} 輛`;
            cell.appendChild(count);
        }

        const tr = body.insertRow();
        const noCell = tr.insertCell();
        noCell.className = "col-no";
        noCell.dataset.label = "#";
        noCell.textContent = ++no;

        ROSTER_COLUMNS.forEach(col => {
            const td = tr.insertCell();
            td.dataset.label = col.title;                          // 手機版用：顯示在每一格前面的欄位名稱
            if (col.className) td.className = col.className;
            if (col.title === "單號") {                            // 單號可以點 → 打開那張申請的詳細頁
                const link = document.createElement("a");
                link.href = `?id=${encodeURIComponent(row.ev.id)}&no=${row.ev.no}`;
                link.textContent = col.get(row);
                td.appendChild(link);
            } else if (col.title === "狀態") {
                const badge = document.createElement("span");
                badge.className = "status-badge status-" + row.ev.status;
                badge.textContent = col.get(row);
                td.appendChild(badge);
            } else {
                td.textContent = col.get(row);                     // 使用者輸入的資料 → 一律用 textContent
            }
        });
    });

    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    wrap.appendChild(table);
    box.appendChild(wrap);
}

// 從某一天之後，找第一個有符合條件資料的日子（找不到就回傳 null）
function nextRosterDate(after) {
    const campus = rosterCampus.value;
    const statuses = rosterStatus.value === "all" ? null : rosterStatus.value.split(",");
    const dates = allEvents
        .filter(ev => ev.eventDate > after)
        .filter(ev => campus === "all" || ev.campus === campus)
        .filter(ev => !statuses || statuses.includes(ev.status))
        .map(ev => ev.eventDate)
        .sort();
    return dates[0] || null;
}

// 匯出 CSV：Excel 可以直接打開（開頭加 BOM，中文才不會變亂碼）
function exportRoster() {
    const rows = rosterRows();
    if (rows.length === 0) return alert("這段期間沒有資料可以匯出");

    // 一格的內容：有逗號、引號、換行時要用引號包起來；
    // 開頭是 = + - @ 的文字前面加 '，避免被 Excel 當成公式執行（CSV 注入）
    const cell = value => {
        let text = String(value ?? "");
        if (/^[=+\-@]/.test(text)) text = "'" + text;
        return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    // 電話 0912345678 這種純數字，Excel 會把開頭的 0 吃掉 → 用 ="0912345678" 讓它當文字
    const phone = value => /^0\d+$/.test(value) ? `="${value}"` : cell(value);

    const lines = [
        ["序號", ...ROSTER_COLUMNS.map(col => col.title)].map(cell).join(","),
        ...rows.map((row, i) => [
            i + 1,
            ...ROSTER_COLUMNS.map(col => col.title === "車主電話" ? phone(col.get(row)) : cell(col.get(row))),
        ].join(",")),
    ];

    const [from, to] = rosterRange();
    const fileName = `臨時停車名冊_${from === to ? from : from + "_至_" + to}.csv`;
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();                                                  // 假裝點一下連結 → 瀏覽器開始下載
    URL.revokeObjectURL(link.href);
}

// 記住名冊的設定（換頁、看完詳細資料回來時還在）
function saveRoster() {
    sessionStorage.setItem("roster", JSON.stringify({
        mode: rosterMode(), from: rosterFrom.value, to: rosterTo.value,
        campus: rosterCampus.value, status: rosterStatus.value,
    }));
}

function restoreRoster() {
    let saved = {};
    try {
        saved = JSON.parse(sessionStorage.getItem("roster")) || {};
    } catch {
        saved = {};
    }
    const today = toDateValue(new Date());
    rosterBar.querySelector(`input[name="roster-mode"][value="${saved.mode === "range" ? "range" : "day"}"]`).checked = true;
    rosterFrom.value = saved.from || today;
    rosterTo.value = saved.to || addDays(rosterFrom.value, 6);   // 日期範圍預設一週
    if (saved.campus) rosterCampus.value = saved.campus;
    if (saved.status) rosterStatus.value = saved.status;
    rosterBar.classList.toggle("is-range", rosterMode() === "range");
}

// 工具列任何設定改了 → 重新產生表格
rosterBar.addEventListener("change", () => {
    if (rosterMode() === "range" && rosterTo.value < rosterFrom.value) rosterTo.value = rosterFrom.value;
    rosterBar.classList.toggle("is-range", rosterMode() === "range");   // 範圍模式才顯示結束日期
    saveRoster();
    renderRoster();
});

// 前一天 / 後一天 / 今天
function moveRoster(days) {
    rosterFrom.value = days === 0 ? toDateValue(new Date()) : addDays(rosterRange()[0], days);
    if (rosterMode() === "range") rosterTo.value = addDays(rosterFrom.value, 6);
    saveRoster();
    renderRoster();
}
document.getElementById("roster-prev").addEventListener("click", () => moveRoster(-1));
document.getElementById("roster-next").addEventListener("click", () => moveRoster(1));
document.getElementById("roster-today").addEventListener("click", () => moveRoster(0));

// 點日期框任何地方都直接打開日曆（不用剛好點到右邊的小圖示）；鍵盤輸入一樣可以用
document.addEventListener("click", (event) => {
    if (!event.target.matches(".date-input")) return;
    try {
        event.target.showPicker();
    } catch {
        // 比較舊的瀏覽器沒有 showPicker → 維持原本的用法
    }
});

document.getElementById("roster-export").addEventListener("click", exportRoster);
document.getElementById("roster-print").addEventListener("click", () => window.print());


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
    // 在全部申請中，找出單號和網址相同的那一筆
    const app = (await loadAll()).find(item => item.id === currentId);
    if (!app) {
        alert("找不到這筆申請，可能單號有誤");
        return location.replace("adminPage.html");                 // 回到清單（replace：不留在「上一頁」紀錄裡）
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
        card.dataset.date = ev.eventDate;                          // 修改日期時，輸入框先放原本的日期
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

        // 待審核、已核准的活動，管理員可以改日期（退件、取消的不行）
        card.querySelector("[data-edit-date]").hidden = !["pending", "approved"].includes(ev.status);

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
    if (!isLoggedIn()) return start();                             // 登入已過期 → 回到登入畫面

    let note = "";                                                 // 退件原因
    if (status === "rejected") {
        note = prompt(`請輸入活動 ${no} 的退件原因：`);             // 跳出輸入框
        if (note === null) return;                                 // 按了「取消」
        if (!note.trim()) return alert("退件一定要填寫原因");
    } else if (!confirm(`確定核准活動 ${no}？（同一張申請的其他活動不受影響）`)) {
        return;                                                    // 核准前再確認一次，按取消就不做
    }

    const list = await loadAll();
    const app = list.find(item => item.id === currentId);
    const ev = app && app.events.find(item => item.no === no);    // 這張申請的第幾個活動

    // 審核前再檢查一次：這個活動可能剛好被申請人撤回，或已經在其他分頁審核過了
    if (!ev || ev.status !== "pending") {
        alert("這個活動已審核過或已被申請人撤回，畫面將更新");
        return showDetail(no);
    }

    // ev 就是 list 裡面那個物件本身，所以改 ev，list 也一起改了
    ev.status = status;
    ev.reviewedAt = new Date().toISOString();                      // 記錄審核時間
    ev.reviewNote = note.trim();
    saveAll(list);                                                 // 整份存回 localStorage

    // 模擬寄信：審核結果同時寄給申請人和管理員（mail.js）
    const approved = status === "approved";
    sendMail(status, [app.email, ADMIN_EMAIL],
        `【臨時停車申請】活動${approved ? "已核准" : "已退件"}（單號 ${app.id}・活動 ${ev.no}）`, [
            `${app.applicant} 您好：`,
            approved ? "以下活動已審核通過，活動當日請依登記的時間進入校區。" : `以下活動已退件，原因：${ev.reviewNote}`,
            "",
            ...appSummary(app, [ev]),
            "",
            "（同一張申請的其他活動會分開審核；此信同時寄給管理員留存）",
        ]);
    showDetail(no);                                                // 重新顯示最新狀態，並停在剛剛審核的活動
}

// ===== 管理員修改某個活動的日期 =====
// 例如申請人打電話說活動延期：改好後寄信通知申請人和管理員
// 管理員不受「2 個工作天前申請」的限制，但同一台車不能在同一天、同一個校區重複登記
async function changeDate(no, newDate) {
    if (!isLoggedIn()) return start();                             // 登入已過期 → 回到登入畫面

    const list = await loadAll();
    const app = list.find(item => item.id === currentId);
    const ev = app && app.events.find(item => item.no === no);
    if (!ev || !["pending", "approved"].includes(ev.status)) {
        alert("這個活動已退件或已被申請人撤回，不能再修改日期，畫面將更新");
        return showDetail(no);
    }
    if (!newDate || newDate === ev.eventDate) return showDetail(no);   // 沒改 → 直接收起來

    // 檢查：同一台車在新的日期、同一個校區，是不是已經有其他有效的登記
    const plates = ev.vehicles.map(v => v.plate);
    const clash = flattenEvents(list).find(other =>
        !(other.id === app.id && other.no === no)                  // 跳過自己
        && other.eventDate === newDate && other.campus === ev.campus
        && ["pending", "approved"].includes(other.status)
        && other.vehicles.some(v => plates.includes(v.plate)));
    if (clash) {
        return alert(`同一台車在 ${formatDate(newDate)} 已經登記過${ev.campus}（${eventLabel(clash)}），不能改到這一天`);
    }

    if (!confirm(`確定把活動 ${no} 的日期從 ${formatDate(ev.eventDate)} 改成 ${formatDate(newDate)}？\n（會寄信通知申請人）`)) return;

    const oldDate = ev.eventDate;
    ev.eventDate = newDate;                                        // ev 就是 list 裡的物件，改它 list 也跟著改
    ev.dateChangedAt = new Date().toISOString();                   // 記錄修改時間（之後查得到）
    saveAll(list);

    sendMail("dateChanged", [app.email, ADMIN_EMAIL],
        `【臨時停車申請】活動日期已調整（單號 ${app.id}・活動 ${ev.no}）`, [
            `${app.applicant} 您好：`,
            `管理員已將以下活動的日期從 ${formatDate(oldDate)} 調整為 ${formatDate(newDate)}（${getWeekday(newDate)}），審核狀態不變。`,
            "",
            ...appSummary(app, [ev]),
            "",
            "如日期有誤，請與總務處聯繫（此信同時寄給管理員留存）",
        ]);
    showDetail(no);                                                // 重新顯示，停在剛剛改的活動
}

// 審核按鈕、修改日期按鈕都是 JS 產生的（每個活動一組）→ 監聽外層（事件委派）
const detailEvents = document.getElementById("detail-events");

detailEvents.addEventListener("click", (event) => {
    const card = event.target.closest(".detail-event");
    if (!card) return;
    const no = Number(card.dataset.no);
    const form = card.querySelector(".date-edit");

    if (event.target.closest("[data-action]")) {                   // 核准 / 退件
        review(no, event.target.closest("[data-action]").dataset.action);
    } else if (event.target.closest("[data-edit-date]")) {         // 修改日期 → 打開日期輸入框
        form.hidden = false;
        card.querySelector(".date-row").hidden = true;
        form.querySelector("input").value = card.dataset.date;
        form.querySelector("input").focus();
    } else if (event.target.closest("[data-cancel-date]")) {       // 取消 → 收起來
        form.hidden = true;
        card.querySelector(".date-row").hidden = false;
    }
});

// 按「儲存」（表單送出）
detailEvents.addEventListener("submit", (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    const card = event.target.closest(".detail-event");
    changeDate(Number(card.dataset.no), event.target.querySelector("input").value);
});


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
