# w-backup
A backup tool for files and folders.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-backup.svg?style=flat)](https://npmjs.org/package/w-backup) 
[![license](https://img.shields.io/npm/l/w-backup.svg?style=flat)](https://npmjs.org/package/w-backup) 
[![npm download](https://img.shields.io/npm/dt/w-backup.svg)](https://npmjs.org/package/w-backup) 
[![npm download](https://img.shields.io/npm/dm/w-backup.svg)](https://npmjs.org/package/w-backup) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-backup.svg)](https://www.jsdelivr.com/package/npm/w-backup)

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-backup/WBackup.html).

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
