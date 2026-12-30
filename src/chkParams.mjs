import path from 'path'
import get from 'lodash-es/get.js'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import isPathInside from 'wsemi/src/isPathInside.mjs'
import fsCopyFile from 'wsemi/src/fsCopyFile.mjs'
import fsCopyFolder from 'wsemi/src/fsCopyFolder.mjs'
import m7z from 'w-zip/src/m7z.mjs'
import atBase, { hasUp } from './atBase.mjs'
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


//msgPwNul, 密碼含NUL時之固定訊息, 同w-zip於執行時所給者
export let msgPwNul = 'invalid opt.pw: must not contain a NUL character'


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


//chkInSrc, 複製資料夾之目標即來源或位於來源之內者, 錯誤同wsemi之fsCopyFolder: 其間縱有連結通往他處, 亦因來源不得含連結而必被拒絕; 目標為來源之上層者須看實際位置(來源可為連結), 由其於執行時判定
function chkInSrc(src, tar) {
    if (hasUp(src) || hasUp(tar) || !isPathInside(src, tar, { includeSelf: true })) {
        return ''
    }
    return Object.assign(new Error('invalid fpTar: must not be the same as, inside, or contain fpSrc'), { code: 'EINVAL' })
}


//chkTarZip, w-zip之目標(壓縮檔或解壓資料夾)中不看檔案系統即知必被w-zip拒絕者, 由w-zip之checkTarget判定, 訊息同執行時; 其餘(如目標為連結, 或經連結才成為來源之上層)由w-zip於執行時判定
//  posix之目標含'..'者須看實際位置, 於執行時判定; 來源含'..'者不與目標比對
//  解壓縮之目標為來源之上層者亦於執行時判定: 來源本身為連結時交給w-zip者為其實際位置, 可不在目標之內, 故兩者為同一處才交出來源; 壓縮則無此例外, 來源之上層必為既有資料夾, 不得為壓縮檔之目標
//  checkTarget不許目標為當下之工作目錄或其上層; 呼叫後才改變工作目錄者, 呼叫當下之工作目錄base同樣不許
function chkTarZip(func, src, tar, base) {
    if (chkPath(tar, 'fpTar') !== '') {
        return 'invalid fpTar'
    }
    if (hasUp(tar)) {
        return ''
    }
    let [fpSrc, fpTar] = [path.resolve(src), path.resolve(tar)]
    let withSrc = !hasUp(src) && (func !== 'unzip' || (isPathInside(fpTar, fpSrc, { includeSelf: true }) && isPathInside(fpSrc, fpTar, { includeSelf: true })))
    let error = m7z.checkTarget(func, withSrc ? src : null, tar)
    if (error === 'failed to replace fpTar') {
        return new Error(error) //w-zip於執行時以Error回傳此訊息
    }
    if (error === '' && base !== '' && isPathInside(fpTar, base, { includeSelf: true })) {
        return 'unsafe fpTar'
    }
    return error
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

    //src, 含NUL者不可能存在, 無從定位者(取不到工作目錄之相對路徑)視同不存在
    src = atBase(rep(src, d), base)
    tar = atBase(rep(tar, d), base)
    if (src === '' || src.includes('\0')) {
        return getMsgNoSrc(srcKinds[func])
    }

    //pw, 含NUL者不能作為執行檔之引數, 訊息同w-zip
    if (pw.includes('\0')) {
        return msgPwNul
    }

    //src與tar之寫法
    if (func === 'copyFile') {
        return chkCopy(fsCopyFile, src, tar)
    }
    if (func === 'copyFolder') {
        return chkCopy(fsCopyFolder, src, tar) || chkInSrc(src, tar)
    }
    return chkTarZip(func, src, tar, base)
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
