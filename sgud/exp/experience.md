# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.過長時抽出舊者為`experience_<年月日>.md`,並於本檔註明何時抽出.

## 打包(單一執行檔)

1. **`pkg` 已無法打包 node 20.11**(2024-09 之備忘):`pkg` 5.8.1 已停止維護,不再提供新 node 之基底執行檔;且有 GHSA-22r3-9w55-cj54。2026-11-09 起改用 Node 內建 SEA,已移除 `pkg`。
2. **SEA 之主程式不能 `require` 檔案**:只能取得內建模組。`src/compile.js` 原以 `require('../dist/w-backup.umd.js')` 載入 dist,故 `compileBySea.mjs` 把 dist 內嵌進主程式(取代該行)再打包;dist 本身只 require `path`、`fs`、`child_process` 三個內建模組,不須另行打包相依套件(包含 `w-zip`、`wsemi`、`dayjs`、`lodash-es` 皆已併入 dist)。
3. **SEA 之 `process.argv`**:`[執行檔, 執行檔, 參數1, ...]`,與 `node 腳本 參數1` 之 `[node, 腳本, 參數1, ...]` 對齊,故 `compile.js` 讀 `argv[2]` 不必改(2026-11-09 以 Node 24.22.1 實測 `argv.length` 為 4)。
4. **`disableExperimentalSEAWarning: true` 必設**:否則執行檔於 stderr 多印 `ExperimentalWarning: Single executable application is an experimental feature...`,使輸出異於以 node 執行(2026-11-09 以有/無旗標各建極小執行檔實測)。
5. **`postject` 印 `warning: The signature seems corrupted!` 為預期**:複製之 node.exe 帶 OpenJS 簽章,注入後簽章失效;執行不受影響(2026-11-09 實測 zip、7z 皆正常)。
6. **對照執行檔與 node 之判準**:壓縮檔位元組每次不同(含密碼之 zip/7z 有隨機鹽、`zipFolder` 有時間戳,node 對 node 重跑亦不同),直接比雜湊會誤報;改比①離開碼、stdout、stderr、輸出樹路徑、②非壓縮檔雜湊(copyFile、copyFolder、unzip 輸出)、③壓縮檔以 7z 解開後之內容。2026-11-09 實測(Node 24.22.1):zip 與 7z 各 7 個壓縮檔解開內容全相同;輸出樹 49 項路徑全相同;非壓縮檔雜湊 26 項全相同;stderr 皆空。
7. **舊 `pkg` 執行檔不可當對照基準**:舊 `bin/wb.exe`(2024-03 建置)含舊版原始碼,`keepFiles` 行為與現行不同(對同一設定多留 5 個舊 `.7z`),比對會得到「不同」但與打包方式無關;基準一律用 `node src/compile.js`(現行 dist)。
8. **執行檔不依賴 PATH 上之 node**:以僅含系統目錄之 PATH 執行,zip、7z 皆與以 node 執行相同。
9. **`npm uninstall`/`install` 會把 `package-lock.json` 頂層 `version` 同步成 `package.json` 之值**(本次 1.0.51 → 1.0.52),並把 `package.json` 補上結尾換行;皆非改版號。

## 升 wsemi(列舉函數第 2 參數改為 opt)

10. **wsemi 1.9.80 起列舉函數之預設由 1 層改為窮舉**:`keepFiles` 原省略 `fsGetFilesInFolder` 之第 2 參數以取第 1 層,不改則升版後會進入子資料夾、刪除其內之過期檔(2026-11-26 以 wsemi 1.9.80 實測);改為 `{ levelLimit: 1 }`(規則帳本 R5)。`test/unit-keepFiles.test.mjs` 之鑑別力以鏡像根(只複製 `src/keepFiles.mjs` 與測試檔,不建目錄連結,裸名匯入向上解析至本套件之 `node_modules`)注入 6 種變異驗證:對照(不變異)全綠;省略第 2 參數、`{}`、`{ levelLimit: 3 }` 紅 S02、S03、S06;`{ levelLimit: 2 }` 紅 S02、S06;數字 `1`(舊寫法,拋 `invalid opt`)紅 S01、S05、S06。省略第 2 參數即升版前之 `HEAD` 寫法,故亦為修前紅。
11. **`dist/w-backup.umd.js` 內含發布時之 wsemi**:本輪不重建 `dist`(發布時自動產製),`bin/wb.exe` 亦由 `dist` 內嵌;故 `api-compile-sea` 對照之行為仍為舊 wsemi(預設 1 層)。下次發布重建 `dist` 後,因 `keepFiles` 已明給 `{ levelLimit: 1 }`,行為不變。

