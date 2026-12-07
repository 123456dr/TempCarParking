// =================================================================
// lookupPage.js：查詢頁（網頁 DEMO 版）
//
// 兩種查詢方式：
//   車主查詢：車號 + 車主電話後三碼 → 只看到有自己這台車的申請，不能撤回
//   申請人查詢：申請單號 + Email → 列出這個 Email 名下尚未過期的活動，每個活動可以分開撤回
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
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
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

    // 同一個 Email 名下、還沒過期的活動，依活動日期排序（一個活動一筆）
    const list = flattenEvents(all)
        .filter(ev => ev.email.toLowerCase() === email && !isExpired(ev))
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    applicantError.textContent = list.length ? "" : "目前沒有尚未過期的申請。";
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

        // 待審核、已核准才可以撤回；已退件、已取消的不顯示按鈕
        const cancelBtn = card.querySelector(".btn-cancel");
        cancelBtn.hidden = !["pending", "approved"].includes(ev.status);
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
