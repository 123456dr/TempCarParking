// ==== 查詢頁 ====
const resultBox = document.getElementById("lookup-result");
let currentPlate = "";                                             // 自動更新時要用

async function renderResults() {
    if (!currentPlate) return;
    showEmpty(resultBox, "查詢中...");

    const { ok, data, message } = await api.searchByPlate(currentPlate);
    if (!ok) return showEmpty(resultBox, message);
    if (data.length === 0) return showEmpty(resultBox, "查無 " + currentPlate + " 的登記資料");

    resultBox.replaceChildren();
    data.forEach(app => {
        const card = cloneTemplate("result-template");
        fillKeys(card, {
            ...app,
            eventDate: formatDate(app.eventDate) + "（" + getWeekday(app.eventDate) + "）",
            status: STATUS_TEXT[app.status],                       // pending → 待審核
            reviewNote: app.reviewNote && "退件原因：" + app.reviewNote,
        });
        card.querySelector(".status-badge").classList.add("status-" + app.status);   // 標籤顏色
        resultBox.appendChild(card);
    });
}

document.getElementById("lookup-form").addEventListener("submit", (event) => {
    event.preventDefault();
    currentPlate = document.getElementById("lookup-plate").value.trim().toUpperCase();
    renderResults();
});

// 其他分頁改了資料（例如管理員核准）→ 自動重新查詢
window.addEventListener("storage", renderResults);