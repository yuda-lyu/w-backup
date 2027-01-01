import fs from 'fs'
import path from 'path'
import ot from 'dayjs'
import each from 'lodash-es/each.js'
import join from 'lodash-es/join.js'
import escapeRegExp from 'lodash-es/escapeRegExp.js'
import isday from 'wsemi/src/isday.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import foldFileName from 'wsemi/src/foldFileName.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsGetFilesInFolder from 'wsemi/src/fsGetFilesInFolder.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'
import getSrcReal, { getMsgNoSrc } from './getSrcReal.mjs'
import isRootFolder, { isRootPath } from './isRootFolder.mjs'
import atBase, { getBase, hasUp, atPlace } from './atBase.mjs'


//tokens, format支援之token, 依序比對故YYYY須先於YY; digits為檔名中對應之位數
let tokens = [
    { token: 'YYYY', key: 'year', digits: 4 },
    { token: 'YY', key: 'year', digits: 2 },
    { token: 'MM', key: 'month', digits: 2 },
    { token: 'DD', key: 'day', digits: 2 },
]


//getMainName, 取檔名去除最後一段副檔名之主名, 句點後無字元者(如'20000101.')不去除
//只處理檔名, 不做路徑分割: wsemi之getFileTrueName為路徑函數, 會在反斜線處切割(POSIX之檔名可含反斜線), 用於清理會刪到非日期檔
export function getMainName(name) {
    return name.replace(/\.[^.]+$/, '')
}


//toMade, 登記一個剛產出之檔fp(實際產出者之絕對路徑, 不是設定所給之目標): real為其實際位置(取不到為null), name為其檔名之比對鍵(wsemi之foldFileName, 不分大小寫; 整串轉小寫者對希臘字母Σ依其位置得不同結果, 同一檔會被當成兩檔)
//  須於產出之當下呼叫: 其後之步驟可能搬動或刪除該檔, 清理時已取不到
export function toMade(fp) {
    let real = fsRealPath(fp)
    return { real, name: foldFileName(path.basename(real ?? fp)) }
}


//genIsMade, 產生「是否為本次執行所產出之檔」之判定(mades為各產出檔之toMade結果): 實際位置相同者為是, 不看檔名; 任一方之位置取不到者改比檔名(不分大小寫), 寧可不刪
function genIsMade(mades) {
    return (v) => {
        let real = fsRealPath(v.path)
        return mades.some((m) => real === null || m.real === null ? m.name === foldFileName(v.name) : m.real === real)
    }
}


//compileFormat, 把format轉為比對整個檔名主名之正規式與欄位順序, 不支援之format回傳null
//年月日須各恰一次; token以外之字元只可為分隔字元, 英文字母(含全形), 數字(含各種數字字元), []與路徑分隔字元皆不支援(避免其他日期樣式token被當成字面文字)
function compileFormat(fmt) {
    if (/[\p{N}Ａ-Ｚａ-ｚ]/u.test(fmt)) {
        return null
    }
    let src = ''
    let keys = []
    let i = 0
    while (i < fmt.length) {
        let t = tokens.find((v) => fmt.startsWith(v.token, i))
        if (t) {
            src += `(\\d{${t.digits}})`
            keys.push(t.key)
            i += t.token.length
            continue
        }
        let c = fmt[i]
        if (/[A-Za-z[\]\\/]/.test(c)) {
            return null
        }
        src += escapeRegExp(c)
        i++
    }
    let ok = ['year', 'month', 'day'].every((k) => keys.filter((v) => v === k).length === 1)
    if (!ok) {
        return null
    }
    return { reg: new RegExp(`^${src}$`), keys }
}


//parseDay, 依format解析檔名主名, 回傳'YYYY-MM-DD'; 不完全符合format或日期無效者回傳''
function parseDay(fnt, cf) {
    let m = isestr(fnt) ? cf.reg.exec(fnt) : null
    if (m === null) {
        return ''
    }
    let o = {}
    cf.keys.forEach((k, i) => {
        o[k] = m[i + 1]
    })
    let year = o.year.length === 2 ? `20${o.year}` : o.year //兩位數年一律視為20YY
    let cDay = `${year}-${o.month}-${o.day}`
    return isday(cDay) ? cDay : ''
}


