// =================================================================
// data.js：查詢頁、管理員頁共用的「資料讀取」和「顯示小工具」
//
// 資料存在兩個地方：
//   1. assets/data/seed.json：3 筆預設示範資料（瀏覽器只能讀，不能改）
//   2. 瀏覽器的 localStorage：真正會被讀取、修改、刪除的那一份
// 第一次打開頁面時，會把 seed.json 複製一份進 localStorage，
// 之後所有的查詢、核准、刪除，都只操作 localStorage。
// =================================================================

// localStorage 裡存放申請資料用的名字（key）
// applyPage.js 也用同一個名字，兩邊的資料才會存在同一個地方
const STORAGE_KEY = "parkingApplications";

// 預設資料檔案的位置
const SEED_URL = "../assets/data/seed.json";

// 預設資料的版本：⚠️ 每次修改 seed.json，就把這裡改成新的日期（或任何不一樣的文字）
// 已經開過網站的瀏覽器（例如老師的電腦）發現版本不一樣，就會自動換成新的預設資料，
// 不用請對方清除暫存資料；對方自己送出的申請會保留
const SEED_VERSION = "2026-12-23";

// 以前版本的預設資料單號（那時候還沒有記錄 seedIds）：更新時要把這些舊的示範資料拿掉
const LEGACY_SEED_IDS = ["UT-261120-01", "UT-261121-01", "UT-261122-01", "UT-261201-01"];


// 從 localStorage 讀出申請清單（陣列）
// localStorage 只能存「文字」，所以讀出來要用 JSON.parse 把文字轉回陣列
function readStorage() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];   // 沒有資料時會得到 null，用 || [] 改成空陣列
    } catch {
        return [];                                                    // 資料被改壞、轉不回陣列時，當作沒有資料，頁面才不會整個壞掉
    }
}


// 讀取全部申請（查詢頁、管理員頁都從這裡拿資料）
// async：代表這個函式裡有「需要等待」的動作（讀取檔案），所以呼叫時要寫 await loadAll()
async function loadAll() {
    let list = readStorage();

    // 還沒載入過預設資料，或載入的是舊版本 → 讀取 seed.json，放到清單最前面
    // seedLoaded 記的是載入的版本；以前存的是 "yes"，和 SEED_VERSION 不一樣，所以也會更新
    if (localStorage.getItem("seedLoaded") !== SEED_VERSION) {
        try {
            // cache: "no-cache"：每次都問伺服器有沒有新版，不直接用瀏覽器存著的舊檔案
            const res = await fetch(SEED_URL, { cache: "no-cache" });   // fetch：去拿 seed.json 這個檔案；await：等它拿到
            const seed = await res.json();                         // 把檔案內容（JSON 文字）轉成陣列

            // 拿掉舊的預設資料（上次載入的那幾筆 + 這次要放進去的單號），使用者自己送出的留著
            let oldIds;
            try {
                oldIds = JSON.parse(localStorage.getItem("seedIds")) || LEGACY_SEED_IDS;
            } catch {
                oldIds = LEGACY_SEED_IDS;
            }
            const removeIds = new Set([...oldIds, ...seed.map(app => app.id)]);
            list = list.filter(app => !removeIds.has(app.id));

            list = [...seed, ...list];                             // ... 會把陣列攤開：預設資料在前、使用者送出的在後
            saveAll(list);
            localStorage.setItem("seedLoaded", SEED_VERSION);      // 記下載入的版本：版本沒變就不會再載入一次
            localStorage.setItem("seedIds", JSON.stringify(seed.map(app => app.id)));   // 記下哪幾筆是預設資料
        } catch {
            console.warn("讀不到 seed.json：請確認是用 Live Server 開啟網頁，而不是直接雙擊檔案");
        }
    }
    return list.map(normalizeApp);                                 // 讀到舊格式就轉成新格式（兩層：申請 → 活動）
}

// 舊格式 → 新格式：以前一筆申請只有一個活動（eventName、eventDate、status 放在最外層）
// 轉換方式：同一個校區的車放進同一個活動，狀態、審核紀錄照抄（和 server.js 的 normalizeApp 一樣）
function normalizeApp(app) {
    if (Array.isArray(app.events)) return app;                     // 已經是新格式 → 不用轉
    const byCampus = new Map();                                    // 校區 → 這個校區的車
    (app.vehicles || []).forEach(v => {
        const campus = v.campus || app.campus || "";
        if (!byCampus.has(campus)) byCampus.set(campus, []);
        byCampus.get(campus).push({ plate: v.plate, owner: v.owner, phone: v.phone, entryTime: v.entryTime });
    });
    return {
        id: app.id, applicant: app.applicant, unit: app.unit, email: app.email,
        remark: app.remark || "", signature: app.signature || "", submittedAt: app.submittedAt,
        events: [...byCampus].map(([campus, vehicles], i) => ({
            no: i + 1, eventName: app.eventName, eventDate: app.eventDate, campus,
            status: app.status, reviewedAt: app.reviewedAt ?? null,
            reviewNote: app.reviewNote || "", cancelledAt: app.cancelledAt ?? null,
            vehicles,
        })),
    };
}


