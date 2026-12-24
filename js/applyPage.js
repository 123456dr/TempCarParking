const applyData = {};                                              // 第 1、2 步填好的資料，第 4 步確認、送出時用
const form = document.getElementById("form-step1");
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


// 計算申請日是否合法（活動 2 日前，扣除六日）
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

// ===== 步驟 1：申請人資料（只填一次） =====
form.addEventListener("submit", (event) => {
    event.preventDefault();
    errorMsg.textContent = "";
    Object.assign(applyData, Object.fromEntries(new FormData(form)));   // 把第 1 步的資料存進 applyData
    showStep(2);
});


// 日期格式 2026-11-20 → 2026/11/20
function formatDate(value) {
    return value ? value.replaceAll("-", "/") : "";
}

// 日期 → 星期：2026-11-20 → 星期五
function weekdayText(value) {
    return value ? "星期" + WEEKDAYS[new Date(value + "T00:00").getDay()] : "";
}



// ===== 步驟 2：活動與車輛（兩層：活動卡裡面放車輛卡） =====
const formStep2 = document.getElementById("form-step2");
const eventList = document.getElementById("event-list");
const eventTemplate = document.getElementById("event-template");
const vehicleTemplate = document.getElementById("vehicle-template");
const vehicleError = document.getElementById("vehicle-error");
const addEventButton = document.getElementById("add-event");
const previousEventButton = document.getElementById("event-prev");
const nextEventButton = document.getElementById("event-next");
const currentEventLabel = document.getElementById("event-current");
let activeEventIndex = 0;

function showEvent(index) {
    const cards = Array.from(eventList.children);
    activeEventIndex = Math.max(0, Math.min(index, cards.length - 1));
    cards.forEach((card, cardIndex) => {
        card.hidden = cardIndex !== activeEventIndex;
    });
    const label = "活動 " + (activeEventIndex + 1);
    if (currentEventLabel.textContent !== label) currentEventLabel.textContent = label;
    previousEventButton.disabled = activeEventIndex === 0;
    nextEventButton.disabled = activeEventIndex >= cards.length - 1;
}

previousEventButton.addEventListener("click", () => showEvent(activeEventIndex - 1));
nextEventButton.addEventListener("click", () => showEvent(activeEventIndex + 1));

const MAX_EVENTS = 5;                                              // 和 server.js 一樣：最多 5 個活動
const MAX_VEHICLES = 10;                                           // 每個活動最多 10 台車
let idCounter = 0;                                                 // 用來產生不重複的 id

// 從模具複製一張卡片，並把裡面的 id 改成不重複的（例如 vehicle-plate-7）
function cloneCard(template, selector) {
    idCounter++;
    const card = template.content.cloneNode(true).querySelector(selector);
    card.querySelectorAll("input, select").forEach(input => {
        input.id = input.dataset.field + "-" + idCounter;
    });
    card.querySelectorAll("label[data-for]").forEach(label => {    // label 的 for 也要跟著改
        label.htmlFor = label.dataset.for + "-" + idCounter;
    });
    return card;
}

// 新增一個活動（裡面先放一台車）；回傳這張活動卡
function addEvent() {
    const card = cloneCard(eventTemplate, ".event-card");
    eventList.appendChild(card);
    addVehicle(card);
    return card;
}

// 在某個活動裡新增一台車；回傳這張車輛卡
function addVehicle(eventCard) {
    const card = cloneCard(vehicleTemplate, ".vehicle-card");
    eventCard.querySelector(".vehicle-list").appendChild(card);
    updateCards();
    return card;
}

// 重新整理所有卡片：編號、星期、車輛數、刪除鈕、新增鈕
function updateCards() {
    const events = eventList.querySelectorAll(".event-card");
    events.forEach(eventCard => {
        eventCard.querySelector(".btn-remove-event").hidden = events.length === 1;   // 只剩一個活動時不能刪

        const date = eventCard.querySelector(".event-date").value;
        eventCard.querySelector(".event-weekday").textContent = weekdayText(date);   // 日期旁邊的小字：星期幾

        const vehicles = eventCard.querySelectorAll(".vehicle-card");
        eventCard.querySelector(".vehicle-count").textContent = `（${vehicles.length} 台）`;
        vehicles.forEach((vehicleCard, j) => {
            vehicleCard.querySelector(".vehicle-no").textContent = j + 1;   // 左邊的圓形編號
            vehicleCard.querySelector(".btn-remove-vehicle").hidden = vehicles.length === 1;   // 只剩一台時不能刪
        });
        eventCard.querySelector(".btn-add-vehicle").hidden = vehicles.length >= MAX_VEHICLES;
    });
    addEventButton.disabled = events.length >= MAX_EVENTS;
    addEventButton.querySelector("span").textContent = addEventButton.disabled
        ? `已達 ${MAX_EVENTS} 個活動上限`
        : "新增另一個活動";
    showEvent(activeEventIndex);
}

