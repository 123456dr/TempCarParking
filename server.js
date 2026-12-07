// =================================================================
// server.js：部署 DEMO 版的小型伺服器（只用 Node.js 內建功能，不需要 npm install）
//
// 啟動方式：在專案資料夾打開終端機，輸入
//     node server.js
// 然後用瀏覽器開啟 http://localhost:3000
//
// 這支程式做三件事：
//   1. 把 html / css / js 等網頁檔案傳給瀏覽器（取代 Live Server）
//   2. 從 .env 讀取管理員帳密，登入檢查在這裡做（瀏覽器看不到密碼）
//   3. 把申請資料讀寫到 assets/data/seed.json（取代 localStorage；全部資料只有這一份）
// =================================================================

const http = require("http");                                      // 建立網站伺服器
const fs = require("fs");                                          // 讀寫檔案
const path = require("path");                                      // 組合檔案路徑
const crypto = require("crypto");                                  // 產生亂數、比對密碼

const ROOT = __dirname;                                            // 這支程式所在的資料夾 = 專案資料夾
const DATA_FILE = path.join(ROOT, "assets", "data", "seed.json");  // 全部申請資料只有這一份：預設資料 + 之後送出的申請
const MAIL_FILE = path.join(ROOT, "data", "mail-log.json");       // 模擬寄信的紀錄（不會真的寄出）


// ===== 1. 讀取 .env =====
// .env 每一行的格式是「名稱=值」，例如 ADMIN_USER=admin
// 讀進來後放到 process.env，程式就能用 process.env.ADMIN_USER 拿到
function loadEnv() {
    const file = path.join(ROOT, ".env");
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;         // 空行、# 開頭的註解跳過
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        const key = trimmed.slice(0, eq).trim();
        const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");   // 去掉前後的引號
        if (!(key in process.env)) process.env[key] = value;
    }
}
loadEnv();

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_USER = process.env.ADMIN_USER;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@example.com";   // 管理員收通知的信箱（模擬）

if (!ADMIN_USER || !ADMIN_PASSWORD) {
    console.error("找不到管理員帳密：請把 .env.example 複製一份改名為 .env，並填入 ADMIN_USER 和 ADMIN_PASSWORD");
    process.exit(1);
}

// node server.js --reset：清掉寄信紀錄（data/mail-log.json）
// 申請資料就是 seed.json 本身，要改資料直接編輯 seed.json，存檔後重新整理網頁就會看到
if (process.argv.includes("--reset")) {
    if (fs.existsSync(MAIL_FILE)) fs.unlinkSync(MAIL_FILE);
    console.log("已清除寄信紀錄");
}


// ===== 2. 讀寫申請資料 =====

// 讀取全部申請（直接讀 assets/data/seed.json）
function readData() {
    if (!fs.existsSync(DATA_FILE)) return [];                      // 檔案不存在 → 當作沒有資料
    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));     // 每次都重新讀檔：手動改 seed.json 後馬上生效
    } catch {
        console.error("assets/data/seed.json 格式錯誤（可能少了逗號或括號），暫時當作沒有資料");
        return [];
    }
}

// 存回全部申請（null, 4 = 排版成好讀的格式，打開檔案就看得懂）
function writeData(list) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 4), "utf8");
}

// 今天的日期，格式和 eventDate 一樣，例如 2026-12-07（用電腦本地時間）
function todayString() {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}


// ===== 模擬寄信：不會真的寄出，而是把每一封信記錄到 data/mail-log.json =====

const STATUS_LABEL = { pending: "待審核", approved: "已核准", rejected: "已退件", cancelled: "已取消申請" };

// 信件裡的申請摘要（每一行是陣列的一個元素，存成 JSON 時比較好讀）
function appSummary(app) {
    return [
        `申請單號：${app.id}`,
        `申請狀態：${STATUS_LABEL[app.status]}`,
        `申請人：${app.applicant}（${app.unit}）`,
        `活動名稱：${app.eventName}`,
        `活動日期：${app.eventDate}`,
        `停車校區：${app.campus}`,
        "車輛：",
        ...app.vehicles.map(v => `  ${v.plate}　車主 ${v.owner}　${v.entryTime} 進入`),
    ];
}

