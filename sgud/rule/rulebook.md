# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

## 改動範圍 → 測試檔

本套件無瀏覽器 e2e;下列皆以 mocha 執行,改到任一列即跑 `npm test`(全套約 20 秒)。

| 改動範圍 | 測試檔 |
|---|---|
| `src/keepFiles.mjs` | `test/unit-keepFiles.test.mjs`、`test/unit-keepFiles-format.test.mjs`、`test/unit-backupFolder.test.mjs`、`test/unit-WBackup-params.test.mjs`(P05)、`test/unit-WBackup-errors.test.mjs`(E03、E09)、`test/unit-WBackup-faillog.test.mjs`(F06、F07) |
| `src/WBackup.mjs` | `test/unit-WBackup-log.test.mjs`、`test/unit-WBackup-params.test.mjs`、`test/unit-WBackup-pw.test.mjs`、`test/unit-WBackup-errors.test.mjs`、`test/unit-WBackup-faillog.test.mjs`、`test/api-cli.test.mjs`、`test/unit-keepFiles-format.test.mjs`(K16、K16c);改 JSDoc 或 README 之範例者另把範例原文抽出實跑一次(只改 import 來源,於暫存夾) |
| `src/backupFolder.mjs` | `test/unit-backupFolder.test.mjs`、`test/unit-WBackup-pw.test.mjs`(W07～W09、Z01)、`test/unit-WBackup-errors.test.mjs`(E04、E08、E09) |
| `src/toFixedErr.mjs` | `test/unit-WBackup-errors.test.mjs` |
| `src/genCopyFunLog.mjs` | `test/unit-genCopyFunLog.test.mjs`、`test/unit-WBackup-faillog.test.mjs`(F04、F29、F30) |
| `src/compile.js`、`toolg/` | `test/api-cli.test.mjs`、`test/api-compile-sea.test.mjs`、`test/unit-no-pkg.test.mjs` |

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

### R11 來源與目標參數須為非空字串,於任何寫入之前判定

- 規則:`unzip`、`copyFile`、`zipFile`、`copyFolder`、`zipFolder` 入口以 `isestr` 判定,否則 reject `invalid src`／`invalid tar`;`keepFiles` 之資料夾(設定之 `src`,即刪除對象)同以 `isestr` 先判,否則 `invalid src`;`backupFolder` 之 `fdTar`(寫入與清理之目標)非非空字串者於建立任何資料夾或檔案之前 reject `invalid fdTar: must be a non-empty string`。非空字串而非檔案／資料夾者之訊息見 R13。
- 目標參數站點全集(7 處):五個步驟之 `tar`、`keepFiles` 之資料夾、`backupFolder` 之 `fdTar`,皆已套。不屬本規則者:`settings.logFd`(非非空字串即不寫日誌,不建立任何夾)、`settings.path7zexe`(程式路徑,不是檔案即不採用)、指令列之設定檔路徑(輸入)、`backupFolder` 之 `opt.pre`(選項,非字串視為空字串)。
- 盤點指令:`git grep -nE "isestr\((src|tar|fdSrc|fdTar)\)" -- src`;`git grep -nE "^[^/]*!(src|tar|fdTar)\b" -- src`,應 0 處(`^[^/]*` 排除註解掉之舊實作)。
- 測試:`test/unit-WBackup-params.test.mjs`(P02、P03、P05)、`test/unit-backupFolder.test.mjs`(B10、B11)。

### R12 pw 給了非字串即拒絕,不得改為不加密

- 規則:`zipFile`、`zipFolder`(`src/WBackup.mjs`,經 `getPw`;每步驟之 `pw` 只由 `snapPw` 讀一次,判定與遮蔽用同一份)與 `backupFolder`(經 wsemi `getOptReader(…).strict`)之 `pw`:`undefined`、`null`、`''` 不加密;字串原值傳入壓縮;其餘(數字含 `0`、布林含 `false`、物件、陣列、`new String()`、函數等,以及讀取 `pw` 即拋錯者——其拋出之內容不回傳不寫日誌)於**任何讀寫檔之前** reject:步驟 `invalid pw: must be a string`,`backupFolder` `invalid opt.pw: must be a string`;`backupFolder` 之 `opt` 非一般物件 reject `invalid opt: must be a readable object`。訊息不含傳入值;回傳值、日誌、主控台不含密碼。
- 範圍:檢查於各步驟執行時,前面步驟之產出保留、其後步驟不執行;`unzip` 步驟不讀 `pw`。
- 盤點指令:`git grep -nE "\bpw\b" -- src`;取值站點全集 3 處(`zipFile`、`zipFolder`、`backupFolder`),判準:非字串即拒絕。
- 測試:`test/unit-WBackup-pw.test.mjs`(W01～W10;Z01～Z03 需本機 7-Zip,無則略過)。