// 把畫面上的活動卡、車輛卡收集成兩層的陣列：[ { eventName, ..., vehicles: [ {...}, {...} ] } ]
function collectEvents() {
    return [...eventList.querySelectorAll(".event-card")].map(eventCard => ({
        eventName: eventCard.querySelector(".event-name").value.trim(),
        eventDate: eventCard.querySelector(".event-date").value,
        campus: eventCard.querySelector(".event-campus").value,
        vehicles: [...eventCard.querySelectorAll(".vehicle-card")].map(card => ({
            plate: card.querySelector(".vehicle-plate").value.trim().toUpperCase(),
            owner: card.querySelector(".vehicle-owner").value.trim(),
            phone: card.querySelector(".vehicle-phone").value.trim(),
            entryTime: card.querySelector(".vehicle-time").value,
        })),
    }));
}

addEventButton.addEventListener("click", () => {
    const card = addEvent();
    showEvent(eventList.children.length - 1);
    card.querySelector(".event-name").focus();                     // 新活動的第一格自動游標
});

// 活動卡、車輛卡、按鈕都是後來才產生的 → 監聽外層的 eventList（事件委派）
eventList.addEventListener("click", (event) => {
    const eventCard = event.target.closest(".event-card");
    if (event.target.closest(".btn-add-vehicle")) {                // 在這個活動新增車輛
        addVehicle(eventCard).querySelector(".vehicle-plate").focus();
    } else if (event.target.closest(".btn-remove-vehicle")) {      // 刪除一台車
        event.target.closest(".vehicle-card").remove();
        updateCards();
    } else if (event.target.closest(".btn-remove-event")) {        // 刪除整個活動（連同裡面的車）
        if (!confirm(`確定要刪除${currentEventLabel.textContent}和裡面的車輛嗎？`)) return;
        eventCard.remove();
        updateCards();
    }
});

// 活動日期改了 → 日期旁邊的星期跟著改
eventList.addEventListener("change", (event) => {
    if (event.target.classList.contains("event-date")) updateCards();
});

formStep2.addEventListener("submit", (event) => {
    event.preventDefault();
    vehicleError.textContent = "";
    if (!DEBUG_MODE) {
        const invalidField = formStep2.querySelector("input:invalid, select:invalid");
        if (invalidField) {
            const eventCard = invalidField.closest(".event-card");
            showEvent(Array.from(eventList.children).indexOf(eventCard));
            invalidField.reportValidity();
            return;
        }
    }

    const events = collectEvents();

    if (!DEBUG_MODE) {                                             // DEBUG 模式不檢查
        // ① 每個活動的日期都要在 2 個工作天之後
        const tooSoon = events.findIndex(ev => !isDateAllowed(ev.eventDate));
        if (tooSoon !== -1) {
            vehicleError.textContent = `活動 ${tooSoon + 1} 的日期需在 2 個工作天之後，請重新選擇。`;
            showEvent(tooSoon);
            eventList.querySelectorAll(".event-date")[tooSoon].focus();
            return;
        }
        // ② 同一天、同一個校區，同一台車只能登記一次（不同天或不同校區可以）
        // flatMap：每個活動的每台車都變成一個「日期|校區|車號」，再攤平成一個陣列
        const keys = events.flatMap(ev => ev.vehicles.map(v => `${ev.eventDate}|${ev.campus}|${v.plate}`));
        if (new Set(keys).size !== keys.length) {                  // Set 會自動去掉重複的值
            vehicleError.textContent = "有車輛在同一天、同一個校區重複登記，請檢查。";
            return;
        }
    }

    applyData.events = events;                                     // 兩層的陣列，直接存一個欄位
    showStep(3);
});

// 活動日期是否在 2 個工作天之後
function isDateAllowed(value) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return countWorkdays(today, new Date(value + "T00:00")) >= 2;
}

