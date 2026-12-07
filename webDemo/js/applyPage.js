const applyData = {};
const form = document.getElementById("form-step1");
const dateInput = document.getElementById("event-date");
const weekdayInput = document.getElementById("weekday");
const errorMsg = document.getElementById("error-msg");

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];


// ===== 除錯模式：網址加上 ?debug 就開啟，例如 applyPage.html?debug =====
// 只有在自己電腦（localhost / 127.0.0.1）上才能開啟；部署到網路上後，別人加 ?debug 也沒有作用
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const DEBUG_MODE = isLocal && new URLSearchParams(location.search).has("debug");

if (DEBUG_MODE) {
    document.querySelectorAll("form").forEach(f => {
        f.noValidate = true;                                       // 關掉瀏覽器的 required / pattern 檢查
    });

    const debugTag = document.createElement("div");                // 畫面右下角顯示提醒，避免忘記關
    debugTag.className = "debug-tag";
    debugTag.textContent = "DEBUG 模式：已跳過必填檢查";
    document.body.appendChild(debugTag);

    console.warn("⚠️ DEBUG 模式開啟中，所有檢查都會跳過");
}

function showStep(n) {
    document.querySelectorAll(".step").forEach(step => {
        step.classList.remove("active");                           // 初始全部藏起來
    });
    document.getElementById("step-" + n).classList.add("active");  // 只顯示第 n 步
    window.scrollTo(0, 0);                                         // 回到頁面最上方
}

// 所有 BACK 按鈕
document.querySelectorAll("[data-go]").forEach(btn => {
    btn.addEventListener("click", () => {
        showStep(btn.dataset.go);                                  // 讀取 data-go 的數字
    });
});


// 自動帶入日期
dateInput.addEventListener("change", () => {
    if (!dateInput.value) {
        weekdayInput.value = "";
        return;
    }
    const date = new Date(dateInput.value + "T00:00");
    weekdayInput.value = "星期" + WEEKDAYS[date.getDay()];
});


// 計算申請日是否合法(活動 2 日前)
function countWorkdays(start, end) {
    let count = 0;
    const day = new Date(start);
    day.setDate(day.getDate() + 1);

    while (day < end) {
        const w = day.getDay();
        if (w !== 0 && w !== 6) count++;
        day.setDate(day.getDate() + 1);
    }
    return count;
}


form.addEventListener("submit", (event) => {
    event.preventDefault();
    errorMsg.textContent = "";

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const eventDate = new Date(dateInput.value + "T00:00");

    if (!DEBUG_MODE && countWorkdays(today, eventDate) < 2) {     // DEBUG 模式不檢查日期
        errorMsg.textContent = "活動日期需在 2 個工作天之後，請重新選擇。";
        dateInput.focus();
        return;
    }

    const data = Object.fromEntries(new FormData(form));
    Object.assign(applyData, data);   // 把第 1 步的資料存進 applyData
    showStep(2);
});


// 日期格式 2026-11-20 → 2026/11/20
function formatDate(value) {
    return value ? value.replaceAll("-", "/") : "";
}


// ===== 步驟 2：貴賓車輛 =====
const formStep2 = document.getElementById("form-step2");
const vehicleList = document.getElementById("vehicle-list");
const vehicleTemplate = document.getElementById("vehicle-template");
const addVehicleBtn = document.getElementById("add-vehicle");
const vehicleError = document.getElementById("vehicle-error");

let vehicleCounter = 0;                                            // 用來產生不重複的 id

// 新增一張車輛卡片
function addVehicle() {
    vehicleCounter++;
    const card = vehicleTemplate.content.cloneNode(true).querySelector(".vehicle-card");   // 從模具複製一份

    card.querySelectorAll("input").forEach(input => {              // id 不能重複，後面加編號
        input.id = input.dataset.field + "-" + vehicleCounter;     // 例如 vehicle-plate-2
    });
    card.querySelectorAll("label[data-for]").forEach(label => {    // label 的 for 也要跟著改
        label.htmlFor = label.dataset.for + "-" + vehicleCounter;
    });

    vehicleList.appendChild(card);
    updateVehicleCards();
}

