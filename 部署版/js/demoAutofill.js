// =================================================================
// demoAutofill.js：申請頁「帶入範例資料」按鈕
//
// 申請頁的第 1～4 步，每一步上方都有一顆「帶入範例資料」按鈕（寫在 applyPage.html）。
// 按一次只填「目前這一步」需要的資料，不會自動按 NEXT、也不會送出；
// 想看下一步的範例，就在下一步再按一次。資料全部是虛構的。
// =================================================================
(() => {
    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

    // 第 n 個工作天之後的日期（yyyy-mm-dd），避開週末，一定符合「2 個工作天前申請」
    function workdayAfter(n) {
        const d = new Date();
        let count = 0;
        while (count < n) {
            d.setDate(d.getDate() + 1);
            if (d.getDay() !== 0 && d.getDay() !== 6) count++;
        }
        const pad = v => String(v).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    // 隨機車號（ABC1234，填進去後網頁會自動補上 -）
    // 每次都不一樣，重複示範也不會被「同一天已經登記過」擋下來
    function randomPlate() {
        const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
        const pick = () => L[Math.floor(Math.random() * L.length)];
        return pick() + pick() + pick() + String(Math.floor(1000 + Math.random() * 9000));
    }

    // 填入一個欄位，並送出 input、change 事件
    // （讓「車號自動轉大寫、補 -」「日期旁邊顯示星期」「暫存草稿」這些功能也一起動）
    function setField(input, value) {
        input.value = value;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const SAMPLE = {
        info: { applicant: "黃小美", unit: "音樂學系", email: "mei.demo@example.com" },
        events: () => [
            { name: "冬季音樂會", date: workdayAfter(6), campus: "博愛校區", vehicles: [
                { plate: randomPlate(), owner: "吳指揮", phone: "0910-123456", time: "17:30" },
                { plate: randomPlate(), owner: "周老師", phone: "0921-654321", time: "18:00" },
            ] },
            { name: "校友座談", date: workdayAfter(9), campus: "天母校區", vehicles: [
                { plate: randomPlate(), owner: "林校友", phone: "0933-222111", time: "13:00" },
            ] },
        ],
        remark: "（範例）活動當天會有工作人員在校門口引導停車。",
    };

    // ===== 第 1 步：申請人資料 =====
    function fillStep1() {
        setField($("#applicant"), SAMPLE.info.applicant);
        setField($("#unit"), SAMPLE.info.unit);
        setField($("#email"), SAMPLE.info.email);
    }

    // ===== 第 2 步：兩個活動（活動 1 有兩台車、活動 2 有一台車） =====
    function fillEvent(card, ev) {
        setField($(".event-name", card), ev.name);
        setField($(".event-date", card), ev.date);
        setField($(".event-campus", card), ev.campus);
        ev.vehicles.forEach((v, i) => {
            if (!$$(".vehicle-card", card)[i]) $(".btn-add-vehicle", card).click();   // 車不夠 → 按「新增車輛」
            const vCard = $$(".vehicle-card", card)[i];
            setField($(".vehicle-plate", vCard), v.plate);
            setField($(".vehicle-owner", vCard), v.owner);
            setField($(".vehicle-phone", vCard), v.phone);
            setField($(".vehicle-time", vCard), v.time);
        });
    }

    function fillStep2() {
        const events = SAMPLE.events();
        events.forEach((ev, i) => {
            if (!$$(".event-card")[i]) $("#add-event").click();     // 活動不夠 → 按「新增另一個活動」
            fillEvent($$(".event-card")[i], ev);
        });
        const prev = $("#event-prev");                            // 有左右切換鈕的話（網頁 DEMO 版）→ 切回活動 1
        while (prev && !prev.disabled) prev.click();
    }

    // ===== 第 3 步：勾選「我已閱讀」 =====
    function fillStep3() {
        const box = $("#agreeRules");
        if (!box.checked) box.click();                             // 用 click 才會觸發 change，NEXT 按鈕才會亮
    }

    // ===== 第 4 步：備註 + 簽名 =====
    // 用和手寫一樣的方式（pointer 事件）在簽名欄畫一條線，applyPage.js 才會記得「已簽名」
    function fillStep4() {
        setField($("#remark"), SAMPLE.remark);
        $("#sign-clear").click();                                  // 先清掉舊的簽名
        const pad = $("#sign-pad");
        const r = pad.getBoundingClientRect();
        const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, {
            bubbles: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
            clientX: r.left + x, clientY: r.top + y,
        }));
        const left = r.width * 0.15, width = r.width * 0.7;
        fire("pointerdown", left, r.height * 0.6);
        for (let i = 0; i <= 60; i++) {
            const t = i / 60;
            fire("pointermove", left + width * t, r.height * (0.55 - Math.sin(t * Math.PI * 5) * 0.18 - t * 0.08));
        }
        fire("pointerup", left + width, r.height * 0.5);
    }

    const FILL = { 1: fillStep1, 2: fillStep2, 3: fillStep3, 4: fillStep4 };

    // 每一步的「帶入範例資料」按鈕：data-sample 寫的是第幾步
    $$("[data-sample]").forEach(btn => {
        btn.addEventListener("click", () => FILL[btn.dataset.sample]());
    });
})();
