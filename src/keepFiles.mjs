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
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsGetFilesInFolder from 'wsemi/src/fsGetFilesInFolder.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'
import getSrcReal from './getSrcReal.mjs'
import isRootFolder, { isRootPath } from './isRootFolder.mjs'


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


//acceptPromise, funParseFileName須同步回傳字串; 誤給非同步函數者, 其Promise無人接住而拒絕時會使宿主行程結束, 故標記為已處理
function acceptPromise(v) {
    new Promise((resolve) => resolve(v)).catch(() => {})
}


//genIsMade, 產生「是否為fps所列之檔」之判定(fps為同一次執行先前步驟所產出者之絕對路徑): 檔名相同(不分大小寫)且實際位置相同, 位置取不到者亦視為是(寧可不刪)
function genIsMade(fps) {
    let ms = fps.map((fp) => ({ fp, name: path.basename(fp).toLowerCase() }))
    return (v) => {
        let real = null
        return ms.some((m) => {
            if (m.name !== v.name.toLowerCase()) {
                return false
            }
            real = real ?? fsRealPath(v.path)
            let r = fsRealPath(m.fp)
            return real === null || r === null || r === real
        })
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


//keepFilesCore, keepFiles之本體; inner為套件內部呼叫者所給:
//  base: 相對路徑之起點, 未給者為目前工作目錄
//  today: 今日之'YYYY-MM-DD', 使檔名與清理用同一日(執行跨過午夜者亦然), 未給者取現在
//  nameNew: 本次剛產出之檔名, 不論其日期皆不刪
//  fpsMade: 陣列, 同一次執行先前步驟所產出之檔之絕對路徑, 不論其日期皆不刪
//  deleteErrors: 陣列, 刪除失敗之完整路徑與原生錯誤另推入之, 供WBackup寫日誌(回傳值不帶路徑)
export async function keepFilesCore(fdSrc, dayLimit, opt, inner = {}) {
    let { base = '', today = ot().format('YYYY-MM-DD'), nameNew = null, fpsMade = [], deleteErrors = [] } = inner

    //check fdSrc, 非非空字串者以固定訊息拒絕, 不回顯值
    if (!isestr(fdSrc)) {
        return Promise.reject('invalid src: must be a non-empty string')
    }

    //check, 磁碟根目錄與分享根不清理: 依寫法即可知者先拒絕(不連線), 經連結指到者於取得實際路徑後拒絕
    let msgRoot = 'invalid src: must not be a root folder'
    let fdAbs = path.resolve(base, fdSrc)
    if (isRootPath(fdAbs)) {
        return Promise.reject(msgRoot)
    }

    //fdReal, 列舉與刪除用之路徑: 資料夾為連結者取其所指處
    let fdReal = getSrcReal(fdAbs, 'folder')
    if (fdReal === '') {
        return Promise.reject('invalid src: must be an existing folder')
    }
    if (isRootFolder(fdReal)) {
        return Promise.reject(msgRoot)
    }

    //check, 決定刪除範圍之參數: 給了而無效者拒絕, 不改用預設或他種進位之解讀
    if (!iseint(dayLimit, { min: 1 })) {
        return Promise.reject('invalid dayLimit: must be a positive integer')
    }
    dayLimit = Number(dayLimit)

    //opt, 其鍵皆決定刪除範圍: opt不可讀, 鍵讀取拋錯, 或給了而無效者拒絕
    let fmt = null
    let funParseFileName = null
    try {
        let rd = getOptReader('w-backup keepFiles', opt, { keys: ['format', 'funParseFileName'] }) //依序先讀業務鍵, debug與funLog在後
        fmt = rd.strict('format', null, () => true, 'a readable string') //只擋讀取拋錯, 內容於下方判定
        funParseFileName = rd.strict('funParseFileName', null, isfun, 'a function')
    }
    catch (err) {
        return Promise.reject(err.message)
    }

    //fmt, 給了而不支援者拒絕而非改用預設: 清理為刪除操作, 改用預設即依使用者未指定之格式刪檔
    if (fmt === null || fmt === '') {
        fmt = 'YYYYMMDD'
    }
    let cf = isestr(fmt) ? compileFormat(fmt) : null
    if (cf === null) {
        return Promise.reject('invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators')
    }

    //vfps, 僅列舉fdReal下第1層之檔案, 不進入子資料夾(opt.levelLimit未給會窮舉全部層級, 故須明給1)
    let vfps = fsGetFilesInFolder(fdReal, { levelLimit: 1 })
    // console.log('vfps', vfps)

    //msToday, 以曆日差判定: 'YYYY-MM-DD'由Date.parse一律視為UTC, 相減無時區與夏令時間之誤差
    let msToday = Date.parse(today)

    //isMade
    let isMade = genIsMade(fpsMade)

    //each
    let errs = []
    each(vfps, (v) => {

        //fnt
        let fnt = ''
        if (funParseFileName !== null) {
            fnt = funParseFileName(v.name)
            if (!isestr(fnt)) {
                acceptPromise(fnt)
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
        if (i <= dayLimit || v.name === nameNew || isMade(v)) {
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
