// =================================================================
// lookupPage.js：查詢頁（部署 DEMO 版）
//
// 兩種查詢方式：
//   車主查詢：車號 + 車主電話後三碼 → 只看到有自己這台車的申請，不能撤回
//   申請人查詢：申請單號 + Email → 列出這個 Email 名下所有活動（已過期的會標註、不能撤回），每個活動可以分開撤回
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

    found.sort(sortByDate).forEach(ev => {                                          // 每一筆是一個活動裡的這台車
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
    // 伺服器回傳這個 Email 名下的所有活動（已過期的也有），排序後已過期的排在後面並標註
    const list = result.applications.sort(sortByDate);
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


// ===== 「帶入範例資料」按鈕：按下去會出現選單，選一筆就填好查詢欄位（不會自動按查詢） =====
// 部署版的資料在伺服器，瀏覽器拿不到全部申請 → 範例的查詢資料直接寫在這裡
// 三筆都在 data/applications.json 的預設資料裡：
//   過期：活動日期已經過了 → 查得到，但會標註「已過期」、不能撤回
//   範例二：一個活動、兩台車，已核准
//   範例三：兩個活動，一個待審核、一個已退件（同一張申請分開審核）
const SAMPLES = [
    { label: "過期", desc: "晉級的巨人日・2009/09/09", id: "UT-261220-01", email: "yeager@example.com", plate: "AOT-0909", last3: "909" },
    { label: "範例二", desc: "自由之日・2027/01/23", id: "UT-261219-01", email: "everybody@example.com", plate: "FRE-0123", last3: "301" },
    { label: "範例三", desc: "壁外調查說明會 等 2 個活動", id: "UT-261215-01", email: "mikasa@example.com", plate: "SCT-0001", last3: "810" },
];

// 填入欄位，並送出 input 事件（車號才會自動轉大寫、補 -）
function setSample(input, value) {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}

// 把某一筆範例填進車主查詢或申請人查詢的欄位
function fillSample(form, sample) {
    if (form === "owner") {
        setSample(document.getElementById("owner-plate"), sample.plate);
        setSample(document.getElementById("owner-last3"), sample.last3);
    } else {
        setSample(idInput, sample.id);
        setSample(emailInput, sample.email);
    }
}

// 打開 / 關閉某一個選單
function toggleSampleMenu(btn, open) {
    const menu = btn.nextElementSibling;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open);
}

document.querySelectorAll("[data-sample]").forEach(btn => {
    // 在按鈕後面放一個選單（三個選項）
    const menu = document.createElement("div");
    menu.className = "sample-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    menu.append(...SAMPLES.map(sample => {
        const item = document.createElement("button");
        item.type = "button";
        item.setAttribute("role", "menuitem");
        const title = document.createElement("strong");
        title.textContent = sample.label;
        const desc = document.createElement("small");
        desc.textContent = sample.desc;
        item.append(title, desc);
        item.addEventListener("click", () => {
            fillSample(btn.dataset.sample, sample);
            toggleSampleMenu(btn, false);
        });
        return item;
    }));
    btn.after(menu);
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", () => toggleSampleMenu(btn, menu.hidden));   // 關著就打開、開著就關起來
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
