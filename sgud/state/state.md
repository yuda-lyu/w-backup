# 狀態(現況)

本檔記載當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.規則帳本為藍圖(`sgud/rule/rulebook.md`)、本檔為現況,兩者比對即知尚未做到者.只記現況,過程寫入經驗(`sgud/exp/experience.md`).過長時依功能類型拆為`state_<類型>.md`,本檔只留索引.

## 功能與狀態

| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 備份函式庫(`src/WBackup.mjs`):依設定檔(JSON5 陣列)依序執行 zipFile、zipFolder、unzip、keepFiles、copyFile、copyFolder;`{today}`、`{yesterday}` 等日期樣板;設定檔格式見 `setting-zip.json`、`setting-7z.json` | 已完成:2026-12-09 修 `level` 含 0、日誌寫入失敗不影響落定、日誌設定限本次呼叫、`src`/`tar` 入口檢查;同日(8c8a50f,1.0.104;`dist/` 已於其後之 946ccab、a804059 重建)`pw` 非字串即拒絕、回傳之錯誤不帶路徑(`src/toFixedErr.mjs`)、錯誤日誌另記各失敗步驟之排錯行(密碼遮蔽);`copyFolder` 之系統錯誤於排錯行另記 `copyErrors`(出錯處之相對路徑與原錯誤,經 wsemi `fsCopyFolder` 之 `funLog`,`src/genCopyFunLog.mjs`;第 1043 項);晚於 1.0.117(第 1498 項):來源與設定檔可為連結(`src/getSrcReal.mjs`)、`copyFile` 改用 wsemi `fsCopyFile`(同記 `copyErrors`)、設定步驟之無效值(`settings`、`logFd`、`path7zexe`)與 `keepFiles` 之 `fileType` 於回傳清單加警告;晚於 1.0.118:執行前先檢查全部步驟(`src/checkSteps.mjs`),根節點不是非空陣列(設定檔與直接傳入同)、步驟不是一般物件、`func` 不認得或漏給、出現未宣告之鍵者整次拒絕,一步都不執行,錯誤日誌寫明第幾步與鍵名;晚於 1.0.119:配合 wsemi 1.9.128(須同一次升級),`toFixedErr` 保留帶 `code` 之固定訊息(`copyFolder` 來源含連結、目標與來源重疊由字串改為 `Error`),w-zip 之 `leftovers` 不隨回傳值傳出(第 1571 項之②);晚於 1.0.122:設定於呼叫當下讀成快照(`isSteps` 只收真陣列)、相對路徑以呼叫當下之工作目錄為起點、`keepFiles` 之 `src` 亦置換日期樣板且同一步驟只取一次時間、7-Zip 未回報成功者整次拒絕(`src/chk7z.mjs`)、設定步驟在失敗步驟之後者亦寫錯誤日誌;晚於 1.0.123:各步驟之參數中只看參數即知無效者於執行前整次拒絕(`src/chkParams.mjs`),清理以實際產出之檔(`w-zip` 之 `fpTar`)於產出當下之實際位置認定本次產出 | R8~R14、R16~R21 | `test/unit-WBackup-precheck.test.mjs`(PC00~PC09)、`test/unit-WBackup-made.test.mjs`(MK01~MK08、Z01)、`test/unit-WBackup-check.test.mjs`(V01~V09)、`test/unit-WBackup-snapshot.test.mjs`(SN01~SN05)、`test/unit-WBackup-template.test.mjs`(TP01~TP05)、`test/unit-7z-result.test.mjs`(R701~R704、Z01、Z02)、`test/unit-folder-target.test.mjs`(RT01~RT08)、`test/unit-WBackup-log.test.mjs`(L01~L15)、`test/unit-WBackup-params.test.mjs`(P01~P06)、`test/unit-WBackup-pw.test.mjs`(W01~W10、Z01~Z03)、`test/unit-WBackup-errors.test.mjs`(E01~E17)、`test/unit-WBackup-faillog.test.mjs`(F01~F33)、`test/unit-genCopyFunLog.test.mjs`(G01~G05)、`test/unit-WBackup-settings.test.mjs`(T01~T12、Z01)、`test/unit-WBackup-copyFile.test.mjs`(Y01~Y08)、`test/unit-links.test.mjs`(L01~L16、G01、Z01);`test/all.test.mjs`(占位) |
| 保留清理(`src/keepFiles.mjs`):只處理 `fdSrc` 第 1 層之檔案;只刪檔名完全符合 `format`、日期有效且逾 `dayLimit` 天者,子資料夾內之檔不動;呼叫 wsemi 列舉函數時明給 `{ levelLimit: 1 }`(wsemi 1.9.80 起未給即窮舉) | 已完成:2026-12-09 改為依 `format` 嚴格解析(修非日期檔名被刪);2026-11-26 遷移 wsemi 1.9.80(`package.json` 之 `wsemi` 下限 `^1.9.80`);晚於 1.0.117:`dayLimit` 只收正整數、`opt` 只收一般物件、`funParseFileName` 須為函數,給了而無效即拒絕;清理對象為連結者清理其所指處;晚於 1.0.122:磁碟根目錄與分享根拒絕(`src/isRootFolder.mjs`)、`funParseFileName` 回傳 Promise 者該檔不刪;晚於 1.0.123:本次產出之檔只以 `mades` 一種判定不刪(R19);晚於 1.0.125:掛載於資料夾之磁碟區與 `\\?\GLOBALROOT\…` 寫法之磁碟區根同為拒絕(wsemi `fsIsRoot`),比檔名用 wsemi `foldFileName` | R5、R6、R16、R18、R19 | `test/unit-keepFiles.test.mjs`(S01~S06)、`test/unit-keepFiles-format.test.mjs`(K01~K22)、`test/unit-folder-target.test.mjs`、`test/unit-keep-params.test.mjs`(D01~D05、O01~O08、R01~R02、K01~K04)、`test/unit-links.test.mjs` |
| 資料夾每日備份(`src/backupFolder.mjs`):壓縮為 `<pre><昨日YYYYMMDD>.7z` 後清理過期備份(只認 `pre` 起首者) | 已完成:2026-12-09 修 `pre` 空白時過期檔永不刪、`level` 含 0;同日(8c8a50f,1.0.104)`pw` 非字串即拒絕、來源不是資料夾即 reject、原生錯誤改固定詞彙、`fdTar` 非非空字串即 reject;晚於 1.0.117:`dayLimit`、`pre` 給了而無效即 reject,`fdTar` 建立失敗即 reject `failed to create fdTar` 而不壓縮,`fdSrc`、`fdTar` 可為連結;晚於 1.0.119:`fdTar` 為既有檔案者之錯誤帶 `code`(`ENOTDIR`),壓縮失敗之 `leftovers` 不隨回傳值傳出;晚於 1.0.122:檔名與清理用同一個今日且不刪本次產出之檔、清理之資料夾即 `fdTar`(磁碟根目錄與分享根拒絕)、7-Zip 未回報成功者 reject 而不清理、當日檔為指向檔案之連結者略過 | R6~R8、R11~R13、R16、R18~R20 | `test/unit-backupFolder.test.mjs`(B01~B16)、`test/unit-7z-result.test.mjs`、`test/unit-folder-target.test.mjs`、`test/unit-WBackup-pw.test.mjs`(W07~W09)、`test/unit-WBackup-errors.test.mjs`(E04、E08、E09、E15、E16)、`test/unit-keep-params.test.mjs`、`test/unit-links.test.mjs` |
| 命令列進入點(`src/compile.js`):第 1 個參數為設定檔路徑,全部步驟完成者離開碼 0,呼叫失敗(含整次拒絕)或缺設定檔路徑(`invalid file path for settings`)者離開碼 1,訊息印至 stderr | 已完成:2026-12-09(8c8a50f,1.0.104;`bin/wb.exe` 之修改時間與 a804059 之重建相同)呼叫失敗時 stderr 印訊息、離開碼 1;晚於 1.0.118:缺設定檔路徑與執行前檢查不合者亦為離開碼 1 | R4、R15、R17 | `test/api-cli.test.mjs`(C01~C09)、`test/api-compile-sea.test.mjs`(S3、S4) |
| 單一執行檔 `bin/wb.exe`(Node 內建 SEA + `postject`;`toolg/compileBySea.mjs`):不依賴 `pkg` | 已完成並驗證:與以 `node` 執行 `src/compile.js` 之備份結果相同(zip、7z) | R1、R2、R3 | `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs` |

