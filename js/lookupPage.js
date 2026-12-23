// =================================================================
// lookupPage.js：查詢頁（網頁 DEMO 版）
//
// 兩種查詢方式：
//   車主查詢：車號 + 車主電話後三碼 → 只看到有自己這台車的申請，不能撤回
//   申請人查詢：申請單號 + Email → 列出這個 Email 名下所有活動（已過期的會標註、不能撤回），每個活動可以分開撤回
//
// 網頁版沒有伺服器：資料從 localStorage 讀（data.js 的 loadAll），寄信用 mail.js 模擬
// ⚠️ 驗證在瀏覽器裡做，F12 可以繞過，所以只適合展示；部署版的驗證在 server.js
// =================================================================

// ===== 1. 分頁切換 =====
const tabs = {
    owner: document.getElementById("tab-owner"),
    applicant: document.getElementById("tab-applicant"),
};

// 切換到指定的分頁：按鈕標成選中、對應的區塊顯示、另一個藏起來
function switchTab(name) {
    for (const [key, tab] of Object.entries(tabs)) {
        const selected = key === name;
        tab.setAttribute("aria-selected", selected);
        document.getElementById("panel-" + key).hidden = !selected;
    }
}

tabs.owner.addEventListener("click", () => switchTab("owner"));
tabs.applicant.addEventListener("click", () => switchTab("applicant"));


// 顯示「共找到 N 個活動」（放在結果區最上面）
// 一張申請可以有好幾個活動，每個活動分開審核，所以結果是「一個活動一張卡片」
function showCount(box, count) {
    const p = document.createElement("p");
    p.className = "result-count";
    p.textContent = `共找到 ${count} 個活動`;
    box.appendChild(p);
}

// 依活動日期排序：還沒過期的排前面（日期近的在上面），已過期的排後面（最近過期的在上面）
function sortByDate(a, b) {
    const expiredA = isExpired(a), expiredB = isExpired(b);
    if (expiredA !== expiredB) return expiredA ? 1 : -1;
    return expiredA ? b.eventDate.localeCompare(a.eventDate) : a.eventDate.localeCompare(b.eventDate);
}

// 已過期的活動：日期後面顯示「已過期」小標籤
function markExpired(card, ev) {
    card.querySelector(".expired-tag").hidden = !isExpired(ev);
    card.classList.toggle("is-expired", isExpired(ev));            // 整張卡片淡一點（CSS）
}

// 活動日期加上星期，例如 2026/12/18（星期五）
function dateText(value) {
    return formatDate(value) + "（" + getWeekday(value) + "）";
}


// ===== 2. 車主查詢（只能看） =====
const ownerForm = document.getElementById("owner-form");
const ownerResult = document.getElementById("owner-result");
const ownerError = document.getElementById("owner-error");

ownerForm.addEventListener("submit", async (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    const plate = document.getElementById("owner-plate").value.trim().toUpperCase();
    const last3 = document.getElementById("owner-last3").value.trim();

    ownerResult.replaceChildren();
    const wait = lockRemaining("lookup");                          // 錯太多次 → 先暫停，避免一個一個試後三碼
    if (wait > 0) {
        ownerError.textContent = `嘗試次數過多，請 ${wait} 秒後再試`;
        return;
    }

    // 攤平成「一個活動一筆」，只留下「有這台車、而且這台車的車主電話末三碼相符」的活動
    const found = flattenEvents(await loadAll())
        .filter(ev => /^\d{3}$/.test(last3) && ev.vehicles.some(v =>
            v.plate === plate && v.phone.replace(/\D/g, "").endsWith(last3)))
        .sort(sortByDate)
        .map(ev => {
            const vehicle = ev.vehicles.find(v => v.plate === plate);
            return { ...ev, plate: vehicle.plate, entryTime: vehicle.entryTime };   // 只放自己這台車的資料
        });
    if (found.length === 0) recordFailure("lookup");
    else clearFailures("lookup");

    // 找不到時只顯示同一句話，別人無法試出某台車有沒有申請過
    ownerError.textContent = found.length ? "" : "查無資料，請確認車號與電話後三碼是否正確。";
    if (found.length) showCount(ownerResult, found.length);

    found.forEach(ev => {                                          // 每一筆是一個活動裡的這台車
        const card = cloneTemplate("owner-template");
        fillKeys(card, {
            ...ev,
            statusText: STATUS_TEXT[ev.status],
            date: dateText(ev.eventDate),
            applicantUnit: `${ev.unit}（${ev.applicant}）`,
            note: ev.status === "rejected" ? "退件原因：" + ev.reviewNote : "",
        });
        card.querySelector(".status-badge").classList.add("status-" + ev.status);
        markExpired(card, ev);
        ownerResult.appendChild(card);
    });
});