/**
 * 清理資料夾第1層中檔名日期超過保留天數之檔案
 *
 * 只刪除「檔名(去除最後一段副檔名)完全符合format, 解析出之日期有效, 且距今超過dayLimit天」者; 不符format, 日期無效(如2月31日), 未來日期者一律保留, 子資料夾不處理
 *
 * format支援之token為YYYY, YY(視為20YY), MM, DD, 年月日須各恰一次, 其餘字元只可為分隔字元(不可含英文字母(含全形), 數字(含各種數字字元), [ ]與路徑分隔字元)
 *
 * 不依副檔名篩選; 參數給了而無效者一律於列舉與刪除之前reject, 不改用預設
 *
 * @param {String} fdSrc 輸入資料夾路徑字串, 為指向資料夾之連結(符號連結, junction)者清理其所指之資料夾; 為磁碟根目錄或分享根(含經連結指到者)者reject'invalid src: must not be a root folder'
 * @param {Integer} dayLimit 輸入保留天數正整數(可為十進位數字字串), 檔名日期距今超過此天數者刪除; 未給或無效(含0, 負數, 小數, Infinity, 非十進位寫法如'0x10')者reject'invalid dayLimit: must be a positive integer'
 * @param {Object} [opt={}] 輸入設定物件, 須為一般物件且只讀其自有屬性, 給了而非一般物件(含類別實例)者reject'invalid opt: must be a readable object'(undefined, null視為未給)
 * @param {String} [opt.format='YYYYMMDD'] 輸入檔名日期格式字串, 未給(undefined, null, 空字串)取預設, 給了而不支援者reject
 * @param {Function} [opt.funParseFileName] 輸入由檔名取出日期字串之同步函數, 未給(undefined, null)則取去除最後一段副檔名之主名, 給了而非函數者reject; 回傳非字串(含Promise)者該檔不刪, 並列入reject之訊息
 * @returns {Promise} 回傳Promise, resolve回傳成功訊息, reject回傳固定錯誤訊息(不含傳入之路徑), 或以', '串接之不符格式之檔名與刪除失敗之檔名及錯誤碼
 */
async function keepFiles(fdSrc, dayLimit, opt = {}) {
    return keepFilesCore(fdSrc, dayLimit, opt)
}


//msgRoot, 清理對象為磁碟根目錄或分享根時之固定訊息
let msgRoot = 'invalid src: must not be a root folder'


//chkFdSrc, 清理對象中只看參數即知不合者, 回傳固定訊息(不回顯值), 合者回傳空字串; 是否存在, 是否經連結指到根目錄者(含posix之路徑含'..'者)於keepFilesCore判定
function chkFdSrc(fdSrc, base) {
    if (!isestr(fdSrc)) {
        return 'invalid src: must be a non-empty string'
    }
    let fd = atBase(fdSrc, base)
    if (fd === '') {
        return getMsgNoSrc('folder') //取不到工作目錄之相對路徑, 視同不存在
    }
    if (!hasUp(fd) && isRootPath(fd)) {
        return msgRoot
    }
    return fd.includes('\0') ? getMsgNoSrc('folder') : '' //含NUL者不可能存在
}


