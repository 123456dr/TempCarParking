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
                addModeSwitch();                        // 雙擊 UT 圖示切換版本                  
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

// ===== 版本切換：雙擊導航欄的 UT 圖示 =====
// 兩個版本用網址區分：
//   部署 DEMO 版 → /html/applyPage.html          （資料存在伺服器的 .json，要用 node server.js 開）
//   網頁 DEMO 版 → /webDemo/html/applyPage.html  （資料存在瀏覽器的 localStorage，可放 GitHub Pages）
const IS_WEB_DEMO = location.pathname.includes("/webDemo/");

function addModeSwitch() {
    // 在 Logo 下方的小字後面加上目前版本的標籤
    const tag = document.createElement("span");
    tag.className = "mode-tag";
    tag.textContent = IS_WEB_DEMO ? "網頁 DEMO" : "部署 DEMO";
    document.querySelector(".logo-text p").append(" ", tag);

    const logoIcon = document.querySelector(".logo-icon");
    logoIcon.title = "雙擊切換版本";
    logoIcon.addEventListener("dblclick", () => {
        const path = location.pathname;
        // 網頁 DEMO → 拿掉網址裡的 /webDemo/；部署 DEMO → 在 /html/ 前面加上 /webDemo/
        // （只換路徑，不帶 ?id= 等參數：兩個版本的資料是分開的）
        location.href = IS_WEB_DEMO
            ? path.replace("/webDemo/", "/")
            : path.replace(/\/(html\/|index\.html$|$)/, "/webDemo/$1");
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
