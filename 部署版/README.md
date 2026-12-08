# 部署版

資料存在伺服器（`data/applications.json`），需要 Node.js。主版本（網頁 DEMO 版）在上一層資料夾。

## 啟動

- **自己電腦**：在這個資料夾執行 `node server.js`，開啟 http://localhost:3000
- **Synology NAS**：Container Manager → 專案 → 新增 → 路徑選這個資料夾（自動讀取 `docker-compose.yml`），之後會一直在背景執行

## 管理員帳密

複製 `.env.example` 改名為 `.env`，填入帳號密碼。

## 切換版本

雙擊導航欄的「UT」圖示，可切換到網頁 DEMO 版（http://localhost:3000/webDemo/）。
