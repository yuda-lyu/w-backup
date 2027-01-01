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
//   'zipFile done: ./testData/output/20200805/test-y1.zip',
//   'zipFile done: ./testData/output/2020-08-05/test-y2.zip',
//   'zipFile done: ./testData/output/20-08-05/test-y3.zip',
//   'zipFile done: ./testData/output/2020-08-06/test-t1.zip',
//   'zipFile done: ./testData/output/20200806/test1.zip',
//   'zipFile done: ./testData/output/20200806/test2.zip',
//   'zipFolder done: ./testData/output/20200806/test3.zip',
//   'unzip done: test1',
//   'unzip done: test2',
//   'unzip done: test3',
//   'keepFiles done: ./testData/outputList',
//   'copyFile done: ./testData/output/20200806/file1-copyFile.txt',
//   'copyFolder done: ./testData/output/20200806/folder1-copyFolder',
//   'finish at 2020-08-06T19:33:18+08:00'
// ]
```

## 用法

壓縮與解壓縮之步驟需7-Zip,預設路徑為`C:\Program Files\7-Zip\7z.exe`,可用`{ settings: { path7zexe: '...' } }`改指定;所指不是既有檔案者不採用,以預設之7-Zip續行,並於回傳清單列出警告(見〈警告〉).

```alias
import fs from 'fs'
import WBackup from 'w-backup'

//示範用之來源資料夾
fs.mkdirSync('./demo-src', { recursive: true })
fs.writeFileSync('./demo-src/a.txt', 'abc')

//輸入為設定陣列(亦可給JSON5設定檔之路徑字串); {today}代換為當日日期(YYYYMMDD), 見〈日期樣板與相對路徑〉
let msg = await WBackup([
    { func: 'zipFolder', src: './demo-src', tar: './demo-backup/{today}.zip' },
    { func: 'keepFiles', src: './demo-backup', dayLimit: 30 }, //刪除檔名日期超過30天者
])
console.log(msg)
```

### 各步驟可用之鍵

輸入(設定陣列,或設定檔之內容)須為非空陣列,其每一項為一個步驟,須為一般物件.執行任何步驟之前,先檢查全部步驟;有任一項不合即整次失敗,**一步都不執行**,不壓縮,不複製,也不清理舊備份.

| 步驟 | 必給 | 可選 |
| --- | --- | --- |
| 設定步驟 | `settings` | |
| `zipFile` | `func`,`src`,`tar` | `level`,`pw` |
| `zipFolder` | `func`,`src`,`tar` | `level`,`pw` |
| `unzip` | `func`,`src`,`tar` | |
| `copyFile` | `func`,`src`,`tar` | |
| `copyFolder` | `func`,`src`,`tar` | |
| `keepFiles` | `func`,`src`,`dayLimit` | `format`,`fileType`(不生效,只加警告) |

- `func`為上表之步驟名,大小寫須相同.不認得或未給者以`invalid func`失敗.
- 鍵名大小寫須相同,出現表列以外之鍵即以`invalid key of step`失敗,不論其值(含`null`,`undefined`).例如把`pw`寫成`password`,或在`unzip`步驟給`pw`.設定檔內要寫說明者,用JSON5之註解(`//`,`/* */`),不加自訂之鍵.
- 給了`settings`(非`null`,`undefined`)者為設定步驟,不得同時給`func`;設定與備份須分成兩個步驟.
- 訊息不指出是第幾步;給了`logFd`者(設定步驟寫在第幾步皆可),錯誤日誌寫明是第幾步與哪個鍵,見〈錯誤日誌〉.
- 各步驟之參數中只看參數即知無效者,同樣於執行前檢查:`src`,`tar`未給或不是非空字串,`dayLimit`,`format`,`pw`無效,`tar`之寫法不被接受(例如`copyFile`之`tar`以分隔字元結尾)等.訊息見〈錯誤訊息〉,與執行時者相同.
- 須看檔案系統才知者,於執行到該步驟時才判定:`src`不存在或種類不符(可由前一步驟產生),`tar`為既有資料夾,`src`與`tar`經連結重疊,7-Zip執行失敗等.失敗時其後之步驟不執行,之前步驟之產出保留.
- `settings`物件內可用之鍵:`logFd`,`logWhenSuccess`,`logWhenError`,`path7zexe`.出現其他鍵(例如把`logFd`寫成`logfd`)者該鍵不生效,備份照常執行並加入警告,見〈警告〉.
- 直接傳入之設定陣列,其全部步驟於呼叫當下讀取一次;呼叫後才改動陣列或步驟之內容者,不影響該次執行.

### 日期樣板與相對路徑

