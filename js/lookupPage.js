// =================================================================
// lookupPage.js：查詢頁
//
// 流程：
//   輸入「車號」+「申請人 Email 或 車主電話後三碼」
//   → 找出符合的申請 → 顯示成卡片 → 可以刪除
// =================================================================

const resultBox = document.getElementById("lookup-result");        // 放查詢結果卡片的位置
const lookupError = document.getElementById("lookup-error");        // 顯示錯誤訊息的位置

// 記住上一次查詢用的車號和驗證資訊
// 刪除時要用它們「再驗證一次」，避免有人用 F12 修改按鈕去刪別人的資料
let lastPlate = "";
let lastVerify = "";


// 驗證：這筆申請是不是這個人的？是 → true，不是 → false
function isOwner(app, plate, verify) {
    // 1. 這筆申請的車輛裡，有沒有這個車號？沒有就不通過
    const vehicle = app.vehicles.find(v => v.plate === plate);
    if (!vehicle) return false;

    // 2. 驗證資訊是「剛好 3 個數字」→ 比對這台車的車主電話末三碼
    //    /^\d{3}$/ 是「規則運算式」：^ 開頭、\d 數字、{3} 剛好 3 個、$ 結尾
    if (/^\d{3}$/.test(verify)) {
        const digits = vehicle.phone.replace(/\D/g, "");           // 電話只留數字：0912-345678 → 0912345678
        return digits.endsWith(verify);                            // 是否以這 3 個數字結尾
    }

    // 3. 驗證資訊有 @ → 當作 Email，和申請人 Email 比對（不分大小寫）
    if (verify.includes("@")) {
        return app.email.toLowerCase() === verify.toLowerCase();
    }

    // 4. 兩種格式都不是 → 一律不通過
    //    （HTML 雖然有格式檢查，但可以用 F12 拿掉；拿掉後送出空白，以前會查到這台車的所有申請）
    return false;
}


// 查詢並顯示結果
// countFailure：查不到時要不要算「錯一次」（刪除後重新整理畫面時不算）
async function search(countFailure = true) {
    // 錯太多次 → 先暫停，避免有人把電話後三碼 000～999 一個一個試
    const wait = lockRemaining("lookup");
    if (wait > 0) {
        resultBox.replaceChildren();
        lookupError.textContent = `嘗試次數過多，請 ${wait} 秒後再試`;
        return;
    }

    // 讀取輸入框：trim() 去掉前後空白；車號一律轉大寫
    lastPlate = document.getElementById("lookup-plate").value.trim().toUpperCase();
    lastVerify = document.getElementById("lookup-verify").value.trim();

    const list = await loadAll();                                  // 讀取全部申請
    const found = list.filter(app => isOwner(app, lastPlate, lastVerify));   // 只留下驗證通過的

    resultBox.replaceChildren();                                   // 清空上一次的結果

    // 找不到時，不分「車號不存在」或「驗證錯誤」，只顯示同一句話
    // 這樣別人就無法用試錯的方式，確認某個車號有沒有申請過
    lookupError.textContent = found.length ? "" : "查無資料，請確認車號與驗證資訊是否正確。";

    // 找不到 → 記錄錯一次；找到 → 錯誤次數歸零
    if (found.length === 0) {
        if (countFailure) recordFailure("lookup");
    } else {
        clearFailures("lookup");
    }

    // 每一筆申請產生一張卡片
    found.forEach(app => {
        const card = cloneTemplate("result-template");
        const vehicle = app.vehicles.find(v => v.plate === lastPlate);   // 這次查的是哪一台車

        // 把資料填進卡片裡 data-key 的位置
        fillKeys(card, {
            ...app,                                                // 先放入這筆申請的全部資料
            idText: "單號 " + app.id,                               // 再補上顯示用的文字
            applicantUnit: `${app.applicant}（${app.unit}）`,
            date: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）",
            entryTime: vehicle.entryTime,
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
    event.preventDefault();                                        // 表單預設會重新整理頁面，先擋下來
    search();
});


// 按下「刪除這筆登記」
// 刪除鈕是 JS 產生的，所以監聽外層的 resultBox，再判斷點到的是不是刪除鈕（事件委派）
resultBox.addEventListener("click", async (event) => {
    const btn = event.target.closest(".btn-delete");
    if (!btn) return;                                              // 點到的不是刪除鈕就不處理
    if (!confirm("確定要刪除這筆登記嗎？刪除後無法復原。")) return;

    const list = await loadAll();

    // 留下「不是要刪的那筆」的資料 = 刪掉那一筆
    // 而且要同時通過驗證才會被刪：就算有人用 F12 改了按鈕上的單號，也刪不到別人的資料
    const kept = list.filter(app => !(app.id === btn.dataset.id && isOwner(app, lastPlate, lastVerify)));

    saveAll(kept);
    search(false);                                                 // 重新查詢，畫面會更新（這次查不到不算錯誤）
});
