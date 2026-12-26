# pill-relay 專案規則

此為獨立的 GitHub Pages 純靜態 Web App（**藥格接力卡 / Pill Relay**），100% 本機處理、零上傳、零外部執行期依賴。

- 共用規範以 `../webapp-kit/AGENTS.md` 及其章節（`design.md`、`languages.md`、`legal.md`、`publishing.md`）為準。
- 開工依序讀取：`README.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md`（嚴禁擅改第一層願景／憲法／真人原話）→ `docs/RIGHTS.md`。
- 本專案已正式發布（版號由 `version.js` 與 `tools/prepare-preview.mjs` 管理），頁首版號署名（`vXXX by TaiOne`）維持純文字不可點擊。
- 分享按鈕（R053）：集中於 SOP 圖卡預覽視窗（`#shareCardBtn`）與交班進度彈窗（`#copyLinkBtn`），主頁工具列維持 4 鍵精簡排版。
- 隱私鐵律：所有藥丸／針筒微距照預設取中央 142% 內框裁切以去除藥袋姓名病歷條碼，原圖裁切後即刻丟棄、不存相簿、不上傳伺服器。
- QR 編解碼：`qr.js` 採用 `@paulmillr/qr` 0.3.0（MIT）純 JS 實作；`qr-decode.js` 為自製純 JS ISO/IEC 18004 解碼器（重用 `QrCore` Reed-Solomon）。禁止於 runtime 引入外部 CDN。
- 交付指令：
  - 準備預覽與離線單檔：`node tools/prepare-preview.mjs`
  - 靜態與離線驗證：`node --test tools/verify.mjs`
  - 本機預覽：`node tools/preview.mjs`
  - 正式發布（須先獲授權）：`node tools/publish.mjs`
