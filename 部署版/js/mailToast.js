// =================================================================
// mailToast.js：模擬寄信的「即時通知」提示框（網頁右下角）
//
// 系統每「寄出」一封信（其實只是記錄下來，不會真的寄），就在右下角跳出一個
// 像手機 Email 通知的小卡片：收件人、主旨、前幾行內容，點「查看完整內容」可以展開
//
// 用法：showMailToast(信件) 或 showMailToasts([信件, 信件...])
//   信件的格式：{ to: ["收件人"], subject: "主旨", body: ["第一行", "第二行", ...] }
// =================================================================

const TOAST_SECONDS = 8;                                           // 幾秒後自動收起
const TOAST_MAX = 3;                                               // 畫面上最多同時幾個

// 一次顯示好幾封：一封一封間隔 0.4 秒跳出來，比較像真的收到信
function showMailToasts(mails) {
    (mails || []).forEach((mail, i) => setTimeout(() => showMailToast(mail), i * 400));
}

// 建立一個元素，順便設定 class 和文字（用 textContent，信件內容有使用者輸入的資料）
function toastEl(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}

function showMailToast(mail) {
    // 1. 右下角的容器：第一次用的時候才建立，之後的通知都放在這裡
    let box = document.getElementById("mail-toasts");
    if (!box) {
        box = toastEl("div", "mail-toasts");
        box.id = "mail-toasts";
        box.setAttribute("aria-live", "polite");                  // 螢幕閱讀器會念出新通知
        document.body.appendChild(box);
    }

    // 2. 組出一張通知卡片
    const toast = toastEl("div", "mail-toast");

    const head = toastEl("div", "mail-toast-head");
    const icon = toastEl("span", "mail-toast-icon");
    icon.appendChild(toastEl("i", "ph-fill ph-envelope-simple"));
    const closeBtn = toastEl("button", "mail-toast-close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "關閉通知");
    head.append(icon, toastEl("span", "mail-toast-app", "模擬寄信"), toastEl("span", "mail-toast-time", "剛剛"), closeBtn);

    const lines = mail.body || [];
    const preview = lines.filter(line => line.trim()).slice(1, 3).join(" ");   // 跳過「您好」那行，取接下來兩行
    const moreBtn = toastEl("button", "mail-toast-more", "查看完整內容");
    moreBtn.type = "button";
    const full = toastEl("pre", "mail-toast-body", lines.join("\n"));
    full.hidden = true;

    toast.append(
        head,
        toastEl("p", "mail-toast-to", "寄給：" + mail.to.join("、")),
        toastEl("p", "mail-toast-subject", mail.subject),
        toastEl("p", "mail-toast-preview", preview),
        moreBtn,
        full,
    );
    box.appendChild(toast);

    // 太多就把最舊的拿掉
    while (box.children.length > TOAST_MAX) box.firstElementChild.remove();

    // 3. 自動收起：滑鼠移上去或展開內容時暫停，移開後重新計時
    let timer = null;
    const close = () => {
        toast.classList.add("leaving");                            // 先播放滑出動畫
        setTimeout(() => toast.remove(), 250);
    };
    const startTimer = () => {
        clearTimeout(timer);
        if (full.hidden) timer = setTimeout(close, TOAST_SECONDS * 1000);
    };
    toast.addEventListener("mouseenter", () => clearTimeout(timer));
    toast.addEventListener("mouseleave", startTimer);
    closeBtn.addEventListener("click", close);
    moreBtn.addEventListener("click", () => {
        full.hidden = !full.hidden;
        moreBtn.textContent = full.hidden ? "查看完整內容" : "收起內容";
        if (full.hidden) startTimer();
        else clearTimeout(timer);                                  // 展開時不自動收起
    });
    startTimer();
}
