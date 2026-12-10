# 狀態(現況)

本檔記載當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.規則帳本為藍圖(`sgud/rule/rulebook.md`)、本檔為現況,兩者比對即知尚未做到者.只記現況,過程寫入經驗(`sgud/exp/experience.md`).過長時依功能類型拆為`state_<類型>.md`,本檔只留索引.

## 功能與狀態

| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 備份函式庫(`src/WBackup.mjs`):依設定檔(JSON5 陣列)依序執行 zipFile、zipFolder、unzip、keepFiles、copyFile、copyFolder;`{today}`、`{yesterday}` 等日期樣板;設定檔格式見 `setting-zip.json`、`setting-7z.json` | 已完成:2026-12-09 修 `level` 含 0、日誌寫入失敗不影響落定、日誌設定限本次呼叫、`src`/`tar` 入口檢查;同日(8c8a50f,1.0.104;`dist/` 已於其後之 946ccab、a804059 重建)`pw` 非字串即拒絕、回傳之錯誤不帶路徑(`src/toFixedErr.mjs`)、錯誤日誌另記各失敗步驟之排錯行(密碼遮蔽);2026-12-10(未發布)`copyFolder` 之系統錯誤於排錯行另記 `copyErrors`(出錯處之相對路徑與原錯誤,經 wsemi `fsCopyFolder` 之 `funLog`,`src/genCopyFunLog.mjs`;第 1043 項) | R8~R14 | `test/unit-WBackup-log.test.mjs`(L01~L13)、`test/unit-WBackup-params.test.mjs`(P01~P05)、`test/unit-WBackup-pw.test.mjs`(W01~W10、Z01~Z03)、`test/unit-WBackup-errors.test.mjs`(E01~E14)、`test/unit-WBackup-faillog.test.mjs`(F01~F30)、`test/unit-genCopyFunLog.test.mjs`(G01~G04);`test/all.test.mjs`(占位) |
| 保留清理(`src/keepFiles.mjs`):只處理 `fdSrc` 第 1 層之檔案;只刪檔名完全符合 `format`、日期有效且逾 `dayLimit` 天者,子資料夾內之檔不動;呼叫 wsemi 列舉函數時明給 `{ levelLimit: 1 }`(wsemi 1.9.80 起未給即窮舉) | 已完成:2026-12-09 改為依 `format` 嚴格解析(修非日期檔名被刪);2026-11-26 遷移 wsemi 1.9.80(`package.json` 之 `wsemi` 下限 `^1.9.80`) | R5、R6 | `test/unit-keepFiles.test.mjs`(S01~S06)、`test/unit-keepFiles-format.test.mjs`(K01~K20) |
| 資料夾每日備份(`src/backupFolder.mjs`):壓縮為 `<pre><昨日YYYYMMDD>.7z` 後清理過期備份(只認 `pre` 起首者) | 已完成:2026-12-09 修 `pre` 空白時過期檔永不刪、`level` 含 0;同日(8c8a50f,1.0.104)`pw` 非字串即拒絕、來源不是資料夾即 reject、原生錯誤改固定詞彙、`fdTar` 非非空字串即 reject | R7、R8、R11~R13 | `test/unit-backupFolder.test.mjs`(B01~B11)、`test/unit-WBackup-pw.test.mjs`(W07~W09)、`test/unit-WBackup-errors.test.mjs`(E04、E08、E09) |
| 命令列進入點(`src/compile.js`):第 1 個參數為設定檔路徑,缺參數印 `invalid file path for settings` | 已完成:2026-12-09(8c8a50f,1.0.104;`bin/wb.exe` 之修改時間與 a804059 之重建相同)呼叫失敗時 stderr 印訊息、離開碼 1 | R4、R15 | `test/api-cli.test.mjs`(C01~C08)、`test/api-compile-sea.test.mjs`(S3、S4) |
| 單一執行檔 `bin/wb.exe`(Node 內建 SEA + `postject`;`toolg/compileBySea.mjs`):不依賴 `pkg` | 已完成並驗證:與以 `node` 執行 `src/compile.js` 之備份結果相同(zip、7z) | R1、R2、R3 | `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs` |

