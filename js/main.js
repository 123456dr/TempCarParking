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
                addThemeToggle();                  
            })
    }
})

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