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
//   3. 把申請資料讀寫到 data/applications.json（取代 localStorage）
// =================================================================

const http = require("http");                                      // 建立網站伺服器
const fs = require("fs");                                          // 讀寫檔案
const path = require("path");                                      // 組合檔案路徑
const crypto = require("crypto");                                  // 產生亂數、比對密碼

const ROOT = __dirname;                                            // 這支程式所在的資料夾 = 專案資料夾
const DATA_FILE = path.join(ROOT, "data", "applications.json");          // 申請資料存在這裡（data/ 不在公開清單，網址讀不到）
const SEED_FILE = path.join(ROOT, "assets", "data", "seed.json");  // 3 筆預設示範資料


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

if (!ADMIN_USER || !ADMIN_PASSWORD) {
    console.error("找不到管理員帳密：請把 .env.example 複製一份改名為 .env，並填入 ADMIN_USER 和 ADMIN_PASSWORD");
    process.exit(1);
}


// ===== 2. 讀寫申請資料 =====

// 讀取全部申請；第一次啟動還沒有資料檔時，先複製一份 seed.json 當作初始資料
function readData() {
    if (!fs.existsSync(DATA_FILE)) {
        fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
        fs.copyFileSync(SEED_FILE, DATA_FILE);
        console.log("已建立 data/applications.json（內含 3 筆預設資料）");
    }
    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    } catch {
        console.error("data/applications.json 格式錯誤，暫時當作沒有資料");
        return [];
    }
}

// 存回全部申請（null, 4 = 排版成好讀的格式，打開檔案就看得懂）
function writeData(list) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 4), "utf8");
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

// 查詢驗證：這筆申請是不是這個人的？（車號 + Email 或 車主電話後三碼）
function isOwner(app, plate, verify) {
    const vehicle = app.vehicles.find(v => v.plate === plate);
    if (!vehicle) return false;
    if (/^\d{3}$/.test(verify)) return vehicle.phone.replace(/\D/g, "").endsWith(verify);
    if (verify.includes("@")) return app.email.toLowerCase() === verify.toLowerCase();
    return false;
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
    if (["POST", "PATCH", "DELETE"].includes(req.method)) {
        try {
            body = await readBody(req);
        } catch {
            return sendJson(res, 400, { message: "資料格式錯誤或太大" });
        }
    }

    // 網址裡的單號，例如 /api/applications/UT-261120-01 → "UT-261120-01"
    const idMatch = pathname.match(/^\/api\/applications\/([A-Za-z0-9-]+)$/);
    const id = idMatch ? idMatch[1] : null;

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
        };
        list.push(ordered);
        writeData(list);
        return sendJson(res, 201, { id: ordered.id });
    }

    // ---- 查詢我的登記（需要車號 + 驗證資訊） ----
    if (req.method === "POST" && pathname === "/api/lookup") {
        const key = "lookup:" + ip;
        const wait = lockRemaining(key);
        if (wait > 0) return sendJson(res, 429, { message: `嘗試次數過多，請 ${wait} 秒後再試` });

        const plate = String(body.plate || "").trim().toUpperCase();
        const verify = String(body.verify || "").trim();
        const found = readData().filter(app => isOwner(app, plate, verify));
        if (found.length === 0) {
            recordFailure(key);
        } else {
            failures.delete(key);
        }

        // 只回傳查詢頁需要的欄位，Email、電話、簽名都不傳出去
        return sendJson(res, 200, found.reverse().map(app => ({
            id: app.id, status: app.status, eventName: app.eventName, eventDate: app.eventDate,
            campus: app.campus, applicant: app.applicant, unit: app.unit, reviewNote: app.reviewNote,
            entryTime: app.vehicles.find(v => v.plate === plate).entryTime,
        })));
    }

    // ---- 刪除登記（申請人自己，需要再驗證一次） ----
    if (req.method === "DELETE" && id) {
        const plate = String(body.plate || "").trim().toUpperCase();
        const verify = String(body.verify || "").trim();
        const list = readData();
        const target = list.find(app => app.id === id);
        if (!target || !isOwner(target, plate, verify)) return sendJson(res, 403, { message: "無法刪除：驗證資訊不符" });
        writeData(list.filter(app => app.id !== id));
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
        return app ? sendJson(res, 200, app) : sendJson(res, 404, { message: "找不到這筆申請，可能已被申請人刪除" });
    }

    // 審核：核准或退件
    if (req.method === "PATCH" && id) {
        const status = body.status;
        const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
        if (!["approved", "rejected"].includes(status)) return sendJson(res, 400, { message: "狀態不正確" });
        if (status === "rejected" && !note) return sendJson(res, 400, { message: "退件一定要填寫原因" });

        const list = readData();
        const app = list.find(item => item.id === id);
        if (!app) return sendJson(res, 404, { message: "找不到這筆申請，可能已被申請人刪除" });
        if (app.status !== "pending") return sendJson(res, 409, { message: "這筆申請已經審核過了" });

        app.status = status;
        app.reviewedAt = new Date().toISOString();
        app.reviewNote = note;
        writeData(list);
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

function serveFile(res, pathname) {
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    const top = path.relative(ROOT, filePath).split(path.sep)[0];  // 最上層的資料夾名稱

    // 檔案一定要在專案資料夾裡、而且在開放清單中（防止用 ../ 跑出去讀別的檔案）
    if (!filePath.startsWith(ROOT) || !PUBLIC.includes(top) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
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
