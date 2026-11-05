const applyData = {};
const form = document.getElementById("form-step1");
const dateInput = document.getElementById("event-date");
const weekdayInput = document.getElementById("weekday");
const errorMsg = document.getElementById("error-msg");

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];


// ===== 除錯模式：網址加上 ?debug 就開啟，例如 applyPage.html?debug =====
const DEBUG_MODE = new URLSearchParams(location.search).has("debug");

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


// ================================================================
// 以下為新增：步驟 2 ～ 4
// ================================================================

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

formStep3.addEventListener("submit", (event) => {
    event.preventDefault();                                        // 沒勾 checkbox 的話，required 會先擋下來
    applyData.agreed = true;
    renderConfirm();                                               // 進第 4 步前先把資料畫好
    showStep(4);
});


// ===== 步驟 4：資料確認 =====
const formStep4 = document.getElementById("form-step4");
const confirmInfo = document.getElementById("confirm-info");
const confirmVehicles = document.getElementById("confirm-vehicles");

const INFO_FIELDS = [                                              // 要顯示哪些欄位、標籤叫什麼
    { key: "applicant", label: "申請人" },
    { key: "unit",      label: "申請單位" },
    { key: "eventDate", label: "活動日期" },
    { key: "email",     label: "申請人 Email" },
    { key: "eventName", label: "活動名稱" },
    { key: "campus",    label: "停車校區" },
];

// 產生一行「標籤：內容 ✏️」
function createRow(label, value, editStep) {
    const row = document.createElement("div");
    row.className = "confirm-row";

    const labelEl = document.createElement("span");
    labelEl.className = "confirm-label";
    labelEl.textContent = label + "：";

    const valueEl = document.createElement("span");
    valueEl.className = "confirm-value";
    valueEl.textContent = value;                                   // 使用者輸入的內容一律用 textContent（防 XSS）

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-edit";
    editBtn.dataset.edit = editStep;                               // 按下後回到第幾步修改
    editBtn.setAttribute("aria-label", "修改" + label);
    editBtn.innerHTML = '<i class="ph ph-note-pencil"></i>';       // 自己寫死的字串才用 innerHTML

    row.append(labelEl, valueEl, editBtn);
    return row;
}

// 產生一張車輛確認卡片
function createVehicleCard(vehicle, index) {
    const card = document.createElement("div");
    card.className = "card confirm-vehicle";

    const header = document.createElement("div");
    header.className = "card-header";

    const title = document.createElement("h3");
    title.className = "vehicle-title";
    title.textContent = "車輛 " + (index + 1);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-delete";
    deleteBtn.dataset.index = index;                               // 記住是第幾台
    deleteBtn.hidden = applyData.vehicles.length === 1;            // 只剩一台時不能刪
    deleteBtn.setAttribute("aria-label", "刪除車輛 " + (index + 1));
    deleteBtn.innerHTML = '<i class="ph ph-trash"></i>';

    header.append(title, deleteBtn);

    card.append(
        header,
        createRow("車牌號碼", vehicle.plate, 2),
        createRow("車主姓名", vehicle.owner, 2),
        createRow("聯絡電話", vehicle.phone, 2),
        createRow("進入時間", formatDate(applyData.eventDate) + " " + vehicle.entryTime, 2),
    );
    return card;
}

// 把 applyData 畫到畫面上
function renderConfirm() {
    confirmInfo.replaceChildren();                                 // 先清空舊的
    INFO_FIELDS.forEach(field => {
        let value = applyData[field.key];
        if (field.key === "eventDate") {
            value = formatDate(value) + "（" + weekdayInput.value + "）";
        }
        confirmInfo.appendChild(createRow(field.label, value, 1));
    });

    confirmVehicles.replaceChildren();
    applyData.vehicles.forEach((vehicle, i) => {
        confirmVehicles.appendChild(createVehicleCard(vehicle, i));
    });
}

// 修改鈕、刪除鈕都是 JS 產生的 → 一樣用事件委派
document.getElementById("step-4").addEventListener("click", (event) => {
    const editBtn = event.target.closest(".btn-edit");
    if (editBtn) {
        showStep(editBtn.dataset.edit);
        return;
    }

    const deleteBtn = event.target.closest(".btn-delete");
    if (deleteBtn) {
        const index = Number(deleteBtn.dataset.index);
        if (!confirm("確定要刪除車輛 " + (index + 1) + " 嗎？")) return;

        vehicleList.querySelectorAll(".vehicle-card")[index].remove();   // 步驟 2 的卡片也一起刪，兩邊才一致
        updateVehicleCards();
        applyData.vehicles = collectVehicles();
        renderConfirm();
    }
});

formStep4.addEventListener("submit", (event) => {
    event.preventDefault();
    applyData.remark = document.getElementById("remark").value.trim();
    applyData.submittedAt = new Date().toISOString();

    console.log("最終申請資料：", applyData);
    // TODO：之後接後端，改成 fetch POST 把 applyData 送出去
    alert("申請已送出！");
});