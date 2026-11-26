// ==== mockAPI ====

const USE_MOCK = true;
const API_BASE = "https://example.com/api";
const STORAGE_KEY = "parkingApplications";
const SEED_URL = "../assets/data/seed.json";


// ===== 共用：統一回應格式 =====
const ok = data => ({ ok: true, data, message: "" });
const fail = message => ({ ok: false, data: null, message });

// 模擬網路延遲
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// 深拷貝：模擬「資料經過網路傳輸」，頁面改到的是副本，不會改到資料庫
const clone = data => JSON.parse(JSON.stringify(data));


// ==== localStorage ====

// 讀取全部資料
async function readDB() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
        try {
            const res = await fetch(SEED_URL);
            const seed = await res.json();
            writeDB(seed);
            return seed;
        } catch (error) {
            console.error("示範資料載入失敗", error);
            return [];
        }
    }
    try {
        return JSON.parse(raw);
    } catch {
        return [];
    }
}

function writeDB(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

// 產生單號：UT-年月日-流水號
function generateId(list) {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const prefix = "UT-" + String(now.getFullYear()).slice(2) + pad(now.getMonth() + 1) + pad(now.getDate());
    const count = list.filter(app => app.id.startsWith(prefix)).length;
    return prefix + "-" + pad(count + 1);
}

// 王小明 → 王*明
function maskName(name) {
    if (name.length <= 1) return name;
    if (name.length === 2) return name[0] + "*";
    return name[0] + "*".repeat(name.length - 2) + name.slice(-1);
}

function logRequest(method, path, body) {
    console.log(`%c[Mock API] ${method} ${path}`, "color:#3b82f6;font-weight:bold", body ?? "");
}

// ==== localStorage ====
const mockApi = {

    // POST /applications
    async createApplication(payload) {
        logRequest("POST", "/applications", payload);
        await wait(300);
        const list = await readDB();
        const app = {
            ...payload,
            id: generateId(list),
            status: "pending",
            submittedAt: new Date().toISOString(),
            reviewedAt: null,
            reviewNote: "",
        };
        list.push(app);
        writeDB(list);
        return ok(clone(app));
    },

    async searchByPlate(plate) {
        const target = plate.trim().toUpperCase();
        logRequest("GET", "/applications?plate=" + target);
        await wait(300);
        const list = await readDB();
        const result = list
            .filter(app => app.vehicles.some(v => v.plate === target))
            .reverse()
            .map(app => ({
                id: app.id,
                status: app.status,
                eventName: app.eventName,
                eventDate: app.eventDate,
                campus: app.campus,
                applicant: maskName(app.applicant),
                entryTime: app.vehicles.find(v => v.plate === target).entryTime,
                reviewNote: app.reviewNote,
            }));
        return ok(result);
    },

    // GET /applications?status=
    async listApplications(status) {
        logRequest("GET", "/applications?status=" + status);
        await wait(300);
        const list = await readDB();
        return ok(clone(list.filter(app => app.status === status)));
    },

    // GET /applications/:id
    async getApplication(id) {
        logRequest("GET", "/applications/" + id);
        await wait(300);
        const list = await readDB();
        const app = list.find(item => item.id === id);
        return app ? ok(clone(app)) : fail("找不到這筆申請");
    },

    // PATCH /applications/:id
    async reviewApplication(id, status, note = "") {
        logRequest("PATCH", "/applications/" + id, { status, note });
        await wait(300);
        if (!["approved", "rejected"].includes(status)) return fail("狀態不正確");
        if (status === "rejected" && !note.trim()) return fail("退件需要填寫原因");

        const list = await readDB();
        const app = list.find(item => item.id === id);
        if (!app) return fail("找不到這筆申請");
        if (app.status !== "pending") return fail("這筆申請已經審核過了");

        app.status = status;
        app.reviewedAt = new Date().toISOString();
        app.reviewNote = note.trim();
        writeDB(list);
        return ok(clone(app));
    },
};


// ==== notMockAPI ====
async function request(method, path, body) {
    try {
        const res = await fetch(API_BASE + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        return await res.json();
    } catch {
        return fail("無法連線到伺服器");
    }
}

const realApi = {
    createApplication: payload          => request("POST",  "/applications", payload),
    searchByPlate:     plate            => request("GET",   "/applications?plate=" + encodeURIComponent(plate)),
    listApplications:  status           => request("GET",   "/applications?status=" + encodeURIComponent(status)),
    getApplication:    id               => request("GET",   "/applications/" + encodeURIComponent(id)),
    reviewApplication: (id, status, note) => request("PATCH", "/applications/" + encodeURIComponent(id), { status, note }),
};


const api = USE_MOCK ? mockApi : realApi;


// ===== 開發用：在 Console 輸入 resetDemoData() 回到示範資料 =====
function resetDemoData() {
    localStorage.removeItem(STORAGE_KEY);
    console.log("🔄 已重置，重新整理後會載入示範資料");
}