// 寄一封信 = 在 mail-log.json 加一筆紀錄，並在終端機印出一行
function sendMail(type, to, subject, lines) {
    let mails = [];
    try {
        mails = JSON.parse(fs.readFileSync(MAIL_FILE, "utf8"));
    } catch {
        mails = [];                                                // 還沒有紀錄檔，或格式壞掉 → 從空的開始
    }
    mails.push({
        id: "MAIL-" + String(mails.length + 1).padStart(4, "0"),
        sentAt: new Date().toISOString(),
        type,                                                      // submitted / cancelled / approved / rejected
        to,                                                        // 收件人（陣列）
        subject,
        body: lines,
    });
    fs.mkdirSync(path.dirname(MAIL_FILE), { recursive: true });
    fs.writeFileSync(MAIL_FILE, JSON.stringify(mails, null, 4), "utf8");
    console.log(`[模擬寄信] ${to.join(", ")}：${subject}`);
}


// ===== 3. 登入與防止一直猜 =====

const SESSION_MINUTES = 30;                                        // 登入後多久自動登出
const sessions = new Map();                                        // 登入憑證 → 到期時間（存在伺服器記憶體，重啟伺服器就全部登出）

const MAX_TRIES = 5;                                               // 最多錯幾次
const LOCK_SECONDS = 60;                                           // 錯滿之後鎖幾秒
const failures = new Map();                                        // "種類:IP" → { tries, lockUntil }

// 還要等幾秒才能再試？0 = 現在可以試
function lockRemaining(key) {
    const f = failures.get(key);
    if (!f || !f.lockUntil) return 0;
    return Math.max(0, Math.ceil((f.lockUntil - Date.now()) / 1000));
}

// 記錄錯一次，錯滿就鎖住
function recordFailure(key) {
    const f = failures.get(key) || { tries: 0, lockUntil: 0 };
    f.tries++;
    if (f.tries >= MAX_TRIES) {
        f.tries = 0;
        f.lockUntil = Date.now() + LOCK_SECONDS * 1000;
    }
    failures.set(key, f);
}

// 安全地比對兩段文字：不管第幾個字不一樣，花的時間都一樣，別人無法從回應速度猜出密碼
function safeEqual(a, b) {
    const hashA = crypto.createHash("sha256").update(String(a)).digest();
    const hashB = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(hashA, hashB);
}

// 這個請求有沒有帶著有效的登入憑證？
function isAdmin(req) {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const expiresAt = sessions.get(token);
    if (!expiresAt) return false;
    if (Date.now() > expiresAt) {                                  // 超過 30 分鐘 → 失效
        sessions.delete(token);
        return false;
    }
    return true;
}


// ===== 4. 檢查與工具 =====

const PLATE_RE = /^[A-Z0-9]{2,4}-[A-Z0-9]{2,4}$/;                  // 車號：ABC-1234
const PHONE_RE = /^09\d{2}-?\d{6}$/;                               // 手機：0912-345678
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;                             // 日期：2026-12-05
const TIME_RE = /^\d{2}:\d{2}$/;                                   // 時間：08:30
const CAMPUSES = ["博愛校區", "天母校區"];

// 文字欄位：一定要是文字、去掉前後空白、不能空白、不能太長
function cleanText(value, max = 100) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    return text && text.length <= max ? text : null;
}

// 今天到活動日之間有幾個工作天（不含今天和活動當天，跳過六日）
function countWorkdays(start, end) {
    let count = 0;
    const day = new Date(start);
    day.setDate(day.getDate() + 1);
    while (day < end) {
        if (day.getDay() !== 0 && day.getDay() !== 6) count++;
        day.setDate(day.getDate() + 1);
    }
    return count;
}

