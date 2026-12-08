// =================================================================
// lookupPage.js：查詢頁（部署 DEMO 版）
//
// 兩種查詢方式：
//   車主查詢：車號 + 車主電話後三碼 → 只看到有自己這台車的申請，不能撤回
//   申請人查詢：申請單號 + Email → 列出這個 Email 名下尚未過期的活動，每個活動可以分開撤回
//
// 驗證、錯誤次數限制、撤回都在 server.js 裡做，瀏覽器這邊改不到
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
    ownerError.textContent = "查詢中...";
    let found;
    try {
        found = await api("POST", "/api/lookup/owner", { plate, last3 });
    } catch (error) {
        ownerError.textContent = error.message;                    // 例如「嘗試次數過多，請 60 秒後再試」
        return;
    }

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

async function searchApplicant() {
    applicantResult.replaceChildren();
    applicantError.textContent = "查詢中...";
    let result;
    try {
        result = await api("POST", "/api/lookup/applicant", { id: lastSerial, email: lastEmail });
    } catch (error) {
        applicantError.textContent = error.message;
        return;
    }

    if (!result.verified) {
        applicantError.textContent = "查無資料，請確認申請單號與 Email 是否正確。";
        return;
    }
    const list = result.applications;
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

    let result;
    try {
        // 一起送出查詢時的單號和 Email，伺服器會再驗證一次才撤回
        // 網址：/api/applications/單號/events/活動編號/cancel
        result = await api("POST", `/api/applications/${encodeURIComponent(btn.dataset.id)}/events/${btn.dataset.no}/cancel`,
            { serial: lastSerial, email: lastEmail });
    } catch (error) {
        alert(error.message);
        return;
    }
    showMailToasts(result.mails);                                  // 右下角跳出寄給管理員、寄給自己的兩封通知
    searchApplicant();                                             // 重新查詢，這個活動的狀態會變成「已取消申請」
});


// ===== 4. 從送出完成頁過來：網址 ?tab=applicant&id=單號 → 直接打開申請人查詢並帶入單號 =====
const params = new URLSearchParams(location.search);
if (params.get("tab") === "applicant") {
    switchTab("applicant");
    idInput.value = params.get("id") || "";
}