// 重新整理所有卡片：編號、日期、刪除鈕
function updateVehicleCards() {
    const cards = vehicleList.querySelectorAll(".vehicle-card");
    cards.forEach((card, i) => {
        card.querySelector(".vehicle-title").textContent = "車輛 " + (i + 1);
        card.querySelector(".vehicle-date").value = formatDate(dateInput.value);   // 自動帶入活動日期
        card.querySelector(".btn-remove").hidden = cards.length === 1;            // 只剩一台時不能刪
    });
}

// 把所有卡片的資料收集成陣列
function collectVehicles() {
    return [...vehicleList.querySelectorAll(".vehicle-card")].map(card => ({
        plate: card.querySelector(".vehicle-plate").value.trim().toUpperCase(),
        owner: card.querySelector(".vehicle-owner").value.trim(),
        phone: card.querySelector(".vehicle-phone").value.trim(),
        entryTime: card.querySelector(".vehicle-time").value,
    }));
}

addVehicleBtn.addEventListener("click", addVehicle);

// 刪除鈕是後來才產生的 → 改監聽外層的 vehicleList（事件委派）
vehicleList.addEventListener("click", (event) => {
    const removeBtn = event.target.closest(".btn-remove");
    if (!removeBtn) return;                                        // 點到的不是刪除鈕就不理
    removeBtn.closest(".vehicle-card").remove();
    updateVehicleCards();
});

// 活動日期改了 → 車輛卡片的日期跟著改
dateInput.addEventListener("change", updateVehicleCards);

formStep2.addEventListener("submit", (event) => {
    event.preventDefault();
    vehicleError.textContent = "";

    const vehicles = collectVehicles();
    const plates = vehicles.map(v => v.plate);
    if (!DEBUG_MODE && new Set(plates).size !== plates.length) {   // Set 會自動去掉重複的值；DEBUG 模式不檢查
        vehicleError.textContent = "有重複的車號，請檢查。";
        return;
    }

    applyData.vehicles = vehicles;                                 // 車輛是陣列，直接存一個欄位
    showStep(3);
});

addVehicle();                                                      // 一開始先放一台



// ===== 步驟 3：停車規範 =====
const formStep3 = document.getElementById("form-step3");
const agreeRules = document.getElementById("agreeRules");           // 「我已閱讀」勾選框
const continueBtn = document.getElementById("continueBtn");         // NEXT 按鈕

// 沒勾選就不能按 NEXT（disabled = true 代表按鈕不能按）；DEBUG 模式例外
continueBtn.disabled = !DEBUG_MODE;
agreeRules.addEventListener("change", () => {
    continueBtn.disabled = !DEBUG_MODE && !agreeRules.checked;
});

// 按下 NEXT → 進入第 4 步
formStep3.addEventListener("submit", (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    renderConfirm();                                               // 把資料填進確認頁
    showStep(4);
    setupSignPad();                                                // 第 4 步顯示出來後，才量得到簽名板的大小（之前少了這行，簽名位置會偏移）
});



// ===== 步驟 4：資料確認 =====
const formStep4 = document.getElementById("form-step4");
const confirmInfo = document.getElementById("confirm-info");
const confirmVehicles = document.getElementById("confirm-vehicles");
const confirmVehicleTemplate = document.getElementById("confirm-vehicle-template");

// ===== 簽名板 =====
const signPad = document.getElementById("sign-pad");
const signCtx = signPad.getContext("2d");                          // 取得畫筆
const signWrap = document.getElementById("sign-wrap");
const signError = document.getElementById("sign-error");
let isDrawing = false;                                             // 筆有沒有放在紙上
let hasSigned = false;                                             // 有沒有簽過名

// 設定畫布大小與筆的樣式（也用來清除）
function setupSignPad() {
    const ratio = window.devicePixelRatio || 1;                    // 手機螢幕的像素密度
    const rect = signPad.getBoundingClientRect();
    signPad.width = rect.width * ratio;                            // 實際像素 = 顯示大小 × 密度
    signPad.height = rect.height * ratio;
    signCtx.scale(ratio, ratio);

    signCtx.lineWidth = 2.5;
    signCtx.lineCap = "round";                                     // 線頭圓的
    signCtx.lineJoin = "round";                                    // 轉角圓的
    signCtx.strokeStyle = "#111827";

    hasSigned = false;
    signWrap.classList.remove("signed");                           // placeholder 重新顯示
}

