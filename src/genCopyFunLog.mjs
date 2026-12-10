//toCopyVal, 排錯欄位之值: 未給(undefined, null)為null, 其餘轉字串, 讀取或轉換拋錯為'(unreadable)'; 不得拋錯
function toCopyVal(read) {
    try {
        let v = read()
        if (v === undefined || v === null) {
            return null
        }
        return String(v)
    }
    catch (err) {
        return '(unreadable)'
    }
}


//genCopyFunLog, 產生交給wsemi fsCopyFolder之opt.funLog, 失敗處之診斷推入list, 供錯誤日誌之排錯行(copyErrors), 回傳值不受影響
//  wsemi於原生錯誤被改為固定詞彙時以(label, safe, detail)呼叫(每次失敗一次; 固定訊息之失敗與成功不呼叫), detail為{ rel, err }: rel為出錯處自來源起以'/'串接之相對路徑(來源本身與事前核對為''), err為原錯誤之遮罩副本(其path、dest與訊息內之路徑已為***)
//  推入{ rel, code, message }; 不得拋錯而影響備份流程: 各欄讀取拋錯為'(unreadable)', 整筆仍失敗(如list不可推入)即略過
function genCopyFunLog(list) {
    return (label, safe, detail) => {
        try {
            list.push({
                rel: toCopyVal(() => detail.rel),
                code: toCopyVal(() => detail.err.code),
                message: toCopyVal(() => detail.err.message),
            })
        }
        catch (err) {} //收集失敗即略過
    }
}


export default genCopyFunLog
