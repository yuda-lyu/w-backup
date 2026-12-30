import path from 'path'
import ot from 'dayjs'
import get from 'lodash-es/get.js'
import isstr from 'wsemi/src/isstr.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
// import mZip from 'w-zip/src/mZip.mjs'
import m7z from 'w-zip/src/m7z.mjs'
import { keepFilesCore, getMainName, toMade } from './keepFiles.mjs'
import chk7z from './chk7z.mjs'
import getSrcReal from './getSrcReal.mjs'
import isRootFolder from './isRootFolder.mjs'
import { getBase, atPlace } from './atBase.mjs'
import { msgPwNul } from './chkParams.mjs'
import toFixedErr from './toFixedErr.mjs'


//isPre, 前綴須為字串, 且接上日期與副檔名後為單一檔名(各平台皆依Windows檔名規則): 含路徑分隔字元者會把壓縮檔寫到fdTar之外, 清理對象亦隨之改變
function isPre(v) {
    return isstr(v) && chkPath(`${v}20000101.7z`, 'pre', { segment: true }) === ''
}


/**
 * 把來源資料夾壓縮為備份資料夾內之「<pre><昨日YYYYMMDD>.7z」, 其後清理超過保留天數之舊備份; 當日備份檔已存在(含指向檔案之連結)則略過
 *
 * 壓縮未完成者不清理. 檔名與清理用同一個今日(執行跨過午夜者亦然), 且清理不刪本次產出之檔; 清理之資料夾即fdTar
 *
 * 設定物件給了而無效者(level除外)於來源檢查, 建立資料夾與壓縮之前reject, 不改用預設; 訊息不含傳入之值
 *
 * @param {String} fdSrc 輸入來源資料夾路徑字串, 為指向資料夾之連結(符號連結, junction)者壓縮其所指之資料夾(壓縮檔內最上層為所指處之名稱), 不是資料夾者reject
 * @param {String} fdTar 輸入備份儲存資料夾路徑字串, 不存在時建立, 可為指向資料夾之連結(壓縮與清理皆於所指處); 非非空字串, 含NUL, 或為磁碟根目錄與分享根(含經連結指到者)者reject'invalid fdTar: must ...'且不建立任何檔案或資料夾, 建立失敗者reject訊息為'failed to create fdTar'之Error(系統錯誤者帶code)且不壓縮
 * @param {Object} [opt={}] 輸入設定物件, 須為一般物件且只讀其自有屬性, 給了而非一般物件(含類別實例)者reject'invalid opt: must be a readable object'(undefined, null視為未給)
 * @param {String} [opt.pw=''] 輸入壓縮密碼字串, 未給(undefined, null)或空字串為不加密, 給了而非字串者reject且不建立任何檔案或資料夾
 * @param {Integer} [opt.level=1] 輸入壓縮程度整數0至9, 0為僅儲存, 其餘取預設
 * @param {Integer} [opt.dayLimit=365] 輸入保留天數正整數(可為十進位數字字串), 未給(undefined, null)取預設, 給了而無效(含0, 負數, 小數, Infinity, 空字串, 非十進位寫法如'0x10')者reject'invalid opt.dayLimit: must be a positive integer'
 * @param {String} [opt.format='YYYYMMDD'] 輸入清理用之檔名日期格式字串, 支援範圍同keepFiles; 不支援者壓縮照常, 清理失敗記於回傳之msg.keep
 * @param {String} [opt.pre=''] 輸入備份檔名前綴字串, 清理時只認以此起首者, 未給(undefined, null)為不帶前綴; 給了而非字串, 或接上日期與副檔名後不是單一檔名(含'/', '\\', ':', '*'等, 或為Windows保留名稱如'con.', 各平台皆同)者reject
 * @returns {Promise} 回傳Promise, resolve回傳{state:'success',msg:'skip'}或{state:'success',msg:{zip,keep}}(清理失敗記於keep), reject回傳固定錯誤訊息(不含傳入之值與路徑), Error(建立fdTar失敗, 或帶code之檔案系統錯誤), 或7z失敗時之輸出訊息
 */
