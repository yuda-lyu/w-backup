import path from 'path'
import fs from 'fs'
import JSON5 from 'json5'
import dayjs from 'dayjs'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import split from 'lodash-es/split.js'
import join from 'lodash-es/join.js'
import genPm from 'wsemi/src/genPm.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import isarr1 from 'wsemi/src/isarr1.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import replace from 'wsemi/src/replace.mjs'
import now2str from 'wsemi/src/now2str.mjs'
import now2strp from 'wsemi/src/now2strp.mjs'
import strright from 'wsemi/src/strright.mjs'
import o2j from 'wsemi/src/o2j.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsCopyFile from 'wsemi/src/fsCopyFile.mjs'
import fsCopyFolder from 'wsemi/src/fsCopyFolder.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'
import genDiagStreamMasker from 'wsemi/src/genDiagStreamMasker.mjs'
// import mZip from 'w-zip/src/mZip.mjs'
import m7z from 'w-zip/src/m7z.mjs'
import { keepFilesCore } from './keepFiles.mjs'
import checkSteps, { stepKeys, settingsStepKeys, settingsKeys } from './checkSteps.mjs'
import getSrcReal from './getSrcReal.mjs'
import toFixedErr from './toFixedErr.mjs'
import genCopyFunLog from './genCopyFunLog.mjs'


//toLogVal, 排錯資訊之欄位值: 字串原樣, 未給為null, 其餘轉字串; 不得拋錯
function toLogVal(v) {
    try {
        if (v === undefined || v === null) {
            return null
        }
        return String(v)
    }
    catch (err) {
        return '(unreadable)'
    }
}


//toLogErr, 排錯資訊之原始錯誤: Error取code與訊息(JSON序列化不含message), 其餘(固定訊息, 7-Zip輸出等)轉字串; 不得拋錯
function toLogErr(err) {
    try {
        if (err instanceof Error) {
            let r = {}
            if (err.code !== undefined) {
                r.code = toLogVal(err.code)
            }
            r.message = toLogVal(err.message)
            return r
        }
    }
    catch (errRead) {} //讀取拋錯之值走下一行
    return toLogVal(err)
}


//genDiag, 一個失敗步驟之排錯資訊: src, tar取步驟實際使用者(日期樣板置換後), 步驟於置換前即失敗者取設定值; 執行前檢查不合者另有stepNo(第幾步), 有未宣告之鍵者另有keys(其鍵名); 不得拋錯
//  src或tar本身即未宣告之鍵(如keepFiles給tar)者只記***, 不寫其值
function genDiag(ctx, error) {
    function read(k) {
        try {
            let r = toLogVal(ctx[k] !== undefined ? ctx[k] : get(ctx.v, k))
            return r !== null && ctx.keys !== undefined && ctx.keys.includes(k) ? '***' : r
        }
        catch (err) {
            return '(unreadable)'
        }
    }
    let d = { step: toLogVal(ctx.step), src: read('src'), tar: read('tar'), error: toLogErr(error) }
    if (ctx.deleteErrors !== undefined && ctx.deleteErrors.length > 0) {
        d.deleteErrors = ctx.deleteErrors //清理刪除失敗之完整路徑與原生錯誤
    }
    if (ctx.copyErrors !== undefined && ctx.copyErrors.length > 0) {
        d.copyErrors = ctx.copyErrors //複製檔案與資料夾之系統錯誤: 出錯處自來源起之相對路徑(複製檔案為'')與原錯誤之code, message(wsemi fsCopyFile, fsCopyFolder之funLog)
    }
    if (ctx.stepNo !== undefined) {
        d.stepNo = ctx.stepNo
    }
    if (ctx.keys !== undefined) {
        d.keys = ctx.keys //只有鍵名, 不含其值
    }
    return d
}