// 算出手指在畫布上的位置
function getPos(event) {
    const rect = signPad.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

signPad.addEventListener("pointerdown", (event) => {               // 筆放下
    isDrawing = true;
    signPad.setPointerCapture(event.pointerId);                    // 手指滑出畫布也繼續追蹤
    const { x, y } = getPos(event);
    signCtx.beginPath();
    signCtx.moveTo(x, y);
});

signPad.addEventListener("pointermove", (event) => {               // 筆移動
    if (!isDrawing) return;
    const { x, y } = getPos(event);
    signCtx.lineTo(x, y);
    signCtx.stroke();
    hasSigned = true;
    signWrap.classList.add("signed");                              // 藏起 placeholder
});

["pointerup", "pointercancel"].forEach(type => {                   // 筆拿起
    signPad.addEventListener(type, () => { isDrawing = false; });
});

document.getElementById("sign-clear").addEventListener("click", setupSignPad);

// 把資料填進所有 data-key 的位置
function fillKeys(container, data) {
    container.querySelectorAll("[data-key]").forEach(el => {
        el.textContent = data[el.dataset.key];                     // 一樣用 textContent 防 XSS
    });
}


// ===== 確認頁：顯示資料 =====

// 重建車輛卡片（進入第 4 步、刪除車輛時用）
function renderConfirm() {
    confirmVehicles.replaceChildren();
    applyData.vehicles.forEach((vehicle, i) => {
        const card = confirmVehicleTemplate.content.cloneNode(true).querySelector(".confirm-vehicle");
        card.dataset.index = i;                                    // 原地修改要知道是第幾台
        card.querySelector(".vehicle-title").textContent = "車輛 " + (i + 1);

        const deleteBtn = card.querySelector(".btn-delete");
        deleteBtn.dataset.index = i;
        deleteBtn.hidden = applyData.vehicles.length === 1;

        confirmVehicles.appendChild(card);
    });
    refreshConfirm();
}

// 只更新文字，不重建卡片（原地修改後用）
function refreshConfirm() {
    fillKeys(confirmInfo, {
        ...applyData,
        eventDate: formatDate(applyData.eventDate) + "（" + weekdayInput.value + "）",
    });
    confirmVehicles.querySelectorAll(".confirm-vehicle").forEach((card, i) => {
        const vehicle = applyData.vehicles[i];
        fillKeys(card, {
            ...vehicle,
            entryTime: formatDate(applyData.eventDate) + " " + vehicle.entryTime,
        });
    });
}


// ===== 確認頁：原地修改 =====

// 確認頁的 key → 第 2 步車輛卡片的輸入框
const VEHICLE_FIELD = {
    plate: ".vehicle-plate",
    owner: ".vehicle-owner",
    phone: ".vehicle-phone",
    entryTime: ".vehicle-time",
};

// 找出這一行對應到第 1、2 步的哪個輸入框（資料只存在那裡一份）
function getSource(row) {
    const key = row.querySelector("[data-key]").dataset.key;
    const card = row.closest(".confirm-vehicle");
    if (!card) return form.elements[key];
    const vehicleCard = vehicleList.querySelectorAll(".vehicle-card")[card.dataset.index];
    return vehicleCard.querySelector(VEHICLE_FIELD[key]);
}

// 活動日期是否在 2 個工作天之後
function isDateAllowed(value) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return countWorkdays(today, new Date(value + "T00:00")) >= 2;
}

// 開始修改：文字 → 輸入框
function startEdit(row) {
    const valueEl = row.querySelector("[data-key]");
    const source = getSource(row);
    let input;

    if (valueEl.dataset.key === "campus") {                        // radio → 下拉選單
        input = document.createElement("select");
        ["博愛校區", "天母校區"].forEach(name => input.add(new Option(name, name)));
    } else {
        input = document.createElement("input");
        input.type = source.type;                                  // 沿用原本輸入框的設定
        if (source.pattern) input.pattern = source.pattern;
    }
    input.className = "inline-input";
    input.required = true;
    input.value = source.value;

    valueEl.hidden = true;
    valueEl.after(input);
    row.classList.add("editing");
    row.querySelector(".btn-edit").innerHTML = '<i class="ph-fill ph-check-circle"></i>';
    input.focus();
}

