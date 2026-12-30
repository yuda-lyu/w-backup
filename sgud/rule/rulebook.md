# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

| 檔 | 內容 | 條號 |
|---|---|---|
| 本檔 | 保留清理、打包、列舉層數 | R1～R7 |
| `rulebook_entry.md` | 入口參數與日誌(含執行前檢查、錯誤日誌、遮罩) | R8～R17 |
| `rulebook_run.md` | 執行時之路徑定位與清理目標、日期樣板與時刻、7-Zip 結果之判準、設定之快照 | R18～R21 |

## 改動範圍 → 測試檔

本套件無瀏覽器 e2e;下列皆以 mocha 執行,改到任一列即跑 `npm test`(全套約 20 秒)。

| 改動範圍 | 測試檔 |
|---|---|
| `src/atBase.mjs`、`src/isRootFolder.mjs`(R18) | `test/unit-folder-target.test.mjs`;動到根目錄之判定者,測試只以 `test/tools/guardFs.mjs` 執行 |
| `src/chk7z.mjs`(R20) | `test/unit-7z-result.test.mjs` |
| `src/keepFiles.mjs` | `test/unit-folder-target.test.mjs`、`test/unit-keepFiles.test.mjs`、`test/unit-keepFiles-format.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-backupFolder.test.mjs`、`test/unit-WBackup-params.test.mjs`(P05)、`test/unit-WBackup-errors.test.mjs`(E03、E09)、`test/unit-WBackup-faillog.test.mjs`(F06、F07)、`test/unit-WBackup-made.test.mjs`、`test/unit-WBackup-precheck.test.mjs`(PC01 之 keepFiles、PC07) |
| `src/chkParams.mjs`(執行前檢查各步驟之參數、樣板置換、`pw` 判定) | `test/unit-WBackup-precheck.test.mjs`、`test/unit-WBackup-template.test.mjs`、`test/unit-WBackup-pw.test.mjs`、`test/unit-WBackup-params.test.mjs`、`test/unit-WBackup-snapshot.test.mjs`(SN04)、`test/unit-WBackup-errors.test.mjs`、`test/unit-WBackup-faillog.test.mjs`;升級 wsemi、w-zip 後必跑 PC02(訊息與依賴元件逐字對照)與 PC06(有效寫法不誤拒) |
| `src/checkSteps.mjs`(執行前檢查、各步驟可用之鍵) | `test/unit-WBackup-check.test.mjs`、`test/unit-WBackup-faillog.test.mjs`(F08～F10、F14、F17、F18、F22、F27)、`test/unit-WBackup-errors.test.mjs`(E12、E13)、`test/api-cli.test.mjs`(C07);改可用鍵者同改 README〈各步驟可用之鍵〉 |
| `src/WBackup.mjs` | `test/unit-WBackup-made.test.mjs`、`test/unit-WBackup-precheck.test.mjs`、`test/unit-WBackup-snapshot.test.mjs`、`test/unit-WBackup-template.test.mjs`、`test/unit-7z-result.test.mjs`、`test/unit-folder-target.test.mjs`、`test/unit-WBackup-check.test.mjs`、`test/unit-WBackup-settings.test.mjs`、`test/unit-WBackup-copyFile.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-WBackup-log.test.mjs`、`test/unit-WBackup-params.test.mjs`、`test/unit-WBackup-pw.test.mjs`、`test/unit-WBackup-errors.test.mjs`、`test/unit-WBackup-faillog.test.mjs`、`test/api-cli.test.mjs`、`test/unit-keepFiles-format.test.mjs`(K16、K16c);改 JSDoc 或 README 之範例者另把範例原文抽出實跑一次(只改 import 來源,於暫存夾) |
| `src/backupFolder.mjs` | `test/unit-backupFolder.test.mjs`、`test/unit-7z-result.test.mjs`、`test/unit-folder-target.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-WBackup-pw.test.mjs`(W07～W09、Z01)、`test/unit-WBackup-errors.test.mjs`(E04、E08、E09、E17) |
| `src/toFixedErr.mjs` | `test/unit-WBackup-errors.test.mjs`、`test/unit-links.test.mjs`(L15)、`test/unit-WBackup-faillog.test.mjs`(F30) |
| `src/genCopyFunLog.mjs` | `test/unit-genCopyFunLog.test.mjs`、`test/unit-WBackup-faillog.test.mjs`(F04、F29、F30)、`test/unit-WBackup-copyFile.test.mjs`(Y06、Y07) |
| `src/getSrcReal.mjs` | `test/unit-links.test.mjs` |
| `test/tools/linkTools.mjs`(建立與拆除連結之共用工具) | `test/unit-links.test.mjs` |
| `src/compile.js`、`toolg/` | `test/api-cli.test.mjs`、`test/api-compile-sea.test.mjs`、`test/unit-no-pkg.test.mjs` |

