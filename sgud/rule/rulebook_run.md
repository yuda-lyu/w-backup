# 規則帳本:執行時之路徑、時刻、結果判準與快照

本檔為`rulebook.md`之分冊(R18～R21);索引與〈改動範圍 → 測試檔〉見該檔.

共同原則:**沒有產出新備份之情形,不得接著清理舊備份**(連跑數日後備份可能一份不剩);清理之對象只有使用端所給之資料夾,本次剛產出之檔不刪.

### R18 路徑於呼叫當下定位;清理之資料夾即所給者,根目錄一律拒絕

- 規則:
  - 相對路徑以呼叫當下之工作目錄為起點:`WBackup`、`backupFolder` 開頭各以 `getBase()`(`src/atBase.mjs`)取一次;其後執行階段之每一路徑(`src`、`tar`、`path7zexe`、`logFd`、`fdTar`、清理之資料夾)都經 `atPlace(p, base)`;自行組檔名者再經 `path.resolve` 轉絕對。執行前檢查只看寫法,經 `atBase(p, base)`。位置未改變者交原字串,不正規化(尾端分隔字元等由依賴元件判定,回傳訊息之寫法不變)。
  - 取不到工作目錄(`base` 為空字串)而路徑為相對者回傳空字串:`src` 視同不存在、`tar` 視同無效、`logFd` 只通報。不得以 `path.resolve('', p)` 代之:其結果為「當下」之工作目錄,取不到時拋 Node 原生錯誤。
  - `atBase` 刻意不改用 wsemi `fsGetAbsPath`(2027-01-01,wsemi 1.9.136,72 種輸入有 20 種不同):後者一律轉為絕對路徑,前者於工作目錄未變時交原字串,回傳訊息與組出之目標路徑因而沿用使用端之寫法。
  - posix 之路徑於資料夾名稱之後接 `..`(`hasUp`)者,`atPlace` 以 wsemi `fsRealPath` 把最後一個 `..`(含)以前換成作業系統所開啟之處;壓縮、複製、清理必為同一處。`path.resolve`、`path.join` 依寫法消去 `..`,不得直接用於此類路徑;只看寫法之檢查(R17、根目錄)遇 `hasUp` 者留待執行時判定。開頭之各個 `..` 以工作目錄起算,寫法即實際位置,不算在內。
  - 不以字串硬接分隔字元組路徑:`C:` 為該磁碟之目前目錄,直接接上 `/<檔名>` 即成磁碟根目錄。例外 2 處,皆與 `path.resolve` 之結果核對相同才採用:`atBase` 接上 `base` 者,`backupFolder` 之 `fpTarDay` 沿用 `fdTar` 之寫法者。
  - `backupFolder` 清理之資料夾即 `fdTar`,不由所產出檔案之路徑反推。
  - 清理之目標為磁碟根目錄或分享根(含經連結指到者、掛載於資料夾之磁碟區)者拒絕,於列舉、建立與刪除之前:`keepFilesCore`(全部清理之唯一入口)`invalid src: must not be a root folder`,`backupFolder` `invalid fdTar: must not be a root folder`。判定只在 `src/isRootFolder.mjs`,分兩層:
    - `isRootPath`:只依寫法,不觸及檔案系統(分享不連線),執行前檢查(R17)亦用之。`\\?\UNC\<伺服器>\<分享>` 之 `path.parse().root` 不含伺服器與分享,另行比對。**不得以 wsemi `fsIsRoot` 取代**:其對寫法不是根者一律查檔案系統,且對 `\\?\BootPartition\`、`\\.\<裝置>\` 等裝置命名空間之寫法讀不到實際位置而回 `false`(實測),換用即放行。
    - `isRootFolder`:`isRootPath` 為是,或 wsemi `fsIsRoot` 為是(經連結指到者;Windows 之掛載於資料夾之磁碟區與 `\\?\GLOBALROOT\…` 寫法;posix 之 `/` 另行掛載之處,其他磁碟區之掛載點不是根;2027-01-01 起取代自寫之實際位置比對)。`fsIsRoot` 讀不到狀態時回 `false`,不代表不是根:此時 `keepFilesCore` 於其前之 `getSrcReal` 即以 `invalid src: must be an existing folder` 拒絕,`backupFolder` 於其後之 `fsCreateFolder` 以 `failed to create fdTar` 拒絕,皆先於列舉與刪除;移動兩者之次序前須先補上此判定。
- 判準:新增之清理入口須經 `keepFilesCore`;新增之路徑參數須於呼叫當下定位;測試根目錄之案一律以只記錄之替身(`test/tools/guardFs.mjs`)執行,不得真的列舉或刪除。
- 盤點指令:
  - `git grep --untracked -nE "getPathParent|process\.cwd\(" -- src`,應只有 `src/atBase.mjs` 1 處(`getBase`)。
  - `git grep --untracked -nE "atPlace\([a-z]" -- src`,應 15 行:定義 1、`WBackup.mjs` 12(五個步驟之 `src` 與 `tar` 10、`path7zexe` 1、`logFd` 1)、`backupFolder.mjs` 1、`keepFiles.mjs` 1。
  - `git grep --untracked -nE "atBase\([a-z]" -- src`,應 5 行:定義 1、`atPlace` 內 1、執行前檢查 3(`chkParams.mjs` 2、`keepFiles.mjs` 1)。
  - `git grep --untracked -nE "isRoot(Path|Folder)\(" -- src`,應 6 行:`isRootFolder.mjs` 3(定義 2、`isRootFolder` 內 1)、`keepFiles.mjs` 2(寫法、實際路徑)、`backupFolder.mjs` 1;壓縮與解壓之目標由 w-zip `checkTarget` 判定(R17)。
- 測試:`test/unit-folder-target.test.mjs`(RT01～RT16;RT06、RT09～RT11、RT16 以 `test/tools/withPosix.mjs` 之替身呈現 POSIX 與連結,RT12 為真連結,只於 Windows 以外執行;RT14 為掛載於資料夾之磁碟區與裝置命名空間之寫法,RT15 為讀不到狀態者仍拒絕,RT16 為 posix 之 `/` 另行掛載之處,三者皆以替身執行)。

### R19 日期樣板之置換與時刻;清理不刪本次執行所產出之檔

- 規則:
  - 置換只由 `rep(c, d)`(`src/chkParams.mjs`)以一次正規取代完成:`{today…}`、`{yesterday…}` 只去除開頭之 `today`、`yesterday`,其後為 dayjs 之格式,空者為 `YYYYMMDD`;樣板內不得再含大括號,未閉合者原樣保留。不得以「取代全部出現之字樣」或「先找開頭再找其後第一個 `}`」實作。
  - 適用全部步驟之 `src`、`tar`(含 `keepFiles` 之 `src`);`settings` 內之路徑不置換。
  - 每一步驟於開始時取一次時刻(`ctx.d`),其全部樣板與清理之「今日」共用;`backupFolder` 於呼叫時取一次,檔名與清理共用。跨步驟各自取。
  - 本次執行所產出之檔不論其日期皆不刪(主控裁定 2026-12-29):前後步驟跨過午夜時,前一步驟剛產出者可能已逾期;`format` 之次序不同(如 `YYYYDDMM`)時,剛產出之檔名可能被解讀成逾期之日期。判定只有一種,即 `keepFilesCore` 之 `mades`(`genIsMade`),`WBackup` 與 `backupFolder` 共用:
    - 登記實際產出之檔,不是設定所給之目標:`zipFile`、`zipFolder` 為 w-zip 結果之 `fpTar`(w-zip 會補 `.7z`,並於 Windows 去除檔名尾端之點與空白),`copyFile` 為寫入之目標(為連結者其所指之檔即產出);目標即來源本身者 wsemi 不寫入而回成功,不登記(寫入前以 `fsIsSameFile` 判定,寫入後兩者內容相同,無從分辨)。
    - 於產出之當下以 `toMade(檔)` 取得實際位置(`fsRealPath`)並保存,清理時不再重取:其後之步驟可能搬動或刪除該檔。
    - 比實際位置,不先比檔名:同名而位置不同者照常依日期清理。登記之檔或列舉到之檔任一方取不到位置者退回比檔名(兩側皆以 wsemi `foldFileName` 為比對鍵,不分大小寫;不得用整串 `toLowerCase`:希臘字母 `Σ` 於字尾與字中得不同結果,同一檔會被當成兩檔而刪除),相同即不刪,不同者照常清理;不得因一筆取不到而使整個資料夾都不清理。
    - `copyFolder`、`unzip` 之產出不登記:複製整夾後依日期清理為正常用法。
- 盤點指令:`git grep --untracked -nE "[^a-z]rep\(" -- src`,應 6 行(定義 1,執行時之 `src`、`tar` 各 1,執行前檢查與 `getKeepArgs` 3);`git grep --untracked -nE "dayjs\(\)|ot\(\)" -- src`,應 5 行,其中 4 行為活碼(`WBackup.mjs` 之執行前檢查與 `ctx`、`backupFolder.mjs` 之 `d`、`keepFiles.mjs` 之 `today` 預設),1 行在註解區之舊實作;`git grep --untracked -nE "toMade\(" -- src`,應 5 行:定義 1,登記站點全集 4(`copyFile`、`zipFile`、`zipFolder`、`backupFolder`),皆已套;`git grep --untracked -nE "foldFileName\(" -- src`,應 2 行(登記與比對),`git grep --untracked -n "toLowerCase" -- src/keepFiles.mjs`,應無命中。
- 測試:`test/unit-WBackup-made.test.mjs`(MK01～MK10;Z01 需本機 7-Zip,無則略過;MK03 之檔案符號連結於 Windows 需權限,建不出時略過,另有替身案 MK02)、`test/unit-WBackup-template.test.mjs`(TP01～TP08)、`test/unit-backupFolder.test.mjs`(B12 跨午夜、B13 格式次序)。

### R20 7-Zip 未回報成功者視為失敗,不執行其後之步驟

- 規則:`w-zip` 之 `m7z` 回傳之 `msg7z` 有內容而不含 `Everything is Ok` 者,以固定訊息 `7-Zip did not report success` 失敗;判定只在 `src/chk7z.mjs`。原輸出(可能含路徑)不進回傳值,只由 `ck7z` 放入 `ctx.msg7z` 而寫於排錯行(經密碼遮蔽,R14);`backupFolder` 沒有日誌,只回固定訊息。結果不含 `msg7z` 或為空字串者視為完成(沿用)。
- 成功而有警告與失敗之判準(7-Zip 26.01、w-zip 1.0.124,Windows 11 實測):

| 情形 | 離開碼 | 輸出 | 結果 |
|---|---|---|---|
| 完成 | 0 | 含 `Everything is Ok` | 完成 |
| 壓縮檔尾端有多餘資料而已全部解出 | 0 | 含 `WARNINGS`、`Archives with Warnings: 1` 與 `Everything is Ok` | 完成 |
| 來源內有檔案開不了(壓縮檔不完整) | 1 | 含 `WARNINGS`,無 `Everything is Ok` | 失敗(`w-zip` 以 `code[1]: …` 拒絕) |
| 壓縮檔毀損、密碼不符等 | 2 | 含 `ERROR` | 失敗(`w-zip` 以 `code[2]: …` 拒絕) |
| 離開碼 0 而有輸出無 `Everything is Ok` | 0 | — | 失敗(本規則;實機未遇,以替身驗) |

- 站點全集 4 處:`unzip`、`zipFile`、`zipFolder`(經 `ck7z`)與 `backupFolder`(直接用 `chk7z`),皆已套。
- 盤點指令:`git grep --untracked -nE "m7z\.(unzip|zipFile|zipFolder)\(" -- src` 與 `git grep --untracked -nE "= (ck7z\(r|chk7z\(rZip)" -- src`,兩者各應 4 行。
- 測試:`test/unit-7z-result.test.mjs`(R701～R704;Z01、Z02 需本機 7-Zip,無則略過)。

### R21 設定於呼叫當下讀成快照

- 規則(`src/WBackup.mjs` 之 `core`):
  - 直接傳入之設定,其全部步驟於呼叫返回前同步讀成快照:陣列之每一項、每一步驟之每一鍵、`settings` 之每一鍵各讀一次,其後使用端之改動不影響該次執行。`func`、`settings` 由 `checkSteps` 讀,`pw` 由 `snapPw` 讀,其餘由 `snapStep`、`snapSettings` 讀。
  - 步驟之鍵讀取拋錯者:`src`、`tar` 於執行前檢查以拋出之值整次拒絕,`pw`、`dayLimit`、`format` 以各自之固定訊息整次拒絕(R17),`level`、`fileType` 不拒絕(R8、R10)。
  - 根節點以 `isSteps`(`Array.isArray` 且長度大於 0)判定,不以型別名稱判定:帶 `Symbol.toStringTag` 之一般物件可冒充陣列。
- 判準:執行階段不得再讀使用端所傳入之物件;新增之鍵只要列入 `stepKeys`(R17)即由 `snapStep` 納入。
- 盤點指令:`git grep --untracked -nE "isarr1|isearr|isarr\(" -- src`,應 0 處;`git grep --untracked -nE "snap(Step|Settings|Pw)\(" -- src`,應 6 行(定義與呼叫各 3)。
- 測試:`test/unit-WBackup-snapshot.test.mjs`(SN01～SN05)。
