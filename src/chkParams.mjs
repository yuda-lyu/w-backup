import path from 'path'
import get from 'lodash-es/get.js'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import isPathInside from 'wsemi/src/isPathInside.mjs'
import fsCopyFile from 'wsemi/src/fsCopyFile.mjs'
import fsCopyFolder from 'wsemi/src/fsCopyFolder.mjs'
import atBase from './atBase.mjs'
import { isRootPath } from './isRootFolder.mjs'
import { getMsgNoSrc } from './getSrcReal.mjs'
import { chkKeepParams } from './keepFiles.mjs'


//srcKinds, 各步驟之來源種類; keepFiles之參數另由chkKeepParams判定
let srcKinds = {
    zipFile: 'file',
    zipFolder: 'folder',
    unzip: 'file',
    copyFile: 'file',
    copyFolder: 'folder',
}


//rep, 置換路徑內之日期樣板: '{today}'與'{yesterday}'為YYYYMMDD, 其後接dayjs之格式者依該格式(如'{todayYYYY-MM-DD}'); d為該步驟開始之時刻, 同一步驟之全部樣板共用
//  樣板內不得再含大括號, 未閉合之'{today'等原樣保留, 不與其後之'}'配對
export function rep(c, d) {
    return c.replace(/\{(today|yesterday)([^{}]*)\}/g, (m, name, fmt) => {
        let day = name === 'yesterday' ? d.add(-1, 'days') : d
        return day.format(fmt === '' ? 'YYYYMMDD' : fmt)
    })
}


//getPw, 密碼為安全相關參數: 未給(undefined, null)為''(不加密), 字串原值回傳, 其餘(含讀取拋錯者)回傳null供呼叫端拒絕(不得改為不加密); snap為步驟之pw快照
export function getPw(snap) {
    try {
        let pw = snap.pw
        if (snap.bad) {
            return null
        }
        if (pw === undefined || pw === null) {
            return ''
        }
        return isstr(pw) ? pw : null
    }
    catch (err) {
        return null //判型拋錯亦屬無效
    }
}


//getKeepArgs, 由keepFiles步驟之快照v取得交給chkKeepParams與keepFilesCore之前三個引數: 執行前檢查與執行用同一份
export function getKeepArgs(v, d) {
    let fdSrc = get(v, 'src', null)
    let dayLimit = null
    try {
        dayLimit = get(v, 'dayLimit', null)
    }
    catch (err) {} //不可讀者同無效, 拋出之內容不外洩
    return [
        isestr(fdSrc) ? rep(fdSrc, d) : fdSrc,
        dayLimit,
        {
            get format() { //由chkKeepParams讀取: 讀取拋錯者由其以固定訊息拒絕, 不當成未給
                return get(v, 'format', null)
            },
        },
    ]
}


//fsStop, 一律拋出STOP之fs替身: 交給fsCopyFile, fsCopyFolder時, 其對路徑寫法之檢查(先於任何讀寫)不過者得該檢查之訊息, 得STOP者即寫法有效; 全程不觸及檔案系統
//  以Proxy提供任何名稱之方法: 兩函數會先檢查fs須具備哪些方法, 不在此處另列
let STOP = 'STOP'
let fsStop = new Proxy({}, {
    get() {
        return () => {
            throw STOP //eslint-disable-line no-throw-literal
        }
    },
})


//chkCopy, 複製之來源與目標: 以執行時之同一函數判定兩者之寫法(如檔案之路徑不得以分隔字元結尾)
function chkCopy(fun, src, tar) {
    let { error } = fun(src, tar, { fs: fsStop })
    return error === STOP ? '' : error
}


//hasUp, posix之路徑含'..'者以其前一段之實際位置起算(可為連結), 只看寫法無從得知其位置
function hasUp(p) {
    return process.platform !== 'win32' && p.split('/').includes('..')
}


//chkInSrc, 複製資料夾之目標即來源或位於來源之內者, 錯誤同wsemi之fsCopyFolder: 其間縱有連結通往他處, 亦因來源不得含連結而必被拒絕; 目標為來源之上層者須看實際位置(來源可為連結), 由其於執行時判定
function chkInSrc(src, tar) {
    if (hasUp(src) || hasUp(tar) || !isPathInside(src, tar, { includeSelf: true })) {
        return ''
    }
    return Object.assign(new Error('invalid fpTar: must not be the same as, inside, or contain fpSrc'), { code: 'EINVAL' })
}