//readKey, 讀步驟或設定之一鍵(含繼承鍵), 只讀一次: s為'absent'(未給: undefined, null), 'given', 或'unreadable'(讀取拋錯, v為undefined); 不得拋錯
function readKey(o, k) {
    try {
        let v = get(o, k, null)
        return { s: v === null ? 'absent' : 'given', v }
    }
    catch (err) {
        return { s: 'unreadable', v: undefined }
    }
}


//isSettings, 設定步驟之settings是否為物件(含類別實例與帶繼承鍵者, 不含陣列與函數); 判型拋錯(已撤銷之Proxy)者為false
function isSettings(v) {
    try {
        return v !== null && typeof v === 'object' && !Array.isArray(v)
    }
    catch (err) {
        return false
    }
}


//snapPw, 步驟之pw只讀一次(快照), 供該步驟之判定與錯誤日誌之遮罩; 讀取拋錯者bad為true, 拋出之內容可能含密碼, 不保留
function snapPw(v) {
    try {
        return { pw: get(v, 'pw'), bad: false }
    }
    catch (err) {
        return { pw: undefined, bad: true }
    }
}


//listNested, 非字串之pw(該步驟將被拒絕)為陣列或物件時, 其內之字串與數字亦須入遮罩清單: 只讀自有資料屬性, 深度至多3層(循環參照不致無窮遞迴), 讀取拋錯者略過
function listNested(v, depth = 0, out = []) {
    try {
        if (v === null || typeof v !== 'object' || depth >= 3) {
            return out
        }
        for (let k of Object.keys(v)) {
            let x = Object.getOwnPropertyDescriptor(v, k).value
            if (typeof x === 'string' || typeof x === 'number') {
                out.push(x)
            }
            else {
                listNested(x, depth + 1, out)
            }
        }
    }
    catch (err) {} //讀取拋錯之值略過(其內容不寫日誌)
    return out
}


//listUnknown, 物件之自有可列舉鍵中不在known內者; 列舉拋錯者視為沒有
function listUnknown(o, known) {
    try {
        return Object.keys(o).filter((k) => !known.includes(k))
    }
    catch (err) {
        return []
    }
}


//listVals, 未宣告之鍵其值可能即密碼(如把pw寫成password): 各鍵之字串與數字(含陣列與物件內者)供遮罩清單用; 不呼叫存取器, 讀取拋錯者略過
//  少於4字元者不列: 該值本身不寫入日誌, 而很短之值會與路徑內不相干之文字相同, 使日誌難以判讀
function listVals(o, ks) {
    try {
        return ks.flatMap((k) => listNested([Object.getOwnPropertyDescriptor(o, k).value])).filter((x) => String(x).length >= 4)
    }
    catch (err) {
        return []
    }
}


//listStray, 執行前檢查之一個步驟t內, 未宣告之鍵之值: 鍵不合者為該步驟自己之未宣告鍵, func不認得者無從核對而取各步驟皆不收之鍵
function listStray(t) {
    if (!isPlainObj(t.v)) {
        return []
    }
    return listVals(t.v, t.keys !== undefined ? t.keys : listUnknown(t.v, [settingsStepKeys, ...stepKeys.values()].flat()))
}