## 打包現況

- 流程:`node toolg/gDistRollup.mjs`(產 `dist/w-backup.umd.js`)→ `node toolg/compileBySea.mjs`(產 `bin/wb.exe`)。
- `bin/` 不入版控(`.gitignore`),`bin/wb.exe` 內嵌建置時所用之 Node(2026-11-09 以 Node 24.22.1 建出為 94,135,808 位元組);僅支援 Windows。
- 需求與測試:Node 20 以上;`postject` 為 devDependencies。

## 已知缺口與待辦

- 回傳之固定訊息不指出是哪一個步驟、哪一個路徑(2026-12-09 裁示維持);排錯看 `logFd` 之錯誤日誌(R14)。
- 錯誤日誌之限制(R14):`copyFile`、`copyFolder` 之原生錯誤由 wsemi 先改固定詞彙,排錯行之 `copyErrors` 有出錯處之相對路徑、`code` 與訊息,訊息內之路徑為 `***`(wsemi 遮罩;絕對路徑由 `src`／`tar` 與 `rel` 推得);讀設定檔失敗、輸入型別不符(此時尚無 `logFd`)與 `backupFolder` 不寫日誌;很短之密碼會使日誌字串值內其他相同字元一併遮蔽(鍵與結構不受影響);`pw` 為可偵測之 Proxy 者整份日誌之字串值皆為 `***`(fail-closed);布林型之 `pw` 不遮蔽。
- 須看檔案系統才知者(來源不存在、目標之種類、經連結重疊、7-Zip 失敗等,R17 之表)仍於執行到該步驟時才失敗,之前步驟(含 `keepFiles` 之刪除)已執行。
- 7-Zip 執行失敗者回其輸出(`code[N]:`,含路徑);2026-12-09 裁示維持。
- 建置時 `postject` 印出 `warning: The signature seems corrupted!`:node.exe 之簽章因注入而失效,不影響執行(經驗 5);未做簽章移除。
- 執行檔約 94 MB,為 `pkg` 版(約 38 MB)之 2.5 倍(內嵌完整 node);未做壓縮。
- 其他平台(Linux、macOS)之執行檔未支援,與先前之 `pkg -t win` 一致。
- 錯誤日誌第一段之格式:錯誤為 `Error` 物件者只寫出其可列舉欄位(無此類欄位者為 `{}`),`message` 見其後之排錯行;未改。
- 7-Zip 子程序無逾時:`path7zexe` 所指程式不結束時呼叫不落定;改以會印出引數之程式充作 `path7zexe` 者,其輸出內之密碼不遮蔽;皆未改(7-Zip 本身不印密碼)。
- 來源之存在檢查(`src/getSrcReal.mjs`,底層為 wsemi `fsIsFile`、`fsIsFolder`)把查詢失敗(如權限不足)當成不存在,回 `invalid src: must be an existing …`;未改。
- `unzip` 步驟不收 `pw`(給了即整次拒絕),加密之壓縮檔無法以本套件解開;皆未改。
- `path7zexe` 沿用至下一次呼叫(w-zip 模組單例,R10 已知限制)。
- `backupFolder` 之 `opt.format` 非 `YYYYMMDD` 時,本函數產出之檔不會被清理(R7 已知限制)。
- `backupFolder` 之當日壓縮檔已存在時整段略過(含過期清理);未改。
- 清理之回報以 `, ` 串接 `invalid fnt[...]`,檔名含 `]` 或 `, ` 時清單無法機械解析;未改。
- 同一秒、同類別、同日誌夾之兩份日誌互相覆寫(檔名只到秒);未改。
- `backupFolder` 於 7-Zip 未回報成功而 reject 時,當日壓縮檔可能已存在,同日再執行即回 `skip`(R20;實機未遇此情形)。主控裁定(2026-12-29):不刪該檔——7-Zip 改版而訊息改變時,刪除即每日都沒有備份;README 已載明須先查看該檔。
- 來源內之目標含萬用字元時 `w-zip` 之排除範圍(POSIX):屬 w-zip,見回饋 #17。
- 僅 POSIX 能建立之檔名案(K20、B09)與檔案符號連結之案(L07、MK03;Windows 建立檔案符號連結需權限)、posix 路徑之 `連結/..`(PC09、RT12)於 Windows 略過;六案已於 Linux 容器跑過並通過(2026-12-31)。檔案連結另有替身案(L08、L16、B15、MK02)。
- 來源為連結時,壓縮檔內最上層為所指處之名稱(w-zip 依所給路徑取名,無指定名稱之選項;2026-12-23 裁示維持)。
- `level` 無效取 1、`logWhenSuccess`／`logWhenError` 非布林者沿用原值,皆不警告(不影響備份內容與刪除範圍);未改。
- `dist/w-backup.umd.js` 與 `bin/wb.exe`(不入版控,由 `src/compile.js` 內嵌 `dist/` 建置)於發布時重建;`src/` 之改動在重建前不在兩者之內。`fdTar` 檢查在 `src/backupFolder.mjs`,不在 `dist/` 之打包範圍(打包入口 `src/WBackup.mjs` 未引用之)。`test/api-compile-sea.test.mjs` 以 `dist/` 之副本建置,驗不到未發布之函式庫改動。