## 打包現況

- 流程:`node toolg/gDistRollup.mjs`(產 `dist/w-backup.umd.js`)→ `node toolg/compileBySea.mjs`(產 `bin/wb.exe`)。
- `bin/` 不入版控(`.gitignore`),`bin/wb.exe` 內嵌建置時所用之 Node(2026-11-09 以 Node 24.22.1 建出為 94,135,808 位元組);僅支援 Windows。
- 需求與測試:Node 20 以上;`postject` 為 devDependencies。

## 已知缺口與待辦

- 回傳之固定訊息不指出是哪一個步驟、哪一個路徑(2026-12-09 裁示維持);排錯看 `logFd` 之錯誤日誌(R14)。
- 錯誤日誌之限制(R14):`copyFolder` 之原生錯誤由 wsemi `fsCopyFolder` 先改固定詞彙,排錯行之 `copyErrors` 有出錯處之相對路徑、`code` 與訊息,訊息內之路徑為 `***`(wsemi 遮罩;絕對路徑由 `src`／`tar` 與 `rel` 推得);讀設定檔失敗、輸入型別不符(此時尚無 `logFd`)與 `backupFolder` 不寫日誌;很短之密碼會使日誌字串值內其他相同字元一併遮蔽(鍵與結構不受影響);`pw` 為可偵測之 Proxy 者整份日誌之字串值皆為 `***`(fail-closed);布林型之 `pw` 不遮蔽;同秒同類別之兩份日誌互相覆寫之既有限制(下方),因不認得之 `func` 亦寫錯誤日誌而略增發生機會。
- 指令列缺設定檔路徑時印 `invalid file path for settings`、離開碼 0;不認得之 `func` 呼叫仍 resolve、離開碼 0(`api-compile-sea` S3、`api-cli` C07 釘住現況)。
- 7-Zip 執行失敗者回其輸出(`code[N]:`,含路徑);2026-12-09 裁示維持。
- `backupFolder` 之 `opt.pre` 給非字串視為空字串(影響產出檔名與清理範圍);未改。
- 建置時 `postject` 印出 `warning: The signature seems corrupted!`:node.exe 之簽章因注入而失效,不影響執行(經驗 5);未做簽章移除。
- 執行檔約 94 MB,為 `pkg` 版(約 38 MB)之 2.5 倍(內嵌完整 node);未做壓縮。
- 其他平台(Linux、macOS)之執行檔未支援,與先前之 `pkg -t win` 一致。
- 錯誤日誌第一段之格式:錯誤為 `Error` 物件者只寫出其可列舉欄位(無此類欄位者為 `{}`),`message` 見其後之排錯行;未改。
- 壓縮密碼含 NUL 字元者通過型別檢查,於啟動 7-Zip 時才以 `invalid args[N]: must not contain a NUL character` 失敗(此時目標之上層資料夾已建立,無壓縮檔);未改。
- 7-Zip 子程序無逾時:`path7zexe` 所指程式不結束時呼叫不落定;改以會印出引數之程式充作 `path7zexe` 者,其輸出內之密碼不遮蔽;皆未改(7-Zip 本身不印密碼)。
- 來源之存在檢查(wsemi `fsIsFile`、`fsIsFolder`)把查詢失敗(如權限不足)當成不存在,回 `invalid src: must be an existing …`;未改。
- 設定之鍵名拼錯(如 `password`、`PW`)不提示,產出之壓縮檔未加密;`unzip` 步驟不收 `pw`,加密之壓縮檔無法以本套件解開;皆未改。
- `path7zexe` 沿用至下一次呼叫(w-zip 模組單例,R10 已知限制)。
- `backupFolder` 之 `opt.format` 非 `YYYYMMDD` 時,本函數產出之檔不會被清理(R7 已知限制)。
- `backupFolder` 之當日壓縮檔已存在時整段略過(含過期清理);未改。
- 清理之回報以 `, ` 串接 `invalid fnt[...]`,檔名含 `]` 或 `, ` 時清單無法機械解析;未改。
- 同一秒、同類別、同日誌夾之兩份日誌互相覆寫(檔名只到秒);未改。
- `dayLimit` 給 `Infinity` 通過檢查(結果為不刪任何檔);未改。
- README〈Example〉之 `then =>` 輸出樣例與現行訊息格式不一致(缺步驟名前綴);未改。
- 僅 POSIX 能建立之檔名案(K20、B09)於 Windows 略過,只在 CI(ubuntu)執行,尚未跑過。
- `dist/w-backup.umd.js` 已於最後一次 `src/` 改動(8c8a50f)之後重建(946ccab、a804059,1.0.106),含 `pw` 非字串即拒絕、固定錯誤訊息、排錯日誌(`deleteErrors`);`bin/wb.exe`(不入版控,由 `src/compile.js` 內嵌 `dist/` 建置)之修改時間與 a804059 之重建相同。2026-12-10 之 `copyErrors`(第 1043 項,未發布)尚未進 `dist/` 與 `bin/wb.exe`,下次發布重建後才生效。`fdTar` 檢查在 `src/backupFolder.mjs`,不在 `dist/` 之打包範圍(打包入口 `src/WBackup.mjs` 未引用之)。`test/api-compile-sea.test.mjs` 以 `dist/` 之副本建置,驗不到未發布之函式庫改動。

