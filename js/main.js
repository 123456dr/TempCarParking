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
            })
    }
})