## 最近一次驗證

- 2027-01-01(kp2068),版本 1.0.125 之後,wsemi 1.9.136、w-zip 1.0.126(2027-01-02 以 1.9.137、1.0.127 重跑同此數)、7-Zip 26.01、Node 26.15.1,Windows 11:清理對象為根目錄之判定加用 wsemi `fsIsRoot`(R18),產出檔名之比對改用 `foldFileName`(R19)。
  - 全套 `npm test`:383 passing、6 pending、0 failing;略過者為 K20、B09、L07、MK03、PC09、RT12。新案對改前程式 3 案紅(RT14、RT16、MK10)。未於 Linux 容器執行,posix 之案以替身驗。
  - 根目錄之判定新舊對拍 60 種寫法:只有 `\\?\GLOBALROOT\…` 之磁碟區根 2 種由否改為是,其餘相同。
  - 改動行之機械變異 29 項全殺。ESLint 於 `src`、`test` 0 問題。

- 2026-12-31,版本 1.0.124 之後,wsemi 1.9.132、w-zip 1.0.126、7-Zip 26.01、Node 26.15.1,Windows 11:路徑之 `連結/..` 依作業系統所開啟之處、呼叫時已無工作目錄、`copyFile` 之目標即來源、`pw` 含 NUL 之訊息、壓縮與解壓之目標改由 w-zip `checkTarget` 判定(R12、R17、R18、R19)。
  - 全套 `npm test`:379 passing、6 pending、0 failing;略過者為 K20、B09、L07、MK03、PC09、RT12。Linux 容器(Node 24,無 7-Zip)跑全部單元測試:337 passing、13 pending、0 failing,上列六案皆在其中通過;同一批測試對改前程式於 Linux 11 案紅。
  - 改動行之機械變異 228 項取 200 項:197 項轉紅(其中 10 項由新增之 PC10 殺),其餘 3 項等價。單元測試另於路徑含 `abc`、數字之複本跑過(364 passing),不受假密碼之遮蔽影響。ESLint 新增 0 問題。