//getPw, 密碼為安全相關參數: 未給(undefined, null)為''(不加密), 字串原值回傳, 其餘(含讀取拋錯者)回傳null供呼叫端拒絕(不得改為不加密)
function getPw(snap) {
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


function rep(c) {
    // let c

    // c = `{today}`
    // console.log(c, rep(c))
    // => {today} 20200617

    // c = `{todayYYYY-MM-DD}`
    // console.log(c, rep(c))
    // => {todayYYYY-MM-DD} 2020-06-17

    // c = `{yesterday}`
    // console.log(c, rep(c))
    // => {yesterday} 20200617

    // c = `{yesterdayYYYY-MM-DD}`
    // console.log(c, rep(c))
    // => {yesterdayYYYY-MM-DD} 2020-06-17

    // c = `api.{yesterdayYYYY-MM-DD}.log`
    // console.log(c, rep(c))
    // => api.{yesterdayYYYY-MM-DD}.log api.2020-06-17.log

    //d
    let d = dayjs()

    function cvBasic(c, name) {
        //若為{today},{yesterday}
        if (c.indexOf(`{${name}}`) >= 0) {

            //fmt
            let fmt = 'YYYYMMDD'

            //day
            let day
            if (name === 'yesterday') {
                day = d.add(-1, 'days').format(fmt)
            }
            else {
                day = d.format(fmt)
            }

            //replace
            c = replace(c, `{${name}}`, day)

        }
        return c
    }

    function cvAdv(c, name) {

        //若還有{today
        let j = c.indexOf(`{${name}`)
        if (j >= 0) {

            //indStart, indEnd
            let indStart = j + 1
            let indEnd = null
            for (let i = indStart + 5; i < c.length; i++) {
                let r = c.substring(i, i + 1)
                if (r === '}') {
                    indEnd = i
                    break
                }
            }

            //tag, 取回例如todayYYYY-MM-DD
            let tag = c.substring(indStart, indEnd)

            //fmt, 取得例如YYYY-MM-DD
            let fmt = replace(tag, name, '')

            //day
            let day = d.format(fmt)
            if (name === 'yesterday') {
                day = d.add(-1, 'days').format(fmt)
            }
            else {
                day = d.format(fmt)
            }

            //split and join
            let s = split(c, `{${tag}}`)
            c = join(s, day)

        }
        return c
    }

    function core(c) {
        let changed = false
        let t = c

        c = cvBasic(c, 'today')
        changed = changed || c !== t
        t = c

        c = cvBasic(c, 'yesterday')
        changed = changed || c !== t
        t = c

        c = cvAdv(c, 'today')
        changed = changed || c !== t
        t = c

        c = cvAdv(c, 'yesterday')
        changed = changed || c !== t

        return {
            c,
            changed,
        }
    }

    while (true) {
        let r = core(c)
        c = r.c
        if (!r.changed) {
            break
        }
    }

    return c
}


function ck7z(r) {
    let state = get(r, 'state', '')
    state = cstr(state)
    let msg7z = get(r, 'msg7z', '')
    msg7z = cstr(msg7z)
    if (isestr(msg7z)) {
        //採用7z
        if (msg7z.indexOf('Everything is Ok') >= 0) {
            return state.replace('finish:', 'done:')
        }
        else {
            return msg7z
        }
    }
    else {
        //採用zip
        return r
    }
}


async function unzip(v, ctx) {

    //params
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    Object.assign(ctx, { src, tar }) //排錯行用本次讀得之值, 不另讀

    //check
    if (!isestr(src)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }
    if (!isestr(tar)) {
        return Promise.reject('invalid tar: must be a non-empty string')
    }

    //rep
    src = rep(src)
    tar = rep(tar)
    Object.assign(ctx, { src, tar })

    //srcReal, 交給依賴元件之來源: 來源為連結者取其所指處
    let srcReal = getSrcReal(src, 'file')
    if (srcReal === '') {
        return Promise.reject('invalid src: must be an existing file')
    }

    //unzip
    let r = await m7z.unzip(srcReal, tar)

    //ck7z
    r = ck7z(r)

    return r
}


async function copyFile(v, ctx) {

    //params
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    Object.assign(ctx, { src, tar }) //排錯行用本次讀得之值, 不另讀

    //check
    if (!isestr(src)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }
    if (!isestr(tar)) {
        return Promise.reject('invalid tar: must be a non-empty string')
    }

    //rep
    src = rep(src)
    tar = rep(tar)
    Object.assign(ctx, { src, tar })

    //srcReal, 交給依賴元件之來源: 來源為連結者取其所指處
    let srcReal = getSrcReal(src, 'file')
    if (srcReal === '') {
        return Promise.reject('invalid src: must be an existing file')
    }

    //fsCopyFile, 目標之上層不存在時建立; 原生錯誤被改為固定詞彙時由funLog交出原錯誤, 收入排錯行(回傳值不變)
    ctx.copyErrors = []
    let r = fsCopyFile(srcReal, tar, { funLog: genCopyFunLog(ctx.copyErrors) })

    //check
    if (r.error) {
        return Promise.reject(r.error)
    }

    return 'done: ' + tar
}


async function zipFile(v, ctx) {

    //params
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    Object.assign(ctx, { src, tar }) //排錯行用本次讀得之值, 不另讀

    //check
    if (!isestr(src)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }
    if (!isestr(tar)) {
        return Promise.reject('invalid tar: must be a non-empty string')
    }

    //pw, 於任何讀寫檔之前判定
    let pw = getPw(ctx.pwSnap)
    if (pw === null) {
        return Promise.reject('invalid pw: must be a string')
    }

    //rep
    src = rep(src)
    tar = rep(tar)
    Object.assign(ctx, { src, tar })

    //srcReal, 交給依賴元件之來源: 來源為連結者取其所指處
    let srcReal = getSrcReal(src, 'file')
    if (srcReal === '') {
        return Promise.reject('invalid src: must be an existing file')
    }

    //level, 0~9之整數(0為僅儲存), 其餘取預設1
    let level = get(v, 'level', 1)
    level = iseint(level, { min: 0, max: 9 }) ? Number(level) : 1

    //opt
    let opt = {
        level,
        pw,
    }

    //zipFile
    let r = await m7z.zipFile(srcReal, tar, opt)

    //ck7z
    r = ck7z(r)

    return r
}


async function copyFolder(v, ctx) {

    //params
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    Object.assign(ctx, { src, tar }) //排錯行用本次讀得之值, 不另讀

    //check
    if (!isestr(src)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }
    if (!isestr(tar)) {
        return Promise.reject('invalid tar: must be a non-empty string')
    }

    //rep
    src = rep(src)
    tar = rep(tar)
    Object.assign(ctx, { src, tar })

    //srcReal, 交給依賴元件之來源: 來源為連結者取其所指處
    let srcReal = getSrcReal(src, 'folder')
    if (srcReal === '') {
        return Promise.reject('invalid src: must be an existing folder')
    }

    //fsCopyFolder, 原生錯誤被改為固定詞彙時由funLog交出出錯處之相對路徑與原錯誤, 收入排錯行(回傳值不變)
    ctx.copyErrors = []
    let r = fsCopyFolder(srcReal, tar, { funLog: genCopyFunLog(ctx.copyErrors) })

    //check
    if (r.error) {
        return Promise.reject(r.error)
    }

    return 'done: ' + tar
}


async function zipFolder(v, ctx) {

    //params
    let src = get(v, 'src', null)
    let tar = get(v, 'tar', null)
    Object.assign(ctx, { src, tar }) //排錯行用本次讀得之值, 不另讀

    //check
    if (!isestr(src)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }
    if (!isestr(tar)) {
        return Promise.reject('invalid tar: must be a non-empty string')
    }

    //pw, 於任何讀寫檔之前判定
    let pw = getPw(ctx.pwSnap)
    if (pw === null) {
        return Promise.reject('invalid pw: must be a string')
    }

    //rep
    src = rep(src)
    tar = rep(tar)
    Object.assign(ctx, { src, tar })

    //srcReal, 交給依賴元件之來源: 來源為連結者取其所指處
    let srcReal = getSrcReal(src, 'folder')
    if (srcReal === '') {
        return Promise.reject('invalid src: must be an existing folder')
    }

    //level, 0~9之整數(0為僅儲存), 其餘取預設1
    let level = get(v, 'level', 1)
    level = iseint(level, { min: 0, max: 9 }) ? Number(level) : 1

    //opt
    let opt = {
        level,
        pw,
    }

    //zipFolder
    let r = await m7z.zipFolder(srcReal, tar, opt)

    //ck7z
    r = ck7z(r)

    return r
}


// async function keepFiles(v) {

//     //params
//     let src = get(v, 'src', null)
//     let fileType = get(v, 'fileType', null)
//     let dayLimit = get(v, 'dayLimit', null)
//     let fmt = get(v, 'format', null)

//     //check
//     if (!src) {
//         return Promise.reject('invalid src')
//     }
//     if (!fsIsFolder(src)) {
//         return Promise.reject('src is not folder: ' + src)
//     }
//     if (!fileType) {
//         return Promise.reject('invalid fileType')
//     }
//     if (!dayLimit) {
//         return Promise.reject('invalid dayLimit')
//     }
//     dayLimit = cint(dayLimit)
//     if (dayLimit <= 0) {
//         return Promise.reject('dayLimit <= 0')
//     }
//     if (isestr(fmt)) {
//         fmt = 'YYYYMMDD'
//     }

//     //fsGetFilesInFolder
//     let rs = fsGetFilesInFolder(src, { levelLimit: 1 })

//     //dNow
//     let dNow = dayjs(dayjs().format('YYYYMMDD'), 'YYYYMMDD') //取完全日, 不含時分秒

//     //each
//     let errs = []
//     each(rs, (v) => {

//         //namePure
//         let namePure = path.basename(v, `.${fileType}`)

//         try {

//             //dFd
//             let dFd = dayjs(namePure, fmt)

//             //diff
//             let i = dNow.diff(dFd, 'days')
//             if (i > dayLimit) {
//                 try {
//                     fs.unlinkSync(v)
//                 //console.log('delete: ' + v)
//                 }
//                 catch (err) {
//                     errs.push(err)
//                 }
//             }

//         }
//         catch (err) {
//             errs.push(err)
//         }

//     })

//     //check
//     if (errs.length > 0) {
//         return Promise.reject(join(errs, ', '))
//     }

//     return 'done: ' + src
// }


async function readSetting(fpSetting) {

    //check, 設定檔為連結者讀其所指之檔案
    if (!fsIsFile(fpSetting, { followLink: true })) {
        return Promise.reject('input path is not file')
    }

    //readFileSync, 讀檔之原生錯誤於回傳前轉為固定詞彙
    let c = ''
    try {
        c = fs.readFileSync(fpSetting, 'utf8')
    }
    catch (err) {
        return Promise.reject(err)
    }

    //parse, 解析錯誤只回行列, 不帶檔案內容(內容可能含密碼)
    let r = null
    try {
        r = JSON5.parse(c)
    }
    catch (err) {
        return Promise.reject(`invalid inp: must be a valid JSON5 file (line ${err.lineNumber}, column ${err.columnNumber})`)
    }

    return r
}


/**
 * 檔案或資料夾備份
 *
 * 執行前先檢查全部步驟，任一不合即以固定訊息reject且一步都不執行：設定不是非空陣列(直接傳入與設定檔同)，步驟不是一般物件('invalid step: must be a plain object')，func不認得或未給('invalid func')，或步驟含該步驟未宣告之鍵('invalid key of step'，各步驟可用之鍵見README〈各步驟可用之鍵〉)。給了logFd者(不論寫在第幾步)，錯誤日誌寫明不合者為第幾步(stepNo，自1起)與未宣告之鍵名(keys)，不含該鍵之值(src與tar本身即未宣告之鍵者記為***)
 *
 * 設定步驟(settings)給logFd者寫日誌; 錯誤日誌於原錯誤之後逐行附各失敗步驟與各警告之排錯資訊(step, src, tar, error, 清理之刪除失敗另有deleteErrors, 複製檔案與資料夾之系統錯誤另有copyErrors), 各步驟之pw以***取代
 *
 * 設定步驟之settings不是物件, settings內有未宣告之鍵(如把logFd寫成logfd), logFd不是字串, 或path7zexe不是既有檔案者, 不中止備份(依序為忽略該設定步驟, 忽略該鍵, 不寫日誌, 沿用原7-Zip執行檔), 於成功訊息陣列加入以'warning: '起首之固定訊息(不含路徑與輸入值); keepFiles步驟不依副檔名篩選, 給了fileType者同樣加入警告
 *
 * 各步驟之src, keepFiles步驟之資料夾, 以及設定檔本身可為連結(符號連結, junction), 皆以其所指處執行; 回傳訊息與錯誤日誌之src仍為所給之路徑
 *
 * @class
 * @param {Array|String} inp 輸入設定陣列或設定檔(JSON5)路徑字串。zipFile與zipFolder步驟之pw為壓縮密碼字串，未給(undefined、null)或空字串為不加密，給了而非字串者該步驟失敗且不產生壓縮檔。keepFiles步驟之dayLimit為保留天數正整數，未給或無效者該步驟失敗且不刪除任何檔案
 * @returns {Promise} 回傳Promise，resolve回傳成功訊息陣列(含警告)，reject回傳固定錯誤訊息(不含路徑與輸入值)、帶code之Error(檔案系統錯誤)或7-Zip之輸出訊息(含路徑)
 * @example
 * import fs from 'fs'
 * import w from 'wsemi'
 * import wb from 'w-backup'
 *
 * let fpSetting = './setting-zip.json'
 * let fpBackup = './testData/output'
 * let fpKeep = './testData/outputList'
 *
 * //fsDeleteFolder
 * w.fsDeleteFolder(fpBackup)
 *
 * //fsCreateFolder
 * w.fsCreateFolder(fpKeep)
 * fs.writeFileSync(fpKeep + '/2020-01-01.zip', 'a1', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-01-15.zip', 'a2', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-02-01.zip', 'b1', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-02-15.zip', 'b2', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-03-01.zip', 'c1', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-03-15.zip', 'c2', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-04-01.zip', 'd1', 'utf8')
 * fs.writeFileSync(fpKeep + '/2020-04-15.zip', 'd2', 'utf8')
 *
 * //use setting.json
 * wb(fpSetting)
 *     .then((msg) => {
 *         console.log(msg)
 *     })
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 * // then => [
 * //     'done: ./testData/output/20200425/test1.zip',
 * //     'done: ./testData/output/20200425/test2.zip',
 * //     'done: ./testData/output/20200425/test3.zip',
 * //     'done: ./testData/output/20200425/unzip/test1',
 * //     'done: ./testData/output/20200425/unzip/test2',
 * //     'done: ./testData/output/20200425/unzip/test3',
 * //     'done: ./testData/outputList',
 * //     'finish at 20200425'
 * // ]
 */
async function WBackup(inp) {

    //日誌設定只作用於本次呼叫
    let logFd = '' //若由排程呼叫且不給logFd絕對路徑時, 預設是位於C:\Windows\system32
    let logWhenSuccess = false
    let logWhenError = true

    //本次呼叫之排錯資訊與密碼: diags為各失敗步驟與各警告之排錯行, ctx為目前步驟, snaps為各步驟之pw快照(依步驟次序), pws為各步驟之密碼(供錯誤日誌遮罩)
    let diags = []
    let ctx = null
    let snaps = []
    let pws = []

    //takeLog, 採用一個設定步驟之日誌設定; 回傳logFd是否無效
    function takeLog(settings) {
        let bad = false

        //logFd, 空字串視同未給; 給了而非字串(或不可讀)者不寫日誌(含先前設定步驟所給者)
        let _logFd = readKey(settings, 'logFd')
        if (isestr(_logFd.v)) {
            logFd = _logFd.v
        }
        else if (_logFd.s !== 'absent' && _logFd.v !== '') {
            logFd = ''
            bad = true
        }

        //logWhenSuccess
        let _logWhenSuccess = readKey(settings, 'logWhenSuccess')
        if (isbol(_logWhenSuccess.v)) {
            logWhenSuccess = _logWhenSuccess.v
        }

        //logWhenError
        let _logWhenError = readKey(settings, 'logWhenError')
        if (isbol(_logWhenError.v)) {
            logWhenError = _logWhenError.v
        }

        return bad
    }

    async function core(inp) {

        //s, 直接傳入者與設定檔之內容經同一檢查, 須為非空陣列
        let s = isestr(inp) ? await readSetting(inp) : inp
        if (!isarr1(s)) {
            return Promise.reject('input is not a string for path of json file or not an array for settings')
        }

        //先取全部步驟之密碼: 任一步驟之錯誤日誌皆不得含任何步驟之密碼(含尚未執行者)
        each(s, (v) => {
            let snap = snapPw(v)
            snaps.push(snap)
            pws.push(snap.pw, ...listNested(snap.pw))
        })

        //checkSteps, 執行前檢查全部步驟, 任一不合即整次拒絕, 一步都不執行: 略過不合者而續行時, 沒有產出新備份而其後之keepFiles照樣刪除舊備份
        let steps = checkSteps(s)
        let fails = steps.filter((t) => t.failed)
        if (fails.length > 0) {
            each(steps, (t) => {
                if (isSettings(t.settings)) {
                    takeLog(t.settings) //設定步驟尚未執行, 此處只取日誌設定(不論在第幾步)供寫錯誤日誌, 不套用path7zexe
                }
                pws.push(...listStray(t))
            })
            diags.push(...fails.map((t) => genDiag(t, t.error)))
            return Promise.reject(fails[0].error)
        }

        let msg = []

        //warn, 不中止備份而須使人知悉之設定問題: 固定訊息(不含路徑與輸入值)加入回傳之msg, 並記排錯行供錯誤日誌查看
        //  keys為settings物件內未宣告之鍵名, 只有該項警告給之
        let warn = (c, keys) => {
            msg.push(c)
            diags.push(genDiag(keys === undefined ? ctx : { ...ctx, keys }, c))
        }

        try {

            //pmSeries, 需循序操作
            let r
            await pmSeries(steps, async ({ v, step, settings, func }, i) => {

                ctx = { v, step, pwSnap: snaps[i] }

                //settings
                if (settings !== null) {

                    //check
                    if (!isSettings(settings)) {
                        warn('warning: invalid settings, ignored')
                        return
                    }

                    //settings內未宣告之鍵(如把logFd寫成logfd): 該項設定不會生效, 須使人知悉
                    let ks = listUnknown(settings, settingsKeys)
                    if (ks.length > 0) {
                        pws.push(...listVals(settings, ks))
                        warn('warning: unknown key in settings, ignored', ks)
                    }

                    //日誌設定
                    if (takeLog(settings)) {
                        warn('warning: invalid settings.logFd, no log is written')
                    }

                    //path7zexe, 由setProg判定(須為既有檔案, 可為連結); 不接受者沿用原執行檔並警告, 不中止備份. 不可讀者不得以undefined呼叫setProg(會重設為預設)
                    let _path7zexe = readKey(settings, 'path7zexe')
                    if (_path7zexe.s === 'unreadable' || (_path7zexe.s === 'given' && m7z.setProg(_path7zexe.v).error)) {
                        warn('warning: settings.path7zexe is not an existing file, using the default 7-Zip')
                    }

                    return
                }

                //func, 已於執行前檢查
                if (func === 'unzip') {
                    r = await unzip(v, ctx)
                }
                else if (func === 'zipFile') {
                    r = await zipFile(v, ctx)
                }
                else if (func === 'zipFolder') {
                    r = await zipFolder(v, ctx)
                }
                else if (func === 'keepFiles') {
                    // r = await keepFiles(v)
                    let fdSrc = get(v, 'src', null)
                    ctx.src = fdSrc
                    if (readKey(v, 'fileType').s !== 'absent') {
                        warn('warning: keepFiles does not filter by fileType') //照副檔名以外之條件清理, 於清理前告知
                    }
                    let dayLimit = readKey(v, 'dayLimit').v //不可讀者為undefined, 由keepFilesCore以固定訊息拒絕
                    let opt = {
                        get format() { //延後至keepFilesCore讀取: 讀取拋錯者由其以固定訊息拒絕, 不當成未給
                            return get(v, 'format', null)
                        },
                    }
                    ctx.deleteErrors = []
                    r = await keepFilesCore(fdSrc, dayLimit, opt, ctx.deleteErrors)
                }
                else if (func === 'copyFile') {
                    r = await copyFile(v, ctx)
                }
                else if (func === 'copyFolder') {
                    r = await copyFolder(v, ctx)
                }
                else {
                    return Promise.reject('invalid func') //stepKeys已列而此處未接者, 不得當成已執行
                }
                msg.push(`${func} ${r}`)
            })

        }
        catch (err) {
            diags.push(genDiag(ctx, err))
            return Promise.reject(err)
        }

        //finish
        let r = `finish at ${now2str()}`
        msg.push(r)

        return msg
    }

    //logMsg, 寫日誌失敗只通報, 不拋錯: 不得影響主流程之resolve與reject
    //heads各寫為格式化JSON, 其後lines每項一行JSON; 錯誤日誌遮罩各步驟之密碼(只遮已知密碼, 長輸出不截斷)
    function logMsg(type, heads, lines = []) {
        if (logFd !== '') {
            try {

                //logFd
                if (strright(logFd, 1) !== path.sep) {
                    logFd += path.sep
                }

                //fsCreateFolder, 已是資料夾(含指向資料夾之連結)即視為成功
                let r = fsCreateFolder(logFd, { followLink: true })
                if (r.error) {
                    throw r.error
                }

                //fn
                let fn = `${type}-${now2strp()}.log`
                fn = logFd + fn

                //secrets, 錯誤日誌遮罩各步驟之密碼
                let secrets = null
                if (type === 'error' && pws.length > 0) {
                    secrets = getDiagSecrets({ password: pws })
                }

                //maskVal, 遮罩單一字串值(長輸出不截斷)
                let maskVal = (v) => {
                    if (typeof v !== 'string') {
                        return v
                    }
                    let sm = genDiagStreamMasker(secrets, { credPatterns: false })
                    return sm.push(v) + sm.flush()
                }

                //ser, 序列化; 需遮罩者逐個字串值遮罩後才序列化(對序列化後之全文遮罩, 很短之密碼會吃掉JSON之引號等結構字元)
                //  keys為排錯行之未宣告鍵名, 同JSON之鍵不遮罩: 否則其值很短時連鍵名亦被取代, 查不出是哪個鍵
                let ser = (x, pretty, keys) => {
                    let c = o2j(x, pretty)
                    if (secrets === null || c === '') {
                        return c
                    }
                    let r = JSON.parse(c, (k, v) => maskVal(v))
                    if (keys !== undefined) {
                        r.keys = keys
                    }
                    return JSON.stringify(r, null, pretty ? 2 : undefined)
                }

                //msg
                let msg = [...heads.map((h) => ser(h, true)), ...lines.map((d) => ser(d, false, d.keys))].join('\n')

                //write
                fs.writeFileSync(fn, msg, 'utf8')
                console.log(`output ${type} to: ${path.resolve(fn)}`)

            }
            catch (err) {
                //通報本身亦可能拋錯(宿主替換console.log), 吞掉以免主流程懸置
                try {
                    console.log(`output ${type} failed: ${getErrorMessage(err)}`)
                }
                catch (errLog) {}
            }
        }
    }

    //pm
    let pm = genPm()

    //core
    core(inp)
        .then((msg) => {
            //console.log('then', msg)
            if (logWhenSuccess) {
                logMsg('success', [msg])
            }
            pm.resolve(msg)
        })
        .catch((err) => {
            //console.log('catch', err)
            if (logWhenError) {
                logMsg('error', [err], diags) //日誌保留原錯誤(可含路徑)供排查, 其後附各失敗步驟與各警告之排錯行
            }
            pm.reject(toFixedErr(err)) //回傳值不帶路徑
        })

    return pm
}


export default WBackup