## 清理規則收嚴(2026-12-09)

12. **舊版清理刪錯檔之成因是 `dayjs(字串, 格式)` 未載 `customParseFormat`**:格式引數被忽略而寬鬆解析,`12345.pdf`、`log-2019.txt`、`2020.zip` 皆得出日期;`DDMMYYYY`、`YYMMDD` 之檔則解析成錯日期,近日之新檔可被刪(實測 `DDMMYYYY` 同時留下 40 天前者,`YYMMDD` 則全刪)。改為自行把 `format` 編成整串比對之正規式,有效日期以 wsemi `isday` 判。
13. **解析收嚴後,README 與 JSDoc 之範例即失效**:範例造 `20200101.zip`,而範例所用之 `setting-zip.json` 其 `format` 為 `YYYY-MM-DD`——舊版寬鬆解析照刪,收嚴後整步 reject。測試全綠看不出,由獨立審查指出;改解析規則時把文件範例原文抽出實跑(只改 import 來源)。
14. **wsemi `getFileTrueName` 是路徑函數**:於各平台皆以 `\` 分割,用於列舉所得之裸檔名時,POSIX 之 `x\20000101.zip` 會被當成 `20000101`。清理類取主名用本套件之 `getMainName`(R6)。此類檔名 Windows 建不出來,呼叫點之接線案(K20、B09)只能在 POSIX 跑;純函數部分另以字串案(K18)於各平台驗。
15. **一次呼叫之落定不得依賴 `console.log` 不拋錯**:通報分支在 `catch` 內再拋,`then` 之回呼中斷、promise 不再落定(L13)。全域 `console` 本身不拋串流錯誤,只有宿主替換 `console.log` 時才會發生。

## `pw` 與固定錯誤訊息(2026-12-09)

16. **回傳值之盤點不只 `reject`**:`resolve` 之清單項亦是回傳值——未知 `func` 之值原由 `msg.push` 回顯,只查 `reject(` 會漏(獨立審查指出);盤點指令見 R13。
17. **依賴元件之錯誤有兩種形狀**:w-zip 1.0.122 以前之 `m7z.unzip` 以 `toString()` 把錯誤轉成字串,只認 `Error` 物件之轉換會漏;1.0.123 起與其他入口相同(`Error` 帶 `code`),字串形式之轉換已移除。依賴元件升版而回傳值改變時,先查是哪一種形狀變了,再決定由哪一邊改。
18. **讀取密碼本身可拋錯**:把 `pw` 之讀取提前到來源檢查之前後,getter 拋出之內容(可能含密碼)即走到回傳與日誌;讀取包在 `try` 內並回固定訊息(W10)。
19. **未發布之改動在指令列與執行檔上之行為**:`dist/` 為發布時產製,在套件根跑 `api-compile-sea` 只驗到舊碼;把版控內之檔與本輪新檔複製成隔離副本(置於套件之暫存夾內,裸名匯入向上解析至本套件之 `node_modules`),於副本內執行 `node toolg/gDistRollup.mjs` 後以套件之 mocha 跑該測試檔,即以新碼建置而不動套件之 `dist/`、`bin/`。

## 排錯日誌與指令列(2026-12-09)

20. **wsemi `fsCopyFolder` 回傳之原生錯誤已改固定詞彙**(只留 `code`),日誌取不到原訊息;`fs.copyFileSync`、w-zip 之原生錯誤仍帶原訊息(F04 釘住現況)。
21. **改日誌格式前先查測試內讀日誌之斷言**:以 `JSON.parse(整份日誌)` 或逐字比對全文者(E05、L11)於加行後即紅;先 Grep `readFileSync` 與日誌夾名再改。
22. **排錯與遮蔽用之設定值須與步驟判定用同一次讀取**:為組排錯行或遮蔽清單另讀一次 `pw`、`src`、`tar`,存取器回不同值時壓縮用之密碼即改變(外部審查指出;F14)。
23. **指令列行為不必建置即可驗**:以子行程跑 `src/compile.js` 之複本,其 `../dist/w-backup.umd.js` 以轉接檔(`require` 目前之 `src/WBackup.mjs`)代替;轉接檔內可先替換 `m7z` 之函數以造多行之 7-Zip 失敗輸出(`test/api-cli.test.mjs`)。
24. **變異存活之補案要點**:防呆分支(讀取拋錯、無法轉字串者記為 `(unreadable)`)、「恰一個」之邊界(`length > 0` 於恰 1 個時之判定)、日期樣板置換後之值(五個步驟各二處賦值)、深度界線(`listNested` 之第 3、4 層)、遮蔽時之格式(縮排 2 格)與以 `undefined` 拒絕(原錯誤段為空字串)各需專屬案(F18~F28);只靠「日誌不含 pw」之斷言殺不到這些。`pws` 於寫日誌時恆有至少 1 項(每個步驟皆入清單,未給 pw 者亦入 `undefined`),故「`> 0`」與「`>= 0`」不可分(等價),而「`> 1`」須以單一步驟內含 `logFd` 與 pw 之案才殺得到(F22)。
25. **mutcheck 之 `--rerun` 預設以 `npm test` 全套重跑**(不沿用首跑之 `--test-files`);某變異使工作行程因未被等候之 Promise 拒絕而崩潰(無 JSON 輸出)時,全套重跑被判 survived,改以 `--test-files <本輪之測試檔>` 單獨重跑才見 killed;重跑之輸出夾預設落 `tmp/mutcheck/<時間>`,結案前須清。

## `copyFolder` 之排錯(2026-12-10,第 1043 項)

26. **wsemi `fsCopyFolder` 之 `opt.funLog` 所交 `detail` 之兩欄遮罩程度不同**(wsemi 1.9.112 實測):`err` 為遮罩副本(`path` 與訊息內之路徑為 `***`,保留 `code`、`syscall`、`errno`);`rel` 為來源內之相對路徑原文,資料夾名含密碼字樣時照樣帶出,須經本套件錯誤日誌之密碼遮蔽(F29)。經驗 20 之「日誌取不到原訊息」自此改為排錯行之 `copyErrors`。
27. **只在固定訊息以外之失敗才有診斷**:來源不是資料夾、目標在來源內、含連結等 wsemi 固定訊息之失敗不呼叫 `funLog`;成功亦不呼叫。故 `ctx.copyErrors` 於呼叫前設為空陣列、排錯行只在非空時列出,「`length > 0` 改 `>= 0`」之變異須以「目標在來源內」之案殺(F30)。
28. **修前紅以鏡像根取得**:`git archive HEAD src | tar -x -C tmp/<案>/pre` 加本輪測試檔,以 `quiet-run --cwd <鏡像根>` 跑套件之 mocha;裸名匯入向上解析至本套件之 `node_modules`(同經驗 19)。新模組之單元測試於鏡像根為載入失敗,分列,不算紅。

## 參數改嚴、來源收連結、設定之警告(2026-12-23,第 1498 項)

29. **只在本套件之判定加 `followLink` 收不了連結**:w-zip 之壓縮與解壓、wsemi 之複製與列舉自己也拒絕連結,錯誤只是換一則訊息。須先換成 `fsRealPath` 之結果再交出(R16);非連結者交原字串,免得正規化改變壓縮檔內之名稱或訊息。
30. **清理失敗只記在 `msg.keep` 時,回傳仍是 `success`**:備份夾為 junction 者過去每次清理都失敗而無人察覺。改為可清理後,累積之舊檔會一次刪除,屬使用端須先知道之改變,列為 README〈Breaking changes〉第一條。
31. **`backupFolder` 之測試夾具不得含「昨日」之壓縮檔名**:該檔存在時整段回 `skip`(不壓縮、不清理),「無效 `dayLimit` 照樣刪檔」之修前紅因此看不出來;檔齡 1 日之夾具檔恰是這個名稱。
32. **`backupFolder` 之 `msg.zip` 為 w-zip 之 `finish: …`,`WBackup` 步驟之訊息才是 `done: …`**(後者經 `ck7z` 改寫),寫期望值時勿混用。
33. **`m7z.setProg(undefined)` 是重設為預設路徑,不是查詢或略過**:設定讀取拋錯時若把 `undefined` 交出,會把先前指定之 7-Zip 靜默換掉;故先分辨「未給、給了、不可讀」三種狀態(`readKey`)再決定是否呼叫。
34. **wsemi `fsCopyFile` 與 `fsCopyFolder` 之 `funLog` 第 3 引數形狀不同**(wsemi 1.9.123):前者為錯誤之遮罩副本本身,後者為 `{ rel, err }`;同一收集函數須兩者皆認,否則 `copyFile` 記成 `(unreadable)`。
35. **以「上層資料夾不存在」取得原生 `ENOENT` 之案,於 `copyFile` 改用 `fsCopyFile` 後會變成功**:改以「上層為檔案」觸發;其碼隨平台而異(Windows `EEXIST`),期望值於測試內以同一操作實取,不寫死。
36. **修前紅之鏡像根缺新模組時,測試檔載入即失敗、全案不算紅**:在鏡像根補一份「等同改前判定」之同名模組(只作轉接,不含新行為)使測試載得入,紅案才是行為之紅。
37. **`assert.strictEqual(a, b, undefined)` 於 Node 26 失敗時拋 `TypeError`**(訊息引數不可為 `undefined`),看不到實際值;共用斷言函數之標籤參數須給預設字串。
38. **Windows 建立檔案之符號連結需權限(`EPERM`),資料夾可用 junction**:檔案連結之案於建不出時略過,另以替身呈現「不跟進時不是檔案、跟進時是檔案」之路徑,斷言交給依賴元件者為實際路徑;不得因此宣稱 Windows 之檔案連結已實測。
39. **機械變異之耗時主要在等 CPU,不在測試**(300 餘項、單項測試 1~3 秒,工具於每項之前等全機 CPU 低於門檻,他工作繁忙時每分鐘只跑 2 項):以 3 份複本分流,各跑不相交之行範圍(`--at`)、以改前副本為基準(`--base-dir`),仍在同一測試鎖內且各流皆守同一 CPU 門檻,不調高門檻;各流之變異數合計須等於單流之 `--dry` 數。複本之 `node_modules` 為 junction,清理前先拆。

## 執行前檢查全部步驟(2026-12-24)

40. **wsemi `isearr` 不是「非空陣列」之判定**(wsemi 1.9.125):恰一項且該項為 `{}`、`null`、`''` 之陣列回 `false`,兩項以上則不看各項。用於根節點檢查時 `[{}]` 被說成「不是陣列」,而 `[{}, {}]` 通過;只看長度者用 `isarr1`,各項另行判定(R17)。
41. **整次拒絕提前到執行之前,會連帶使錯誤日誌寫不出來**:`logFd` 原於執行設定步驟時才生效。拒絕前須先取全部設定步驟之日誌設定(`takeLog`),且不得順帶套用 `path7zexe`(會改動 w-zip 之模組狀態)。
42. **鍵名收為封閉集合後,最先轉紅的是測試自己**:原有測試在不收 `pw` 之步驟一律帶 `pw` 作日誌遮蔽之材料。改為其後接一個不會執行到之壓縮步驟帶密碼(全部步驟之 `pw` 皆入遮蔽清單),不為此放寬可用鍵。
43. **寫錯鍵名之值不在遮蔽清單內**:`password: '…'` 之值若亦出現在 `tar`,錯誤日誌會照樣寫出;檢查不合時把各步驟皆不收之鍵之值一併列入。反過來,鍵名須排除於遮蔽之外,否則鍵名含該值(如 `pass12: 12`)時連鍵名亦被取代,查不出是哪個鍵(F17)。
44. **鏡像根不在套件之內時,以 `module.registerHooks` 使裸名匯入自套件根解析**,不必建 `node_modules` 連結(省去清理前拆連結);測試以絕對路徑取用 `<根>/node_modules/…` 者,於鏡像根放一個只作轉接之同名檔。
45. **遮蔽清單依「該步驟自己不收之鍵」收集,不依全部步驟之聯集**:`keepFiles` 給 `tar` 時,`tar` 是他步驟之鍵而不在聯集之外,其值原樣寫進日誌。欄位本身即未宣告之鍵者直接記為 `***`(F31)。
46. **很短之值不遮蔽**:`levle: 1` 會把路徑內每個 `1` 都換成 `***`,日誌無法判讀;該值本身並不寫入,故少於 4 字元者不列入(F32)。`pw` 不在此限,再短仍遮(F15)。
