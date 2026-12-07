// 深色/淺色 mode
const savedTheme = localStorage.getItem("theme");                       // 上次
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;   // 電腦是深色則自動開啟

if (savedTheme === "dark" || (!savedTheme && prefersDark)) {
    document.documentElement.dataset.theme = "dark";                    // <html data-theme="dark">
}

// 監聽整個網頁事件；載入骨架後執行程式碼；
document.addEventListener("DOMContentLoaded", function(){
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