- 各步驟之`src`與`tar`(含`keepFiles`之`src`)內,`{today}`置換為當日,`{yesterday}`置換為前一日,格式為`YYYYMMDD`;其後直接接dayjs之格式者依該格式,例如`{todayYYYY-MM-DD}`.`settings`內之路徑不置換.
- 樣板內不得再含大括號.未閉合者(例如只寫`{today`)原樣保留.
- 每一步驟於開始時取一次時間,其`src`與`tar`必為同一日.各步驟分別取:整次執行跨過午夜者,前後步驟之`{today}`為不同日,`keepFiles`亦以該步驟開始之日計算天數.同一次執行先前之`zipFile`、`zipFolder`、`copyFile`步驟所產出之檔,其後之`keepFiles`不刪(不論其日期),以實際產出之檔為準:`tar`沒有副檔名而由7-Zip補為`.7z`,Windows上`tar`以句點或空白結尾而被去除,`copyFile`之`tar`為指向他檔之連結者,不刪的是磁碟上實際寫出之檔;`copyFile`之`tar`即`src`本身者沒有寫入,不在此列;他資料夾內之同名檔仍依日期清理.例如以`{yesterday}`命名之壓縮於午夜前開始,其後`dayLimit: 1`之清理於午夜後才開始,該壓縮檔仍保留.複製資料夾與解壓縮所產出者不在此限,仍依檔名之日期清理.
- 相對路徑(含`settings`內者)以呼叫當下之工作目錄為起點,執行中改變工作目錄者不影響.Windows上只寫磁碟代號者(例如`D:`)為該磁碟之目前目錄,不是其根目錄.
- 呼叫當下之工作目錄已不存在而取不到者,相對路徑無從定位:`src`視為來源不存在,`tar`視為無效,相對之`logFd`不寫日誌而於主控台印出原因;絕對路徑不受影響.
- Windows以外,路徑於某資料夾名稱之後接`..`而該資料夾為連結者(例如`./link/../backup`),`..`為其所指處之上層,與作業系統開啟該路徑時相同;壓縮,複製,清理與日誌皆同.循環之連結視為不存在.

### 清理規則(`keepFiles`)

`{ func: 'keepFiles', src, dayLimit, format }`只處理`src`第一層之檔案,子資料夾不處理.