addEvent();                                                        // 一開始先放一個活動（裡面一台車）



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
const confirmEvents = document.getElementById("confirm-events");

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
        el.textContent = data[el.dataset.key] ?? "";               // 一樣用 textContent 防 XSS；沒有資料就填空白
    });
}

// ===== 確認頁：顯示資料 =====

// 重建確認頁的活動卡、車輛卡（進入第 4 步、刪除活動或車輛時用）
// 每一行記下自己對應到第 2 步的哪個輸入框（data-source = 那個輸入框的 id），修改時才知道要改哪裡
function renderConfirm() {
    confirmEvents.replaceChildren();
    const eventCards = eventList.querySelectorAll(".event-card");
    eventCards.forEach((eventCard, i) => {
        const card = cloneTemplate("confirm-event-template");
        card.querySelector(".event-title").textContent = "活動 " + (i + 1);
        card.querySelector(".btn-delete-event").hidden = eventCards.length === 1;
        linkRows(card, eventCard);

        const vehicleCards = eventCard.querySelectorAll(".vehicle-card");
        vehicleCards.forEach((vehicleCard, j) => {
            const vCard = cloneTemplate("confirm-vehicle-template");
            vCard.querySelector(".vehicle-title").textContent = "車輛 " + (j + 1);
            vCard.querySelector(".btn-delete-vehicle").hidden = vehicleCards.length === 1;
            linkRows(vCard, vehicleCard);
            card.querySelector(".confirm-vehicles").appendChild(vCard);
        });
        confirmEvents.appendChild(card);
    });
    refreshConfirm();
}

// 複製模具：拿到 <template id="..."> 裡第一個元素的複製品
function cloneTemplate(id) {
    return document.getElementById(id).content.cloneNode(true).firstElementChild;
}

// 把確認卡片裡每一行（data-field）連到第 2 步卡片裡同一個欄位的輸入框
// 例如 data-field="vehicle-plate" → 找第 2 步車輛卡裡 data-field="vehicle-plate" 的輸入框，記下它的 id
function linkRows(confirmCard, sourceCard) {
    confirmCard.querySelectorAll(":scope > .confirm-row").forEach(row => {   // :scope > 只找自己這層，不找裡面車輛卡的
        row.dataset.source = sourceCard.querySelector(`[data-field="${row.dataset.field}"]`).id;
    });
}

// 只更新文字，不重建卡片（原地修改後用）
function refreshConfirm() {
    fillKeys(confirmInfo, applyData);
    confirmEvents.querySelectorAll(".confirm-event").forEach((card, i) => {
        const ev = applyData.events[i];
        fillKeys(card, {
            eventName: ev.eventName,
            eventDate: formatDate(ev.eventDate) + "（" + weekdayText(ev.eventDate) + "）",
            campus: ev.campus,
        });
        card.querySelectorAll(".confirm-vehicle").forEach((vCard, j) => {
            const vehicle = ev.vehicles[j];
            fillKeys(vCard, { ...vehicle, entryTime: formatDate(ev.eventDate) + " " + vehicle.entryTime });
        });
    });
}


// ===== 確認頁：原地修改 =====

// 找出這一行對應到第 1、2 步的哪個輸入框（資料只存在那裡一份）
function getSource(row) {
    return document.getElementById(row.dataset.source);
}