//parseKeepOpt, 決定刪除範圍之參數: 給了而無效者拒絕, 不改用預設或他種進位之解讀; 回傳{ error }(固定訊息), 皆合者error為空字串而另有轉換後之各值
function parseKeepOpt(dayLimit, opt) {

    //dayLimit
    if (!iseint(dayLimit, { min: 1 })) {
        return { error: 'invalid dayLimit: must be a positive integer' }
    }

    //opt, 其鍵皆決定刪除範圍: opt不可讀, 鍵讀取拋錯, 或給了而無效者拒絕
    let fmt = null
    let funParseFileName = null
    try {
        let rd = getOptReader('w-backup keepFiles', opt, { keys: ['format', 'funParseFileName'] }) //依序先讀業務鍵, debug與funLog在後
        fmt = rd.strict('format', null, () => true, 'a readable string') //只擋讀取拋錯, 內容於下方判定
        funParseFileName = rd.strict('funParseFileName', null, isfun, 'a function')
    }
    catch (err) {
        return { error: err.message }
    }

    //fmt, 給了而不支援者拒絕而非改用預設: 清理為刪除操作, 改用預設即依使用者未指定之格式刪檔
    if (fmt === null || fmt === '') {
        fmt = 'YYYYMMDD'
    }
    let cf = isestr(fmt) ? compileFormat(fmt) : null
    if (cf === null) {
        return { error: 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators' }
    }

    return { error: '', nLimit: Number(dayLimit), funParseFileName, cf }
}


//chkKeepParams, 清理之參數中只看參數即知不合者之唯一判定處, 供keepFilesCore與WBackup之執行前檢查共用: 回傳{ errSrc, errOpt, ...轉換後之各值 }, 兩訊息為空字串即皆合
export function chkKeepParams(fdSrc, dayLimit, opt, base) {
    let { error, ...r } = parseKeepOpt(dayLimit, opt)
    return { errSrc: chkFdSrc(fdSrc, base), errOpt: error, ...r }
}


//keepFilesCore, keepFiles之本體; inner為套件內部呼叫者所給:
//  base: 相對路徑之起點, 未給者為目前工作目錄
//  today: 今日之'YYYY-MM-DD', 使檔名與清理用同一日(執行跨過午夜者亦然), 未給者取現在
//  mades: 陣列, 本次執行先前所產出之檔之toMade結果, 不論其日期皆不刪
//  deleteErrors: 陣列, 刪除失敗之完整路徑與原生錯誤另推入之, 供WBackup寫日誌(回傳值不帶路徑)
export async function keepFilesCore(fdSrc, dayLimit, opt, inner = {}) {
    let { base = getBase(), today = ot().format('YYYY-MM-DD'), mades = [], deleteErrors = [] } = inner

    //chkKeepParams, 資料夾只看參數即知不合者先拒絕(根目錄不連線); dayLimit與opt不合者仍先回報資料夾本身之問題
    let { errSrc, errOpt, nLimit, funParseFileName, cf } = chkKeepParams(fdSrc, dayLimit, opt, base)
    if (errSrc !== '') {
        return Promise.reject(errSrc)
    }

    //fdReal, 列舉與刪除用之路徑: 資料夾為連結者取其所指處
    let fd = atPlace(fdSrc, base)
    let fdReal = fd === '' ? '' : getSrcReal(path.resolve(fd), 'folder')
    if (fdReal === '') {
        return Promise.reject(getMsgNoSrc('folder'))
    }

    //check, 磁碟根目錄與分享根不清理, 含經連結指到者
    if (isRootFolder(fdReal)) {
        return Promise.reject(msgRoot)
    }

    //check, 決定刪除範圍之參數
    if (errOpt !== '') {
        return Promise.reject(errOpt)
    }

    //vfps, 僅列舉fdReal下第1層之檔案, 不進入子資料夾(opt.levelLimit未給會窮舉全部層級, 故須明給1)
    let vfps = fsGetFilesInFolder(fdReal, { levelLimit: 1 })
    // console.log('vfps', vfps)

    //msToday, 以曆日差判定: 'YYYY-MM-DD'由Date.parse一律視為UTC, 相減無時區與夏令時間之誤差
    let msToday = Date.parse(today)

    //isMade
    let isMade = genIsMade(mades)

    //each
    let errs = []
    each(vfps, (v) => {

        //fnt
        let fnt = ''
        if (funParseFileName !== null) {
            fnt = funParseFileName(v.name)
            if (!isestr(fnt)) {
                pm2resolve(() => fnt)() //須同步回傳字串; 誤給非同步函數者, 其Promise無人接住而拒絕時會使宿主行程結束, 故收下其成敗而不等待
            }
        }
        else {
            fnt = getMainName(v.name)
        }
        // console.log('fnt', fnt)

        //cDay
        let cDay = parseDay(fnt, cf)

        //check
        if (cDay === '') {
            errs.push(`invalid fnt[${isestr(fnt) ? fnt : v.name}]`)
            return true //跳出換下一個
        }

        //diff
        let i = (msToday - Date.parse(cDay)) / 86400000
        // console.log('diff', i)

        //check, 本次剛產出之檔不刪: 其日期依format解讀後可能為逾期(如檔名為年月日而format為年日月), 或產出後已跨過午夜
        if (i <= nLimit || isMade(v)) {
            return true //跳出換下一個
        }

        //unlinkSync
        try {
            fs.unlinkSync(v.path)
            // console.log('delete: ' + v.path)
        }
        catch (err) {
            errs.push(`failed to delete file[${v.name}] (code ${err.code})`) //只帶檔名與錯誤碼, 原生訊息含路徑
            let de = { path: path.resolve(v.path), code: err.code }
            try {
                de.message = err.message
            }
            catch (errDiag) {
                de.message = '(unreadable)' //原生錯誤之訊息取不到, 不得中止清理與改變回傳值
            }
            deleteErrors.push(de)
        }

    })

    //check
    if (errs.length > 0) {
        return Promise.reject(join(errs, ', '))
    }

    return 'done: ' + fdSrc
}


export default keepFiles
