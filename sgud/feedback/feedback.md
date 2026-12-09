# 回饋

本檔記載任務中發現之自有套件、全域技能、全域設定之調整與抽提提案;只增不改,處置結果另記一列,供主控核實、盤點與整合.欄位:日期、類別(自有套件/全域技能/全域設定)、對象、內容、依據。

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-11-09 | 自有套件 | w-package-tools | 兩個套件(w-backup、w-batch)各自維護近乎相同之 SEA 打包腳本(產 blob、複製 node、`postject` 注入),建議抽提為共用函數(例如以進入檔與輸出路徑為參數),並預設帶 `disableExperimentalSEAWarning: true`;二者之差異僅在「把相依程式併入主程式」之作法(w-batch 為 rollup iife 加改寫標頭、w-backup 為內嵌自含之 UMD) | `toolg/compileBySea.mjs`;同型腳本見 w-batch 之 `toolg/compileBySea.mjs` |
| 2026-11-09 | 自有套件 | w-batch | `sea-config.json` 未設 `disableExperimentalSEAWarning`,執行檔會於 stderr 多印 ExperimentalWarning;若其輸出須與以 node 執行時相同,應加此旗標 | 實測:有/無旗標之極小執行檔 stderr 差異,見 `sgud/exp/experience.md` 第 4 點 |
| 2026-11-09 | 全域設定 | 主控之〈自有套件之發布與建置腳本〉規格,規則 3 | A 型之套件特有前後置列寫「w-backup `pkg`」,已不符:w-backup 已改為 `compileBySea`(與 w-batch 同型);須同步更新,並提醒使用者改 `script.txt` 之該列(agent 不改 `script.txt`) | 該規格之規則 3 之 A 型說明列;`script.txt` 第 9 列 |
| 2026-11-26 | 全域技能 | role-coder-for-test(§10 鏡像根變異) | 鏡像根建在本套件之 `./tmp/` 下時,只複製被變異之 `src/` 檔與測試檔即可(不必複製 `node_modules`、不建目錄連結):裸名匯入向上解析至本套件之 `node_modules`,屬同一套件、不是跨套件之向上解析;結果以 `mocha --reporter json --reporter-option output=<檔>` 寫檔再解析(被測碼若 `console.log`,解析標準輸出會混入非 JSON 文字);錨點取完整呼叫文字且須恰出現一次。建議於 §10 第 4 點或 references 補此作法 | `sgud/exp/experience.md` 第 10 點;本輪 4 個套件之變異皆依此作法 |
| 2026-11-26 | 全域設定 | 主控共通守則(`quiet-run --cwd` 之 log 位置) | 以 `--cwd <他庫>` 跑他庫指令時,`quiet-run` 之 log 與摘要寫在呼叫端工作目錄之 `./tmp/quiet-run/`,而非目標庫之 `./tmp/`:一次跑多個庫時,各庫之 log 混在呼叫端,結束清理須只清呼叫端一處,但他庫之執行紀錄無從留在該庫;建議於共通守則寫明此行為(或提供 `--log-dir`) | 本輪對 3 個他庫以 `--cwd` 執行,log 皆落在呼叫端之 `tmp/quiet-run/` |
| 2026-12-09 | 自有套件 | wsemi `getFileTrueName`／`getFileName` | 兩者於各平台皆以 `\` 分割;用於資料夾列舉所得之裸檔名時,POSIX 之含 `\` 檔名會被截成後段,清理類使用端會因此刪錯檔。建議於其說明寫明「輸入為路徑,`\` 於各平台皆視為分隔字元,裸檔名取主名勿用」,或提供只處理檔名之版本 | `getFileTrueName` 對 `unrelated\20000101.zip` 回 `20000101`、對 `20000101.` 回 `20000101`(wsemi 1.9.110);本套件改用自有之 `getMainName` |
| 2026-12-09 | 全域技能 | role-coder-for-validate(Step 6〈改為嚴格〉) | 解析或檢查收嚴時,除以真實資料核對外,另須把套件自身 README、JSDoc 之範例原文抽出實跑(只改 import 來源):範例所造資料常依賴舊之寬鬆行為,測試全綠看不出。建議於該點加一步 | 本套件收嚴清理格式後,兩處範例皆整步 reject,階梯各層全綠,由外部審查者指出 |
| 2026-12-09 | 自有套件 | w-zip `m7z`(`zipFile`、`zipFolder`、`unzip`) | 檔案系統之原生錯誤未改固定詞彙:`zipFile`、`zipFolder` 原樣 reject Node 之 `Error`(message 與 `path` 屬性含完整路徑),`unzip` 以 `err.toString()` 轉為字串(同樣含路徑);使用端須自行在邊界再轉一次。建議比照 wsemi 檔案函數改為 `operation failed (code X)` | 目標上層為檔案時之 `EEXIST`／`ENOTDIR`(w-zip 1.0.108);本套件以 `src/toFixedErr.mjs` 處理回傳值 |
| 2026-12-09 | 自有套件 | w-dispatch-ai `dispatchOpencode` | opencode 於任務中自動壓縮脈絡時,最終輸出可能只有壓縮摘要、沒有任務要求之結論,結果仍為 `ok: true`,呼叫端不自行驗收尾記號即當成完成。事件流於壓縮後帶 `metadata.compaction_continue`,建議結果物件加旗標(如 `compacted: true`)供呼叫端判斷 | w-dispatch-ai 1.0.146,免費模型條目之一次唯讀審查:742 秒、`ok: true`、輸出只有摘要;事件流見該旗標 |
| 2026-12-09 | 自有套件 | wsemi `fsCopyFolder`(及同以固定詞彙回錯之檔案函數) | 回傳之 `error` 為改寫後之 `operation failed (code X)`,原生訊息與路徑取不到,呼叫端之排錯日誌無法記失敗原因(只有錯誤碼)。建議提供僅供日誌之診斷出口(例如 `opt.onDiag(原錯誤)`),回傳值維持固定詞彙 | `_toResultError.mjs`(wsemi 1.9.110);本套件 `test/unit-WBackup-faillog.test.mjs` F04 |
| 2026-12-09 | 全域技能 | role-coder-for-test §10(變異判讀)與主控之變異檢查工具 | `--rerun` 預設以 `npm test` 全套重跑、不沿用首跑之 `--test-files`;變異使工作行程因未被等候之 Promise 拒絕而崩潰(無 JSON)時,全套重跑被判 survived(工作行程之錯誤已在 `last-run.log`),與單獨以 `--test-files` 重跑之 killed 不一致。建議:無 JSON 而行程非 0 離開者歸 crash-only 並計入 killed,或於說明載明補案後須以 `--test-files` 限該檔重跑確認 | 本輪 M167(`await` 刪除):全套重跑 survived、`--test-files test/unit-WBackup-faillog.test.mjs` 重跑 killed;經驗 25 |
| 2026-12-09 | 全域技能 | dispatch-opencode(審查提示詞之唯讀限定) | 審查者以 opencode 派工,提示詞已寫明只用 Read、Grep、Glob,仍改用 bash 之 grep(唯讀指令,未寫檔);提示詞之工具限定不是權限鎖,須以 `opencode agent list` 實查有效權限或於複本上審 | 本輪外審 C 之事件流(僅唯讀 grep,未發現寫入) |