## 保留清理(刪除檔案)

### R6 只刪「檔名完全符合 format、日期有效、早於保留期限」之檔

- 規則(`src/keepFiles.mjs`):
  - 比對對象為檔名去除最後一段副檔名之主名(`getMainName`;句點後無字元者不去除),須與 `format` **整串**相符(不得取子字串、不得寬鬆解析、不得以 `dayjs(字串, 格式)` 解析——未載 `customParseFormat` 時格式被忽略)。
  - 主名之取得只處理檔名、**不得做路徑分割**(不得用 wsemi `getFileTrueName`／`getFileName`:兩者於各平台皆以 `\` 分割,POSIX 之檔名可含 `\`,`x\20000101.zip` 會被當成日期檔刪除)。
  - `format` 支援之 token 只有 `YYYY`、`YY`(一律視為 20YY)、`MM`、`DD`,年月日各恰一次;其餘字元只可為分隔字元,英文字母(含全形)、數字(含各種數字字元)、`[`、`]`、`/`、`\` 不支援。未給(`undefined`、`null`、`''`)取 `YYYYMMDD`;給了而不支援者(含非字串)於列舉與刪除之前 reject 固定訊息(不含值),**不改用預設**(刪除操作,改用預設即依使用者未指定之格式刪檔)。
  - 日期有效性以 wsemi `isday` 判定;天數為本地「今天」與檔名日期之曆日差(兩日期皆以 UTC 解析後相減,無夏令時間誤差;「今天」由 `WBackup`、`backupFolder` 給定,直接呼叫 `keepFiles` 者取現在,R19),差大於 `dayLimit` 才刪(恰為 `dayLimit` 天保留),未來日期保留。
  - `dayLimit` 以 wsemi `iseint(dayLimit, { min: 1 })` 判定後取 `Number`:未給或無效者(`0`、負數、小數、`Infinity`、`'0x10'` 等非十進位寫法、`'30天'`、布林、陣列)於列舉之前 reject `invalid dayLimit: must be a positive integer`,不得以 `cint`、`ispint` 等寬鬆轉換取用,亦不得改用預設。資料夾、`dayLimit`、`opt` 中只看參數即知無效者只由 `chkKeepParams` 判定,`keepFilesCore` 與 `WBackup` 之執行前檢查(R17)共用。`backupFolder` 之 `dayLimit` 只有未給(`undefined`、`null`)取 365,其餘同判定(`strictInt`,`invalid opt.dayLimit: must be a positive integer`),於建立資料夾與壓縮之前。
  - 公開之 `keepFiles(fdSrc, dayLimit, opt)`:`opt` 以 wsemi `getOptReader` 讀(只收一般物件、只讀自有屬性),給了而非一般物件者 reject `invalid opt: must be a readable object`;`funParseFileName` 給了而非函數者 reject `invalid opt.funParseFileName: must be a function`;讀取拋錯者以固定訊息 reject,拋出之內容不外洩;`getOptReader` 給 `keys`,業務鍵先於 `debug`、`funLog` 讀取(`backupFolder` 同)。`funParseFileName` 須同步回傳字串,回傳 Promise 者視為無法解析(不刪,列 `invalid fnt`),並標記為已處理,其拒絕不得使宿主行程結束。`keepFiles` 步驟以帶存取器之物件交入 `format`,使讀取拋錯者亦走同一拒絕。
  - 不依副檔名篩選;步驟給了 `fileType` 者以警告告知(R13)。
  - 不符格式或日期無效者不刪,列 `invalid fnt[主名]`(主名非非空字串時用檔名)使回傳 reject;未來日期不列。
- 判準:不得出現任何「檔名不完全符合仍刪除」之路徑。
- 盤點指令:`git grep -nE "^[^/]*(getFileTrueName|getFileName)" -- src`,應 0 處(`^[^/]*` 排除註解);`git grep -nE "\b(ispint|cint)\b" -- src`,應只有註解區之舊實作 1 行;`git grep -nE "get\(opt," -- src`,應 0 處;`git grep -nE "strictInt\('dayLimit'|iseint\(dayLimit" -- src`,`dayLimit` 之判定站點全集 2 處(`keepFiles.mjs` 之 `iseint`、`backupFolder.mjs` 之 `strictInt`)。
- 測試:`test/unit-keepFiles-format.test.mjs`(K01～K22;K20 僅 POSIX 執行)、`test/unit-keep-params.test.mjs`(D01～D05 保留天數、O01～O07 `opt` 與其鍵、K01～K04 清理條件)。

### R7 backupFolder 之清理只認「pre + 日期」

- 規則(`src/backupFolder.mjs`):主名以 `keepFiles.mjs` 之 `getMainName` 取得(同 R6);`pre` 為空字串時主名整串即日期;`pre` 非空時只認以 `pre` 起首之主名、取其後之字串,不以 `pre` 起首者回 `''`(不刪)。不得以「取代全部出現之 pre」實作。
- `pre` 之判定(`isPre`):須為字串,且 `<pre>20000101.7z` 為單一檔名(wsemi `chkPath` 之 `segment: true`,各平台皆依 Windows 檔名規則),否則於建立資料夾與壓縮之前 reject `invalid opt.pre: must be …`。給了而無效者不得視為未給:不帶前綴即把其他備份之檔納入清理,含路徑分隔字元者把壓縮檔寫到 `fdTar` 之外。
- `opt.format` 原值交 `keepFiles`(未給取預設、不支援者清理失敗記於 `msg.keep`,壓縮照常)。
- 已知限制:本函數壓縮檔名之日期固定 `YYYYMMDD`,`opt.format` 給其他樣式時,本函數產出之檔不會被清理。當日壓縮檔已存在(含指向檔案之連結)時整段略過(含清理);為所指不存在之連結者由壓縮失敗而 reject,不清理。
- 檔名與清理共用呼叫時之今日、不刪本次產出之檔見 R19;清理之資料夾即 `fdTar` 見 R18;壓縮未完成者不清理見 R20。
- 測試:`test/unit-backupFolder.test.mjs`(B01～B04、B06～B09、B12～B16;B09 僅 POSIX 執行)、`test/unit-keep-params.test.mjs`(R01、R02)。

## 打包(單一執行檔)

### R1 不依賴 pkg

- 規則:`package.json` 之各類依賴(含 `pkg-fetch`)與 scripts、`toolg/*.mjs`、`src/compile.js`、`README.md` 皆不得出現 `pkg`(`pkg` 5.8.1 有 GHSA-22r3-9w55-cj54 且已停止維護)。
- 盤點指令:Grep `\bpkg\b`,範圍 `package.json`、`toolg/`、`src/compile.js`、`README.md`;站點全集 4 處,判準:0 處為已套。`script.txt` 由使用者維護,不在本規則之檢查範圍(現況見 state)。
- 測試:`test/unit-no-pkg.test.mjs`(R01、R03)。

### R2 以 Node 內建 SEA 打包(`toolg/compileBySea.mjs`)

- 規則:流程固定為①以 `src/compile.js` 為底、把其第 1 行之 `require('../dist/w-backup.umd.js')` 取代為內嵌 `dist/w-backup.umd.js`(SEA 之主程式內 `require` 只能取得內建模組);②`node --experimental-sea-config` 產 blob,`sea-config.json` 含 `disableExperimentalSEAWarning: true`(否則執行檔於 stderr 多印實驗性警告);③複製 `process.execPath` 為 `bin/wb.exe`;④`postject` 之 `inject` 注入(`NODE_SEA_BLOB`);⑤刪中間產物 `bin/_sea`。路徑皆相對 cwd(套件根),於 `gDistRollup.mjs` 之後執行;僅支援 Windows;`postject` 列 devDependencies。
- 判準:執行檔不依賴 PATH 上之 node;不產生 `bin/_sea` 殘留。
- 測試:`test/unit-no-pkg.test.mjs`(R02、R04)、`test/api-compile-sea.test.mjs`(S1、S3、S4)。

### R3 執行檔行為不得異於 node

- 規則:同一份設定檔(`setting-zip.json`、`setting-7z.json`)與指令列參數,執行檔之備份結果須與 `node src/compile.js` 相同:離開碼、stdout、stderr、輸出樹之路徑、非壓縮檔之雜湊;壓縮檔位元組含時間戳與隨機鹽(每次不同,node 對 node 亦然),改比對解壓內容。
- 盤點指令:`node node_modules/mocha/bin/mocha.js test/api-compile-sea.test.mjs --timeout 180000`;7z 案例需本機有 7-Zip(無則略過並註明)。
- 測試:`test/api-compile-sea.test.mjs`(S2)。

### R4 `src/compile.js` 第 1 行之寫法固定

- 規則:第 1 行須為 `let wb = require('../dist/w-backup.umd.js')`,且全檔僅此一行;`compileBySea.mjs` 以此為取代依據,不符即拋錯(不靜默產出未內嵌 dist 之執行檔)。
- 測試:`test/api-compile-sea.test.mjs`(S1,以副本執行建置腳本;取代依據不符時建置失敗)。

## 列舉層數(wsemi 列舉函數)

### R5 呼叫 wsemi 列舉函數須明給層數,不依賴預設

- 規則:`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(含各 `*Core`)之第 2 參數為 `opt` 物件;wsemi 1.9.80 起 `opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版預設 1 層),第 2 參數給了而非物件(如舊寫法之數字)拋 `invalid opt: must be an object`。本套件之呼叫點須明給 `{ levelLimit: n }`,不省略第 2 參數;`package.json` 之 `wsemi` 下限為 `^1.9.80`。
- 語意:`keepFiles` 只處理 `fdSrc` 第 1 層之檔案(檔名即日期、超過保留天數者刪除),不進入子資料夾;`WBackup` 設定之 `keepFiles` 與 `backupFolder` 之保留清理皆經 `keepFiles`。
- 盤點指令:`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`;站點全集 2 處,判準:皆含 `{ levelLimit: 1 }` 為已套,省略或數字為未套。
  - `src/keepFiles.mjs`(`vfps` 列):`{ levelLimit: 1 }`,已套(活碼)。
  - `src/WBackup.mjs`(`keepFiles` 舊實作之註解區):註解內之舊實作範例,已改註解寫法為 `{ levelLimit: 1 }`,已套(非活碼)。
- 測試:`test/unit-keepFiles.test.mjs`(S01~S06:第 1 層過期檔刪、第 2 與第 3 層過期檔不動、子層之非日期檔名不列入錯誤)。變異(鏡像根改回舊寫法)證據見 `sgud/exp/experience.md` 第 10 點。
