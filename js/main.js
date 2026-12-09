// 網站說明書面報告（Google 簡報）：左下角按鈕和第一次開啟時的提示都連到這裡
const REPORT_URL = "https://docs.google.com/presentation/d/1l0LYy7G38ybJ-bRbjKfdw0vqaLDysgujjrztZzILFvU/edit?usp=sharing";
const REPORT_NOTICE_KEY = "reportNoticeShown";                          // localStorage 記號：看過提示就不再跳出

// 深色/淺色 mode
const savedTheme = localStorage.getItem("theme");                       // 上次
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;   // 電腦是深色則自動開啟

if (savedTheme === "dark" || (!savedTheme && prefersDark)) {
    document.documentElement.dataset.theme = "dark";                    // <html data-theme="dark">
}

// 監聽整個網頁事件；載入骨架後執行程式碼；
document.addEventListener("DOMContentLoaded", function(){
    document.body.insertAdjacentHTML("beforeend", `
        <footer class="contact-footer">
            <ul aria-label="停車聯絡電話">
                <li>博愛校區事務組 <a href="tel:+886223113040;ext=1323">(02) 2311-3040 分機 1323</a></li>
                <li>天母校區停管中心 <a href="tel:+886228726018">(02) 2872-6018</a></li>
            </ul>
        </footer>
    `);

    if (document.body.classList.contains("has-fixed-contact-footer")) {
        const footer = document.querySelector(".contact-footer");
        const reserveFooterSpace = () => {
            document.body.style.setProperty("--contact-footer-height", `${footer.offsetHeight}px`);
        };
        reserveFooterSpace();
        new ResizeObserver(reserveFooterSpace).observe(footer);
    }

    // 左下角的書面報告小按鈕：平常只有圖示，滑鼠移上去展開「書面報告點我」，點了開新分頁
    document.body.insertAdjacentHTML("beforeend", `
        <a class="report-fab" href="${REPORT_URL}" target="_blank" rel="noopener" aria-label="書面報告點我">
            <i class="ph-fill ph-presentation-chart" aria-hidden="true"></i>
            <span>書面報告點我</span>
        </a>
    `);
    showReportNotice();                         // 第一次開啟網站：右下角提示書面報告

    const navbarPlaceholder = document.getElementById('navbar-placeholder');
    if(navbarPlaceholder){
        fetch('../components/navbar.html')
            .then(response => {
                return response.text();
            })
            .then(data => {
                navbarPlaceholder.innerHTML = data;
                initializeNavbarLinks(navbarPlaceholder.querySelector('.navbar-links'));
                addThemeToggle();
                addModeSwitch();                        // 版本標籤；雙擊 UT 圖示切換版本
            })
    }
})

function initializeNavbarLinks(navbarLinks) {
    const currentLink = [...navbarLinks.querySelectorAll('a[href]')].find(
        link => new URL(link.href).pathname === window.location.pathname
    );
    currentLink?.setAttribute('aria-current', 'page');

    const scrollKey = 'tempCarParking.navbarScrollLeft';
    const restoreScrollPosition = () => {
        navbarLinks.scrollLeft = Number(sessionStorage.getItem(scrollKey));
    };

    restoreScrollPosition();
    window.addEventListener('pagehide', () => {
        sessionStorage.setItem(scrollKey, String(navbarLinks.scrollLeft));
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) {
            restoreScrollPosition();
        }
    });
}

// ===== 自動產生按鈕 =====
function addThemeToggle() {
    const navbar = document.querySelector(".navbar");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-toggle";
    navbar.appendChild(btn);

    updateToggleIcon(btn);
    
    // 點按切換
    btn.addEventListener("click", () => {
        const html = document.documentElement;
        const isDark = html.dataset.theme === "dark";

        if (isDark) {
            delete html.dataset.theme;
            localStorage.setItem("theme", "light");
        } else {
            html.dataset.theme = "dark";
            localStorage.setItem("theme", "dark");
        }
        updateToggleIcon(btn);
    });
}

// 更換深淺 mode icon
function updateToggleIcon(btn) {
    const isDark = document.documentElement.dataset.theme === "dark";
    btn.innerHTML = isDark
        ? '<i class="ph ph-sun"></i>'
        : '<i class="ph ph-moon"></i>';
    btn.setAttribute("aria-label", isDark ? "切換為淺色模式" : "切換為深色模式");
}

// ===== 版本標籤與切換：雙擊導航欄的 UT 圖示 =====
// 網站根目錄就是「網頁 DEMO 版」：資料存在瀏覽器的 localStorage，可直接放 GitHub Pages。
// 需要伺服器的版本放在「部署版/」資料夾，兩份程式各自獨立、資料不互通。
//   用 node server.js 開（在部署版資料夾執行）：部署版在 /html/…，網頁版在 /webDemo/html/…
//   直接開整個專案資料夾（Live Server、GitHub Pages）：網頁版在 /html/…，部署版在 /部署版/html/…
const IS_WEB_DEMO = true;