- 2026-12-30(bk1980),版本 1.0.123 之後,wsemi 1.9.131、w-zip 1.0.125、7-Zip 26.01、Node 26.15.1,Windows 11:清理以實際產出之檔認定本次產出(R19)、參數於執行前檢查(R17)。
  - 全套 `npm test`:372 passing、5 pending、0 failing;略過者為 K20、B09、L07、MK03、PC09。Linux 容器(Node 24,無 7-Zip)跑全部單元測試:330 passing、13 pending、0 failing,上列五案皆在其中通過。
  - 兩個新測試檔對改前程式:115 案紅。改動行之機械變異 447/468 轉紅,其餘 21 項等價(posix 分支之 8 項於 Linux 容器轉紅)。
  - 有效輸入之新舊對拍 225 組差異 0;來源與目標相對位置 494 組,誤拒 0。ESLint 於 `src`、`test` 0 問題。

- 2026-12-29(bk1777),版本 1.0.122 之後,wsemi 1.9.129、w-zip 1.0.124、7-Zip 26.01、Node 26.15.1,Windows 11:四份外審之修正(R18～R21,另 R6、R7、R8、R10、R11、R13、R14、R16、R17 之補充)。
  - 全套 `npm test` 於定稿後跑過:245 passing、3 pending、0 failing;略過者為 K20、B09、L07。Linux 容器(Node 24,無 7-Zip)跑全部單元測試:222 passing、11 pending、0 failing。
  - 改動行之機械變異 412 項:殺 402、等價 10;其後改動之日誌資料夾一段另跑 11 項,全數轉紅。23 項逐項改回皆轉紅;修前紅 26 案。
  - 有效輸入之新舊對拍 462 案,Windows 與 Linux 皆差異 0。ESLint 於 `src`、`test` 0 問題。

