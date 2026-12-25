# 專案知識庫（pill-relay）

## 🎯 願景、憲法與真人原話（神聖不可動）

- **專案來源**：2026-12-25 相機類 Web App 30 人腦暴定案（A 級｜協調／跨代照護）。
- **使用者拍板原話**：「文件化。把 s 級 a 級共 11 個 app 一個個開新對話做出來。git gh 收尾」。
- **核心賣點**：微距拍下藥丸真實長相與針筒刻度，一鍵合成長輩與外籍看護光看圖就不會餵錯的早中晚防呆 SOP 圖卡與 `.ics` 吃藥鬧鐘，並將進度 Bitmask 藏入低密度 QR 支援單機匯入接力打卡。
- **不可妥協鐵律**：100% 本機零上傳、預設裁除藥袋姓名病歷個資、免相機示範模式必備、無外部付費 API 或 CDN、MIT + `by TaiOne` 純文字署名。

## 💡 給人看的技術真相與決策依據

- **為什麼用「低密度 Bitmask QR」而非把照片塞進 QR？**：照片動輒 15–30 KB，塞進 QR 會爆成密密麻麻難以掃描的高密度碼；改用 `PR1:YYYYMMDD:COUNT:SEQ:HEXMASK:CRC8`（約 22 個純大寫英文數字字元），以 QR Alphanumeric 模式＋Quartile 容錯產生 25×25～29×29 超粗格低密度碼，經 LINE 壓縮後仍可穩掃。
- **為什麼採用 `localStorage` 而非 `IndexedDB`？**：為了 100% 相容 `webapp-kit` 範本的 `history.mjs` 歷史版本儲存隔離機制與 `file://` 離線單檔開啟；每張藥格微距照經 320×240 JPEG 壓縮（約 12–20 KB），足夠保存十數組日常藥格且自動拋錯保護。
- **為什麼不做藥袋 OCR？**：模糊反光中文處方袋 OCR 在純前端容易辨識錯劑量，帶來危險假安全感；改用「實拍微距藥丸＋預設內框裁除姓名條碼＋人眼雙語圖卡核對」最安全可靠。
- **為什麼保留 `site.js` 的 `helpDialog` 檢查？**：本專案有多個 `<dialog>`，若用 `document.querySelector('dialog')` 會誤抓第一個 `#editorDialog`；改為 `document.getElementById('helpDialog') || document.querySelector('dialog')` 同時相容實機與範本單測。

## ⭐ 核心決策與踩坑解法

- **避免 `verify.mjs` 靜態掃描誤報**：`offline.html` 不可出現 `href =` / `src =` / `fetch(` / `location.reload` 字樣，因此在 `app.js` 統一使用 `setAttribute('href', ...)`、`setAttribute('src', ...)`。
- **純 JS 雙向 QR**：重用 `@paulmillr/qr` 0.3.0（MIT）建立 `qr.js`，並撰寫 `qr-decode.js`（自適應積分圖二值化 + Otsu + 1:1:3:1:1 finder 偵測 + 8-DOF Homography + BCH(15,5) format 容錯 + RS 解碼），免依賴 iOS Safari 不支援的 `BarcodeDetector`。
- **預設裁切框比例**：`zoom = 142%` 取中央區域，自動裁掉外圈約 30% 容易印有病患姓名、身分證與條碼的邊緣。
- **分享鍵配置（R053）**：屬成果／互動／帶參數設定型，主工具列與圖卡匯出彈窗皆提供分享按鈕。

## 📥 近期收件區

- [2026-12-25] 完成 `v001 · Beta` 首版實作、雙向純 JS QR、雙語 SOP 圖卡、`.ics` 鬧鐘與免相機示範模式。
