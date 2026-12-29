# 規則帳本

本檔為套件設計與開發階段之規則帳本(藍圖),為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.當前已做到哪些記於`sgud/state/state.md`.過長時依類型拆為`rulebook_<類型>.md`,本檔只留索引.

| 檔 | 內容 | 條號 |
|---|---|---|
| 本檔 | 保留清理、入口參數與日誌、打包、列舉層數 | R1～R17 |
| `rulebook_run.md` | 執行時之路徑定位與清理目標、日期樣板與時刻、7-Zip 結果之判準、設定之快照 | R18～R21 |

## 改動範圍 → 測試檔

本套件無瀏覽器 e2e;下列皆以 mocha 執行,改到任一列即跑 `npm test`(全套約 20 秒)。

| 改動範圍 | 測試檔 |
|---|---|
| `src/atBase.mjs`、`src/isRootFolder.mjs`(R18) | `test/unit-folder-target.test.mjs`;動到根目錄之判定者,測試只以 `test/tools/guardFs.mjs` 執行 |
| `src/chk7z.mjs`(R20) | `test/unit-7z-result.test.mjs` |
| `src/keepFiles.mjs` | `test/unit-folder-target.test.mjs`、`test/unit-keepFiles.test.mjs`、`test/unit-keepFiles-format.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-backupFolder.test.mjs`、`test/unit-WBackup-params.test.mjs`(P05)、`test/unit-WBackup-errors.test.mjs`(E03、E09)、`test/unit-WBackup-faillog.test.mjs`(F06、F07) |
| `src/checkSteps.mjs`(執行前檢查、各步驟可用之鍵) | `test/unit-WBackup-check.test.mjs`、`test/unit-WBackup-faillog.test.mjs`(F08～F10、F14、F17、F18、F22、F27)、`test/unit-WBackup-errors.test.mjs`(E12、E13)、`test/api-cli.test.mjs`(C07);改可用鍵者同改 README〈各步驟可用之鍵〉 |
| `src/WBackup.mjs` | `test/unit-WBackup-snapshot.test.mjs`、`test/unit-WBackup-template.test.mjs`、`test/unit-7z-result.test.mjs`、`test/unit-folder-target.test.mjs`、`test/unit-WBackup-check.test.mjs`、`test/unit-WBackup-settings.test.mjs`、`test/unit-WBackup-copyFile.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-WBackup-log.test.mjs`、`test/unit-WBackup-params.test.mjs`、`test/unit-WBackup-pw.test.mjs`、`test/unit-WBackup-errors.test.mjs`、`test/unit-WBackup-faillog.test.mjs`、`test/api-cli.test.mjs`、`test/unit-keepFiles-format.test.mjs`(K16、K16c);改 JSDoc 或 README 之範例者另把範例原文抽出實跑一次(只改 import 來源,於暫存夾) |
| `src/backupFolder.mjs` | `test/unit-backupFolder.test.mjs`、`test/unit-7z-result.test.mjs`、`test/unit-folder-target.test.mjs`、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs`、`test/unit-WBackup-pw.test.mjs`(W07～W09、Z01)、`test/unit-WBackup-errors.test.mjs`(E04、E08、E09) |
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
  - `dayLimit` 以 wsemi `iseint(dayLimit, { min: 1 })` 判定後取 `Number`:未給或無效者(`0`、負數、小數、`Infinity`、`'0x10'` 等非十進位寫法、`'30天'`、布林、陣列)於列舉之前 reject `invalid dayLimit: must be a positive integer`,不得以 `cint`、`ispint` 等寬鬆轉換取用,亦不得改用預設。`backupFolder` 之 `dayLimit` 只有未給(`undefined`、`null`)取 365,其餘同判定(`strictInt`,`invalid opt.dayLimit: must be a positive integer`),於建立資料夾與壓縮之前。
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

## 入口參數與日誌

### R8 level 為 0～9 之整數(含 0)

- 規則:`zipFile`、`zipFolder`(`src/WBackup.mjs`)與 `backupFolder` 之 `level` 以 wsemi `iseint(level, { min: 0, max: 9 })` 判定,通過取 `Number(level)`,否則(含讀取拋錯)1。不得用 `ispint`(會把 0 改為 1)或 `isint`(收 `'0x5'`、`Infinity`)。
- 盤點指令:`git grep -n "level" -- src`;站點全集 3 處(`zipFile`、`zipFolder`、`backupFolder`),判準:皆為 `iseint` 寫法。
- 測試:`test/unit-WBackup-params.test.mjs`(P01、P06)、`test/unit-backupFolder.test.mjs`(B05、B07)。

### R9 日誌寫入失敗不影響主流程之落定

- 規則(`logMsg`):整段 try/catch,不拋錯;`logFd` 先轉為絕對路徑(R18),以尾端帶分隔字元之寫法交 `fsCreateFolder(…, { followLink: true })`,回 `error` 即不寫(`followLink` 使指向資料夾之連結視為資料夾;不帶尾端分隔字元時,該處為既有檔案者通報之原因在 POSIX 會不同);失敗以 `console.log` 印 `output <類別> failed: <原因>`(此通報本身另包 try:宿主替換之 `console.log` 拋錯不得使主流程懸置),只在寫成功後印 `output <類別> to:`。
- 只有警告而無失敗步驟者不寫錯誤日誌(警告在回傳清單與成功日誌)。
- 測試:`test/unit-WBackup-log.test.mjs`(L01～L06、L11～L13)、`test/unit-WBackup-settings.test.mjs`。

### R10 日誌設定只作用於本次呼叫

- 規則:`logFd`、`logWhenSuccess`、`logWhenError` 宣告於 `WBackup(inp)` 之內,不得放模組層級。
- 設定步驟之無效值不中止備份,但不得靜默(`src/WBackup.mjs` 之 `warn`:固定訊息加入回傳清單,並記一行排錯行):`settings` 給了而不是物件(類別實例與帶繼承鍵者仍收)⇒ `warning: invalid settings, ignored`,該步驟到此為止;`settings` 內有 `settingsKeys`(`src/checkSteps.mjs`)以外之自有鍵 ⇒ `warning: unknown key in settings, ignored`,排錯行以 `keys` 列出鍵名;`logFd` 給了而非字串(含讀取拋錯)⇒ 不寫日誌並 `warning: invalid settings.logFd, no log is written`(先前設定步驟所給者亦不沿用;空字串視同未給,不警告);`path7zexe` 不被 `m7z.setProg` 接受或讀取拋錯 ⇒ 沿用原執行檔並 `warning: settings.path7zexe is not an existing file, using the default 7-Zip`。
- `path7zexe` 之有效與否只由 `m7z.setProg` 判定(跟進連結),不另以 `fsIsFile` 先篩;不得以 `undefined` 呼叫 `setProg`(會重設為預設路徑)。同一設定步驟先取日誌三鍵、後判 `path7zexe`。
- 日誌三鍵只由 `takeLog(u)` 採用(單一實作,`u` 為 `snapSettings` 之快照),呼叫處 3 處:執行設定步驟時;執行前檢查不合而須寫錯誤日誌時(R17,全部設定步驟依次序);步驟失敗時。後二者不套用 `path7zexe`、不發警告。
- 步驟失敗時所用者:失敗之前最後一個給了 `logFd` 之設定步驟;之前沒有者,為其後第一個給了 `logFd` 者(`logGiven`;給了而無效亦屬給了,不寫日誌)。
- 已知限制:`path7zexe` 經 `m7z.setProg` 設於 w-zip 之模組單例,仍沿用至下一次呼叫。
- 盤點指令:`git grep -nE "warn\('|setProg\(" -- src`;站點全集:`warn(` 4 處(`settings`、`logFd`、`path7zexe`、`keepFiles` 之 `fileType`)、`setProg(` 呼叫 1 處。
- 測試:`test/unit-WBackup-log.test.mjs`(L07～L10、L14、L15)、`test/unit-WBackup-settings.test.mjs`(T01～T12;Z01 需本機 7-Zip,無則略過)。

### R11 來源與目標參數須為非空字串,於任何寫入之前判定

- 規則:`unzip`、`copyFile`、`zipFile`、`copyFolder`、`zipFolder` 入口以 `isestr` 判定,否則 reject `invalid src: must be a non-empty string`／`invalid tar: must be a non-empty string`;`keepFiles` 之資料夾(設定之 `src`,即刪除對象)同以 `isestr` 先判,訊息同;`backupFolder` 之 `fdTar`(寫入與清理之目標)以 wsemi `chkPath(fdTar, 'fdTar')` 判定,非非空字串或含 NUL 者於建立任何資料夾或檔案之前 reject `invalid fdTar: must be …`。`fdTar` 之建立結果須檢查(`chkFsResult(fsCreateFolder(fdTar, { followLink: true }), 'failed to create fdTar')`),失敗即 reject 且不壓縮;該 `Error` 不再經 `toFixedErr`(固定訊息會被換掉)。`copyFile` 之 `tar` 指不出檔名或含 NUL 者由 wsemi `fsCopyFile` 以固定訊息拒絕。非空字串而非檔案／資料夾者之訊息見 R13。
- 目標參數站點全集(7 處):五個步驟之 `tar`、`keepFiles` 之資料夾、`backupFolder` 之 `fdTar`,皆已套。同屬「給了而無效不得靜默」而處置不同者:`settings.logFd`、`settings.path7zexe`(警告而不中止,R10)、`backupFolder` 之 `opt.pre`(拒絕,R7)。不屬本規則者:指令列之設定檔路徑(輸入)。
- 盤點指令:`git grep -nE "isestr\((src|tar|fdSrc)\)|chkPath\(fdTar" -- src`,應 13 處(五個步驟之 `src`、`tar` 各 1,`keepFiles.mjs` 1,`keepFiles` 步驟置換樣板前 1,`backupFolder` 1);`git grep -nE "^[^/]*!(src|tar|fdTar)\b" -- src`,應 0 處(`^[^/]*` 排除註解掉之舊實作)。
- 測試:`test/unit-WBackup-params.test.mjs`(P02、P03、P05)、`test/unit-backupFolder.test.mjs`(B10、B11)、`test/unit-WBackup-errors.test.mjs`(E08)、`test/unit-WBackup-copyFile.test.mjs`(Y04、Y05)。

### R12 pw 給了非字串即拒絕,不得改為不加密

- 規則:`zipFile`、`zipFolder`(`src/WBackup.mjs`,經 `getPw`;每步驟之 `pw` 只由 `snapPw` 讀一次,判定與遮蔽用同一份)與 `backupFolder`(經 wsemi `getOptReader(…).strict`)之 `pw`:`undefined`、`null`、`''` 不加密;字串原值傳入壓縮;其餘(數字含 `0`、布林含 `false`、物件、陣列、`new String()`、函數等,以及讀取 `pw` 即拋錯者——其拋出之內容不回傳不寫日誌)於**任何讀寫檔之前** reject:步驟 `invalid pw: must be a string`,`backupFolder` `invalid opt.pw: must be a string`;`backupFolder` 之 `opt` 非一般物件 reject `invalid opt: must be a readable object`。訊息不含傳入值;回傳值、日誌、主控台不含密碼。
- 範圍:檢查於各步驟執行時,前面步驟之產出保留、其後步驟不執行;鍵名寫錯(如 `password`)與在 `unzip` 等不收 `pw` 之步驟給 `pw` 者,由執行前檢查整次拒絕(R17)。
- 盤點指令:`git grep -nE "\bpw\b" -- src`;取值站點全集 3 處(`zipFile`、`zipFolder`、`backupFolder`),判準:非字串即拒絕。
- 測試:`test/unit-WBackup-pw.test.mjs`(W01～W10;Z01～Z03 需本機 7-Zip,無則略過)。

### R13 回傳之錯誤訊息不帶路徑與輸入值

- 規則:
  - 本套件之拒絕訊息用固定詞彙:`invalid step: must be a plain object`、`invalid func`、`invalid key of step`(執行前檢查,R17;不帶 `func` 之值、鍵名與第幾步,後二者只寫錯誤日誌)、`invalid src: must be a non-empty string`、`invalid tar: must be a non-empty string`、`invalid src: must be an existing file`、`invalid src: must be an existing folder`、`invalid src: must not be a root folder`、`invalid fdTar: must not be a root folder`(R18)、`7-Zip did not report success`(R20)、`invalid dayLimit: must be a positive integer`、`invalid opt: must be a readable object`、`invalid opt.<鍵>: must be …`(wsemi `getOptReader` 所產)、`invalid fdTar: must be …`、`failed to create fdTar`(`Error`,系統錯誤者帶 `code`)、`invalid fdSrc: must be an existing folder`(`backupFolder` 之來源不是資料夾即 reject,不回 `success`)、`invalid inp: must be a valid JSON5 file (line L, column C)`(解析錯誤不帶檔案內容:內容可能含密碼)。
  - 回傳值中之 Node 原生錯誤(含依賴元件拋出者)經 `src/toFixedErr.mjs` 改 `operation failed (code X)`(只帶 `code`);套用處為 `WBackup` 之最終 catch 與 `backupFolder` 之 `m7z.zipFolder`。日誌記原錯誤。`toFixedErr` 不得拋錯(拋錯即回傳之 Promise 永不落定)。
    - 帶 `code` 而 `message` 符合 `/^invalid [^\s:]+: /` 者(wsemi 1.9.128 起,狀態不合之固定訊息為帶 `code` 之 `Error`,如 `copyFolder` 來源含連結)保留 `message`,只帶 `code`。該訊息不含路徑;樣式須釘住起首、不加 `m` 旗標,不得放寬為「有 code 即保留訊息」。
    - 不帶字串 `code` 而有 `leftovers`(w-zip 附加之殘留項目絕對路徑)者只留 `message`;路徑只在日誌第一段。沒有 `leftovers` 者原樣回傳。
    - 上層有一段為檔案者之碼一律為 `ENOTDIR`、`copyFile` 之 `tar` 為既有資料夾者為 `EISDIR`(wsemi 正規化);`copyErrors` 之 `code` 為原生碼,兩者可不同,測試不得以同一變數斷言。
  - 清理之刪除失敗:回傳值 `failed to delete file[檔名] (code X)`;完整路徑與原生錯誤只進日誌(R14)。
  - 回傳清單之各項亦屬回傳值:沒有錯誤項(不合者整次拒絕,R17);警告項為 `warning: …` 之固定訊息(R10),不帶值與路徑。
  - 不在此限(現況維持):7-Zip 子程序之輸出(`code[N]:`,含路徑)、w-zip 之固定字串、清理之 `invalid fnt[主名]`、`invalid format: …`／`input path is not file`／`input is not a string …`、成功訊息(`done: <路徑>` 等)。
- 判準:新增之 reject 與回傳清單中之警告項不得串接路徑或輸入值;新增之檔案系統呼叫其錯誤須經上述邊界回傳。
- 盤點指令:`git grep -nE "reject\(|errs\.push|msg\.push|warn\(" -- src`,逐一核對引數(註解區之舊實作除外);`git grep -nE "^[^/]*reject\([^)]*\+" -- src` 應 0 處。
- 測試:`test/unit-WBackup-errors.test.mjs`(E01～E16;E15、E16 為 `toFixedErr`,經步驟與 `backupFolder` 兩處)、`test/unit-links.test.mjs`(L15)、`test/unit-WBackup-faillog.test.mjs`(F29、F30)、`test/unit-WBackup-copyFile.test.mjs`(Y06～Y08)、`test/unit-WBackup-params.test.mjs`(P05)、`test/unit-WBackup-log.test.mjs`(L02、L13)、`test/unit-keep-params.test.mjs`(O04、R02 等以獨特字樣輸入斷言不外洩)。

### R14 失敗時錯誤日誌另記排錯資訊,且不含密碼

- 規則(`src/WBackup.mjs`):
  - 錯誤日誌(`logWhenError` 且有 `logFd`)= 原錯誤(格式化 JSON)+ 每個失敗步驟與每則警告依發生之次序各一行 JSON `{ step, src, tar, error, deleteErrors?, copyErrors?, msg7z?, stepNo?, keys? }`(`genDiag`;前二者只在非空時列出,`msg7z` 只在 7-Zip 未回報成功者列出(其輸出原文,R20),後二者只在執行前檢查不合者列出:`stepNo` 為第幾步(自 1 起),`keys` 為未宣告之鍵名)。執行前檢查不合者全部列出,各一行(R17)。
  - `src`、`tar` 取步驟實際使用之值(各步驟讀得後即寫入 `ctx`,置換日期樣板後再寫一次;排錯行不另讀設定);置換前即失敗者取設定值;未給為 `null`。`error`:`Error` 取 `{ code, message }`(`code` 未給則省略),其餘轉字串。
  - 清理之刪除失敗經 `keepFiles.mjs` 之 `keepFilesCore` 第 4 參數(內部用)之 `deleteErrors` 取回完整路徑與原生錯誤(訊息取不到者記 `(unreadable)`,不中止清理);公開之 `keepFiles` 簽章與回傳值不變。
  - `copyFile` 之系統錯誤(第 1498 項):呼叫 wsemi `fsCopyFile(src, tar, { funLog })`,其交出之 `detail` 為錯誤本身(不是 `{ rel, err }`),由同一 `genCopyFunLog` 認得並記為 `{ rel: '', code, message }`;日誌第一段因此只有 `code`(原含 `path`、`dest`),絕對路徑見排錯行之 `src`、`tar`。
  - `copyFolder` 之系統錯誤(第 1043 項):呼叫 wsemi `fsCopyFolder(src, tar, { funLog })`(wsemi 1.9.112 起),`funLog` 由 `src/genCopyFunLog.mjs` 產生,把 wsemi 交出之 `{ rel, err }`(原生錯誤被改為固定詞彙時,每次失敗一次;固定訊息之失敗與成功不呼叫)轉為 `{ rel, code, message }` 推入 `ctx.copyErrors`(步驟開始呼叫 `fsCopyFolder` 前設為空陣列),非空時列於排錯行。`rel` 為出錯處自來源起以 `/` 串接之相對路徑;`err` 為 wsemi 之遮罩副本(`path`、`dest` 與訊息內之路徑已為 `***`),故本欄無絕對路徑;`rel` 內之密碼由本規則之日誌遮蔽處理。回傳值與 reject 之固定詞彙不變;不寫主控台(給了 `funLog` 時 wsemi 只交給它)。收集不得拋錯:各欄讀取或轉字串拋錯記 `(unreadable)`,整筆推入失敗即略過;wsemi 亦吞下 `funLog` 之拋錯(`getDiag` 之出口)。
  - 錯誤日誌寫出前,以 wsemi `getDiagSecrets({ password: pws })` + `genDiagStreamMasker(secrets, { credPatterns: false })` 逐個**字串值**遮蔽各步驟之 `pw` 後才序列化(不對序列化後之全文遮蔽:很短之密碼會吃掉 JSON 之引號與鍵);只遮已知密碼(不用憑證樣式比對,免誤遮 7-Zip 輸出),不截斷。成功日誌不加行、不遮蔽;回傳值不受影響。
  - 密碼之收集:執行任何步驟之前先收集全部步驟之 `pw`(含設定檔讀入者),各步驟之 `pw` 只讀一次(`snapPw` 快照,判定與遮蔽共用;存取器不得被多讀);`pw` 為陣列或物件而被拒絕者,其內之字串與數字(深度至多 3 層,`listNested`)亦入清單。執行前檢查不合時,該步驟未宣告之鍵(如把 `pw` 寫成 `password`;`func` 不認得者為各步驟皆不收之鍵)其值可能即密碼,其字串與數字同樣入清單(`listStray`;不呼叫存取器),`settings` 內未宣告之鍵不論檢查合否、是否執行到該步驟皆同;少於 4 字元者不列入(值本身不寫入日誌,而很短之值會與路徑內不相干之文字相同);`src`、`tar` 本身即未宣告之鍵者,該欄記為 `***`;`keys` 之鍵名比照 JSON 之鍵不遮蔽。不入清單:布林(無秘密性)、可偵測之 Proxy 不展開(`getDiagSecrets` 對其 fail-closed:整份日誌之字串值皆為 `***`,依主控〈診斷輸出與遮罩〉D4)。
  - 排錯資訊之組裝與寫日誌不得拋錯(拋錯即回傳之 Promise 改變或永不落定)。
- 已知限制:`copyFile`、`copyFolder` 之排錯行之 `error` 只有 `code` 與固定訊息(wsemi 先改固定詞彙),出錯處與原錯誤見 `copyErrors`,其訊息內之路徑為 `***`(wsemi 遮罩);`logFd` 取得前之失敗(讀設定檔、輸入型別)與 `backupFolder` 沒有日誌出口。
- 判準:新增之步驟須把實際使用之 `src`、`tar` 寫入 `ctx`;新增之密碼類參數須加入 `pws`;寫日誌之新出口須經同一遮蔽;呼叫 wsemi 會淨化原生錯誤之函數而需排錯者,經其 `funLog` 收入 `ctx`(不開 `logDetail`、不寫主控台)。
- 盤點指令:`git grep -nE "Object\.assign\(ctx|ctx\.src =|diags\.push|logMsg\(|deleteErrors\.push|copyErrors|funLog" -- src`;站點全集:`Object.assign(ctx` 10 處(五個步驟各二)、`ctx.src =` 1 處(`keepFiles`)、`diags.push` 3 處(執行前檢查不合、警告、步驟失敗;警告以外者皆 reject)、`logMsg(` 呼叫 2 處(成功、失敗)、`deleteErrors.push` 1 處、`copyErrors` 於 `WBackup.mjs` 7 行(`genDiag` 2、`copyFile` 2、`copyFolder` 2、JSDoc 1)、`funLog` 於 `WBackup.mjs` 只在 `copyFile`、`copyFolder`(各傳入 1 處、其上之註解 1 行;另 `genDiag` 之註解 1 行),另為 `src/genCopyFunLog.mjs` 本身。
- 測試:`test/unit-WBackup-faillog.test.mjs`(F01～F33;F04、F29、F30 為 `copyErrors`)、`test/unit-genCopyFunLog.test.mjs`(G01～G05)、`test/unit-WBackup-copyFile.test.mjs`(Y06、Y07)、`test/unit-WBackup-log.test.mjs`(L11)、`test/unit-WBackup-errors.test.mjs`(E05)。

### R15 指令列於呼叫失敗或缺設定檔路徑時離開碼 1,訊息印至 stderr

- 規則(`src/compile.js`):`wb(fpSetting)` reject(含執行前檢查不合,R17)時以 `console.error` 印回傳之訊息(`Error` 取 `message`,不印堆疊)並設 `process.exitCode = 1`(不呼叫 `process.exit`,免截斷輸出);缺設定檔路徑者以 `console.error` 印 `invalid file path for settings`,離開碼同為 1。離開碼 0 只有「全部步驟完成」一種,且 stderr 為空。第 1 行寫法依 R4 不變。
- 判準:新增之失敗路徑不得只印 stdout 而以 0 結束。
- 盤點指令:`git grep -nE "console\.|exitCode|process\.exit" -- src/compile.js`。
- 測試:`test/api-cli.test.mjs`(C01～C09;以複本執行,`dist/` 以轉接檔代替,不建置)、`test/api-compile-sea.test.mjs`(S3)。

### R16 來源本身為連結者換成所指之實際路徑再交依賴元件

- 規則:依賴元件(w-zip、wsemi 之複製與列舉函數)自己拒收連結,只在本套件之判定跟進連結不會成功。故來源一律經 `src/getSrcReal.mjs`(單一實作):不是連結者回原字串(不正規化,交出之字串逐字不變);為連結且所指種類相符者回 `fsRealPath` 之結果;所指不存在、種類不符、取不到實際路徑者回 `''`,由呼叫端以「不存在」之固定訊息拒絕。
- 實際路徑只交給依賴元件與列舉、刪除;回傳訊息與排錯行之 `src` 為使用端所給之路徑,`deleteErrors` 為實際路徑。
- 清理對象為連結者同樣清理其所指處,刪除條件(R6、R7)一項不放寬。
- 只收來源本身為連結:來源內部之連結由依賴元件照舊拒絕;清理夾內指向資料夾之連結不列舉、不刪,懸空連結只移除連結本身。
- 壓縮檔內最上層為所指處之名稱(w-zip 依所給路徑取名)。
- 目標側(`fdTar`、`logFd`)與設定檔本身為連結者,以 `{ followLink: true }` 判定,不換路徑。
- 站點全集:`getSrcReal(` 呼叫 7 處——五個步驟(`unzip`、`copyFile`、`zipFile` 為 `'file'`,`copyFolder`、`zipFolder` 為 `'folder'`)、`keepFiles.mjs` 之清理對象、`backupFolder.mjs` 之 `fdSrc`;`followLink: true` 5 處(`getSrcReal`、設定檔、`logFd`、`fdTar`、`backupFolder` 之當日壓縮檔)。判準:新增之讀來源步驟須經 `getSrcReal`,不得直接以 `fsIsFile`／`fsIsFolder` 判定後把原路徑交出。
- 盤點指令:`git grep -nE "getSrcReal\(.+, '" -- src`,應 7 處;`git grep -nE "followLink: true" -- src`,應 5 處;`git grep -nE "fsIsFolder\(" -- src`,應只有註解區之舊實作。
- 測試:`test/unit-links.test.mjs`(L01～L16、G01;Z01 需本機 7-Zip)。檔案之符號連結於 Windows 需權限,建不出時 L07 略過(CI 之 ubuntu 執行),另以替身案(L08、L16)驗交給依賴元件之路徑。

### R17 執行前檢查全部步驟,任一不合即整次拒絕,一步都不執行

- 為什麼:略過不合之步驟而續行時,沒有產出新備份,其後之 `keepFiles` 照樣刪除舊備份,連跑數日後備份可能一份不剩;忽略未宣告之鍵時,把 `pw` 寫成 `password` 會產出未加密之備份而無提示。
- 規則(`src/WBackup.mjs` 之 `core`、`src/checkSteps.mjs`):
  - 根節點:直接傳入者與設定檔之內容經同一判定(`isSteps`,真陣列且非空,R21),不合者以 `input is not a string for path of json file or not an array for settings` 拒絕。不得用 `isearr`:它對恰一項且該項為 `{}`、`null` 之陣列回 `false`,訊息會誤指根節點。
  - 每一步依序檢查:須為一般物件(wsemi `isPlainObj`)⇒ `invalid step: must be a plain object`;`settings` 給了(非 `undefined`、`null`)者為設定步驟,否則 `func` 須為 `stepKeys` 之鍵 ⇒ `invalid func`;自有可列舉之字串鍵須全在該步驟之清單內,不論其值 ⇒ `invalid key of step`。讀取 `settings`、`func` 或列舉鍵名即拋錯者,以拋出之值拒絕。
  - 可用鍵只定義於 `src/checkSteps.mjs` 之 `stepKeys`、`settingsStepKeys`;README〈各步驟可用之鍵〉之表與之一致(V08 比對步驟、鍵名與次序)。`stepKeys` 為 `Map`:`func` 為 `'constructor'` 等原型上之名稱、或轉字串後才同名之 `['zipFile']` 不得視為認得。`keepFiles` 之 `fileType` 不生效而加警告(R10),仍列為可用。
  - 檢查全部步驟後才拒絕:回傳之訊息取第一個不合者,不指出第幾步;錯誤日誌逐步列出(R14),日誌設定取自全部設定步驟(不論次序,同執行時之規定)。檢查階段不呼叫 `m7z.setProg`、不發警告、不寫成功日誌。
  - `settings`、`func` 只於檢查時各讀一次,執行用同一份;未宣告之鍵之值不經存取器讀取。
- 範圍:只檢查上列各項。`src`、`tar`、`dayLimit`、`pw` 等值之有效與否仍於執行到該步驟時判定(R6、R11、R12),失敗時其後步驟不執行、之前步驟之產出保留。`settings` 物件內之未宣告鍵不拒絕,只加警告(R10)。
- 判準:新增步驟或步驟之鍵,須先列入 `stepKeys`,並同改 README 之表;不得在執行階段以「略過並續行」處理不合之步驟。
- 盤點指令:`git grep --untracked -nE "get\(v, '(func|settings)'" -- src`,應只有 `src/checkSteps.mjs` 2 處;`git grep --untracked -nE "takeLog\(|checkSteps\(" -- src`,應 6 行:`WBackup.mjs` 之 `takeLog(` 定義 1、呼叫 3(R10),`checkSteps(` 之定義(`src/checkSteps.mjs`)與呼叫各 1。
- 測試:`test/unit-WBackup-check.test.mjs`(V01～V09)、`test/unit-WBackup-faillog.test.mjs`(F08～F10、F17、F18、F22、F27)、`test/unit-WBackup-errors.test.mjs`(E12、E13)、`test/unit-WBackup-settings.test.mjs`(T07、T10)、`test/api-cli.test.mjs`(C07)。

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
