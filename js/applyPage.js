const form = document.getElementById("apply-form");
const dateInput = document.getElementById("event-date");
const weekdayInput = document.getElementById("weekday");
const errorMsg = document.getElementById("error-msg");

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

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

    if (countWorkdays(today, eventDate) < 2) {
        errorMsg.textContent = "活動日期需在 2 個工作天之後，請重新選擇。";
        dateInput.focus();
        return;
    }

    const data = Object.fromEntries(new FormData(form));
    console.log("表單資料：", data);
});