// 檢查申請資料；全部正確就回傳整理好的資料，有錯就回傳錯誤訊息（文字）
// 前端已經檢查過一次，但前端的檢查可以被 F12 繞過，所以伺服器一定要再檢查一次
function validateApplication(body) {
    const app = {
        applicant: cleanText(body.applicant, 50),
        unit: cleanText(body.unit, 50),
        eventDate: cleanText(body.eventDate, 10),
        email: cleanText(body.email, 100),
        eventName: cleanText(body.eventName, 100),
        campus: cleanText(body.campus, 10),
        remark: typeof body.remark === "string" ? body.remark.trim().slice(0, 500) : "",
        signature: typeof body.signature === "string" ? body.signature : "",
    };
    if (!app.applicant || !app.unit || !app.eventName) return "請填寫申請人、申請單位與活動名稱";
    if (!app.email || !app.email.includes("@")) return "Email 格式不正確";
    if (!CAMPUSES.includes(app.campus)) return "停車校區不正確";
    if (!app.eventDate || !DATE_RE.test(app.eventDate)) return "活動日期格式不正確";

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (countWorkdays(today, new Date(app.eventDate + "T00:00")) < 2) return "活動日期需在 2 個工作天之後";

    if (app.signature && !app.signature.startsWith("data:image/png;base64,")) return "簽名格式不正確";
    if (app.signature.length > 1_500_000) return "簽名檔案太大";

    if (!Array.isArray(body.vehicles) || body.vehicles.length < 1 || body.vehicles.length > 10) return "車輛數量需為 1～10 台";
    app.vehicles = [];
    for (const v of body.vehicles) {
        const vehicle = {
            plate: (cleanText(v && v.plate, 10) || "").toUpperCase(),
            owner: cleanText(v && v.owner, 50),
            phone: cleanText(v && v.phone, 12),
            entryTime: cleanText(v && v.entryTime, 5),
        };
        if (!PLATE_RE.test(vehicle.plate)) return "車號格式不正確（範例：ABC-1234）";
        if (!vehicle.owner) return "請填寫車主姓名";
        if (!vehicle.phone || !PHONE_RE.test(vehicle.phone)) return "車主電話格式不正確（範例：0912-345678）";
        if (!vehicle.entryTime || !TIME_RE.test(vehicle.entryTime)) return "進入時間格式不正確";
        app.vehicles.push(vehicle);
    }
    const plates = app.vehicles.map(v => v.plate);
    if (new Set(plates).size !== plates.length) return "有重複的車號";
    return app;
}

// 產生單號：UT-年月日-流水號，例如 UT-261203-01
function generateId(list) {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const prefix = "UT-" + String(now.getFullYear()).slice(2) + pad(now.getMonth() + 1) + pad(now.getDate());
    const used = list.filter(app => app.id.startsWith(prefix)).map(app => Number(app.id.slice(-2)));
    return prefix + "-" + pad(Math.max(0, ...used) + 1);
}

// 車主查詢：車號 + 車主電話後三碼 → 只找「有這台車、而且這台車的電話末三碼相符」的申請
function findByOwner(list, plate, last3) {
    if (!/^\d{3}$/.test(last3)) return [];
    return list.filter(app => app.vehicles.some(v =>
        v.plate === plate && v.phone.replace(/\D/g, "").endsWith(last3)));   // 電話只留數字再比對末三碼
}

// 申請人驗證：申請單號 + Email → 單號存在、而且是這個 Email 申請的，才算本人
// 通過 → 回傳 Email（小寫）；不通過 → null
function verifyApplicant(list, id, email) {
    const app = list.find(item => item.id === id);
    if (!app || !email || app.email.toLowerCase() !== email.toLowerCase()) return null;
    return app.email.toLowerCase();
}

// 重複申請檢查：同一台車、同一天、同一個校區，已經有一筆「沒被退件」的申請 → 擋下
// 允許：同一個申請人申請兩個校區、同一台車在不同校區或不同日期
function findDuplicate(list, app) {
    for (const old of list) {
        if (old.status === "rejected" || old.status === "cancelled") continue;   // 被退件、已取消的可以重新申請
        if (old.eventDate !== app.eventDate || old.campus !== app.campus) continue;
        const same = app.vehicles.find(v => old.vehicles.some(o => o.plate === v.plate));
        if (same) return `車號 ${same.plate} 在 ${app.eventDate} 已經登記過${app.campus}，不需要重複申請`;
    }
    return null;
}


