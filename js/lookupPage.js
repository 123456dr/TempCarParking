// =================================================================
// lookupPage.js（部署 DEMO 版）：查詢頁
//
// 流程：
//   輸入「車號」+「申請人 Email 或 車主電話後三碼」
//   → 送到伺服器驗證 → 伺服器只回傳符合的申請 → 顯示成卡片 → 可以刪除
//
// 驗證、錯誤次數限制都在 server.js 裡做，瀏覽器這邊改不到
// =================================================================

const resultBox = document.getElementById("lookup-result");        // 放查詢結果卡片的位置
const lookupError = document.getElementById("lookup-error");        // 顯示錯誤訊息的位置

// 記住這次查詢用的車號和驗證資訊，刪除時要一起送給伺服器再驗證一次
let lastPlate = "";
let lastVerify = "";


// 查詢並顯示結果
async function search() {
    // 讀取輸入框：trim() 去掉前後空白；車號一律轉大寫
    lastPlate = document.getElementById("lookup-plate").value.trim().toUpperCase();
    lastVerify = document.getElementById("lookup-verify").value.trim();

    resultBox.replaceChildren();                                   // 清空上一次的結果
    lookupError.textContent = "查詢中...";

    let found;
    try {
        found = await api("POST", "/api/lookup", { plate: lastPlate, verify: lastVerify });
    } catch (error) {
        lookupError.textContent = error.message;                   // 例如「嘗試次數過多，請 60 秒後再試」
        return;
    }

    // 找不到時只顯示同一句話，別人無法試出某台車有沒有申請過
    lookupError.textContent = found.length ? "" : "查無資料，請確認車號與驗證資訊是否正確。";

    // 每一筆申請產生一張卡片
    found.forEach(app => {
        const card = cloneTemplate("result-template");
        fillKeys(card, {
            ...app,
            idText: "單號 " + app.id,
            applicantUnit: `${app.applicant}（${app.unit}）`,
            date: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）",
            status: STATUS_TEXT[app.status],
            reviewNote: app.reviewNote ? "退件原因：" + app.reviewNote : "",
        });
        card.querySelector(".status-badge").classList.add("status-" + app.status);   // 狀態標籤的顏色
        card.querySelector(".btn-delete").dataset.id = app.id;    // 刪除鈕記住自己是哪一筆
        resultBox.appendChild(card);
    });
}


// 按下「查詢登記」
document.getElementById("lookup-form").addEventListener("submit", (event) => {
    event.preventDefault();                                        // 擋住表單預設的重新整理
    search();
});


// 按下「刪除這筆登記」（按鈕是 JS 產生的 → 監聽外層，事件委派）
resultBox.addEventListener("click", async (event) => {
    const btn = event.target.closest(".btn-delete");
    if (!btn) return;
    if (!confirm("確定要刪除這筆登記嗎？刪除後無法復原。")) return;

    try {
        // 把車號和驗證資訊一起送出，伺服器會再驗證一次才刪除
        await api("DELETE", "/api/applications/" + encodeURIComponent(btn.dataset.id), { plate: lastPlate, verify: lastVerify });
    } catch (error) {
        alert(error.message);
        return;
    }

    btn.closest(".result-card").remove();                          // 從畫面上拿掉這張卡片
    if (!resultBox.children.length) lookupError.textContent = "已刪除，目前沒有其他登記資料。";
});