// ===== 3. 申請人查詢（可以撤回） =====
const applicantForm = document.getElementById("applicant-form");
const applicantResult = document.getElementById("applicant-result");
const applicantError = document.getElementById("applicant-error");
const idInput = document.getElementById("applicant-id");
const emailInput = document.getElementById("applicant-email");

// 記住這次查詢用的單號和 Email：撤回時要一起送給伺服器「再驗證一次」
let lastSerial = "";
let lastEmail = "";

// 申請人驗證：單號存在、而且是這個 Email 申請的，才算本人 → 回傳 Email（小寫），不通過回傳 null
function verifyApplicant(all, serial, email) {
    const app = all.find(item => item.id === serial);
    if (!app || !email || app.email.toLowerCase() !== email.toLowerCase()) return null;
    return app.email.toLowerCase();
}

async function searchApplicant(countFailure = true) {
    applicantResult.replaceChildren();
    const wait = lockRemaining("lookup");
    if (wait > 0) {
        applicantError.textContent = `嘗試次數過多，請 ${wait} 秒後再試`;
        return;
    }

    const all = await loadAll();
    const email = verifyApplicant(all, lastSerial, lastEmail);
    if (!email) {
        if (countFailure) recordFailure("lookup");
        applicantError.textContent = "查無資料，請確認申請單號與 Email 是否正確。";
        return;
    }
    clearFailures("lookup");

    // 同一個 Email 名下的所有活動（一個活動一筆）；已過期的也列出來，排在後面並標註
    const list = flattenEvents(all)
        .filter(ev => ev.email.toLowerCase() === email)
        .sort(sortByDate);
    applicantError.textContent = list.length ? "" : "目前沒有任何申請。";
    if (list.length) showCount(applicantResult, list.length);

    list.forEach(ev => {                                           // 每一筆是一個活動
        const card = cloneTemplate("applicant-template");
        fillKeys(card, {
            ...ev,
            idText: `單號 ${ev.id}・活動 ${ev.no}`,
            statusText: STATUS_TEXT[ev.status],
            applicantUnit: `${ev.applicant}（${ev.unit}）`,
            date: dateText(ev.eventDate),
            vehicleText: ev.vehicles.map(v => `${v.plate}（${v.entryTime} 進入）`).join("、"),
            note: ev.status === "rejected" ? "退件原因：" + ev.reviewNote : "",
        });
        card.querySelector(".status-badge").classList.add("status-" + ev.status);
        markExpired(card, ev);

        // 待審核、已核准、而且還沒過期才可以撤回；已退件、已取消、已過期的不顯示按鈕
        const cancelBtn = card.querySelector(".btn-cancel");
        cancelBtn.hidden = isExpired(ev) || !["pending", "approved"].includes(ev.status);
        cancelBtn.dataset.id = ev.id;                              // 撤回鈕記住自己是哪張申請的第幾個活動
        cancelBtn.dataset.no = ev.no;
        applicantResult.appendChild(card);
    });
}

applicantForm.addEventListener("submit", (event) => {
    event.preventDefault();
    lastSerial = idInput.value.trim().toUpperCase();
    lastEmail = emailInput.value.trim();
    searchApplicant();
});

// 撤回：按鈕是 JS 產生的 → 監聽外層（事件委派）
applicantResult.addEventListener("click", async (event) => {
    const btn = event.target.closest(".btn-cancel");
    if (!btn) return;
    if (!confirm(`確定要撤回活動 ${btn.dataset.no} 嗎？撤回後無法恢復，系統會通知管理員；同一張申請的其他活動不受影響。`)) return;

    // 撤回前再驗證一次：這個活動要是「這個 Email 的」、還沒過期、而且是待審核或已核准
    const all = await loadAll();
    const email = verifyApplicant(all, lastSerial, lastEmail);
    const app = all.find(item => item.id === btn.dataset.id);
    const ev = app && app.events.find(item => item.no === Number(btn.dataset.no));   // 這張申請的第幾個活動
    if (!email || !ev || app.email.toLowerCase() !== email || isExpired(ev)
        || !["pending", "approved"].includes(ev.status)) {
        alert("無法撤回：驗證資訊不符，或這筆申請已無法撤回");
        return searchApplicant(false);
    }

    // 不刪除資料：這個活動的狀態改成「已取消申請」，記下撤回時間（同一張申請的其他活動不變）
    // ev 就是 all 裡面那個物件本身，所以改 ev，all 也一起改了
    const before = STATUS_LABEL[ev.status];
    ev.status = "cancelled";
    ev.cancelledAt = new Date().toISOString();
    saveAll(all);

    // 模擬寄信：通知管理員，也寄一封確認信給申請人（mail.js）
    const subject = `（單號 ${app.id}・活動 ${ev.no}）`;
    sendMail("cancelled", [ADMIN_EMAIL], `【臨時停車申請】申請人撤回活動${subject}`, [
        "管理員您好：",
        `申請人 ${app.applicant}（${app.email}）已撤回以下活動，撤回前的狀態是「${before}」。`,
        "",
        ...appSummary(app, [ev]),
    ]);
    sendMail("cancelled", [app.email], `【臨時停車申請】已撤回您的活動${subject}`, [
        `${app.applicant} 您好：`,
        "您已撤回以下活動，管理員也已收到通知。資料會保留在系統中，狀態為「已取消申請」；同一張申請的其他活動不受影響。",
        "",
        ...appSummary(app, [ev]),
    ]);

    searchApplicant(false);                                        // 重新查詢，狀態會變成「已取消申請」
});