// 結束修改：輸入框 → 文字
function endEdit(row) {
    row.classList.remove("editing", "invalid");                    // ⚠️ 先拿掉 class，再移除輸入框
    row.querySelector(".inline-input").remove();
    row.querySelector("[data-key]").hidden = false;
    row.querySelector(".btn-edit").innerHTML = '<i class="ph ph-note-pencil"></i>';
}

// 儲存修改；auto = true 代表是「失去焦點」自動觸發的
function saveEdit(row, auto = false) {
    const input = row.querySelector(".inline-input");
    const source = getSource(row);

    input.setCustomValidity("");
    if (source === dateInput && !DEBUG_MODE && !isDateAllowed(input.value)) {
        input.setCustomValidity("活動日期需在 2 個工作天之後");
    }

    if (!DEBUG_MODE && !input.checkValidity()) {                   // 格式錯誤
        row.classList.add("invalid");
        if (!auto) input.reportValidity();                         // 手動儲存才跳出泡泡
        return;
    }

    source.value = input.value;                                    // ① 寫回第 1、2 步
    if (source === dateInput) dateInput.dispatchEvent(new Event("change"));

    Object.assign(applyData, Object.fromEntries(new FormData(form)));   // ② 重新收集
    applyData.vehicles = collectVehicles();

    endEdit(row);
    refreshConfirm();                                              // ③ 只更新文字
}


// ===== 確認頁：事件 =====
const step4 = document.getElementById("step-4");

// 點 ✔ 時先擋住「失去焦點」，交給 click 處理儲存
step4.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".confirm-row.editing .btn-edit")) event.preventDefault();
});

// 修改鈕、刪除鈕
step4.addEventListener("click", (event) => {
    const editBtn = event.target.closest(".btn-edit");
    if (editBtn) {
        const row = editBtn.closest(".confirm-row");
        const editing = step4.querySelector(".confirm-row.editing");

        if (editing === row) saveEdit(row);                        // 正在改這格 → 儲存
        else if (editing) editing.querySelector(".inline-input").focus();   // 別格還沒改好 → 先改那格
        else startEdit(row);
        return;
    }

    const deleteBtn = event.target.closest(".btn-delete");
    if (deleteBtn) {
        const index = Number(deleteBtn.dataset.index);
        if (!confirm("確定要刪除車輛 " + (index + 1) + " 嗎？")) return;

        vehicleList.querySelectorAll(".vehicle-card")[index].remove();
        updateVehicleCards();
        applyData.vehicles = collectVehicles();
        renderConfirm();
    }
});

// 失去焦點 → 自動儲存
step4.addEventListener("focusout", (event) => {
    if (!event.target.classList.contains("inline-input")) return;
    const row = event.target.closest(".confirm-row");
    if (row.classList.contains("editing")) saveEdit(row, true);
});

// Enter 儲存、Esc 取消
step4.addEventListener("keydown", (event) => {
    if (!event.target.classList.contains("inline-input")) return;
    const row = event.target.closest(".confirm-row");

    if (event.key === "Enter") {
        event.preventDefault();                                    // 不擋的話會送出整份申請
        saveEdit(row);
    }
    if (event.key === "Escape") endEdit(row);
});


// ===== 送出：存進 localStorage =====
const STORAGE_KEY = "parkingApplications";

function saveApplication(remark, signature) {
    // 讀出目前的申請清單（localStorage 只能存文字，用 JSON.parse 轉回陣列；資料壞掉就當作空的）
    let list;
    try {
        list = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
        list = [];
    }

    // 產生單號：UT-年月日-今天第幾筆，例如 UT-261202-01
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const prefix = "UT-" + String(now.getFullYear()).slice(2) + pad(now.getMonth() + 1) + pad(now.getDate());

    // 找出今天已經用過的最大流水號，新單號 = 最大號 + 1
    // （以前用「今天有幾筆」來算，刪除資料後筆數變少，會產生重複的單號）
    const usedNumbers = list
        .filter(app => app.id.startsWith(prefix))                  // 只看今天的單號
        .map(app => Number(app.id.slice(-2)));                     // "UT-261202-03" → 最後兩個字 "03" → 數字 3
    const nextNumber = Math.max(0, ...usedNumbers) + 1;            // 今天還沒有任何單號時，Math.max(0) = 0

    // 依照 seed.json 的格式整理
    const record = {
        id: prefix + "-" + pad(nextNumber),
        status: "pending",
        applicant: applyData.applicant,
        unit: applyData.unit,
        eventDate: applyData.eventDate,
        email: applyData.email,
        eventName: applyData.eventName,
        campus: applyData.campus,
        vehicles: applyData.vehicles,
        remark: remark,
        signature: signature,
        submittedAt: now.toISOString(),
        reviewedAt: null,
        reviewNote: "",
        cancelledAt: null,
    };

    list.push(record);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));       // 陣列 → 字串存起來
    return record.id;
}

