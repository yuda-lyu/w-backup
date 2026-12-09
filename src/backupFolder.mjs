import ot from 'dayjs'
import get from 'lodash-es/get.js'
import cint from 'wsemi/src/cint.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import ispint from 'wsemi/src/ispint.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getPathParent from 'wsemi/src/getPathParent.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
// import mZip from 'w-zip/src/mZip.mjs'
import m7z from 'w-zip/src/m7z.mjs'
import keepFiles, { getMainName } from './keepFiles.mjs'
import toFixedErr from './toFixedErr.mjs'


/**
 * 把來源資料夾壓縮為備份資料夾內之「<pre><昨日YYYYMMDD>.7z」, 其後清理超過保留天數之舊備份; 當日備份檔已存在則略過
 *
 * @param {String} fdSrc 輸入來源資料夾路徑字串, 不是資料夾者reject
 * @param {String} fdTar 輸入備份儲存資料夾路徑字串, 不存在時建立; 非非空字串者reject'invalid fdTar: must be a non-empty string'且不建立任何檔案或資料夾
 * @param {Object} [opt={}] 輸入設定物件, 須為一般物件, 給了而非一般物件者reject(undefined, null視為未給)
 * @param {String} [opt.pw=''] 輸入壓縮密碼字串, 未給(undefined, null)或空字串為不加密, 給了而非字串者reject且不建立任何檔案或資料夾
 * @param {Integer} [opt.level=1] 輸入壓縮程度整數0至9, 0為僅儲存, 其餘取預設
 * @param {Number} [opt.dayLimit=365] 輸入保留天數正整數, 其餘取預設
 * @param {String} [opt.format='YYYYMMDD'] 輸入清理用之檔名日期格式字串, 支援範圍同keepFiles
 * @param {String} [opt.pre=''] 輸入備份檔名前綴字串, 清理時只認以此起首者
 * @returns {Promise} 回傳Promise, resolve回傳{state:'success',msg:'skip'}或{state:'success',msg:{zip,keep}}(清理失敗記於keep), reject回傳固定錯誤訊息(不含傳入之值與路徑), 帶code之錯誤, 或7z之輸出訊息
 */
let backupFolder = async(fdSrc, fdTar, opt = {}) => {

    //pw, 安全相關之鍵: 於任何讀寫檔之前判定, 給了而非字串(或opt不可讀)者拒絕而非改為不加密
    let pw = ''
    try {
        pw = getOptReader('w-backup backupFolder', opt).strict('pw', '', isstr, 'a string')
    }
    catch (err) {
        return Promise.reject(err.message)
    }

    //check
    if (!fsIsFolder(fdSrc)) {
        return Promise.reject('invalid fdSrc: must be an existing folder')
    }

    //check, fdTar為寫入與清理之目標: 非非空字串者於建立任何資料夾或檔案之前拒絕(否則寫入'undefined/'等, 空字串即根目錄)
    if (!isestr(fdTar)) {
        return Promise.reject('invalid fdTar: must be a non-empty string')
    }

    //check
    if (!fsIsFolder(fdTar)) {
        fsCreateFolder(fdTar)
    }

    //level, 0~9之整數(0為僅儲存), 其餘取預設1
    let level = get(opt, 'level', 1)
    level = iseint(level, { min: 0, max: 9 }) ? Number(level) : 1

    //dayLimit
    let dayLimit = get(opt, 'dayLimit', null)
    if (!ispint(dayLimit)) {
        dayLimit = 365
    }
    dayLimit = cint(dayLimit)

    //format, 原值交keepFiles判定(未給取預設, 不支援者其清理失敗記於回傳之msg.keep)
    let fmt = get(opt, 'format', null)

    //pre
    let pre = get(opt, 'pre', '')
    if (!isestr(pre)) {
        pre = ''
    }

    //d
    let d = ot()

    //cDay
    let cDay = d.add(-1, 'day').format('YYYYMMDD')

    //fnTar
    let fnTar = `${pre}${cDay}.7z`

    //fdTarDay
    let fdTarDay = `${fdTar}/${fnTar}`

    //check
    if (fsIsFile(fdTarDay)) {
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
    let rZip = await m7z.zipFolder(fdSrc, fdTarDay, optZip)
        .catch((err) => Promise.reject(toFixedErr(err)))

    //funParseFileName, 有前綴pre時僅認以pre起首者, 取其後之字串為日期; 不以pre起首者回傳''使其不被清理
    let funParseFileName = (fn) => {
        fn = getMainName(fn)
        if (pre === '') {
            return fn
        }
        return fn.startsWith(pre) ? fn.slice(pre.length) : ''
    }

    //keepFiles, 發生錯誤儲存不報錯
    let rKeep = null
    await keepFiles(getPathParent(fdTarDay), dayLimit, { format: fmt, funParseFileName })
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