- 2026-12-27,版本 1.0.120 之後,wsemi 1.9.128、w-zip 1.0.123、7-Zip 26.01、Node 26,Windows 11:w-zip 之檔案系統錯誤一律為帶 `code` 之 `Error`,`unzip` 與其他步驟同。整套 `npm test`:210 passing、0 failing、3 pending(K20、B09、L07)。

- 2026-12-26,版本 1.0.119 之後,以 wsemi 1.9.128 之原始碼(載入時導向,非安裝版)、w-zip 1.0.121、Node 26,Windows 11:錯誤碼與固定訊息之配合。
  - 全部 18 個測試檔循序跑過:210 passing、0 failing、3 pending(K20、B09、L07);`toFixedErr` 之手寫變異 9 項全數轉紅;修前紅為 L15、F30、E15、E16。`leftovers` 以替身驗證(w-zip 1.0.121 尚無此欄位)。

- 2026-12-24,版本 1.0.118 之後,wsemi 1.9.125、w-zip 1.0.121、Node 26,Windows 11:執行前檢查全部步驟、步驟之鍵名為封閉集合、設定檔與直接傳入同一根節點檢查、指令列離開碼。
  - 只跑受影響之測試檔(14 個,一次一個行程循序):`unit-WBackup-check` 9、`unit-WBackup-errors` 14、`unit-WBackup-params` 5、`unit-WBackup-faillog` 32、`unit-WBackup-settings` 15、`unit-WBackup-log` 13、`unit-WBackup-pw` 13、`unit-WBackup-copyFile` 7、`api-cli` 9、`unit-keep-params` 19、`unit-links` 17(略過 1)、`unit-keepFiles-format` 20(略過 1)、`api-compile-sea` 與 `unit-no-pkg` 合計 12,皆 0 失敗;略過者為 K20、L07。全套 `npm test` 尚未於此輪跑過。
  - 手寫變異 39 項(`src/` 之複本)全數轉紅;修前紅以改前之 `src/` 與 README 取得:21 案紅;14 種輸入改前改後對照,有效設定之結果相同,不合者由續行或忽略改為整次拒絕。ESLint 於 `src`、`test` 0 問題。