let backupFolder = async(fdSrc, fdTar, opt = {}) => {

    //opt, 於任何讀寫檔之前判定: 密碼(不得改為不加密)與決定刪除範圍之鍵(dayLimit, pre, format)給了而無效, 或opt不可讀者拒絕, 不改用預設
    let pw = ''
    let dayLimit = 365
    let pre = ''
    let fmt = null
    let level = 1
    try {
        let rd = getOptReader('w-backup backupFolder', opt, { keys: ['pw', 'dayLimit', 'pre', 'format', 'level'] }) //依序先讀業務鍵, debug與funLog在後
        pw = rd.strict('pw', '', isstr, 'a string')
        dayLimit = rd.strictInt('dayLimit', 365, { min: 1 }, 'a positive integer')
        pre = rd.strict('pre', '', isPre, 'a string that makes a single file name (no path separators, no control characters or <>:"|?*, not a Windows reserved device name)')
        fmt = rd.strict('format', null, () => true, 'a readable string') //只擋讀取拋錯, 原值交keepFiles判定(未給取預設, 不支援者其清理失敗記於回傳之msg.keep)
        level = rd.int('level', 1, { min: 0, max: 9 }, 'an integer from 0 to 9') //0為僅儲存, 無效取預設1
    }
    catch (err) {
        return Promise.reject(err.message)
    }
    if (pw.includes('\0')) {
        return Promise.reject(msgPwNul)
    }

    //fdSrcReal, 來源為連結者取其所指處
    let fdSrcReal = getSrcReal(fdSrc, 'folder')
    if (fdSrcReal === '') {
        return Promise.reject('invalid fdSrc: must be an existing folder')
    }

    //check, fdTar為寫入與清理之目標: 無效者於建立任何資料夾或檔案之前拒絕(否則寫入'undefined/'等, 空字串即根目錄)
    let errTar = chkPath(fdTar, 'fdTar')
    if (errTar !== '') {
        return Promise.reject(errTar)
    }

    //fdTarAbs, 於呼叫當下轉為絕對路徑才接檔名: 'C:'為該磁碟之目前目錄, 直接接上'/<檔名>'即成磁碟根目錄
    let base = getBase()
    let fdTarAbs = atPlace(fdTar, base)
    if (fdTarAbs === '') {
        return Promise.reject(new Error('failed to create fdTar')) //無從定位者
    }
    fdTarAbs = path.resolve(fdTarAbs)

    //check, 其後之清理不得以磁碟根目錄或分享根為對象
    if (isRootFolder(fdTarAbs)) {
        return Promise.reject('invalid fdTar: must not be a root folder')
    }

    //fsCreateFolder, 已是資料夾(含指向資料夾之連結)即成功; 失敗以固定訊息(系統錯誤者帶code)拒絕, 不壓縮
    chkFsResult(fsCreateFolder(fdTarAbs, { followLink: true }), 'failed to create fdTar')

    //d, 本次呼叫只取一次現在, 檔名與清理共用
    let d = ot()

    //cDay
    let cDay = d.add(-1, 'day').format('YYYYMMDD')

    //fnTar
    let fnTar = `${pre}${cDay}.7z`

    //fpTarDay, 位置同直接相接者沿用所給之寫法(回傳之msg.zip含此路徑)
    let fpTarDay = path.join(fdTarAbs, fnTar)
    if (path.resolve(base, `${fdTar}/${fnTar}`) === fpTarDay) {
        fpTarDay = `${fdTar}/${fnTar}`
    }

    //check, 為指向檔案之連結者亦屬已存在
    if (fsIsFile(fpTarDay, { followLink: true })) {
        return {
            state: 'success',
            msg: 'skip',
        }
    }

    //optZip
    let optZip = {
        level,
        pw,
    }

    //zipFolder, 發生錯誤得報錯, 原生錯誤改固定詞彙
    let rZip = await m7z.zipFolder(fdSrcReal, fpTarDay, optZip)
        .catch((err) => Promise.reject(toFixedErr(err)))

    //chk7z, 未完成者不清理
    let err7z = chk7z(rZip).error
    if (err7z !== '') {
        return Promise.reject(err7z)
    }

    //made, 本次產出之檔, 清理時不刪; 須於此時登記
    let made = toMade(rZip.fpTar)

    //funParseFileName, 有前綴pre時僅認以pre起首者, 取其後之字串為日期; 不以pre起首者回傳''使其不被清理
    let funParseFileName = (fn) => {
        fn = getMainName(fn)
        if (pre === '') {
            return fn
        }
        return fn.startsWith(pre) ? fn.slice(pre.length) : ''
    }

    //keepFilesCore, 清理之資料夾即fdTar, 不由壓縮檔路徑反推; 發生錯誤儲存不報錯
    let rKeep = null
    await keepFilesCore(fdTar, dayLimit, { format: fmt, funParseFileName }, { base, today: d.format('YYYY-MM-DD'), mades: [made] })
        .then((res) => {
            rKeep = res
        })
        .catch((err) => {
            rKeep = err
        })

    //r
    let r = {
        state: 'success',
        msg: {
            zip: get(rZip, 'state', ''),
            keep: rKeep,
        },
    }
    // console.log('r', r)

    return r
}


export default backupFolder