// 重複申請檢查：同一台車、同一天、同一個校區，已經有一筆「沒被退件」的申請 → 擋下
// 允許：同一個申請人申請兩個校區、同一台車在不同校區或不同日期
function findDuplicate() {
    let list;
    try {
        list = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
        list = [];
    }
    for (const old of list) {
        if (old.status === "rejected" || old.status === "cancelled") continue;   // 被退件、已取消的可以重新申請
        if (old.eventDate !== applyData.eventDate || old.campus !== applyData.campus) continue;
        const same = applyData.vehicles.find(v => old.vehicles.some(o => o.plate === v.plate));
        if (same) return `車號 ${same.plate} 在 ${applyData.eventDate} 已經登記過${applyData.campus}，不需要重複申請`;
    }
    return null;
}

formStep4.addEventListener("submit", (event) => {
    event.preventDefault();
    signError.textContent = "";

    if (step4.querySelector(".confirm-row.editing")) {
        signError.textContent = "有欄位格式不正確，請先修正紅框的欄位。";
        return;
    }
    if (!DEBUG_MODE && !hasSigned) {
        signError.textContent = "請在簽名欄簽名。";
        return;
    }

    const duplicate = findDuplicate();
    if (duplicate) {
        signError.textContent = duplicate;
        return;
    }

    const remark = document.getElementById("remark").value.trim();
    const signature = hasSigned ? signPad.toDataURL("image/png") : "";
    const id = saveApplication(remark, signature);

    // 模擬寄信：把申請單號和申請內容寄給申請人（mail.js）
    const saved = { ...applyData, id, status: "pending" };
    sendMail("submitted", [applyData.email], `【臨時停車申請】已收到您的申請（單號 ${id}）`, [
        `${applyData.applicant} 您好：`,
        "我們已收到您的臨時停車申請，請保存申請單號，之後查詢或撤回申請都需要用到。",
        "",
        ...appSummary(saved),
        "",
        "查詢或撤回：到「查詢我的登記 → 申請人查詢」，輸入申請單號與這個 Email。",
    ]);

    document.getElementById("success-id").textContent = id;
    // 「前往查詢」直接打開申請人查詢，並帶入這次的單號
    document.getElementById("success-link").href = "lookupPage.html?tab=applicant&id=" + encodeURIComponent(id);
    clearDraft();                                                  // 已送出 → 不需要暫存，離開也不用再問
    showStep(5);
});


// ===== 未送出的填寫內容：離開頁面前詢問「暫存 15 分鐘」或「立即刪除」 =====
// 暫存在 localStorage，15 分鐘內回到申請頁會自動恢復；簽名不會暫存，要重新簽
const DRAFT_KEY = "applyDraft";
const DRAFT_MINUTES = 15;
const leaveDialog = document.getElementById("leave-dialog");
const draftBanner = document.getElementById("draft-banner");

let isDirty = false;                                               // 有沒有填過東西（還沒送出）
let pendingHref = "";                                              // 使用者原本要去的網址

// 在申請頁裡輸入或勾選任何東西 → 記為「有未送出的資料」
document.querySelector(".apply-page").addEventListener("input", () => { isDirty = true; });
document.querySelector(".apply-page").addEventListener("change", () => { isDirty = true; });

// 把目前填的內容整理成一個物件
function collectDraft() {
    const step = Number(document.querySelector(".step.active").id.replace("step-", ""));
    return {
        savedAt: Date.now(),
        step: Math.min(step, 4),                                   // 第 5 步是已送出，不會暫存
        info: Object.fromEntries(new FormData(form)),              // 第 1 步的欄位
        vehicles: collectVehicles(),                               // 第 2 步的車輛
        agreed: agreeRules.checked,                                // 第 3 步有沒有勾同意
        remark: document.getElementById("remark").value,           // 第 4 步的備註
    };
}