//chkTarZip, w-zip之目標(壓縮檔或解壓資料夾)中不看檔案系統即知必被w-zip拒絕者, 訊息同w-zip: 目標不得為根目錄, 亦不得為工作目錄, 來源或兩者之上層; 其餘(如目標為連結, 或經連結才成為來源之上層)由w-zip於執行時判定
//  解壓縮之目標為來源之上層者亦於執行時判定: 來源本身為連結時交給w-zip者為其實際位置, 可不在目標之內; 壓縮則無此例外, 來源之上層必為既有資料夾, 不得為壓縮檔之目標
//  壓縮檔之檔名會經w-zip補名或去除尾端字元, 故名稱只看其上層各段(檔名以'x'代之)
function chkTarZip(func, src, tar, base) {
    if (chkPath(tar, 'fpTar') !== '') {
        return 'invalid fpTar'
    }
    let fpTar = path.resolve(tar)
    if (isRootPath(fpTar) || isPathInside(fpTar, base, { includeSelf: true })) {
        return 'unsafe fpTar'
    }
    let fpSrc = path.resolve(src)
    if (!hasUp(src) && isPathInside(fpTar, fpSrc, { includeSelf: true }) && (func !== 'unzip' || isPathInside(fpSrc, fpTar, { includeSelf: true }))) {
        return 'unsafe fpTar'
    }
    let p = func === 'unzip' ? fpTar : path.join(path.dirname(fpTar), 'x')
    if (chkPath(p, 'fpTar', { winName: true }) !== '') {
        return new Error('failed to replace fpTar')
    }
    return ''
}


//getParamError, 依執行時之次序檢查一個步驟之參數, 回傳第一個不合者之訊息, 皆合者回傳空字串; 只看參數, 不觸及檔案系統(來源可由前一步驟產生, 是否存在於執行時判定)
//  v為步驟之快照(讀取拋錯之鍵於此拋出), pwSnap為其pw快照, d為置換日期樣板用之時刻, base為相對路徑之起點
function getParamError({ func, v }, pwSnap, { d, base }) {

    //keepFiles
    if (func === 'keepFiles') {
        let { errSrc, errOpt } = chkKeepParams(...getKeepArgs(v, d), base)
        return errSrc || errOpt
    }

    //src, tar
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    if (!isestr(src)) {
        return 'invalid src: must be a non-empty string'
    }
    if (!isestr(tar)) {
        return 'invalid tar: must be a non-empty string'
    }

    //pw
    let pw = func === 'zipFile' || func === 'zipFolder' ? getPw(pwSnap) : ''
    if (pw === null) {
        return 'invalid pw: must be a string'
    }

    //src, 含NUL者不可能存在
    src = atBase(rep(src, d), base)
    tar = atBase(rep(tar, d), base)
    if (src.includes('\0')) {
        return getMsgNoSrc(srcKinds[func])
    }

    //src與tar之寫法
    if (func === 'copyFile') {
        return chkCopy(fsCopyFile, src, tar)
    }
    if (func === 'copyFolder') {
        return chkCopy(fsCopyFolder, src, tar) || chkInSrc(src, tar)
    }
    let error = chkTarZip(func, src, tar, base)
    if (error !== '') {
        return error
    }

    //pw, 含NUL者不能作為執行檔之引數, 訊息同wsemi之execProcess
    return pw.includes('\0') ? 'invalid args[6]: must not contain a NUL character' : ''
}


//chkParams, 執行前檢查一個步驟之參數, 不合者回傳{ failed: true, error }(error為固定訊息, 或存取器拋出之值), 皆合者回傳空物件
function chkParams(t, pwSnap, opt) {
    try {
        let error = getParamError(t, pwSnap, opt)
        return error === '' ? {} : { failed: true, error }
    }
    catch (err) {
        return { failed: true, error: err }
    }
}


export default chkParams