## 最近一次驗證

- 2026-12-10,版本 1.0.106(本輪改動尚未發布),wsemi 1.9.112、w-zip 1.0.110、Node 24.22.1,Windows 11:`copyFolder` 之排錯行另記 `copyErrors`(第 1043 項);全套 `npm test` 136 passing、0 failing、2 pending(K20、B09),連跑 2 次皆同;改動行之變異 36/36 轉紅;ESLint 於改動檔 0 問題;修前紅以 HEAD 之 `src/` 鏡像取得(F04、F29 紅,F30 綠)。

- 2026-12-09,版本 1.0.103(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:錯誤日誌排錯行(密碼逐值遮蔽)、`fdTar` 檢查、指令列失敗離開碼 1;全套 `npm test` 130 passing、0 failing、2 pending(K20、B09),連跑 2 次皆同;改動行之變異 271/278 轉紅(首跑 240/282,補案 35 項後轉紅;其後清理之診斷欄位改為取不到訊息時不中止,該段 8/8 轉紅),7 項等價;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離副本建置 `dist` 與 SEA 執行檔後,指令列與日誌各 4 例(node、執行檔皆同)及 `api-compile-sea` 5 案通過(未動套件之 `dist/`、`bin/`)。

- 2026-12-09,版本 1.0.103(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:`pw` 非字串即拒絕、回傳之錯誤改固定詞彙;全套 `npm test` 92 passing、0 failing、2 pending(K20、B09),序列 3 次、平行 3 次、相關 5 個測試檔 20 次皆同;改動行之變異 96/98 轉紅,2 項等價;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離副本建置 `dist` 後,指令列 6 例與 `api-compile-sea` 5 案通過(未動套件之 `dist/`、`bin/`)。

- 2026-12-09,版本 1.0.102(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:清理規則、日誌、入口參數修正;全套 `npm test` 65 passing、0 failing、2 pending(K20、B09),平行連跑 5 次、序列 3 次、本輪 4 個測試檔 20 次皆同;改動行之變異 200/202 轉紅,2 項等價;自訂變異 6/6 轉紅;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離夾打包後冒煙通過(未動套件之 `dist/`)。

- 2026-11-26,版本 1.0.78(尚未發布),wsemi 1.9.80、Node 24.22.1,Windows 11:遷移 wsemi 列舉函數第 2 參數(R5);新增 `test/unit-keepFiles.test.mjs`(6 案),以 6 種變異(含 1 個對照)驗證其鑑別力(經驗 10);全套 `npm test` 19 passing、0 failing、0 pending;ESLint 於改動檔 0 問題;`dist/` 與 `bin/wb.exe` 內含舊 wsemi,待下次發布重建(經驗 11)。

- 2026-11-09,版本 1.0.52(尚未發布),Node 24.22.1,Windows 11:新增 `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs`;打包與備份對照結果見經驗 6。
