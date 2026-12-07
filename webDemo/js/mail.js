// =================================================================
// mail.js：模擬寄信（網頁 DEMO 版）
//
// 不會真的寄出 Email，而是把每一封「應該寄出的信」記錄在 localStorage 的 mailLog 裡
// 想看寄了哪些信：
//   F12 → Application → Local Storage → mailLog
//   或在 Console 輸入 showMails()
// （部署 DEMO 版由 server.js 記錄在 data/mail-log.json）
// =================================================================

const MAIL_KEY = "mailLog";                                        // localStorage 裡放寄信紀錄的名字
const ADMIN_EMAIL = "admin@example.com";                           // 管理員收通知的信箱（模擬）
const STATUS_LABEL = { pending: "待審核", approved: "已核准", rejected: "已退件", cancelled: "已取消申請" };

// 信件裡的申請摘要（每一行是陣列的一個元素）
function appSummary(app) {
    return [
        `申請單號：${app.id}`,
        `申請狀態：${STATUS_LABEL[app.status]}`,
        `申請人：${app.applicant}（${app.unit}）`,
        `活動名稱：${app.eventName}`,
        `活動日期：${app.eventDate}`,
        `停車校區：${app.campus}`,
        "車輛：",
        ...app.vehicles.map(v => `  ${v.plate}　車主 ${v.owner}　${v.entryTime} 進入`),
    ];
}

// 寄一封信 = 在 mailLog 加一筆紀錄，並在 Console 印出一行
// type：submitted（送出）、cancelled（撤回）、approved（核准）、rejected（退件）
function sendMail(type, to, subject, lines) {
    let mails;
    try {
        mails = JSON.parse(localStorage.getItem(MAIL_KEY)) || [];  // 文字 → 陣列
    } catch {
        mails = [];                                                // 紀錄壞掉就從空的開始
    }
    mails.push({
        id: "MAIL-" + String(mails.length + 1).padStart(4, "0"),
        sentAt: new Date().toISOString(),
        type,
        to,                                                        // 收件人（陣列）
        subject,
        body: lines,
    });
    localStorage.setItem(MAIL_KEY, JSON.stringify(mails));        // 陣列 → 文字存回去
    console.info(`[模擬寄信] ${to.join(", ")}：${subject}`);
}

// 在 Console 輸入 showMails()，用表格列出所有寄過的信
function showMails() {
    const mails = JSON.parse(localStorage.getItem(MAIL_KEY) || "[]");
    console.table(mails.map(m => ({ 時間: m.sentAt, 收件人: m.to.join(", "), 主旨: m.subject })));
    return mails;
}