// 把整份申請清單存回 localStorage
// localStorage 只能存文字，所以用 JSON.stringify 把陣列轉成文字
function saveAll(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}


// 清除暫存資料：申請頁右上角的按鈕會呼叫；也可以在 F12 的 Console 輸入 resetData()，再按 F5
// 清掉之後重新從 seed.json 載入預設資料（自己送出的申請也會一起清掉）
// （只是改了 seed.json 的話不用這樣做，改 SEED_VERSION 就好）
function resetData() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("seedLoaded");
    localStorage.removeItem("seedIds");
    localStorage.removeItem("mailLog");                            // 寄信紀錄也一起清掉
    console.log("已重置，請按 F5 重新整理，會重新從 seed.json 載入預設資料");
}


// ===== 顯示用小工具 =====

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
    return value ? value.replaceAll("-", "/") : "";                // 沒有日期就回傳空字串
}

// 日期 → 星期：2026-12-05 → 星期六
// getDay() 會回傳 0～6（0 是星期日），用這個數字去陣列裡拿對應的字
function getWeekday(value) {
    return "星期" + ["日", "一", "二", "三", "四", "五", "六"][new Date(value + "T00:00").getDay()];
}

// 時間格式：2026-11-20T08:00:00.000Z → 11/20 16:00（自動換成台灣時間）
function formatDateTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, "0");                   // 補零：5 → "05"
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 把資料填進畫面：找出容器裡所有 data-key="xxx" 的元素，填入 data.xxx 的值
// 用 textContent 填，就算資料裡有 <script> 也只會當成文字顯示，不會被執行（防 XSS 攻擊）
function fillKeys(container, data) {
    container.querySelectorAll("[data-key]").forEach(el => {
        el.textContent = data[el.dataset.key] ?? "";               // ?? ""：沒有這個資料就填空白，不會顯示 undefined
    });
}

// 複製模具：拿到 <template id="..."> 裡的第一個元素的複製品
function cloneTemplate(id) {
    return document.getElementById(id).content.cloneNode(true).firstElementChild;
}


// ===== 防止一直猜：錯太多次就暫停一段時間 =====
// 查詢頁的「電話後三碼」只有 1000 種可能、管理員密碼也可能被一直猜，
// 所以連續錯 5 次，就要等 60 秒才能再試。
// name 用來區分是哪一種嘗試，例如 "login"（管理員登入）、"lookup"（查詢）
// ⚠️ 這些紀錄存在瀏覽器裡，有心人可以清掉；正式系統要在後端限制次數
const MAX_TRIES = 5;                                               // 最多錯幾次
const LOCK_SECONDS = 60;                                           // 鎖住幾秒

// 還要等幾秒才能再試？回傳 0 代表現在可以試
function lockRemaining(name) {
    const until = Number(localStorage.getItem(name + "LockUntil")) || 0;   // 鎖到什麼時候（毫秒）
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));           // Date.now()：現在時間（毫秒）
}

// 記錄錯一次；錯滿 MAX_TRIES 次就鎖住
function recordFailure(name) {
    const tries = (Number(localStorage.getItem(name + "Tries")) || 0) + 1;
    if (tries >= MAX_TRIES) {
        localStorage.setItem(name + "LockUntil", Date.now() + LOCK_SECONDS * 1000);
        localStorage.setItem(name + "Tries", 0);                   // 鎖住後重新計算次數
    } else {
        localStorage.setItem(name + "Tries", tries);
    }
}

// 成功了 → 把錯誤次數歸零
function clearFailures(name) {
    localStorage.removeItem(name + "Tries");
}


// ===== 日期小工具 =====

// 今天的日期，格式和 eventDate 一樣：2026-12-02（用電腦的時區，不是國際標準時間）
function todayString() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// 活動是否已經過了？活動日期比今天早 → 已過期（活動當天還不算過期）
// 這種「年-月-日」格式的文字，可以直接用 < 比較先後；傳入一個活動（或攤平後的一筆）
function isExpired(ev) {
    return ev.eventDate < todayString();
}
