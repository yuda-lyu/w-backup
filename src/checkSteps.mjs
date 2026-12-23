import get from 'lodash-es/get.js'
import map from 'lodash-es/map.js'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'


//stepKeys, 各步驟(func之值)可用之鍵, 本套件之唯一定義處; README〈各步驟可用之鍵〉之表須與之一致(由測試比對)
//  以Map查詢: func為'constructor'等原型上之名稱, 或轉字串後才同名者(如['zipFile'])不得視為認得
//  keepFiles之fileType不生效而由WBackup加警告, 故仍列為可用
let stepKeys = new Map([
    ['zipFile', ['func', 'src', 'tar', 'level', 'pw']],
    ['zipFolder', ['func', 'src', 'tar', 'level', 'pw']],
    ['unzip', ['func', 'src', 'tar']],
    ['copyFile', ['func', 'src', 'tar']],
    ['copyFolder', ['func', 'src', 'tar']],
    ['keepFiles', ['func', 'src', 'dayLimit', 'format', 'fileType']],
])


//settingsStepKeys, 設定步驟可用之鍵
let settingsStepKeys = ['settings']


//settingsKeys, settings物件內可用之鍵; 出現其他鍵者不中止備份, 由WBackup加警告
let settingsKeys = ['logFd', 'logWhenSuccess', 'logWhenError', 'path7zexe']


//checkStep, 檢查一個步驟, 回傳執行用之{ v, stepNo, step, settings, func }; 不合者另有error(固定訊息, 或存取器拋出之值)與failed為true, 鍵不合者再有keys(未宣告之鍵名)
//  settings與func各只讀一次, 執行時須用此處讀得之值, 不另讀步驟(存取器第2次可能回另一值)
//  settings給了(非undefined, null)即為設定步驟, 否則依func; 鍵名只看自有可列舉之字串鍵, 出現即算(不看其值, 亦不讀其值)
function checkStep(v, stepNo) {
    let t = { v, stepNo, step: null, settings: null, func: null }
    let fail = (error, r = {}) => ({ ...t, failed: true, error, ...r })
    if (!isPlainObj(v)) {
        return fail('invalid step: must be a plain object')
    }
    try {
        let keys = settingsStepKeys
        t.step = 'settings'
        t.settings = get(v, 'settings', null)
        if (t.settings === null) {
            t.step = null
            t.func = get(v, 'func', null)
            t.step = t.func
            keys = stepKeys.get(t.func)
        }
        if (keys === undefined) {
            return fail('invalid func')
        }
        let ks = Object.keys(v).filter((k) => !keys.includes(k))
        if (ks.length > 0) {
            return fail('invalid key of step', { keys: ks })
        }
    }
    catch (err) {
        return fail(err)
    }
    return t
}


//checkSteps, 執行前檢查全部步驟, 依序回傳各步驟之checkStep結果; stepNo為第幾步(自1起)
function checkSteps(s) {
    return map(s, (v, i) => checkStep(v, i + 1))
}


export { stepKeys, settingsStepKeys, settingsKeys }
export default checkSteps