- **只刪除**同時符合下列三項之檔案:檔名(去除最後一段副檔名)與`format`完全相符,日期為有效之曆日,距今超過`dayLimit`天.恰為第`dayLimit`天者保留.
- `dayLimit`須為正整數(數字,或`'30'`一類之十進位數字字串).未給,或給了`0`,負數,小數,`Infinity`,`'30天'`,`'0x10'`等者,以`invalid dayLimit: must be a positive integer`失敗,不刪任何檔案.
- 不依副檔名篩選:檔名日期逾期者,不論`.zip`,`.7z`或`.docx`皆刪除.步驟給了`fileType`者不生效,回傳清單列出警告(見〈警告〉).
- `src`為連結(符號連結,junction)者,清理其所指之資料夾,刪除條件相同.
- `src`不可為磁碟根目錄或網路分享之根(含經連結指到者,以及掛載於資料夾之磁碟區),以`invalid src: must not be a root folder`失敗,不刪任何檔案;備份請放在子資料夾.
- 副檔名不限(含無副檔名),只去除最後一段:`20200101.tar.gz`不符`YYYYMMDD`;`format`含`.`(如`YYYY.MM.DD`)而檔名無副檔名時,末段會被當成副檔名,該檔不符而保留.
- `format`預設`YYYYMMDD`,支援之token為`YYYY`,`YY`(視為20YY),`MM`,`DD`,年月日須各出現一次,其餘字元只可為分隔字元(不可含英文字母(含全形),數字(含各種數字字元),`[`,`]`,`/`,`\`),例如`YYYY-MM-DD`,`DD.MM.YYYY`,`YYMMDD`.不支援之`format`會回報`invalid format: ...`,不刪任何檔案.
- 不符`format`或日期無效(如`20240231`)之檔案不刪除,並列於錯誤訊息`invalid fnt[檔名]`,該步驟因此失敗,其後之步驟不執行.未來日期之檔案保留,不視為錯誤.
- 逾期而刪不掉之檔案列於錯誤訊息`failed to delete file[檔名] (code 錯誤碼)`,同樣使該步驟失敗.
- 檔名樣式須與`format`一致:例如以`{todayYYYY-MM-DD}`命名備份者,`format`須給`YYYY-MM-DD`.

### 其他參數

- `level`(`zipFile`,`zipFolder`):0至9之整數,0為僅儲存不壓縮,預設1;其餘值取預設.
- `pw`(`zipFile`,`zipFolder`):壓縮密碼字串.未給(`undefined`,`null`)或空字串為不加密;給了而非字串(數字,布林,物件,陣列等)者以`invalid pw: must be a string`整次拒絕,一步都不執行.設定檔內之數字密碼須加引號,例如`pw: '123456'`.
- `settings`之`logFd`,`logWhenSuccess`,`logWhenError`只作用於本次呼叫.日誌寫入失敗只印出`output <類別> failed: ...`,不影響回傳之結果.
- `tar`之上層資料夾不存在時,`copyFile`,`copyFolder`,`zipFile`,`zipFolder`,`unzip`皆會建立.
- `copyFile`之`tar`為指向檔案之符號連結者,寫入其所指之檔案(覆寫其內容),連結本身不變.
- `backupFolder(fdSrc, fdTar, opt)`(以`w-backup/src/backupFolder.mjs`匯入)之`opt`須為一般物件,只讀其自有屬性.`dayLimit`(預設365)之規定同上節;`pre`(備份檔名前綴)須為字串,且接上日期與副檔名後為單一檔名,含`/`,`\`,`:`,`*`等者拒絕(Linux亦同,例如`'db:'`).兩者給了而無效時,於建立資料夾與壓縮之前拒絕.
- `backupFolder`之壓縮檔為`fdTar`內之`<pre><前一日YYYYMMDD>.7z`,已存在(含指向檔案之連結)者略過,不壓縮也不清理.壓縮完成後才清理,清理之資料夾即`fdTar`(不可為磁碟根目錄或網路分享之根);檔名與清理用呼叫時之同一日,執行跨過午夜者亦然,且不刪該次產出之檔.壓縮未完成者以錯誤回傳,不清理.

### 警告

下列情形不中止備份,於回傳清單依發生之次序加入一項警告.成功日誌含此清單;有步驟失敗時,錯誤日誌亦列出各警告.

- `warning: settings.path7zexe is not an existing file, using the default 7-Zip`:`path7zexe`所指不是既有檔案(可為指向檔案之連結),該設定不採用,沿用原來之7-Zip(同一行程內先前未改指定者即預設路徑).
- `warning: invalid settings.logFd, no log is written`:`logFd`給了而非字串,不寫日誌(同一次呼叫中先前設定步驟所給者亦不沿用).`logFd`為空字串者視同未給,不警告.
- `warning: invalid settings, ignored`:`settings`給了而不是物件(例如字串或陣列),視為未給.
- `warning: unknown key in settings, ignored`:`settings`內有表列以外之鍵,該鍵不生效.錯誤日誌之該行以`keys`列出鍵名.
- `warning: keepFiles does not filter by fileType`:`keepFiles`步驟給了`fileType`,該鍵不生效.

### 來源為連結

- 各步驟之`src`,`backupFolder`之`fdSrc`與`fdTar`,以及設定檔本身,皆可為連結(符號連結,junction,連結之連結),以其所指處執行.回傳訊息與錯誤日誌之`src`仍為所給之路徑.
- 壓縮來源為連結時,壓縮檔內最上層之名稱為所指處之名稱,不是連結之名稱.
- 連結之所指不存在,或種類不符(例如`zipFile`給了指向資料夾之連結)者,視為來源不存在.
- 只收來源本身為連結.來源資料夾內含連結者照舊:`copyFolder`遇任何連結即失敗,`zipFolder`遇指向資料夾之連結或所指不存在之連結即失敗.
- 清理時,資料夾內名稱符合日期而指向資料夾之連結不刪,其所指之內容不動.

### 錯誤訊息

回傳(reject)之訊息由本套件產生者不帶路徑與輸入值:

- `invalid src: must be a non-empty string`,`invalid tar: must be a non-empty string`:步驟之`src`或`tar`未給或不是非空字串.
- `invalid src: must be an existing file`,`invalid src: must be an existing folder`:來源不是檔案,或不是資料夾.
- `invalid dayLimit: must be a positive integer`,`invalid format: ...`,`invalid opt.format: must be a readable string`:`keepFiles`步驟之參數無效.
- `invalid src: must not be a root folder`,`invalid fdTar: must not be a root folder`:`keepFiles`之`src`,`backupFolder`之`fdTar`為磁碟根目錄或網路分享之根(含經連結指到者,以及掛載於資料夾之磁碟區).
- `7-Zip did not report success`:7-Zip已結束而輸出不含成功訊息,視為未完成;其後之步驟不執行,`backupFolder`不清理.已寫出之壓縮檔不刪除,`backupFolder`於同一日再執行時視為已存在而回`skip`,須先查看該檔是否完好.其輸出原文見錯誤日誌之`msg7z`.輸出含成功訊息而另有警告者視為完成.
- `invalid fpTar: must be a file path`,`invalid fpTar: must not contain a NUL character`,`invalid fpSrc: must be a file path`:`copyFile`之`tar`或`src`指不出檔名(以分隔字元結尾,或末段為`.`或`..`)或`tar`含NUL字元.
- `input is not a string for path of json file or not an array for settings`:輸入不是非空字串,也不是非空陣列(空字串屬此);設定檔之內容不是非空陣列者同.
- `input path is not file`:輸入為非空字串(含只有空白者)而所指不是既有檔案.
- `invalid step: must be a plain object`,`invalid func`,`invalid key of step`:執行前檢查不合,一步都未執行,見〈各步驟可用之鍵〉.步驟之參數無效者亦於執行前拒絕,訊息為本節所列該參數之訊息.
- `invalid fpSrc: must not contain a link`,`invalid fpTar: must not be the same as, inside, or contain fpSrc`:`copyFolder`之來源內有連結,或`tar`與來源重疊;為帶`code`屬性(`EINVAL`)之`Error`.
- `invalid fpTar: must not contain a name that is reserved on Windows or ends with a dot or space`:Windows上`copyFile`,`copyFolder`之`tar`有任一層名稱以點或空白結尾,或為不含副檔名之保留名(如`nul`,`com1`;`con.txt`可用).
- `operation failed (code 錯誤碼)`:檔案系統錯誤,例如`ENOENT`,`EACCES`;為帶`code`屬性之`Error`.
- `failed to replace fpTar`等由`w-zip`產生之固定訊息:壓縮或解壓失敗;帶錯誤碼者改為上一項之形式.失敗而有暫存或原壓縮檔之備份清不掉時,`w-zip`於錯誤附上其絕對路徑,回傳值不含該路徑,只寫錯誤日誌;`backupFolder`沒有日誌,請於目標旁查名稱含`.wzip-tmp-`,`.wzip-old-`者.
- `invalid inp: must be a valid JSON5 file (line 行, column 列)`:設定檔解析失敗.
- `invalid pw: must be a string`:步驟之`pw`不是字串.
- `invalid opt.pw: must not contain a NUL character`:步驟之`pw`或`backupFolder`之`opt.pw`含NUL字元.
- `unsafe fpTar`:`zipFile`,`zipFolder`,`unzip`之`tar`為根目錄,工作目錄或其上層,或為`src`本身或其上層.`invalid fpTar`:其`tar`含NUL字元.
- `backupFolder`:`invalid fdSrc: must be an existing folder`,`invalid fdTar: must be a non-empty string`,`invalid fdTar: must not contain a NUL character`,`invalid opt: must be a readable object`,`invalid opt.pw: must be a string`,`invalid opt.pw: must not contain a NUL character`,`invalid opt.dayLimit: must be a positive integer`,`invalid opt.pre: must be a string that makes a single file name (...)`,`invalid opt.format: must be a readable string`(讀取`format`即拋錯).
- `failed to create fdTar`:`backupFolder`建立不了`fdTar`,為`Error`,帶`code`屬性(`fdTar`本身為既有檔案,或在檔案之下者為`ENOTDIR`;Windows上名稱不合者不帶);不壓縮.
- `keepFiles(fdSrc, dayLimit, opt)`(以`w-backup/src/keepFiles.mjs`匯入)另有`invalid opt: must be a readable object`,`invalid opt.funParseFileName: must be a function`.`funParseFileName`須同步回傳字串,回傳其他值(含Promise)者該檔不刪,列於`invalid fnt[檔名]`.
- 7-Zip執行失敗者回7-Zip之輸出訊息(`code[離開碼]: ...`),其內含路徑.

### 錯誤日誌(`logFd`)

`logWhenError`(預設`true`)開啟且給了`logFd`時,失敗之呼叫寫`error-<時間>.log`:第一段為轉換前之原錯誤(格式化JSON),其後每個失敗步驟與每則警告依發生之次序各一行JSON,欄位為:

- `step`:步驟名(`func`之值),設定步驟(含其警告)為`settings`.
- `src`,`tar`:該步驟實際使用者(日期樣板置換後);執行前檢查不合者為設定值;未給為`null`.
- `error`:固定訊息,警告或7-Zip之輸出原文;系統錯誤為`{ code, message }`(原訊息含路徑).
- `deleteErrors`:僅清理之刪除失敗者有,列各檔之完整路徑(資料夾為連結者為所指處之路徑),`code`與`message`.
- `copyErrors`:僅`copyFile`,`copyFolder`之系統錯誤者有,列出錯處自來源起之相對路徑`rel`(以`/`串接;來源本身與`copyFile`為空字串;目標側為`tar`下之同一相對路徑),原錯誤之`code`與`message`(訊息內之路徑由依賴元件遮為`***`).
- `msg7z`:僅`7-Zip did not report success`者有,為7-Zip之輸出原文.
- `stepNo`:僅執行前檢查不合者有,為第幾步(自1起).不合之步驟全部列出,各一行;此時設定步驟亦未執行,不列警告.
- `keys`:僅`invalid key of step`與`warning: unknown key in settings, ignored`者有,為未宣告之鍵名;不含其值.`src`或`tar`本身即未宣告之鍵者,該欄為`***`.其值(4字元以上)出現於`src`,`tar`等處者亦以`***`取代.

有多個設定步驟時,依執行次序生效,後者取代前者.步驟失敗時,採用在它之前最後一個給了`logFd`之設定步驟;之前都沒有給者,採用在它之後第一個給了`logFd`者.執行前檢查不合而一步都未執行者,由全部設定步驟依次序取得.

- 各步驟之`pw`於錯誤日誌之字串值中以`***`取代(含路徑與7-Zip輸出內出現者;`pw`為陣列或物件而被拒絕者,其內之字串與數字亦取代).密碼很短時,值內相同之字元亦被取代,JSON之鍵與結構不受影響.成功日誌不變.
- `copyFile`,`copyFolder`之系統錯誤由依賴元件先改為固定詞彙才拋出,第一段只有`code`,`error`只有`code`與該訊息;出錯處與原錯誤見`copyErrors`,路徑見`src`,`tar`.
- 只有警告而無失敗步驟者不寫錯誤日誌.
- 設定檔讀不到或解析失敗,以及輸入或設定檔之內容不是非空陣列者,尚未取得`logFd`,不寫日誌.`backupFolder`沒有日誌.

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

離開碼(`node src/compile.js`相同):全部步驟完成為`0`,結果清單(含警告)印至stdout;呼叫失敗(執行前檢查不合,任一步驟失敗,或設定檔讀不到、解析失敗)為`1`,失敗訊息印至stderr,內容同函式庫回傳之訊息.未給設定檔路徑者亦為`1`,`invalid file path for settings`印至stderr.

## Breaking changes

### The cleanup also refuses a volume that has no drive letter
Applies to the release after 1.0.125.

| Case | Before | After |
| --- | --- | --- |
| Windows: `src` of `keepFiles`, or `fdTar` of `backupFolder`, is a folder on which another volume is mounted, such as `D:\mnt\data`, or a link to it | the files at the root of that volume were cleaned up by their dates | rejected with `invalid src: must not be a root folder` or `invalid fdTar: must not be a root folder`; nothing is listed, written or deleted |
| Windows: the same root written as `\\?\GLOBALROOT\Device\HarddiskVolume3\` | the same | the same |
| Linux: the folder is another place where `/` itself is mounted (`mount --bind / /mnt/all`) | the files in `/` were cleaned up by their dates | the same |
| a folder below such a root, such as `D:\mnt\data\backup`; on Linux and macOS also a folder on which any other volume is mounted, such as `/mnt/data` | cleaned up by its dates | no change |

- **What to do**: move the files into a folder below the root of that volume and use that folder. The root of a drive and of a network share were already refused.
- **A file that was just made is kept in one more case**: when its location on the disk can not be read, it is recognized by its name without regard to case, and now also when the name has the Greek letter `Σ` in another form (`ΑΣ_…` and `ασ_…` are the same file on Windows).
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### Paths with `..` after a link, a missing working directory, and the message for a password with a NUL character
Applies to the release after 1.0.124.

| Case | Before | After |
| --- | --- | --- |
| `pw` of a `zipFile` or `zipFolder` step has a NUL character | `invalid args[6]: must not contain a NUL character` | `invalid opt.pw: must not contain a NUL character` |
| `opt.pw` of `backupFolder` has a NUL character | `fdTar` was created first and the call then failed with the message above | the call is rejected with `invalid opt.pw: must not contain a NUL character`, and nothing is created |
| a step has both a `pw` with a NUL character and a `tar` that is not allowed | the message of `tar` | the message of `pw` |
| except on Windows: a path with `..` after a folder that is a link, such as `./link/../backup` | the steps did not all use the same folder | every step, `backupFolder` and `logFd` use the folder that the operating system opens for that path: `..` is the parent of the folder that the link points to |
| the working directory no longer exists when the call is made | relative paths could fail with an error of Node.js | a relative `src` counts as missing and a relative `tar` as invalid; absolute paths work as usual |
| `copyFile` whose `tar` is `src` itself, followed by `keepFiles` on that folder | the file was kept although its date is old | nothing is written in that step, so the file is cleaned up by its date |

- **What to do**: nothing, unless a setting uses `..` after a link, or your program compares the message for `pw`.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### The cleanup keeps the files that were actually made, and the parameters of every step are checked first
Applies to the release after 1.0.123.

- **A `keepFiles` step keeps the files that earlier steps of the same call actually made** (`zipFile`, `zipFolder`, `copyFile`). They are recognized by their location on the disk at the time they are made, not by the name given in `tar`:

| Case | Before | After |
| --- | --- | --- |
| `tar` without an extension, such as `./backup/20200102`; 7-Zip writes `20200102.7z` | the new archive was deleted when its date was old, and the call resolved | kept |
| Windows: the file name in `tar` ends with a dot or a space, which is removed when the archive is written | the same | kept |
| `tar` of `copyFile` is a link to a file with another name in the folder that is cleaned up | the file that was just written was deleted | kept |
| a file with the same name in another folder | cleaned up by its date | no change |

- **The parameters of all steps are checked before anything runs**. **Before**: a step with an invalid parameter failed when it was reached, so a `keepFiles` step before it had already deleted old files. **After**: the call is rejected with the same message and **no step runs**. This applies to everything that can be known without looking at the disk:

| Step | Parameter | Message |
| --- | --- | --- |
| all | `src` is missing or not a non-empty string | `invalid src: must be a non-empty string` |
| all except `keepFiles` | `tar` is missing or not a non-empty string | `invalid tar: must be a non-empty string` |
| all | `src` has a NUL character | `invalid src: must be an existing file` or `invalid src: must be an existing folder` |
| `keepFiles` | `src` is the root of a drive or of a network share | `invalid src: must not be a root folder` |
| `keepFiles` | `dayLimit` | `invalid dayLimit: must be a positive integer` |
| `keepFiles` | `format` | `invalid format: ...` |
| `zipFile`, `zipFolder` | `pw` is not a string, or has a NUL character | `invalid pw: must be a string`, `invalid args[6]: must not contain a NUL character` |
| `copyFile` | `src` ends with a separator, or its last part is `.` or `..` | `invalid fpSrc: must be a file path` |
| `copyFile`, `copyFolder` | `tar` is not a usable path; for `copyFolder` also the same path as `src` or a path inside it | `invalid fpTar: ...` |
| `zipFile`, `zipFolder`, `unzip` | `tar` is a root folder, the working directory or a folder above it, or the same path as `src`; for `zipFile` and `zipFolder` also a folder above `src` | `unsafe fpTar` |
| `zipFile`, `zipFolder`, `unzip` | `tar` has a NUL character, or a folder name that is not allowed on Windows | `invalid fpTar`, `failed to replace fpTar` |

- **Still checked when the step is reached**, because an earlier step may change it: whether `src` exists, what is already at `tar`, and links. For a step that has both a missing `src` and an invalid parameter, the message is now that of the parameter.
- **What to do**: nothing for settings that ran to the end before. If a step of a schedule has been failing for one of the reasons above, fix that step: the steps before it no longer run.
- **Error log**: for these failures every invalid step has one line with `stepNo`, and `src` and `tar` are as written in the settings (date templates are not replaced).
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### Cleanup keeps the new archive, 7-Zip must report success, and settings are read when the call is made
Applies to the release after 1.0.122.

- **`backupFolder` keeps the archive it has just made**: the name of the archive and the cleanup now use the same day, taken when the call is made. **Before**: with `dayLimit: 1`, a compression that ran past midnight was followed by a cleanup that deleted the new archive, and the call still resolved `success`. A `format` that reads the name of the new archive as an old date had the same effect. **After**: a call never deletes the archive it has made.
- **A `keepFiles` step keeps the files made earlier in the same call** by `zipFile`, `zipFolder` and `copyFile` steps, whatever date their names have. **Before**: an archive named with `{yesterday}` before midnight was deleted by a `keepFiles` step with `dayLimit: 1` that started after midnight. The files made by `copyFolder` and `unzip` are still cleaned up by the date in their names.
- **7-Zip must report success** (`zipFile`, `zipFolder`, `unzip` and `backupFolder`): **Before**: when 7-Zip ended normally but its output had no success message, the output was returned as the result of the step, and the steps after it, including the cleanup, still ran. **After**: the call is rejected with `7-Zip did not report success` and nothing after that step runs. The output is in `msg7z` of the error log.
- **Folders that are cleaned up or written to**:

| Case | Before | After |
| --- | --- | --- |
| `src` of `keepFiles` or `fdTar` of `backupFolder` is the root of a drive or of a network share, also through a link | cleaned up | rejected with `invalid src: must not be a root folder` or `invalid fdTar: must not be a root folder`; nothing is created or deleted |
| `src` of a `keepFiles` step has a date template such as `{today}` | not replaced, so the step failed with `invalid src: must be an existing folder` | replaced as in the other steps, and the old files in that folder **are deleted** |
| `fdTar` or `logFd` is only a drive letter, such as `D:` | written to the root of the drive | the current folder of that drive |
| the folder that `backupFolder` cleans up | worked out from the path of the archive | always `fdTar`; `msg.keep` has `fdTar` as it was given |
| the archive of the day in `fdTar` is a link to a file | rejected | treated as already made, `msg` is `skip` |

- **What to do**: move backups out of a root folder into a subfolder. Check `dayLimit` of the `keepFiles` steps that have a date template in `src`.
- **Settings and paths are read when the call is made**:

| Case | Before | After |
| --- | --- | --- |
| the array or a step is changed after the call | steps that had not started used the new values | no effect on that call |
| the working directory is changed while the call runs | relative paths of later steps followed it | relative paths start from the working directory at the time of the call |
| an object that only presents itself as an array | its items were run | rejected with `input is not a string for path of json file or not an array for settings` |

- **Date templates**: only the leading `today` or `yesterday` is removed, so `{todayYYYY[today]}` keeps the `today` in its format (before, it was removed too). An unclosed `{today` is kept as written (before, it was paired with the `}` of a later template). `src` and `tar` of one step always use the same day.
- **Error log**: it is now also written when the settings step that gives `logFd` comes after the step that fails. For a call rejected by the check, the values of unknown keys in `settings` are replaced by `***` too.
- **`funParseFileName`** of `keepFiles` (deep import) that returns a Promise: the file is kept and listed as `invalid fnt[...]`. **Before**: a Promise that rejected ended the process.
- **`level`** of a step that throws when it is read: the default 1 is used, as in `backupFolder`. **Before**: the step failed.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### `unzip`: failures of the file system are `Error` objects (from `w-zip`)
Applies to the release after 1.0.120.

| Case | Before | After |
| --- | --- | --- |
| `unzip`: a failure of the file system, such as a parent of `tar` that is a file | rejected with the string `operation failed (code ENOTDIR)`; in 1.0.120 with the string `Error: failed to replace fpTar`, without the code | rejected with an `Error` with the message `operation failed (code ENOTDIR)` and `code`, like the other steps |

- **What to do**: code that compares the value rejected by `unzip` with a string should read the message of the `Error` too. Failures of 7-Zip itself and fixed messages such as `invalid src: must be an existing file` are still strings.
- **Error log**: `error` of a compression or extraction that fails in the file system is `{ code, message }` with the fixed message of `w-zip` (such as `failed to replace fpTar`). The location is in `src` and `tar` of the same line.
- **Executable**: `bin/wb.exe` must be rebuilt to get this change.

### Error codes of `copyFile`, `copyFolder` and `fdTar`, and names not allowed on Windows (from `wsemi` 1.9.128)
Applies to the release after 1.0.119.

| Case | Before | After |
| --- | --- | --- |
| `copyFolder`: the source contains a link, or `tar` is the same as, inside or contains the source | rejected with a string | rejected with an `Error` of the same message, with `code` `EINVAL` |
| `copyFile`, `copyFolder`: a parent of `tar` is a file | `operation failed (code EEXIST)` or `ENOTDIR`, depending on platform and depth | always `operation failed (code ENOTDIR)` |
| `copyFile`: `tar` is an existing folder | `operation failed (code EPERM)` on Windows | `operation failed (code EISDIR)` |
| `backupFolder`: `fdTar` is an existing file | `failed to create fdTar` without `code` | the same message with `code` `ENOTDIR` |
| Windows: a name in `tar` of `copyFile` or `copyFolder` ends with a dot or a space, or is a reserved name without an extension (`nul`, `com1`) | written, but most other programs can not open or delete it | rejected with `invalid fpTar: must not contain a name that is reserved on Windows or ends with a dot or space`; nothing is created |
| Windows: such a name in `fdTar` of `backupFolder` | the same | `failed to create fdTar` without `code`; nothing is created |
| Windows: such a name in `logFd` | the log was written there | the steps run as before, no log is written, and the reason is printed to the console |

- **What to do**: code that compares the value rejected by `copyFolder` with a string should read the message of the `Error` too. Change the names that are not allowed on Windows.
- **Error log**: `error` of these `copyFolder` failures is now `{ code, message }` (it was the message only). `code` in `copyErrors` is still the original system error, so it may differ from the returned one (such as `EEXIST` and `ENOTDIR`).
- **Items left by a failed compression**: a newer `w-zip` lists the absolute paths of the items it could not remove in `leftovers` of its error. They are not part of the returned error; see `logFd`, or look for names containing `.wzip-tmp-` or `.wzip-old-` next to the target.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### All steps are checked before anything runs
Applies to the release after 1.0.118.

- **An unknown or missing `func` rejects the whole call**: **Before**: the step was skipped with `error: invalid func` in the resolved list, the steps after it still ran, and the command line exited with `0`. With a misspelled `func` followed by a `keepFiles` step, no new backup was made while the old ones were deleted. **After**: the call is rejected with `invalid func` and **no step runs**, including the steps before it.
- **Unknown keys of a step are rejected**: **Before**: they were ignored without any notice, so `password` instead of `pw` made an archive **without encryption**. **After**: the call is rejected with `invalid key of step` and no step runs. The keys of each step are listed in 各步驟可用之鍵 above. This also applies to:

| Step | Before | After |
| --- | --- | --- |
| a key used for notes, such as `desc` | ignored | rejected; use JSON5 comments in the settings file |
| `pw` in `unzip`, `copyFile`, `copyFolder` or `keepFiles`; `level` in `unzip` | ignored | rejected |
| `settings` and `func` in the same step | only `settings` was used, the backup of that step was not made | rejected; write two steps |
| `settings: null` in a step that has `func` | treated as not given | rejected; leave the key out |

- **The content of a settings file must be a non-empty array of plain objects**, the same as an array given directly. **Before**: `{}` and `[]` in a file resolved as if everything was done, and an object ran each of its values as a step. **After**: rejected with `input is not a string for path of json file or not an array for settings`. An item that is not a plain object (`null`, a string, an array, a class instance and so on) is rejected with `invalid step: must be a plain object`; a step with inherited keys must be copied to a plain object first. `[{}]` and `[null]` given directly were already rejected, and now have the messages of the check (`invalid func` and `invalid step: must be a plain object`).
- **Check before upgrading**: archives made earlier by a step with a misspelled `pw` are not encrypted, and a schedule with a misspelled `func` has made no backup for that step.
- **Command-line exit code** (`node src/compile.js`, `bin/wb.exe`): `1` for all of the above, and also when the path of the settings file is missing. **Before**: `0`. The message `invalid file path for settings` is now printed to stderr (it was stdout).
- **Error log**: for a call rejected by this check, each invalid step has one line with `stepNo` (counted from 1) and, for unknown keys, `keys`. The first part is the returned message (before, there was no such part when only an unknown `func` was found). `logFd` is taken from the settings steps wherever they are in the list. No success log is written.
- **Unknown keys in `settings`** (for example `logfd` instead of `logFd`): **Before**: ignored without any notice, so no log was written. **After**: the backup still runs, and the resolved list has one more item, `warning: unknown key in settings, ignored`.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

### Strict cleanup parameters, links as sources, and warnings for unusable settings
Applies to the release after 1.0.117.

- **Old backups in a linked folder are now deleted**: when the folder to clean up (`src` of `keepFiles`, `fdTar` of `backupFolder`) is a symbolic link or a junction, **Before**: the cleanup always failed (`invalid src: must be an existing folder`; `backupFolder` only recorded it in `msg.keep` and still resolved `success`), so old files were never removed. **After**: the linked folder is cleaned up, and the files older than `dayLimit` days **are deleted**. The rules for which files are deleted are the same. **Check `dayLimit` before upgrading** if your backup folder is a link.
- **`dayLimit` must be a positive integer** (`keepFiles` steps, `keepFiles` and `backupFolder`):

| `dayLimit` | Before | After |
| --- | --- | --- |
| `'0x10'`, `'0b11'`, `'0o17'` | read as 16, 3 and 15 days, and files were deleted by that number | rejected, nothing is deleted |
| `Infinity`, `'1e400'`, `1e20` | accepted, and nothing was ever deleted | rejected |
| `0`, `-1`, `1.5`, `''`, `'30天'`, `true` in `backupFolder` | silently replaced by 365, and older files were deleted | rejected with `invalid opt.dayLimit: must be a positive integer`; no folder or archive is created |
| any other invalid value in `keepFiles` | `invalid dayLimit` | `invalid dayLimit: must be a positive integer` |

  In `backupFolder`, `undefined` and `null` still mean 365. Values such as `30`, `'30'` and `' 30 '` work as before.
- **`pre` of `backupFolder`** must be a string that makes a single file name together with the date and extension. **Before**: a value that is not a string (such as `123`) was treated as no prefix, so files without the prefix were deleted, and a value such as `'../x-'` wrote the archive outside `fdTar`. **After**: both are rejected with `invalid opt.pre: must be a string that makes a single file name (...)`, before anything is created or deleted. The rules for Windows file names apply on every platform, so a prefix such as `'db:'` is also rejected on Linux.
- **`opt` of `keepFiles`** (deep import `w-backup/src/keepFiles.mjs`): **Before**: an `opt` that is not an object was ignored. For example, `keepFiles(fd, 30, 'YYYY-MM-DD')` used the default `YYYYMMDD` and deleted `20200101.zip`. **After**: anything that is not a plain object, including a class instance, is rejected with `invalid opt: must be a readable object`, and inherited keys are not read (an object with a custom prototype is rejected). A `funParseFileName` that is not a function is rejected with `invalid opt.funParseFileName: must be a function` (before, it was ignored).
- **Warnings**: these settings were ignored without any notice. The backup still runs, but the resolved list now has one more item for each of them. Code that reads the list by position needs to be checked.

| Setting | New item in the resolved list |
| --- | --- |
| `path7zexe` is not an existing file (a link to a file is now accepted) | `warning: settings.path7zexe is not an existing file, using the default 7-Zip` |
| `logFd` is given but is not a string | `warning: invalid settings.logFd, no log is written` |
| `settings` is given but is not an object | `warning: invalid settings, ignored` |
| `fileType` is given in a `keepFiles` step | `warning: keepFiles does not filter by fileType` |

- **An unusable `logFd` in a later settings step** (not a string) also turns off the log set by an earlier settings step of the same call. **Before**: the folder of the earlier step was still used. `''` still means "not given".
- **Links as sources**: a `src` (or `fdSrc`, or the settings file) that is a link to a file or folder of the right kind is now used. **Before**: rejected as not existing. In the archive, the top folder has the name of the linked folder, not the name of the link. A source folder that contains links is handled as before.
- **`fdTar` of `backupFolder`**: when the folder cannot be created, the call is rejected with an `Error` whose message is `failed to create fdTar`, and 7-Zip is not started. **Before**: `operation failed (code EEXIST)` or `operation failed (code ENOTDIR)`. The `code` is kept when the target is under a file (such as `ENOTDIR`), but there is **no `code`** when `fdTar` itself is an existing file (it was `EEXIST`). A NUL character in `fdTar` gives `invalid fdTar: must not contain a NUL character` (it was `invalid fpTar`).
- **`copyFile` step**:

| Case | Before | After |
| --- | --- | --- |
| the parent folder of `tar` does not exist | failed with `operation failed (code ENOENT)` | the folder is created and the copy succeeds |
| `tar` is a hard link of another file | written through, so the other name changed too | replaced by a new file, the other name keeps its content |
| `tar` ends with `/` (or `\` on Windows), or its last part is `.` | a file named after that part was created | `invalid fpTar: must be a file path` |
| the last part of `tar` is `..` | `operation failed (code EPERM)` | `invalid fpTar: must be a file path` |
| `src` is a file and ends with a separator (Windows) | copied | `invalid fpSrc: must be a file path` |
| `tar` contains a NUL character | `operation failed (code ERR_INVALID_ARG_VALUE)` | `invalid fpTar: must not contain a NUL character` |
| the parent of `tar` is a file | `operation failed (code ENOENT)` | another code, such as `EEXIST` or `ENOTDIR` (it differs by platform and depth) |
| `tar` is the source itself | rewritten | succeeds without writing |

- **Error log of `copyFile`**: the first part has only `code` (before, also `path`, `dest` and so on). The paths are in `src` and `tar` of the line of that step, and the original error is in `copyErrors`.
- **Messages**: `invalid src` and `invalid tar` are now `invalid src: must be a non-empty string` and `invalid tar: must be a non-empty string`; `invalid dayLimit` is now `invalid dayLimit: must be a positive integer`.
- **Executable**: `bin/wb.exe` must be rebuilt to get these changes.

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
