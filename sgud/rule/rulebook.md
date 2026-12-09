# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

## 改動範圍 → 測試檔

本套件無瀏覽器 e2e;下列皆以 mocha 執行,改到任一列即跑 `npm test`(全套約 20 秒)。

| 改動範圍 | 測試檔 |
|---|---|
| `src/keepFiles.mjs` | `test/unit-keepFiles.test.mjs`、`test/unit-keepFiles-format.test.mjs`、`test/unit-backupFolder.test.mjs`、`test/unit-WBackup-params.test.mjs`(P05) |
| `src/WBackup.mjs` | `test/unit-WBackup-log.test.mjs`、`test/unit-WBackup-params.test.mjs`、`test/unit-keepFiles-format.test.mjs`(K16、K16c);改 JSDoc 或 README 之範例者另把範例原文抽出實跑一次(只改 import 來源,於暫存夾) |
| `src/backupFolder.mjs` | `test/unit-backupFolder.test.mjs` |
| `src/compile.js`、`toolg/` | `test/api-compile-sea.test.mjs`、`test/unit-no-pkg.test.mjs` |

## 保留清理(刪除檔案)

### R6 只刪「檔名完全符合 format、日期有效、早於保留期限」之檔

- 規則(`src/keepFiles.mjs`):
  - 比對對象為檔名去除最後一段副檔名之主名(`getMainName`;句點後無字元者不去除),須與 `format` **整串**相符(不得取子字串、不得寬鬆解析、不得以 `dayjs(字串, 格式)` 解析——未載 `customParseFormat` 時格式被忽略)。
  - 主名之取得只處理檔名、**不得做路徑分割**(不得用 wsemi `getFileTrueName`／`getFileName`:兩者於各平台皆以 `\` 分割,POSIX 之檔名可含 `\`,`x\20000101.zip` 會被當成日期檔刪除)。
  - `format` 支援之 token 只有 `YYYY`、`YY`(一律視為 20YY)、`MM`、`DD`,年月日各恰一次;其餘字元只可為分隔字元,英文字母(含全形)、數字(含各種數字字元)、`[`、`]`、`/`、`\` 不支援。未給(`undefined`、`null`、`''`)取 `YYYYMMDD`;給了而不支援者(含非字串)於列舉與刪除之前 reject 固定訊息(不含值),**不改用預設**(刪除操作,改用預設即依使用者未指定之格式刪檔)。
  - 日期有效性以 wsemi `isday` 判定;天數為本地「今天」與檔名日期之曆日差(兩日期皆以 UTC 解析後相減,無夏令時間誤差),差大於 `dayLimit` 才刪(恰為 `dayLimit` 天保留),未來日期保留。
  - 不符格式或日期無效者不刪,列 `invalid fnt[主名]`(主名非非空字串時用檔名)使回傳 reject;未來日期不列。
- 判準:不得出現任何「檔名不完全符合仍刪除」之路徑。
- 盤點指令:`git grep -nE "getFileTrueName|getFileName" -- src`,應 0 處。
- 測試:`test/unit-keepFiles-format.test.mjs`(K01～K20;K20 僅 POSIX 執行)。

### R7 backupFolder 之清理只認「pre + 日期」

- 規則(`src/backupFolder.mjs`):主名以 `keepFiles.mjs` 之 `getMainName` 取得(同 R6);`pre` 為空字串時主名整串即日期;`pre` 非空時只認以 `pre` 起首之主名、取其後之字串,不以 `pre` 起首者回 `''`(不刪)。不得以「取代全部出現之 pre」實作。`opt.format` 原值交 `keepFiles`(未給取預設、不支援者清理失敗記於 `msg.keep`,壓縮照常)。
- 已知限制:本函數壓縮檔名之日期固定 `YYYYMMDD`,`opt.format` 給其他樣式時,本函數產出之檔不會被清理。當日壓縮檔已存在時整段略過(含清理)。
- 測試:`test/unit-backupFolder.test.mjs`(B01～B04、B06～B09;B09 僅 POSIX 執行)。

## 入口參數與日誌

### R8 level 為 0～9 之整數(含 0)

- 規則:`zipFile`、`zipFolder`(`src/WBackup.mjs`)與 `backupFolder` 之 `level` 以 wsemi `iseint(level, { min: 0, max: 9 })` 判定,通過取 `Number(level)`,否則 1。不得用 `ispint`(會把 0 改為 1)或 `isint`(收 `'0x5'`、`Infinity`)。
- 盤點指令:`git grep -n "level" -- src`;站點全集 3 處(`zipFile`、`zipFolder`、`backupFolder`),判準:皆為 `iseint` 寫法。
- 測試:`test/unit-WBackup-params.test.mjs`(P01)、`test/unit-backupFolder.test.mjs`(B05、B07)。

### R9 日誌寫入失敗不影響主流程之落定

- 規則(`logMsg`):整段 try/catch,不拋錯;`fsCreateFolder(logFd, { followLink: true })` 回 `error` 即不寫(`followLink` 使指向資料夾之連結視為資料夾);失敗以 `console.log` 印 `output <類別> failed: <原因>`(此通報本身另包 try:宿主替換之 `console.log` 拋錯不得使主流程懸置),只在寫成功後印 `output <類別> to:`。
- 測試:`test/unit-WBackup-log.test.mjs`(L01～L06、L11～L13)。

### R10 日誌設定只作用於本次呼叫

- 規則:`logFd`、`logWhenSuccess`、`logWhenError` 宣告於 `WBackup(inp)` 之內,不得放模組層級。
- 已知限制:`path7zexe` 經 `m7z.setProg` 設於 w-zip 之模組單例,仍沿用至下一次呼叫。
- 測試:`test/unit-WBackup-log.test.mjs`(L07～L10)。

### R11 src、tar 須為非空字串

- 規則:`unzip`、`copyFile`、`zipFile`、`copyFolder`、`zipFolder` 入口以 `isestr` 判定,否則 reject `invalid src`／`invalid tar`;`keepFiles` 之資料夾(設定之 `src`)同以 `isestr` 先判,否則 `invalid src`,非資料夾之字串仍 reject `fdSrc is not folder: <路徑>`。
- 盤點指令:`git grep -nE "!(src|tar)\b" -- src`,應 0 處。
- 測試:`test/unit-WBackup-params.test.mjs`(P02、P03、P05)。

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
