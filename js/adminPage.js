// ==== 管理員頁 ====
const adminList = document.getElementById("admin-list");
const currentId = new URLSearchParams(location.search).get("id");   // 網址有 ?id= 就是詳細頁


// ===== 清單 =====
async function showList() {
    document.getElementById("view-list").hidden = false;
    showEmpty(adminList, "載入中...");

    const { ok, data, message } = await api.listApplications("pending");
    if (!ok) return showEmpty(adminList, message);

    document.getElementById("pending-count").textContent = data.length;
    if (data.length === 0) return showEmpty(adminList, "目前沒有待審核的申請 🎉");

    adminList.replaceChildren();
    data.forEach(app => {
        const card = cloneTemplate("admin-item-template");
        card.href = "?id=" + encodeURIComponent(app.id);           // 點了就前往詳細頁
        fillKeys(card, { ...app, eventDate: formatDate(app.eventDate), vehicleCount: app.vehicles.length });
        adminList.appendChild(card);
    });
}


// ===== 詳細 =====
async function showDetail() {
    const { ok, data: app, message } = await api.getApplication(currentId);   // data 改名叫 app
    if (!ok) {
        alert(message);
        return location.replace("adminPage.html");                 // 回清單
    }

    const detailView = document.getElementById("view-detail");
    detailView.hidden = false;

    // ① 文字資料
    fillKeys(detailView, {
        ...app,
        unitApplicant: app.unit + " / " + app.applicant,
        dateCampus: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）於 " + app.campus,
        remark: app.remark || "（無）",
        vehicleCount: app.vehicles.length,
    });

    // ② 車輛
    const vehicleBox = document.getElementById("detail-vehicles");
    vehicleBox.replaceChildren();
    app.vehicles.forEach(v => {
        const li = cloneTemplate("vehicle-line-template");
        fillKeys(li, { plate: v.plate, sub: `${v.owner}（${v.phone}）${v.entryTime} 進入` });
        vehicleBox.appendChild(li);
    });

    // ③ 簽名：只顯示 PNG 圖片格式
    const img = document.getElementById("detail-signature");
    img.hidden = !app.signature?.startsWith("data:image/png;base64,");
    document.getElementById("no-signature").hidden = !img.hidden;
    if (!img.hidden) img.src = app.signature;

    // ④ 時間軸
    const reviewedAt = formatDateTime(app.reviewedAt);
    setStep("tl-submit", "done", formatDateTime(app.submittedAt) + "（已完成）");
    if (app.status === "pending") {
        setStep("tl-review", "current", "等待您的批准");
        setStep("tl-archive", "locked", "等待前置作業完成");
    } else if (app.status === "approved") {
        setStep("tl-review", "done", reviewedAt + " 已核准");
        setStep("tl-archive", "done", "已建檔，活動當日可進入校區");
    } else {
        setStep("tl-review", "rejected", reviewedAt + " 退件：" + app.reviewNote);
        setStep("tl-archive", "locked", "申請已退件");
    }

    // ⑤ 審核過就藏起按鈕
    document.getElementById("review-actions").hidden = app.status !== "pending";
}

// 設定時間軸某一步：圖示和顏色由 CSS 依 class 決定
function setStep(id, state, desc) {
    const step = document.getElementById(id);
    step.className = "tl-step " + state;
    step.querySelector(".tl-desc").textContent = desc;
}


// ===== 審核 =====
async function review(status, note) {
    const { ok, message } = await api.reviewApplication(currentId, status, note);
    if (!ok) return alert(message);                                // 例如「退件需要填寫原因」
    showDetail();
}

document.getElementById("btn-approve").addEventListener("click", () => {
    if (confirm("確定核准這筆申請？")) review("approved");
});

document.getElementById("btn-reject").addEventListener("click", () => {
    const reason = prompt("請輸入退件原因：");
    if (reason !== null) review("rejected", reason);               // 空白原因交給 API 檢查
});


// ===== 啟動 =====
const refresh = () => currentId ? showDetail() : showList();
refresh();
window.addEventListener("storage", refresh);                       // 其他分頁改了資料 → 自動更新