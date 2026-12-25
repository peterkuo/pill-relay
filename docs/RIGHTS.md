# 權利與第三方授權清查（pill-relay）

- **專案作者與筆名**：TaiOne（諧音「臺灣」），採純文字署名，不作為品牌標誌。
- **專案授權**：MIT License（見根目錄 `LICENSE`，Copyright © 2026 TaiOne）。
- **清查日期**：2026-12-25。

| 項目 | 來源 | 權利人 | 授權 | 用途與再散布條件 |
| --- | --- | --- | --- | --- |
| `index.html`, `style.css`, `app.js`, `qr-decode.js`, `locales.js`, `icons/app-*.png` | TaiOne 原創（含 webapp-kit 共用範本） | TaiOne | MIT | 完整原創，可自由離線打包與再散布 |
| `qr.js` | `@paulmillr/qr` 0.3.0（取自同工作區 `webapp-kit/tools/catalog-qr.mjs`） | Paul Miller | MIT（雙授權 Apache-2.0 OR MIT，本專案選用 MIT） | 保留原著作權與 MIT 全文註解於 `qr.js` 頂部，允許離線單檔內嵌 |
| `site.js`, `download.js`, `versions.js`, `sw.js`, `tools/*.mjs` | webapp-kit 共用範本 | TaiOne | MIT | 保留原始授權 |
| 示範藥丸／針筒圖片 | `app.js` 內以 Canvas 2D 程式即時繪製 | TaiOne | MIT | 零外部圖片素材、零侵權風險 |
| 字型與外部資源 | 系統預設字型（`system-ui`），無外部 CDN | — | — | 零執行期外部依賴 |

## 隱私與醫療免責告知

- 本工具完全於瀏覽器端本機運作，無後端伺服器、不上傳照片、不讀取通訊錄或定位。
- 僅於正式站 `https://peterkuo.github.io/pill-relay/` 連線開啟時以 GoatCounter 計數單純頁面瀏覽（排除 URL 參數、`#relay=` 片段與任何個人資料）。
- 本工具僅供家庭視覺記錄與提醒，不取代醫療處方或藥師指示。