### R13 回傳之錯誤訊息不帶路徑與輸入值

- 規則:
  - 本套件之拒絕訊息用固定詞彙:`invalid src: must be an existing file`、`invalid src: must be an existing folder`、`invalid fdSrc: must be an existing folder`(`backupFolder` 之來源不是資料夾即 reject,不回 `success`)、`invalid inp: must be a valid JSON5 file (line L, column C)`(解析錯誤不帶檔案內容:內容可能含密碼)。
  - 回傳值中之 Node 原生錯誤(含依賴元件拋出者)經 `src/toFixedErr.mjs` 改 `operation failed (code X)`(只帶 `code`);套用處為 `WBackup` 之最終 catch 與 `backupFolder` 之 `m7z.zipFolder`。日誌記原錯誤。`toFixedErr` 不得拋錯(拋錯即回傳之 Promise 永不落定)。
  - 清理之刪除失敗:回傳值 `failed to delete file[檔名] (code X)`;完整路徑與原生錯誤只進日誌(R14)。
  - 回傳清單中之錯誤項亦屬回傳值:`func` 不認得之步驟只放 `error: invalid func`,不帶 `func` 之值。
  - 不在此限(現況維持):7-Zip 子程序之輸出(`code[N]:`,含路徑)、w-zip 之固定字串、清理之 `invalid fnt[主名]`、`invalid src`／`invalid tar`／`invalid dayLimit`／`invalid format: …`／`input path is not file`／`input is not a string …`、成功訊息(`done: <路徑>` 等)。
- 判準:新增之 reject 與回傳清單中之錯誤項不得串接路徑或輸入值;新增之檔案系統呼叫其錯誤須經上述邊界回傳。
- 盤點指令:`git grep -nE "reject\(|errs\.push|msg\.push" -- src`,逐一核對引數(註解區之舊實作除外);`git grep -nE "^[^/]*reject\([^)]*\+" -- src` 應 0 處。
- 測試:`test/unit-WBackup-errors.test.mjs`(E01～E14)、`test/unit-WBackup-params.test.mjs`(P05)、`test/unit-WBackup-log.test.mjs`(L02、L13)。

### R14 失敗時錯誤日誌另記排錯資訊,且不含密碼

- 規則(`src/WBackup.mjs`):
  - 錯誤日誌(`logWhenError` 且有 `logFd`)= 原錯誤(格式化 JSON;只有不認得之 `func` 時無此段)+ 每個失敗步驟一行 JSON `{ step, src, tar, error, deleteErrors?, copyErrors? }`(`genDiag`;兩者皆只在非空時列出)。
  - `src`、`tar` 取步驟實際使用之值(各步驟讀得後即寫入 `ctx`,置換日期樣板後再寫一次;排錯行不另讀設定);置換前即失敗者取設定值;未給為 `null`。`error`:`Error` 取 `{ code, message }`(`code` 未給則省略),其餘轉字串。
  - 清理之刪除失敗經 `keepFiles.mjs` 之 `keepFilesCore` 第 4 參數取回完整路徑與原生錯誤(訊息取不到者記 `(unreadable)`,不中止清理);公開之 `keepFiles` 簽章與回傳值不變。
  - `copyFolder` 之系統錯誤(第 1043 項):呼叫 wsemi `fsCopyFolder(src, tar, { funLog })`(wsemi 1.9.112 起),`funLog` 由 `src/genCopyFunLog.mjs` 產生,把 wsemi 交出之 `{ rel, err }`(原生錯誤被改為固定詞彙時,每次失敗一次;固定訊息之失敗與成功不呼叫)轉為 `{ rel, code, message }` 推入 `ctx.copyErrors`(步驟開始呼叫 `fsCopyFolder` 前設為空陣列),非空時列於排錯行。`rel` 為出錯處自來源起以 `/` 串接之相對路徑;`err` 為 wsemi 之遮罩副本(`path`、`dest` 與訊息內之路徑已為 `***`),故本欄無絕對路徑;`rel` 內之密碼由本規則之日誌遮蔽處理。回傳值與 reject 之固定詞彙不變;不寫主控台(給了 `funLog` 時 wsemi 只交給它)。收集不得拋錯:各欄讀取或轉字串拋錯記 `(unreadable)`,整筆推入失敗即略過;wsemi 亦吞下 `funLog` 之拋錯(`getDiag` 之出口)。
  - 錯誤日誌寫出前,以 wsemi `getDiagSecrets({ password: pws })` + `genDiagStreamMasker(secrets, { credPatterns: false })` 逐個**字串值**遮蔽各步驟之 `pw` 後才序列化(不對序列化後之全文遮蔽:很短之密碼會吃掉 JSON 之引號與鍵);只遮已知密碼(不用憑證樣式比對,免誤遮 7-Zip 輸出),不截斷。成功日誌不加行、不遮蔽;回傳值不受影響。
  - 密碼之收集:執行任何步驟之前先收集全部步驟之 `pw`(含設定檔讀入者),各步驟之 `pw` 只讀一次(`snapPw` 快照,判定與遮蔽共用;存取器不得被多讀);`pw` 為陣列或物件而被拒絕者,其內之字串與數字(深度至多 3 層,`listNested`)亦入清單;根為物件之設定逐步執行時,尚未收集者於執行該步驟前補收(`takePw`)。不入清單:布林(無秘密性)、可偵測之 Proxy 不展開(`getDiagSecrets` 對其 fail-closed:整份日誌之字串值皆為 `***`,依主控〈診斷輸出與遮罩〉D4)。
  - 排錯資訊之組裝與寫日誌不得拋錯(拋錯即回傳之 Promise 改變或永不落定)。