function addModeSwitch() {
    // 在 Logo 下方的小字後面加上目前版本的標籤
    const tag = document.createElement("span");
    tag.className = "mode-tag";
    tag.textContent = IS_WEB_DEMO ? "網頁 DEMO" : "部署 DEMO";
    document.querySelector(".logo-text p").append(" ", tag);

    const logoIcon = document.querySelector(".logo-icon");
    logoIcon.title = "雙擊切換到部署版";
    logoIcon.addEventListener("dblclick", () => {
        const path = decodeURIComponent(location.pathname);       // 中文資料夾名稱在網址裡會被編碼，先還原
        // 只換路徑，不帶 ?id= 等參數：兩個版本的資料是分開的
        location.href = path.includes("/webDemo/")
            ? path.replace("/webDemo/", "/")                                   // node server.js：回到伺服器根目錄的部署版
            : path.replace(/\/(html\/|index\.html$|$)/, "/部署版/$1");        // 直接開資料夾：進到 部署版/ 子資料夾
    });
}


// ===== 車號自動補上「-」 =====
// 有 data-plate 屬性的輸入框：自動轉大寫，打完前三個字就自動補上 -（例如 ABC → ABC-）
// 用事件委派監聽整個網頁，之後才產生的輸入框（新增的車輛卡片、確認頁的修改框）也有效
document.addEventListener("input", (event) => {
    const input = event.target;
    if (!input.matches("[data-plate]")) return;

    // 只留下英文、數字和 -，並轉成大寫
    let value = input.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");

    // 正在打字或貼上（不是按 Backspace 刪除），而且還沒有 -：
    //   剛好三個字 → 後面補上 -（ABC → ABC-）
    //   超過三個字 → 在第三個字後面插入 -（貼上 ABC1234 → ABC-1234）
    // （刪除時不補，不然 ABC- 按 Backspace 會一直被補回來）
    const deleting = event.inputType && event.inputType.startsWith("delete");
    if (!deleting && /^[A-Z0-9]{3,}$/.test(value)) value = value.slice(0, 3) + "-" + value.slice(3);

    if (value !== input.value) input.value = value;
});

// ===== 第一次開啟網站：右下角跳出書面報告提示 =====
// 外觀和模擬寄信的通知一樣（共用 mailToast.css 的樣式）；看過一次就記在 localStorage，之後不再跳出
function showReportNotice() {
    if (localStorage.getItem(REPORT_NOTICE_KEY)) return;          // 開過這個網站了 → 不顯示
    localStorage.setItem(REPORT_NOTICE_KEY, "yes");

    // 有些頁面（規則頁、地圖頁）沒有載入 mailToast.css，這裡補上
    if (!document.querySelector('link[href$="mailToast.css"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "../css/mailToast.css";
        document.head.appendChild(link);
    }

    // 右下角的容器：和寄信通知共用同一個
    let box = document.getElementById("mail-toasts");
    if (!box) {
        box = document.createElement("div");
        box.id = "mail-toasts";
        box.className = "mail-toasts";
        box.setAttribute("aria-live", "polite");
        document.body.appendChild(box);
    }

    const toast = document.createElement("div");
    toast.className = "mail-toast";
    toast.innerHTML = `
        <div class="mail-toast-head">
            <span class="mail-toast-icon"><i class="ph-fill ph-presentation-chart"></i></span>
            <span class="mail-toast-app">網站說明</span>
            <span class="mail-toast-time">剛剛</span>
            <button type="button" class="mail-toast-close" aria-label="關閉提示">×</button>
        </div>
        <p class="mail-toast-subject">歡迎使用臨時停車申請系統</p>
        <p class="mail-toast-preview">網站說明書面報告請參閱：</p>
        <a class="mail-toast-more" href="${REPORT_URL}" target="_blank" rel="noopener">開啟書面報告（Google 簡報）</a>
    `;
    box.appendChild(toast);

    // 15 秒後自動收起；滑鼠移上去時暫停
    let timer = null;
    const close = () => {
        toast.classList.add("leaving");                            // 播放滑出動畫
        setTimeout(() => toast.remove(), 250);
    };
    const startTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(close, 15000);
    };
    toast.addEventListener("mouseenter", () => clearTimeout(timer));
    toast.addEventListener("mouseleave", startTimer);
    toast.querySelector(".mail-toast-close").addEventListener("click", close);
    startTimer();
}