// ===== 5. 回應與讀取請求內容 =====

// 回傳 JSON 給瀏覽器
function sendJson(res, status, data) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
}

// 讀取瀏覽器送來的 JSON（最多 2MB，簽名圖片會比較大）
function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on("data", chunk => {
            size += chunk.length;
            if (size > 2_000_000) {
                reject(new Error("too large"));
                req.destroy();
            } else {
                chunks.push(chunk);
            }
        });
        req.on("end", () => {
            try {
                resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
            } catch {
                reject(new Error("bad json"));
            }
        });
    });
}


// ===== 6. API：瀏覽器用 fetch("/api/...") 呼叫 =====
async function handleApi(req, res, pathname) {
    const ip = req.socket.remoteAddress;
    let body = {};
    if (["POST", "PATCH"].includes(req.method)) {
        try {
            body = await readBody(req);
        } catch {
            return sendJson(res, 400, { message: "資料格式錯誤或太大" });
        }
    }

    // 網址裡的單號，例如 /api/applications/UT-261120-01 → "UT-261120-01"
    const idMatch = pathname.match(/^\/api\/applications\/([A-Za-z0-9-]+)$/);
    const id = idMatch ? idMatch[1] : null;
    const cancelMatch = pathname.match(/^\/api\/applications\/([A-Za-z0-9-]+)\/cancel$/);   // 撤回：/api/applications/單號/cancel
    const cancelId = cancelMatch ? cancelMatch[1] : null;

    // ---- 管理員登入 ----
    if (req.method === "POST" && pathname === "/api/login") {
        const key = "login:" + ip;
        const wait = lockRemaining(key);
        if (wait > 0) return sendJson(res, 429, { message: `嘗試次數過多，請 ${wait} 秒後再試` });

        if (!safeEqual(body.user, ADMIN_USER) || !safeEqual(body.pass, ADMIN_PASSWORD)) {
            recordFailure(key);
            return sendJson(res, 401, { message: "帳號或密碼錯誤" });   // 不說是帳號錯還是密碼錯
        }
        failures.delete(key);
        const token = crypto.randomBytes(32).toString("hex");      // 隨機產生的登入憑證，猜不到
        sessions.set(token, Date.now() + SESSION_MINUTES * 60 * 1000);
        return sendJson(res, 200, { token });
    }

    // ---- 管理員登出 ----
    if (req.method === "POST" && pathname === "/api/logout") {
        sessions.delete((req.headers.authorization || "").replace("Bearer ", ""));
        return sendJson(res, 200, { ok: true });
    }

    // ---- 送出申請（任何人都可以） ----
    if (req.method === "POST" && pathname === "/api/applications") {
        const app = validateApplication(body);
        if (typeof app === "string") return sendJson(res, 400, { message: app });

        const list = readData();
        const duplicate = findDuplicate(list, app);
        if (duplicate) return sendJson(res, 409, { message: duplicate });

        const record = {
            id: generateId(list),
            status: "pending",
            ...app,
            submittedAt: new Date().toISOString(),                 // 時間由伺服器決定，不相信瀏覽器給的
            reviewedAt: null,
            reviewNote: "",
        };
        // 照 seed.json 的欄位順序排好再存
        const ordered = {
            id: record.id, status: record.status, applicant: record.applicant, unit: record.unit,
            eventDate: record.eventDate, email: record.email, eventName: record.eventName, campus: record.campus,
            vehicles: record.vehicles, remark: record.remark, signature: record.signature,
            submittedAt: record.submittedAt, reviewedAt: record.reviewedAt, reviewNote: record.reviewNote,
            cancelledAt: null,
        };
        list.push(ordered);
        writeData(list);

        // 寄確認信給申請人：附上申請單號（之後查詢、撤回都要用）
        sendMail("submitted", [ordered.email], `【臨時停車申請】已收到您的申請（單號 ${ordered.id}）`, [
            `${ordered.applicant} 您好：`,
            "我們已收到您的臨時停車申請，請保存申請單號，之後查詢或撤回申請都需要用到。",
            "",
            ...appSummary(ordered),
            "",
            "查詢或撤回：到「查詢我的登記 → 申請人查詢」，輸入申請單號與這個 Email。",
        ]);
        return sendJson(res, 201, { id: ordered.id });
    }

    // ---- 車主查詢：車號 + 車主電話後三碼（只看得到有自己這台車的申請，不能撤回） ----
    if (req.method === "POST" && pathname === "/api/lookup/owner") {
        const key = "lookup:" + ip;
        const wait = lockRemaining(key);
        if (wait > 0) return sendJson(res, 429, { message: `嘗試次數過多，請 ${wait} 秒後再試` });

        const plate = String(body.plate || "").trim().toUpperCase();
        const last3 = String(body.last3 || "").trim();
        const found = findByOwner(readData(), plate, last3);
        if (found.length === 0) recordFailure(key);
        else failures.delete(key);

        found.sort((a, b) => a.eventDate.localeCompare(b.eventDate));   // 依活動日期排序
        // 車主不是申請人：不給單號（拿不到單號就不能撤回）、只給「自己這台車」的資料
        return sendJson(res, 200, found.map(app => {
            const vehicle = app.vehicles.find(v => v.plate === plate);
            return {
                status: app.status, eventName: app.eventName, eventDate: app.eventDate, campus: app.campus,
                applicant: app.applicant, unit: app.unit, reviewNote: app.reviewNote,
                plate: vehicle.plate, entryTime: vehicle.entryTime,
            };
        }));
    }

    // ---- 申請人查詢：申請單號 + Email → 這個 Email 名下「尚未過期」的全部申請 ----
    if (req.method === "POST" && pathname === "/api/lookup/applicant") {
        const key = "lookup:" + ip;
        const wait = lockRemaining(key);
        if (wait > 0) return sendJson(res, 429, { message: `嘗試次數過多，請 ${wait} 秒後再試` });

        const list = readData();
        const email = verifyApplicant(list, String(body.id || "").trim().toUpperCase(), String(body.email || "").trim());
        if (!email) {
            recordFailure(key);
            return sendJson(res, 200, { verified: false });
        }
        failures.delete(key);

        const today = todayString();
        const mine = list
            .filter(app => app.email.toLowerCase() === email && app.eventDate >= today)   // 同一個 Email、還沒過期
            .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
        return sendJson(res, 200, {
            verified: true,
            applications: mine.map(app => ({
                id: app.id, status: app.status, eventName: app.eventName, eventDate: app.eventDate,
                campus: app.campus, applicant: app.applicant, unit: app.unit, reviewNote: app.reviewNote,
                vehicles: app.vehicles.map(v => ({ plate: v.plate, entryTime: v.entryTime })),
            })),
        });
    }

    // ---- 撤回申請（申請人）：不刪除資料，狀態改成「已取消申請」，並通知管理員 ----
    if (req.method === "POST" && cancelId) {
        const list = readData();
        const email = verifyApplicant(list, String(body.serial || "").trim().toUpperCase(), String(body.email || "").trim());
        const app = list.find(item => item.id === cancelId);
        if (!email || !app || app.email.toLowerCase() !== email) {
            return sendJson(res, 403, { message: "無法撤回：驗證資訊不符" });
        }
        if (app.eventDate < todayString()) return sendJson(res, 409, { message: "活動日期已過，無法撤回" });
        if (!["pending", "approved"].includes(app.status)) {
            return sendJson(res, 409, { message: `這筆申請目前是「${STATUS_LABEL[app.status]}」，無法撤回` });
        }

        const before = STATUS_LABEL[app.status];
        app.status = "cancelled";
        app.cancelledAt = new Date().toISOString();
        writeData(list);

        sendMail("cancelled", [ADMIN_EMAIL], `【臨時停車申請】申請人撤回申請（單號 ${app.id}）`, [
            "管理員您好：",
            `申請人 ${app.applicant}（${app.email}）已撤回以下申請，撤回前的狀態是「${before}」。`,
            "",
            ...appSummary(app),
        ]);
        sendMail("cancelled", [app.email], `【臨時停車申請】已撤回您的申請（單號 ${app.id}）`, [
            `${app.applicant} 您好：`,
            "您的申請已撤回，管理員也已收到通知。資料會保留在系統中，狀態為「已取消申請」。",
            "",
            ...appSummary(app),
        ]);
        return sendJson(res, 200, { ok: true });
    }

    // ---- 以下都是管理員功能：沒登入一律拒絕 ----
    if (!isAdmin(req)) return sendJson(res, 401, { message: "請先登入" });

    // 全部申請
    if (req.method === "GET" && pathname === "/api/applications") {
        return sendJson(res, 200, readData());
    }

    // 單筆申請
    if (req.method === "GET" && id) {
        const app = readData().find(item => item.id === id);
        return app ? sendJson(res, 200, app) : sendJson(res, 404, { message: "找不到這筆申請，可能單號有誤" });
    }

    // 審核：核准或退件
    if (req.method === "PATCH" && id) {
        const status = body.status;
        const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
        if (!["approved", "rejected"].includes(status)) return sendJson(res, 400, { message: "狀態不正確" });
        if (status === "rejected" && !note) return sendJson(res, 400, { message: "退件一定要填寫原因" });

        const list = readData();
        const app = list.find(item => item.id === id);
        if (!app) return sendJson(res, 404, { message: "找不到這筆申請，可能單號有誤" });
        if (app.status !== "pending") return sendJson(res, 409, { message: "這筆申請已經審核過了" });

        app.status = status;
        app.reviewedAt = new Date().toISOString();
        app.reviewNote = note;
        writeData(list);

        // 審核結果同時寄給申請人和管理員（管理員留存紀錄）
        const approved = status === "approved";
        sendMail(status, [app.email, ADMIN_EMAIL], `【臨時停車申請】申請${approved ? "已核准" : "已退件"}（單號 ${app.id}）`, [
            `${app.applicant} 您好：`,
            approved ? "您的臨時停車申請已審核通過，活動當日請依登記的時間進入校區。" : `您的臨時停車申請已退件，原因：${note}`,
            "",
            ...appSummary(app),
            "",
            "（此信同時寄給管理員留存）",
        ]);
        return sendJson(res, 200, app);
    }

    return sendJson(res, 404, { message: "沒有這個 API" });
}


