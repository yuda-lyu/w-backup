# 狀態(現況)

本檔記載當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.規則帳本為藍圖(`sgud/rule/rulebook.md`)、本檔為現況,兩者比對即知尚未做到者.只記現況,過程寫入經驗(`sgud/exp/experience.md`).過長時依功能類型拆為`state_<類型>.md`,本檔只留索引.

## 功能與狀態

| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 備份函式庫(`src/WBackup.mjs`):依設定檔(JSON5 陣列)依序執行 zipFile、zipFolder、unzip、keepFiles、copyFile、copyFolder;`{today}`、`{yesterday}` 等日期樣板;設定檔格式見 `setting-zip.json`、`setting-7z.json` | 已完成:2026-12-09 修 `level` 含 0、日誌寫入失敗不影響落定、日誌設定限本次呼叫、`src`/`tar` 入口檢查 | R8~R11 | `test/unit-WBackup-log.test.mjs`(L01~L13)、`test/unit-WBackup-params.test.mjs`(P01~P05);`test/all.test.mjs`(占位) |
| 保留清理(`src/keepFiles.mjs`):只處理 `fdSrc` 第 1 層之檔案;只刪檔名完全符合 `format`、日期有效且逾 `dayLimit` 天者,子資料夾內之檔不動;呼叫 wsemi 列舉函數時明給 `{ levelLimit: 1 }`(wsemi 1.9.80 起未給即窮舉) | 已完成:2026-12-09 改為依 `format` 嚴格解析(修非日期檔名被刪);2026-11-26 遷移 wsemi 1.9.80(`package.json` 之 `wsemi` 下限 `^1.9.80`) | R5、R6 | `test/unit-keepFiles.test.mjs`(S01~S06)、`test/unit-keepFiles-format.test.mjs`(K01~K20) |
| 資料夾每日備份(`src/backupFolder.mjs`):壓縮為 `<pre><昨日YYYYMMDD>.7z` 後清理過期備份(只認 `pre` 起首者) | 已完成:2026-12-09 修 `pre` 空白時過期檔永不刪、`level` 含 0 | R7、R8 | `test/unit-backupFolder.test.mjs`(B01~B09) |
| 命令列進入點(`src/compile.js`):第 1 個參數為設定檔路徑,缺參數印 `invalid file path for settings` | 已完成,本輪僅改註解 | R4 | `test/api-compile-sea.test.mjs`(S3、S4) |
| 單一執行檔 `bin/wb.exe`(Node 內建 SEA + `postject`;`toolg/compileBySea.mjs`):不依賴 `pkg` | 已完成並驗證:與以 `node` 執行 `src/compile.js` 之備份結果相同(zip、7z) | R1、R2、R3 | `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs` |

## 打包現況

- 流程:`node toolg/gDistRollup.mjs`(產 `dist/w-backup.umd.js`)→ `node toolg/compileBySea.mjs`(產 `bin/wb.exe`)。
- `bin/` 不入版控(`.gitignore`),`bin/wb.exe` 內嵌建置時所用之 Node(2026-11-09 以 Node 24.22.1 建出為 94,135,808 位元組);僅支援 Windows。
- 需求與測試:Node 20 以上;`postject` 為 devDependencies。

## 已知缺口與待辦

- `backupFolder` 之來源不是資料夾(含不存在、非字串)時回 `state: 'success'` 且訊息回顯傳入值,與其他入口之 `invalid src` 不一致;未改,待裁示。
- 建置時 `postject` 印出 `warning: The signature seems corrupted!`:node.exe 之簽章因注入而失效,不影響執行(經驗 5);未做簽章移除。
- 執行檔約 94 MB,為 `pkg` 版(約 38 MB)之 2.5 倍(內嵌完整 node);未做壓縮。
- 其他平台(Linux、macOS)之執行檔未支援,與先前之 `pkg -t win` 一致。
- 錯誤日誌之內容:錯誤為 `Error` 物件(如複製、壓縮之系統錯誤)時寫出 `{}`(JSON 序列化不含 `message`);未改。
- `zipFile`、`zipFolder`、`backupFolder` 之 `pw` 給了非字串(如設定檔內未加引號之數字)時靜默視為無密碼,產出之壓縮檔未加密;未改,待裁示。
- `path7zexe` 沿用至下一次呼叫(w-zip 模組單例,R10 已知限制)。
- `backupFolder` 之 `opt.format` 非 `YYYYMMDD` 時,本函數產出之檔不會被清理(R7 已知限制)。
- `backupFolder` 之當日壓縮檔已存在時整段略過(含過期清理);未改。
- 清理之回報以 `, ` 串接 `invalid fnt[...]`,檔名含 `]` 或 `, ` 時清單無法機械解析;未改。
- 同一秒、同類別、同日誌夾之兩份日誌互相覆寫(檔名只到秒);未改。
- `dayLimit` 給 `Infinity` 通過檢查(結果為不刪任何檔);未改。
- README〈Example〉之 `then =>` 輸出樣例與現行訊息格式不一致(缺步驟名前綴);未改。
- 僅 POSIX 能建立之檔名案(K20、B09)於 Windows 略過,只在 CI(ubuntu)執行,尚未跑過。
- `dist/w-backup.umd.js` 與 `bin/wb.exe` 尚為修正前之行為,下次發布重建後才生效。

## 最近一次驗證

- 2026-12-09,版本 1.0.102(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:清理規則、日誌、入口參數修正;全套 `npm test` 65 passing、0 failing、2 pending(K20、B09),平行連跑 5 次、序列 3 次、本輪 4 個測試檔 20 次皆同;改動行之變異 200/202 轉紅,2 項等價;自訂變異 6/6 轉紅;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離夾打包後冒煙通過(未動套件之 `dist/`)。

- 2026-11-26,版本 1.0.78(尚未發布),wsemi 1.9.80、Node 24.22.1,Windows 11:遷移 wsemi 列舉函數第 2 參數(R5);新增 `test/unit-keepFiles.test.mjs`(6 案),以 6 種變異(含 1 個對照)驗證其鑑別力(經驗 10);全套 `npm test` 19 passing、0 failing、0 pending;ESLint 於改動檔 0 問題;`dist/` 與 `bin/wb.exe` 內含舊 wsemi,待下次發布重建(經驗 11)。

- 2026-11-09,版本 1.0.52(尚未發布),Node 24.22.1,Windows 11:新增 `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs`;打包與備份對照結果見經驗 6。
