import fs from 'fs'
import path from 'path'
import ot from 'dayjs'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import join from 'lodash-es/join.js'
import escapeRegExp from 'lodash-es/escapeRegExp.js'
import cint from 'wsemi/src/cint.mjs'
import isday from 'wsemi/src/isday.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import ispint from 'wsemi/src/ispint.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import fsGetFilesInFolder from 'wsemi/src/fsGetFilesInFolder.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'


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
 * @param {String} fdSrc 輸入資料夾路徑字串
 * @param {Number} dayLimit 輸入保留天數正整數, 檔名日期距今超過此天數者刪除
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.format='YYYYMMDD'] 輸入檔名日期格式字串, 未給(undefined, null, 空字串)取預設, 給了而不支援者reject
 * @param {Function} [opt.funParseFileName] 輸入由檔名取出日期字串之函數, 未給則取去除最後一段副檔名之主名
 * @returns {Promise} 回傳Promise, resolve回傳成功訊息, reject回傳固定錯誤訊息(不含傳入之路徑), 或以', '串接之不符格式之檔名與刪除失敗之檔名及錯誤碼
 */
async function keepFiles(fdSrc, dayLimit, opt = {}) {
    return keepFilesCore(fdSrc, dayLimit, opt)
}


//keepFilesCore, keepFiles之本體; deleteErrors給陣列者, 刪除失敗之完整路徑與原生錯誤另推入之, 供WBackup寫日誌(回傳值不帶路徑)
export async function keepFilesCore(fdSrc, dayLimit, opt, deleteErrors) {

    //check fdSrc, 非非空字串者以固定訊息拒絕, 不回顯值
    if (!isestr(fdSrc)) {
        return Promise.reject('invalid src')
    }
    if (!fsIsFolder(fdSrc)) {
        return Promise.reject('invalid src: must be an existing folder')
    }

    //check
    if (!ispint(dayLimit)) {
        return Promise.reject('invalid dayLimit')
    }
    dayLimit = cint(dayLimit)

    //fmt, 給了而不支援者拒絕而非改用預設: 清理為刪除操作, 改用預設即依使用者未指定之格式刪檔
    let fmt = get(opt, 'format', null)
    if (fmt === null || fmt === '') {
        fmt = 'YYYYMMDD'
    }
    let cf = isestr(fmt) ? compileFormat(fmt) : null
    if (cf === null) {
        return Promise.reject('invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators')
    }

    //funParseFileName
    let funParseFileName = get(opt, 'funParseFileName')

    //vfps, 僅列舉fdSrc下第1層之檔案, 不進入子資料夾(opt.levelLimit未給會窮舉全部層級, 故須明給1)
    let vfps = fsGetFilesInFolder(fdSrc, { levelLimit: 1 })
    // console.log('vfps', vfps)

    //msToday, 以曆日差判定: 'YYYY-MM-DD'由Date.parse一律視為UTC, 相減無時區與夏令時間之誤差
    let msToday = Date.parse(ot().format('YYYY-MM-DD'))

    //each
    let errs = []
    each(vfps, (v) => {

        //fnt
        let fnt = ''
        if (isfun(funParseFileName)) {
            fnt = funParseFileName(v.name)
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

        //check
        if (i <= dayLimit) {
            return true //跳出換下一個
        }

        //unlinkSync
        try {
            fs.unlinkSync(v.path)
            // console.log('delete: ' + v.path)
        }
        catch (err) {
            errs.push(`failed to delete file[${v.name}] (code ${err.code})`) //只帶檔名與錯誤碼, 原生訊息含路徑
            if (Array.isArray(deleteErrors)) {
                let de = { path: path.resolve(v.path), code: err.code }
                try {
                    de.message = err.message
                }
                catch (errDiag) {
                    de.message = '(unreadable)' //原生錯誤之訊息取不到, 不得中止清理與改變回傳值
                }
                deleteErrors.push(de)
            }
        }

    })

    //check
    if (errs.length > 0) {
        return Promise.reject(join(errs, ', '))
    }

    return 'done: ' + fdSrc
}


export default keepFiles