// ===== 4. 從送出完成頁過來：網址 ?tab=applicant&id=單號 → 直接打開申請人查詢並帶入單號 =====
const params = new URLSearchParams(location.search);
if (params.get("tab") === "applicant") {
    switchTab("applicant");
    idInput.value = params.get("id") || "";
}


// ===== 「帶入範例資料」按鈕：按下去會出現選單，選一筆就填好查詢欄位（不會自動按查詢） =====
// 三筆都是 seed.json 裡的示範資料：
//   過期：活動日期已經過了 → 查得到，但會標註「已過期」、不能撤回
//   範例二：一個活動、兩台車，已核准
//   範例三：兩個活動，一個待審核、一個已退件（同一張申請分開審核）
const SAMPLES = [
    { label: "過期", id: "UT-261220-01" },
    { label: "範例二", id: "UT-261219-01" },
    { label: "範例三", id: "UT-261215-01" },
];

// 選單每一項下面的小字，例如「晉級的巨人日・2009/09/09」「壁外調查說明會 等 2 個活動」
function sampleDesc(app) {
    if (!app) return "找不到這筆資料（請先清除暫存資料）";
    const first = app.events[0];
    return app.events.length > 1
        ? `${first.eventName} 等 ${app.events.length} 個活動`
        : `${first.eventName}・${formatDate(first.eventDate)}`;
}

// 填入欄位，並送出 input 事件（車號才會自動轉大寫、補 -）
function setSample(input, value) {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}

// 把某一筆申請填進車主查詢或申請人查詢的欄位
function fillSample(form, app) {
    if (form === "owner") {
        // 車主查詢：第一個還沒過期的活動裡的第一台車（都過期就用第一個活動）→ 車號 + 電話後三碼
        const ev = app.events.find(item => !isExpired(item)) || app.events[0];
        const car = ev.vehicles[0];
        setSample(document.getElementById("owner-plate"), car.plate);
        setSample(document.getElementById("owner-last3"), car.phone.replace(/\D/g, "").slice(-3));
    } else {
        // 申請人查詢：申請單號 + Email
        setSample(idInput, app.id);
        setSample(emailInput, app.email);
    }
}

// 打開 / 關閉某一個選單
function toggleSampleMenu(btn, open) {
    const menu = btn.nextElementSibling;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open);
}

document.querySelectorAll("[data-sample]").forEach(btn => {
    // 在按鈕後面放一個選單（三個選項）；選單的內容等按下去時才用最新的資料產生
    const menu = document.createElement("div");
    menu.className = "sample-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    btn.after(menu);
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");

    btn.addEventListener("click", async () => {
        if (!menu.hidden) return toggleSampleMenu(btn, false);   // 已經打開 → 再按一次就關起來
        const apps = await loadAll();
        menu.replaceChildren(...SAMPLES.map(sample => {
            const app = apps.find(item => item.id === sample.id);
            const item = document.createElement("button");
            item.type = "button";
            item.setAttribute("role", "menuitem");
            item.disabled = !app;                                  // 資料被刪掉了 → 不能選
            const title = document.createElement("strong");
            title.textContent = sample.label;
            const desc = document.createElement("small");
            desc.textContent = sampleDesc(app);                    // 資料是 JSON 來的 → 用 textContent
            item.append(title, desc);
            item.addEventListener("click", () => {
                fillSample(btn.dataset.sample, app);
                toggleSampleMenu(btn, false);
            });
            return item;
        }));
        toggleSampleMenu(btn, true);
    });
});

// 點選單外面、或按 Esc → 關掉選單
document.addEventListener("click", (event) => {
    document.querySelectorAll("[data-sample]").forEach(btn => {
        if (!btn.parentElement.contains(event.target)) toggleSampleMenu(btn, false);
    });
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") document.querySelectorAll("[data-sample]").forEach(btn => toggleSampleMenu(btn, false));
});
