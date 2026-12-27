# 專案交接（pill-relay）

## 目標與使用情境
- **藥格接力卡（Pill Relay）**（目前正式版 `v004`）：給台灣跨代照護家庭與外籍看護使用的 100% 本機離線工具。
- 3 秒流程：微距拍藥丸／針筒刻度（預設裁除個資）→ 一鍵合成雙語高對比 SOP 圖卡 PNG 與行事曆鬧鐘 → 打卡後以低密度 Bitmask QR 跨機接力合併，防重複餵藥。

## 使用者已確認的偏好、專案例外及原因
- 由 2026-12-25 相機類 30 人腦暴定案直接授權一次完成實作、驗收、`git & gh` 發布與登記清單；已於 `v002` 畢業移除 Beta 並補齊回饋連結。
- 2026-12-26 依 `docs/REVIEW.md` 完成 `v003` 全面修繕：
  - **P0 安全修繕**：修復 `applyImportedCode()` 跨日／藥格數不符警語被成功 Toast 瞬間蓋掉的漏洞，改以 `#relayWarnBox` 與主頁 `#relayBanner`（`role="alert"`）持久顯示；補強 `#relay=` 網址於空白裝置的清楚引導提示；`#toast` 升級為 `popover="manual"` Top Layer（R098）；清空資料補上 6 秒 Undo（R099）。
  - **P1 減法與手機單手優化**：移除主頁孤立 `#shareBtn`（分享集中於 `#cardDialog` 圖卡預覽與 `#relayDialog`），手機工具列改為整齊 2×2；空白狀態隱藏進度條、時段膠囊與無效工具列，只留極簡 `#emptyState`；將低頻 `#caregiverLang` 移入 `#cardDialog` 並支援即時重繪雙語圖卡。
  - **P2 去 Emoji、去工程黑話與實拍手感**：主頁、彈窗與 SOP 圖卡全面移除系統 Emoji，替換為單色細線 inline SVG 與 Canvas 向量標記；18 語系白話化「行事曆鬧鐘／交班對進度／合併進度」與 `#dosePresets` 預設劑量；`#cropCanvas` 非塗抹模式下支援單指直接拖曳調整構圖。
- 分享按鈕（R053）：集中於 SOP 圖卡預覽視窗（`#shareCardBtn`）與交班進度彈窗（`#copyLinkBtn`）。

## 檔案分工、資料保存、版本與快取機制
- 核心檔案：`index.html`、`style.css`、`locales.js`（18 語系＋8 語照護副語字典）、`qr.js`（MIT 編碼）、`qr-decode.js`（純 JS 解碼）、`app.js`、`site.js`、`download.js`、`versions.js`、`sw.js`、`manifest.webmanifest`、`version.js`、`offline.html`。
- 儲存鍵：`pill-relay.language`、`pill-relay.state`（含 `schemaVersion: 1`，所有 `localStorage` 讀寫皆包 `try/catch`）。
- 快取隔離：沿用 `webapp:<scope>:browser` 與 `webapp:<scope>:manual`。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/prepare-preview.mjs` 自動產生 `offline.html`。
- 授權詳見 [docs/RIGHTS.md](RIGHTS.md)（MIT + `qr.js` MIT 保留）。

## 本次更新的通用偏好與範本同步狀態
- 已完整讀取 `webapp-kit` `AGENTS.md`、`START.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`（2026-12-25）。

## 本機預覽、測試、建置及發布指令
- `node tools/prepare-preview.mjs`
- `node --test tools/verify.mjs`
- `node tools/preview.mjs`
- `node tools/publish.mjs`

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/pill-relay`（`main` 分支，公開）
- 正式網址：`https://peterkuo.github.io/pill-relay/`

## 已測項目與結果、實機待測項目
- `v004`（2026-12-27 Wave 3 底線修繕）：
  - 補齊全域 `[hidden] { display: none !important; }`（R105/R143）與 `.toast:not(:popover-open) { display: none; }`（R098/R154）。
  - `window.prompt()` 與 `window.confirm()` 改為內嵌 `<dialog id="copyFallbackDialog">` 與 `<dialog id="confirmDialog">`（複用既有 18 語系字典鍵，無須更動 `locales.js`）；升版 `v004`、重建 `offline.html` 並封存 `history/v003.html`。
  - 驗證結果：`verify.mjs` 19/19 PASS、`stability-lint` 0 error（2 warn）、`stability-smoke` 8/8 PASS。
- `v003`（2026-12-26）驗收通過：
  - `node tools/prepare-preview.mjs`：`Preview v003`，成功產出單檔離線 `offline.html`。
  - `node --test tools/verify.mjs`：**19/19 通過**（18 語系完整、R034/R042、`offline.html` 單檔零外部依賴、SW 快取清單、GoatCounter 隔離、歷史版本隔離、無孤兒控制項、`directory-names.json` 18 語驗證）。
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs pill-relay`：**0 error(s), 0 warn(s)**。
  - `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs pill-relay`：**5/5 gates 通過**。
- 實機待測：iOS Safari / Android Chrome 即時鏡頭微距對焦、`capture="environment"` 拍攝、LINE 傳圖後實際相機掃描、Apple/Google 行事曆匯入 `.ics`、iPhone 頂端模糊與虛擬鍵盤遮擋。

## 已知限制與下一步
- 純靜態本機儲存，不提供雲端即時同步或推播通知（提醒交棒系統 `.ics` 行事曆）。
- 未來轉正（移除 `Beta`）時可補齊其餘 10 語系的完整藥格專有詞彙與實機驗證。