- 已知限制:`copyFolder` 之排錯行之 `error` 只有 `code` 與固定訊息(wsemi `fsCopyFolder` 先改固定詞彙),出錯處與原錯誤見 `copyErrors`,其訊息內之路徑為 `***`(wsemi 遮罩);`logFd` 取得前之失敗(讀設定檔、輸入型別)與 `backupFolder` 沒有日誌出口。
- 判準:新增之步驟須把實際使用之 `src`、`tar` 寫入 `ctx`;新增之密碼類參數須加入 `pws`;寫日誌之新出口須經同一遮蔽;呼叫 wsemi 會淨化原生錯誤之函數而需排錯者,經其 `funLog` 收入 `ctx`(不開 `logDetail`、不寫主控台)。
- 盤點指令:`git grep -nE "Object\.assign\(ctx|ctx\.src =|diags\.push|logMsg\(|deleteErrors\.push|copyErrors|funLog" -- src`;站點全集:`Object.assign(ctx` 10 處(五個步驟各二)、`ctx.src =` 1 處(`keepFiles`)、`diags.push` 2 處(不認得之 `func`、步驟失敗)、`logMsg(` 呼叫 3 處(成功、僅不認得之 `func`、失敗)、`deleteErrors.push` 1 處、`copyErrors` 於 `WBackup.mjs` 5 行(`genDiag` 2、`copyFolder` 2、JSDoc 1)、`funLog` 於 `WBackup.mjs` 只在 `copyFolder`(傳入 `fsCopyFolder` 1 處、其上之註解 1 行),另為 `src/genCopyFunLog.mjs` 本身。
- 測試:`test/unit-WBackup-faillog.test.mjs`(F01～F30;F04、F29、F30 為 `copyErrors`)、`test/unit-genCopyFunLog.test.mjs`(G01～G04)、`test/unit-WBackup-log.test.mjs`(L11)、`test/unit-WBackup-errors.test.mjs`(E05)。

### R15 指令列於呼叫失敗時離開碼 1,訊息印至 stderr

- 規則(`src/compile.js`):`wb(fpSetting)` reject 時以 `console.error` 印回傳之訊息(`Error` 取 `message`,不印堆疊)並設 `process.exitCode = 1`(不呼叫 `process.exit`,免截斷輸出);成功時離開碼 0 且 stderr 為空。缺設定檔路徑、不認得之 `func` 不使呼叫失敗,離開碼 0。第 1 行寫法依 R4 不變。
- 判準:新增之失敗路徑不得只印 stdout 而以 0 結束。
- 盤點指令:`git grep -nE "console\.|exitCode|process\.exit" -- src/compile.js`。
- 測試:`test/api-cli.test.mjs`(C01～C08;以複本執行,`dist/` 以轉接檔代替,不建置)。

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