- 2026-12-23(bk1498),版本 1.0.117 之後,wsemi 1.9.123、w-zip 1.0.120、Node 26.15.1,Windows 11:決定刪除範圍之參數改為嚴格、來源與備份資料夾收連結、設定無效之警告、`copyFile` 改用 `fsCopyFile`(第 1498 項)。
  - 全套 `npm test` 於定稿後跑過(2026-12-23 18:14):193 passing、3 pending、0 failing;略過者為 K20、B09、L07(檔案之符號連結,本機未實測)。
  - 改動行之機械變異 308 項:殺 293、等價 15(預設值 `null`／`undefined` 互換、必被覆寫之初值、只入訊息或警告之名稱、只作條件之 `catch` 回傳),未處置 0;ESLint 於 `src`、`test` 0 問題。
  - 修前紅以 HEAD 之 `src/` 鏡像取得:57 案紅;有效設定(兩個範例)改前改後對拍,zip、7z 各 51 項差異 0。

- 2026-12-10,版本 1.0.106(本輪改動尚未發布),wsemi 1.9.112、w-zip 1.0.110、Node 24.22.1,Windows 11:`copyFolder` 之排錯行另記 `copyErrors`(第 1043 項);全套 `npm test` 136 passing、0 failing、2 pending(K20、B09),連跑 2 次皆同;改動行之變異 36/36 轉紅;ESLint 於改動檔 0 問題;修前紅以 HEAD 之 `src/` 鏡像取得(F04、F29 紅,F30 綠)。

- 2026-12-09,版本 1.0.103(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:錯誤日誌排錯行(密碼逐值遮蔽)、`fdTar` 檢查、指令列失敗離開碼 1;全套 `npm test` 130 passing、0 failing、2 pending(K20、B09),連跑 2 次皆同;改動行之變異 271/278 轉紅(首跑 240/282,補案 35 項後轉紅;其後清理之診斷欄位改為取不到訊息時不中止,該段 8/8 轉紅),7 項等價;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離副本建置 `dist` 與 SEA 執行檔後,指令列與日誌各 4 例(node、執行檔皆同)及 `api-compile-sea` 5 案通過(未動套件之 `dist/`、`bin/`)。

- 2026-12-09,版本 1.0.103(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:`pw` 非字串即拒絕、回傳之錯誤改固定詞彙;全套 `npm test` 92 passing、0 failing、2 pending(K20、B09),序列 3 次、平行 3 次、相關 5 個測試檔 20 次皆同;改動行之變異 96/98 轉紅,2 項等價;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離副本建置 `dist` 後,指令列 6 例與 `api-compile-sea` 5 案通過(未動套件之 `dist/`、`bin/`)。

- 2026-12-09,版本 1.0.102(本輪改動尚未發布),wsemi 1.9.110、w-zip 1.0.108、Node 24.22.1,Windows 11:清理規則、日誌、入口參數修正;全套 `npm test` 65 passing、0 failing、2 pending(K20、B09),平行連跑 5 次、序列 3 次、本輪 4 個測試檔 20 次皆同;改動行之變異 200/202 轉紅,2 項等價;自訂變異 6/6 轉紅;ESLint 於改動檔 0 問題;以目前 `src/` 於隔離夾打包後冒煙通過(未動套件之 `dist/`)。

- 2026-11-26,版本 1.0.78(尚未發布),wsemi 1.9.80、Node 24.22.1,Windows 11:遷移 wsemi 列舉函數第 2 參數(R5);新增 `test/unit-keepFiles.test.mjs`(6 案),以 6 種變異(含 1 個對照)驗證其鑑別力(經驗 10);全套 `npm test` 19 passing、0 failing、0 pending;ESLint 於改動檔 0 問題;`dist/` 與 `bin/wb.exe` 內含舊 wsemi,待下次發布重建(經驗 11)。

- 2026-11-09,版本 1.0.52(尚未發布),Node 24.22.1,Windows 11:新增 `test/unit-no-pkg.test.mjs`、`test/api-compile-sea.test.mjs`;打包與備份對照結果見經驗 6。