// 開始修改：文字 → 輸入框
function startEdit(row) {
    const valueEl = row.querySelector("[data-key]");
    const source = getSource(row);
    let input;

    if (source.tagName === "SELECT") {                             // 校區是下拉選單 → 複製一份一樣的選項
        input = document.createElement("select");
        [...source.options].filter(o => o.value).forEach(o => input.add(new Option(o.text, o.value)));
    } else {
        input = document.createElement("input");
        input.type = source.type;                                  // 沿用原本輸入框的設定
        if (source.pattern) input.pattern = source.pattern;
        if (source.hasAttribute("data-plate")) input.dataset.plate = "";   // 車號修改框也自動補 -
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
    if (source.classList.contains("event-date") && !DEBUG_MODE && !isDateAllowed(input.value)) {
        input.setCustomValidity("活動日期需在 2 個工作天之後");
    }

    if (!DEBUG_MODE && !input.checkValidity()) {                   // 格式錯誤
        row.classList.add("invalid");
        if (!auto) input.reportValidity();                         // 手動儲存才跳出泡泡
        return;
    }

    source.value = input.value;                                    // ① 寫回第 1、2 步
    updateCards();                                                 //    日期改了 → 星期跟著改

    Object.assign(applyData, Object.fromEntries(new FormData(form)));   // ② 重新收集
    applyData.events = collectEvents();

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

    // 刪除：找到第 2 步對應的卡片刪掉，再重新收集、重畫確認頁
    // 用確認卡片裡第一行的 data-source（輸入框 id）找回第 2 步的卡片
    const deleteVehicle = event.target.closest(".btn-delete-vehicle");
    const deleteEvent = event.target.closest(".btn-delete-event");
    if (!deleteVehicle && !deleteEvent) return;

    const confirmCard = event.target.closest(deleteVehicle ? ".confirm-vehicle" : ".confirm-event");
    const title = confirmCard.querySelector(deleteVehicle ? ".vehicle-title" : ".event-title").textContent;
    if (!confirm(`確定要刪除${title}${deleteEvent ? "和裡面的車輛" : ""}嗎？`)) return;

    const source = getSource(confirmCard.querySelector(".confirm-row"));
    source.closest(deleteVehicle ? ".vehicle-card" : ".event-card").remove();
    updateCards();
    applyData.events = collectEvents();
    renderConfirm();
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

// ===== 送出：存進 localStorage（讀寫用 data.js 的 loadAll / saveAll） =====

// 產生單號：UT-年月日-今天第幾筆，例如 UT-261202-01
// 找出今天已經用過的最大流水號，新單號 = 最大號 + 1
function makeId(list) {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const prefix = "UT-" + String(now.getFullYear()).slice(2) + pad(now.getMonth() + 1) + pad(now.getDate());
    const usedNumbers = list
        .filter(app => app.id.startsWith(prefix))                  // 只看今天的單號
        .map(app => Number(app.id.slice(-2)));                     // "UT-261202-03" → 最後兩個字 "03" → 數字 3
    return prefix + "-" + pad(Math.max(0, ...usedNumbers) + 1);    // 今天還沒有任何單號時，Math.max(0) = 0
}

// 重複申請檢查：同一台車、同一天、同一個校區，已經有一個「沒被退件、沒取消」的活動 → 擋下
// 允許：同一台車在不同校區或不同日期
function findDuplicate(list) {
    const active = flattenEvents(list).filter(ev => !["rejected", "cancelled"].includes(ev.status));
    for (const event of applyData.events) {
        for (const v of event.vehicles) {
            const same = active.find(ev => ev.eventDate === event.eventDate && ev.campus === event.campus
                && ev.vehicles.some(o => o.plate === v.plate));
            if (same) return `車號 ${v.plate} 在 ${event.eventDate} 已經登記過${event.campus}，不需要重複申請`;
        }
    }
    return null;
}

formStep4.addEventListener("submit", async (event) => {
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

    const list = await loadAll();                                  // 讀出目前全部申請（含 seed.json 的預設資料）
    const duplicate = findDuplicate(list);
    if (duplicate) {
        signError.textContent = duplicate;
        return;
    }

    // 依照 seed.json 的格式整理：兩層（申請 → 活動），每個活動各自有狀態、審核紀錄
    const record = {
        id: makeId(list),
        applicant: applyData.applicant,
        unit: applyData.unit,
        email: applyData.email,
        remark: document.getElementById("remark").value.trim(),
        signature: hasSigned ? signPad.toDataURL("image/png") : "",
        submittedAt: new Date().toISOString(),
        events: applyData.events.map((ev, i) => ({
            no: i + 1,                                             // 活動編號：審核、撤回時用「單號 + 活動編號」找到它
            eventName: ev.eventName,
            eventDate: ev.eventDate,
            campus: ev.campus,
            status: "pending",
            reviewedAt: null,
            reviewNote: "",
            cancelledAt: null,
            vehicles: ev.vehicles,
        })),
    };
    list.push(record);
    saveAll(list);                                                 // 陣列 → 字串存進 localStorage

    // 模擬寄信：把申請單號和申請內容寄給申請人（mail.js）
    sendMail("submitted", [record.email], `【臨時停車申請】已收到您的申請（單號 ${record.id}）`, [
        `${record.applicant} 您好：`,
        "我們已收到您的臨時停車申請，請保存申請單號，之後查詢或撤回申請都需要用到。",
        "",
        ...appSummary(record),
        "",
        "查詢或撤回：到「查詢我的登記 → 申請人查詢」，輸入申請單號與這個 Email。",
    ]);

    document.getElementById("success-id").textContent = record.id;
    // 「前往查詢」直接打開申請人查詢，並帶入這次的單號
    document.getElementById("success-link").href = "lookupPage.html?tab=applicant&id=" + encodeURIComponent(record.id);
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
        activeEventIndex,
        events: collectEvents(),                                   // 第 2 步的活動和車輛（兩層）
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
    if (minutes > DRAFT_MINUTES || !Array.isArray(draft.events)) return;   // 超過 15 分鐘、或是舊版的暫存 → 不恢復

    // 第 1 步：依欄位的 name 填回去
    for (const [name, value] of Object.entries(draft.info)) {
        if (form.elements[name]) form.elements[name].value = value;
    }

    // 第 2 步：清掉預設的活動，照暫存的內容一個活動、一台車地加回去
    eventList.replaceChildren();
    draft.events.forEach(ev => {
        const eventCard = addEvent();                              // addEvent 會先放一台空的車
        eventCard.querySelector(".event-name").value = ev.eventName;
        eventCard.querySelector(".event-date").value = ev.eventDate;
        eventCard.querySelector(".event-campus").value = ev.campus;
        eventCard.querySelector(".vehicle-list").replaceChildren();   // 拿掉那台空的車
        ev.vehicles.forEach(v => {
            const card = addVehicle(eventCard);
            card.querySelector(".vehicle-plate").value = v.plate;
            card.querySelector(".vehicle-owner").value = v.owner;
            card.querySelector(".vehicle-phone").value = v.phone;
            card.querySelector(".vehicle-time").value = v.entryTime;
        });
        if (!ev.vehicles.length) addVehicle(eventCard);            // 每個活動至少要有一台
    });
    if (!eventList.children.length) addEvent();                    // 至少要有一個活動
    updateCards();                                                 // 星期、車輛日期跟著更新

    // 第 3、4 步
    showEvent(Number.isInteger(draft.activeEventIndex) ? draft.activeEventIndex : 0);
    agreeRules.checked = draft.agreed;
    continueBtn.disabled = !DEBUG_MODE && !agreeRules.checked;
    document.getElementById("remark").value = draft.remark;

    // 回到暫存時的步驟（前面步驟的資料要先收進 applyData）
    Object.assign(applyData, draft.info, { events: collectEvents() });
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


// ===== 「清除暫存資料」懸浮按鈕（右上角，深色模式按鈕下面）=====
// 示範用：把這個瀏覽器裡存的資料清掉，回到 seed.json 的預設示範資料
//   resetData()（data.js）：清掉所有申請、寄信紀錄，下次會重新載入 seed.json
//   另外也清掉申請頁的草稿、管理員頁的登入和篩選條件（sessionStorage）
// 深淺色主題、「書面報告」提示看過了沒，這些是使用者的設定 → 保留
document.getElementById("reset-data").addEventListener("click", () => {
    if (!confirm("確定要清除這個瀏覽器的暫存資料嗎？\n所有送出的申請、寄信紀錄和填到一半的草稿都會清掉，回到預設示範資料。")) return;
    resetData();
    clearDraft();                                                  // 刪掉草稿，isDirty 也會變回 false，重新整理時不會跳出詢問
    sessionStorage.clear();
    location.reload();                                             // 重新整理 → 重新載入 seed.json
});

// 把按鈕放在深色模式按鈕的正下方：右邊對齊；往下捲、導航欄看不到時，就貼在畫面最上面
// （導航欄是 main.js 之後才載入的，所以用 setInterval 定時再對一次）
const resetFab = document.getElementById("reset-data");
function placeResetFab() {
    const toggle = document.querySelector(".theme-toggle");
    const navbar = document.querySelector(".navbar");
    if (!toggle || !navbar) return;
    const t = toggle.getBoundingClientRect();
    resetFab.style.right = `${document.documentElement.clientWidth - t.right}px`;
    resetFab.style.top = `${Math.max(12, navbar.getBoundingClientRect().bottom + 12)}px`;
}
addEventListener("scroll", placeResetFab, { passive: true });
addEventListener("resize", placeResetFab);
setInterval(placeResetFab, 500);
placeResetFab();
