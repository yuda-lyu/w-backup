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
fs.writeFileSync(fpKeep + '/20200101.zip', 'a1', 'utf8')
fs.writeFileSync(fpKeep + '/20200115.zip', 'a2', 'utf8')
fs.writeFileSync(fpKeep + '/20200201.zip', 'b1', 'utf8')
fs.writeFileSync(fpKeep + '/20200215.zip', 'b2', 'utf8')
fs.writeFileSync(fpKeep + '/20200301.zip', 'c1', 'utf8')
fs.writeFileSync(fpKeep + '/20200315.zip', 'c2', 'utf8')
fs.writeFileSync(fpKeep + '/20200401.zip', 'd1', 'utf8')
fs.writeFileSync(fpKeep + '/20200415.zip', 'd2', 'utf8')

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

## Breaking changes

### Path handling, links and overlapping folders (from `wsemi` 1.9.85)
Applies to the release after 1.0.83.

- **UNC targets**: after each backup, the backups older than `dayLimit` are removed from the parent folder of the day folder. **Before**: when the target was a UNC path (`\\server\share\...`), that parent folder was resolved to a wrong local path, so the cleanup failed (only recorded in the result) and nothing was removed. **After**: the parent folder stays on the same share, and the old backups on the share **are deleted**. Check `dayLimit` before upgrading a deployment that backs up to a UNC path.
- **Links**: copying a folder whose source contains a symbolic link or a junction, or whose target path goes through one, now fails for that item (the items after it are not run). A target file that is a hard link is replaced by a new file instead of being written through the link.
- **Overlapping folders**: copying a folder onto itself, into its own subfolder, or from its own subfolder is now rejected.
- **Executable**: `bin/wb.exe` embeds the version of `wsemi` it was built with. Rebuild it to get these changes.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-backup/WBackup.html).
