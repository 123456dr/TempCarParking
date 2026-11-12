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
const agreeRules = document.getElementById("agreeRules");
const continueBtn = document.getElementById("continueBtn");

// 勾選框控制 NEXT 按鈕
agreeRules.addEventListener("change", () => {
    continueBtn.disabled = !agreeRules.checked;
});

// 提交表單，進入 Step 4
formStep3.addEventListener("submit", (event) => {
    event.preventDefault();

    // 未勾選：跳出提醒，不進入下一步
    if (!agreeRules.checked) {
        alert("請先勾選「我已閱讀並了解以上停車規範」！");
        return;
    }

    applyData.agreed = true;
    renderConfirm();
    showStep(4);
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

// 把 applyData 畫到畫面上
function renderConfirm() {
    // ① 申請人資料：HTML 已經寫好，只需要填入
    fillKeys(confirmInfo, {
        ...applyData,                                              // 複製全部資料
        eventDate: formatDate(applyData.eventDate) + "（" + weekdayInput.value + "）",   // 只有日期改成顯示用的格式
    });

    // ② 車輛：數量不固定，用模具複製
    confirmVehicles.replaceChildren();                             // 先清空舊的
    applyData.vehicles.forEach((vehicle, i) => {
        const card = confirmVehicleTemplate.content.cloneNode(true).querySelector(".confirm-vehicle");

        card.querySelector(".vehicle-title").textContent = "車輛 " + (i + 1);

        const deleteBtn = card.querySelector(".btn-delete");
        deleteBtn.dataset.index = i;                               // 記住是第幾台
        deleteBtn.hidden = applyData.vehicles.length === 1;        // 只剩一台時不能刪

        fillKeys(card, {
            ...vehicle,
            entryTime: formatDate(applyData.eventDate) + " " + vehicle.entryTime,
        });

        confirmVehicles.appendChild(card);
    });
}


// 修改鈕、刪除鈕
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

        vehicleList.querySelectorAll(".vehicle-card")[index].remove();   // 一併刪除步驟 2 的卡片
        updateVehicleCards();
        applyData.vehicles = collectVehicles();
        renderConfirm();
    }
});

formStep4.addEventListener("submit", (event) => {
    event.preventDefault();
    signError.textContent = "";

    if (!DEBUG_MODE && !hasSigned) {                               // 沒簽名不能送出
        signError.textContent = "請在簽名欄簽名。";
        return;
    }

    applyData.remark = document.getElementById("remark").value.trim();
    applyData.signature = signPad.toDataURL("image/png");          // 把簽名轉成圖片文字
    applyData.submittedAt = new Date().toISOString();

    console.log("最終申請資料：", applyData);
    // TODO：之後接後端，改成 fetch POST 把 applyData 送出去
    showStep(5);                                                   // ← 原本的 alert 換成跳到完成頁
});