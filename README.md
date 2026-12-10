# w-backup
A backup tool for files and folders.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-backup.svg?style=flat)](https://npmjs.org/package/w-backup) 
[![license](https://img.shields.io/npm/l/w-backup.svg?style=flat)](https://npmjs.org/package/w-backup) 
[![npm download](https://img.shields.io/npm/dt/w-backup.svg)](https://npmjs.org/package/w-backup) 
[![npm download](https://img.shields.io/npm/dm/w-backup.svg)](https://npmjs.org/package/w-backup) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-backup.svg)](https://www.jsdelivr.com/package/npm/w-backup)

## 定位
依設定檔以7z壓縮或複製備份檔案資料夾,並清理過期備份

## 何時用 / 不適用
- 適用:把檔案或資料夾壓縮(需安裝7-Zip)或複製到備份位置,路徑可帶當日或前一日日期
- 適用:清理指定資料夾第一層中,檔名日期(如`20240101.zip`)超過保留天數之備份檔
- 適用:以JSON5設定檔描述多個備份步驟,供作業系統排程呼叫
- 不適用:只需壓縮或解壓縮,請用`w-zip`
- 不適用:本套件不含排程器;批次執行任意外部程式請用`w-batch`

## API 一覽
<!-- wpt:api:start files=WBackup.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WBackup | inp | 檔案或資料夾備份 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-backup
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-backup/blob/master/g-zip.mjs)]
```alias
import fs from 'fs'
import w from 'wsemi'
import wb from 'w-backup'

let fpSetting = './setting-zip.json'
let fpBackup = './testData/output'
let fpKeep = './testData/outputList'

//fsDeleteFolder
w.fsDeleteFolder(fpBackup)

//fsCreateFolder
w.fsCreateFolder(fpKeep)
fs.writeFileSync(fpKeep + '/2020-01-01.zip', 'a1', 'utf8')
fs.writeFileSync(fpKeep + '/2020-01-15.zip', 'a2', 'utf8')
fs.writeFileSync(fpKeep + '/2020-02-01.zip', 'b1', 'utf8')
fs.writeFileSync(fpKeep + '/2020-02-15.zip', 'b2', 'utf8')
fs.writeFileSync(fpKeep + '/2020-03-01.zip', 'c1', 'utf8')
fs.writeFileSync(fpKeep + '/2020-03-15.zip', 'c2', 'utf8')
fs.writeFileSync(fpKeep + '/2020-04-01.zip', 'd1', 'utf8')
fs.writeFileSync(fpKeep + '/2020-04-15.zip', 'd2', 'utf8')

//use setting.json
wb(fpSetting)
    .then((msg) => {
        console.log(msg)
    })
    .catch((err) => {
        console.log(err)
    })

// then => output success to: path/to/testLog/success-20200806193318.log
// [
//   'done: ./testData/output/20200805/test-y1.zip',
//   'done: ./testData/output/2020-08-05/test-y2.zip',
//   'done: ./testData/output/20-08-05/test-y3.zip',
//   'done: ./testData/output/2020-08-06/test-t1.zip',
//   'done: ./testData/output/20200806/test1.zip',
//   'done: ./testData/output/20200806/test2.zip',
//   'done: ./testData/output/20200806/test3.zip',
//   'done: ./testData/output/20200806/unzip/test1',
//   'done: ./testData/output/20200806/unzip/test2',
//   'done: ./testData/output/20200806/unzip/test3',
//   'done: ./testData/outputList',
//   'finish at 2020-08-06T19:33:18+08:00'
// ]
```

## 用法

壓縮與解壓縮之步驟需7-Zip,預設路徑為`C:\Program Files\7-Zip\7z.exe`,可用`{ settings: { path7zexe: '...' } }`改指定.

```alias
import fs from 'fs'
import WBackup from 'w-backup'

//示範用之來源資料夾
fs.mkdirSync('./demo-src', { recursive: true })
fs.writeFileSync('./demo-src/a.txt', 'abc')

//輸入為設定陣列(亦可給JSON5設定檔之路徑字串); {today}代換為當日日期(YYYYMMDD)
let msg = await WBackup([
    { func: 'zipFolder', src: './demo-src', tar: './demo-backup/{today}.zip' },
    { func: 'keepFiles', src: './demo-backup', dayLimit: 30 }, //刪除檔名日期超過30天者
])
console.log(msg)
```

### 清理規則(`keepFiles`)

`{ func: 'keepFiles', src, dayLimit, format }`只處理`src`第一層之檔案,子資料夾不處理.

- **只刪除**同時符合下列三項之檔案:檔名(去除最後一段副檔名)與`format`完全相符,日期為有效之曆日,距今超過`dayLimit`天.恰為第`dayLimit`天者保留.
- 副檔名不限(含無副檔名),只去除最後一段:`20200101.tar.gz`不符`YYYYMMDD`;`format`含`.`(如`YYYY.MM.DD`)而檔名無副檔名時,末段會被當成副檔名,該檔不符而保留.
- `format`預設`YYYYMMDD`,支援之token為`YYYY`,`YY`(視為20YY),`MM`,`DD`,年月日須各出現一次,其餘字元只可為分隔字元(不可含英文字母(含全形),數字(含各種數字字元),`[`,`]`,`/`,`\`),例如`YYYY-MM-DD`,`DD.MM.YYYY`,`YYMMDD`.不支援之`format`會回報`invalid format: ...`,不刪任何檔案.
- 不符`format`或日期無效(如`20240231`)之檔案不刪除,並列於錯誤訊息`invalid fnt[檔名]`,該步驟因此失敗,其後之步驟不執行.未來日期之檔案保留,不視為錯誤.
- 逾期而刪不掉之檔案列於錯誤訊息`failed to delete file[檔名] (code 錯誤碼)`,同樣使該步驟失敗.
- 檔名樣式須與`format`一致:例如以`{todayYYYY-MM-DD}`命名備份者,`format`須給`YYYY-MM-DD`.

### 其他參數

- `level`(`zipFile`,`zipFolder`):0至9之整數,0為僅儲存不壓縮,預設1;其餘值取預設.
- `pw`(`zipFile`,`zipFolder`):壓縮密碼字串.未給(`undefined`,`null`)或空字串為不加密;給了而非字串(數字,布林,物件,陣列等)者該步驟以`invalid pw: must be a string`失敗,不產生壓縮檔,其後之步驟不執行,之前步驟之產出保留.設定檔內之數字密碼須加引號,例如`pw: '123456'`.
- `settings`之`logFd`,`logWhenSuccess`,`logWhenError`只作用於本次呼叫.日誌寫入失敗只印出`output <類別> failed: ...`,不影響回傳之結果.

### 錯誤訊息

回傳(reject)之訊息由本套件產生者不帶路徑與輸入值:

- `invalid src: must be an existing file`,`invalid src: must be an existing folder`:來源不是檔案,或不是資料夾.
- `operation failed (code 錯誤碼)`:檔案系統錯誤,例如`ENOENT`,`EACCES`;`unzip`步驟回字串,其餘回帶`code`屬性之`Error`.
- `invalid inp: must be a valid JSON5 file (line 行, column 列)`:設定檔解析失敗.
- `invalid pw: must be a string`:步驟之`pw`不是字串.
- `backupFolder`:`invalid fdSrc: must be an existing folder`,`invalid fdTar: must be a non-empty string`,`invalid opt.pw: must be a string`,`invalid opt: must be a readable object`.
- 7-Zip執行失敗者回7-Zip之輸出訊息(`code[離開碼]: ...`),其內含路徑.

`func`不認得(含未給)之步驟不使整次呼叫失敗,回傳清單中該項為`error: invalid func`,其後之步驟照常.

### 錯誤日誌(`logFd`)

`logWhenError`(預設`true`)開啟且給了`logFd`時,失敗之呼叫寫`error-<時間>.log`:第一段為轉換前之原錯誤(格式化JSON),其後每個失敗步驟各一行JSON,欄位為:

- `step`:步驟名(`func`之值),設定步驟為`settings`.
- `src`,`tar`:該步驟實際使用者(日期樣板置換後);步驟在置換前即失敗者為設定值;未給為`null`.
- `error`:固定訊息或7-Zip之輸出原文;系統錯誤為`{ code, message }`(原訊息含路徑).
- `deleteErrors`:僅清理之刪除失敗者有,列各檔之完整路徑,`code`與`message`.
- `copyErrors`:僅`copyFolder`之系統錯誤者有,列出錯處自來源起之相對路徑`rel`(以`/`串接;來源本身為空字串;目標側為`tar`下之同一相對路徑),原錯誤之`code`與`message`(訊息內之路徑由依賴元件遮為`***`).

- 各步驟之`pw`於錯誤日誌之字串值中以`***`取代(含路徑與7-Zip輸出內出現者;`pw`為陣列或物件而被拒絕者,其內之字串與數字亦取代).密碼很短時,值內相同之字元亦被取代,JSON之鍵與結構不受影響.成功日誌不變.
- `copyFolder`之系統錯誤由依賴元件先改為固定詞彙才拋出,`error`只有`code`與該訊息;出錯處與原錯誤見`copyErrors`.
- `func`不認得之步驟雖不使呼叫失敗,亦於錯誤日誌各記一行.
- 設定檔讀不到或解析失敗,以及輸入型別不符者,尚未取得`logFd`,不寫日誌.`backupFolder`沒有日誌.

## Build an executable file:
You can use `./src/compile.js` and the built-in [single executable applications (SEA)](https://nodejs.org/api/single-executable-applications.html) of Node.js to compile `w-backup` into an executable file. Run `npm i` in the repository first, which installs `postject` (devDependency) to inject the SEA blob.

- Requires Node.js 20 or later (tested with Node.js 24). The executable embeds the Node.js that runs the build script, so build with the Node.js version you want to ship.
- Windows only. The output is `bin/wb.exe`, which can be run on machines without Node.js installed.

> **Compile for windows:**
```
node toolg/gDistRollup.mjs
node toolg/compileBySea.mjs

```

> **Run for windows:**
```
path/to/wb.exe path/to/setting.json
```

離開碼(`node src/compile.js`相同):全部步驟完成為`0`,結果清單印至stdout;呼叫失敗(任一步驟失敗,或設定檔讀不到、解析失敗)為`1`,失敗訊息印至stderr,內容同函式庫回傳之訊息.未給設定檔路徑時印`invalid file path for settings`,離開碼為`0`;`func`不認得之步驟只列於結果清單,離開碼亦為`0`.

## Breaking changes

### A non-string `pw` is rejected, and returned errors no longer carry paths
Applies to the release after 1.0.103.

- **`pw` must be a string** (`zipFile`, `zipFolder` steps, settings files and `backupFolder`): **Before**: a number, boolean, object and so on (for example `pw: 123456` in a settings file) was silently replaced by `''`, and the archive was created **without encryption**. **After**: the call is rejected with `invalid pw: must be a string` (`backupFolder`: `invalid opt.pw: must be a string`) and nothing is written for it. `undefined`, `null` and `''` still mean no encryption.
- **Check before upgrading**: quote numeric passwords (`pw: '123456'`). Archives made earlier with a non-string `pw` are not encrypted.
- **Command-line exit code** (`node src/compile.js`, `bin/wb.exe`): **Before**: `0` even when the call was rejected, with the error printed to stdout. **After**: `1` when the call is rejected, and the message is printed to stderr (for an `Error`, its message only). Schedulers that treat a non-zero code as a failure will now report these runs. A missing argument and an unknown `func` still exit with `0`.
- **`backupFolder` target**: an `fdTar` that is not a non-empty string is rejected with `invalid fdTar: must be a non-empty string`, before any folder or file is created. **Before**: `undefined`, `null` or a number created a folder of that name under the current directory and resolved `success`.
- **`backupFolder` option object**: an `opt` that is not a plain object (a string, array, class instance and so on) is rejected with `invalid opt: must be a readable object` (`undefined` and `null` still mean no options). `pw` is read from its own properties only.
- **`backupFolder` with a missing source**: when `fdSrc` is not a folder it now **rejects** with `invalid fdSrc: must be an existing folder` (before, it resolved `{ state: 'success', msg: 'fdSrc[...] does not exist' }`).
- **Returned errors**:

| Case | Before | After |
| --- | --- | --- |
| source is not a file | `src is not file: <path>` | `invalid src: must be an existing file` |
| source is not a folder (`copyFolder`, `zipFolder`, `keepFiles`) | `src is not folder: <path>`, `fdSrc is not folder: <path>` | `invalid src: must be an existing folder` |
| file system error | the Node.js error, with `path` | an `Error` `operation failed (code ENOENT)` that only has `code` (a string for the `unzip` step) |
| a file that cannot be deleted during cleanup | the Node.js error text, with the full path | `failed to delete file[<name>] (code EBUSY)` |
| settings file cannot be parsed | the `SyntaxError` of JSON5 | `invalid inp: must be a valid JSON5 file (line 2, column 15)` |
| unknown `func` (an item of the resolved list; the call still succeeds) | `<func> error: invalid func` | `error: invalid func` |

Messages printed by 7-Zip (`code[2]: ...`) are returned unchanged and contain paths.

- **Error logs have more content**: an `error-<time>.log` still starts with the error as it was before the conversion above, followed by one line of JSON per failed step (`step`, `src`, `tar`, `error`, and for cleanup `deleteErrors` with full paths), with passwords replaced by `***`. A call that only has an unknown `func` still resolves, but now writes an error log too. Tools that parse the whole file as one JSON value need to be updated. See 錯誤日誌 above.

### Stricter cleanup, per-call log settings and `level: 0`
Applies to the release after 1.0.102.

- **Cleanup deletes only exact matches**: **Before**: `format` was ignored and file names were parsed loosely, so files such as `12345.pdf`, `log-2019.txt` or `2020.zip` could be deleted, and with formats such as `DDMMYYYY` or `YYMMDD`, backups only a few days old could be deleted. **After**: a file is deleted only when its name matches `format` completely, the date is valid and it is older than `dayLimit` days. Files whose name does not match `format` or whose date is invalid are kept and listed as `invalid fnt[...]`, which makes the step fail (the items after it are not run), as it already did for unparsable names.
- **Check your settings before upgrading**: files named `2026-01-31.zip` need `format: 'YYYY-MM-DD'`. With the default `YYYYMMDD` they are no longer deleted.
- **`format` is validated**: only `YYYY` or `YY` (read as 20YY), `MM` and `DD`, each exactly once, with separators that are neither letters nor digits. Anything else (including `YYYYMM`) is rejected and nothing is deleted.
- **`backupFolder`** (deep import `w-backup/src/backupFolder.mjs`): without `pre`, backups older than `dayLimit` (default 365) **are now deleted** (before, none were ever removed). With `pre`, only files whose name starts with `pre` are cleaned up; the others are kept and listed by their full name in `msg.keep`. `level: 0` now stores without compression (before, it was changed to 1).
- **`backupFolder` with `format`**: an unsupported `format` only makes the cleanup fail (reported in `msg.keep`), the archive is still created. Its own archives are always named `<pre>YYYYMMDD.7z`, so with another `format` such as `YYYY-MM-DD` the cleanup handles files matching that format and keeps its own archives, listing them as `invalid fnt[...]`.
- **`level`** strings in hexadecimal, binary or octal notation (such as `'0x5'`) are no longer read as numbers; the default 1 is used.
- **`src` / `tar`** that are not non-empty strings are rejected with `invalid src` / `invalid tar` (`keepFiles` included).
- **Logs**: `logFd`, `logWhenSuccess` and `logWhenError` no longer carry over to the next call in the same process. A log that cannot be written no longer leaves the returned promise pending.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### Path handling, links and overlapping folders (from `wsemi` 1.9.85)
Applies to the release after 1.0.83.

- **UNC targets**: after each backup, the backups older than `dayLimit` are removed from the parent folder of the day folder. **Before**: when the target was a UNC path (`\\server\share\...`), that parent folder was resolved to a wrong local path, so the cleanup failed (only recorded in the result) and nothing was removed. **After**: the parent folder stays on the same share, and the old backups on the share **are deleted**. Check `dayLimit` before upgrading a deployment that backs up to a UNC path.
- **Links**: copying a folder whose source contains a symbolic link or a junction, or whose target path goes through one, now fails for that item (the items after it are not run). A target file that is a hard link is replaced by a new file instead of being written through the link.
- **Overlapping folders**: copying a folder onto itself, into its own subfolder, or from its own subfolder is now rejected.
- **Executable**: `bin/wb.exe` embeds the version of `wsemi` it was built with. Rebuild it to get these changes.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-backup/WBackup.html).