// ===== 7. 傳送網頁檔案 =====

// 只開放這些資料夾和檔案：.env、server.js、data/ 都不在裡面，別人就下載不到
const PUBLIC = ["html", "css", "js", "components", "assets", "webDemo", "index.html"];

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".pdf": "application/pdf",
};

// 是不是申請資料檔？用檔案「真正的路徑」比對，而且不分大小寫
// （Windows 的檔名不分大小寫：/assets/data/SEED.JSON 也會讀到同一個檔案，只用 === 比對會被繞過）
function isDataFile(filePath) {
    try {
        return fs.realpathSync.native(filePath).toLowerCase() === fs.realpathSync.native(DATA_FILE).toLowerCase();
    } catch {
        return false;
    }
}

function serveFile(res, pathname) {
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    const top = path.relative(ROOT, filePath).split(path.sep)[0];  // 最上層的資料夾名稱

    // 檔案一定要在專案資料夾裡、而且在開放清單中（防止用 ../ 跑出去讀別的檔案）
    // 申請資料檔 seed.json 雖然放在公開的 assets 裡，也不准用網址直接下載（裡面有姓名、電話、簽名）
    // 網址裡有 : 一律拒絕（Windows 可以用 seed.json::$DATA 這種寫法繞過檢查）
    if (!filePath.startsWith(ROOT) || !PUBLIC.includes(top) || pathname.includes(":")
        || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory() || isDataFile(filePath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("404 找不到檔案");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
}


// ===== 8. 啟動伺服器 =====
http.createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    try {
        if (pathname.startsWith("/api/")) return await handleApi(req, res, pathname);
        serveFile(res, pathname);
    } catch (error) {
        console.error(error);
        sendJson(res, 500, { message: "伺服器發生錯誤" });
    }
}).listen(PORT, () => {
    console.log(`部署 DEMO 版已啟動：http://localhost:${PORT}`);
    console.log(`網頁 DEMO 版：     http://localhost:${PORT}/webDemo/`);
});