function saveDraft() {
    try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(collectDraft()));   // 物件 → 文字存起來
    } catch {
        // 瀏覽器不讓存（例如無痕模式空間不足）就算了，不影響離開
    }
}

function clearDraft() {
    localStorage.removeItem(DRAFT_KEY);
    isDirty = false;
}

// 一打開申請頁：有 15 分鐘內的暫存 → 把資料填回去，回到當時的步驟
function restoreDraft() {
    let draft = null;
    try {
        draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
    } catch {
        draft = null;                                              // 暫存被改壞 → 當作沒有
    }
    if (!draft) return;

    const minutes = (Date.now() - draft.savedAt) / 60000;          // 存了幾分鐘
    localStorage.removeItem(DRAFT_KEY);                            // 用過（或過期）就刪掉
    if (minutes > DRAFT_MINUTES) return;                           // 超過 15 分鐘 → 不恢復

    // 第 1 步：依欄位的 name 填回去（校區是 radio，設定 value 就會選到對應的那一個）
    for (const [name, value] of Object.entries(draft.info)) {
        if (form.elements[name]) form.elements[name].value = value;
    }
    dateInput.dispatchEvent(new Event("change"));                  // 星期、車輛卡片的日期跟著更新

    // 第 2 步：清掉預設的那一台，照暫存的車輛一台一台加回去
    vehicleList.replaceChildren();
    draft.vehicles.forEach(v => {
        addVehicle();
        const card = vehicleList.lastElementChild;
        card.querySelector(".vehicle-plate").value = v.plate;
        card.querySelector(".vehicle-owner").value = v.owner;
        card.querySelector(".vehicle-phone").value = v.phone;
        card.querySelector(".vehicle-time").value = v.entryTime;
    });
    if (!vehicleList.children.length) addVehicle();                // 至少要有一台

    // 第 3、4 步
    agreeRules.checked = draft.agreed;
    continueBtn.disabled = !DEBUG_MODE && !agreeRules.checked;
    document.getElementById("remark").value = draft.remark;

    // 回到暫存時的步驟（前面步驟的資料要先收進 applyData）
    Object.assign(applyData, draft.info, { vehicles: collectVehicles() });
    showStep(draft.step);
    if (draft.step === 4) {
        renderConfirm();
        setupSignPad();
    }
    isDirty = true;

    draftBanner.querySelector("span").textContent =
        `已恢復 ${Math.max(1, Math.round(minutes))} 分鐘前暫存的填寫內容${draft.step === 4 ? "（簽名需要重新簽）" : ""}。`;
    draftBanner.hidden = false;
}

// 「清除重填」：刪掉暫存、重新整理頁面
document.getElementById("draft-clear").addEventListener("click", () => {
    clearDraft();
    location.reload();
});

// 點到其他頁面的連結（導航欄等）→ 有未送出的資料就先跳出詢問視窗
// 第三個參數 true（捕獲階段）：導航欄是後來才放進來的，這樣也攔得到
document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link || !isDirty) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || link.target === "_blank") return;   // 開新分頁不影響這一頁
    event.preventDefault();
    pendingHref = link.href;
    leaveDialog.showModal();
}, true);

// 詢問視窗關閉時：看使用者按了哪一個按鈕（按鈕的 value 會變成 returnValue）
leaveDialog.addEventListener("close", () => {
    if (leaveDialog.returnValue === "keep") {                      // 暫存 15 分鐘後離開
        saveDraft();
        isDirty = false;
        location.href = pendingHref;
    } else if (leaveDialog.returnValue === "discard") {            // 刪除填寫內容後離開
        clearDraft();
        location.href = pendingHref;
    }
    // 其他（按「繼續填寫」或 Esc）→ 留在這一頁
});

// 重新整理、關閉分頁、雙擊 UT 切換版本時，瀏覽器只允許顯示它內建的「確定要離開嗎？」
window.addEventListener("beforeunload", (event) => {
    if (!isDirty) return;
    event.preventDefault();
    event.returnValue = "";
});

restoreDraft();
