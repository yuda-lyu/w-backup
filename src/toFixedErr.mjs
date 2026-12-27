import isestr from 'wsemi/src/isestr.mjs'


//toFixedErr, 供回傳值(非日誌)使用, 使錯誤不帶路徑:
//- 帶字串code之Error: 訊息為wsemi之固定訊息('invalid <參數>: ...', 不含路徑)者保留訊息, 其餘(Node原生錯誤等)改固定詞彙加錯誤碼; 皆只帶code
//- 不帶字串code而有leftovers(w-zip附加之殘留項目絕對路徑)之Error: 只留訊息
//- w-zip之unzip把原生錯誤轉成之字串('Error: CODE: ...'): 改固定詞彙加錯誤碼
//- 其餘(固定訊息字串, 外部程式之輸出, 不帶字串code之拋出值)原樣回傳
//本函數不得拋錯: 呼叫處在主流程之catch內, 拋錯會使回傳之Promise永不落定
function toFixedErr(err) {
    try {

        if (err instanceof Error) {
            let { code, message } = err

            //帶錯誤碼
            if (isestr(code)) {
                let e = new Error(/^invalid [^\s:]+: /.test(message) ? message : `operation failed (code ${code})`)
                e.code = code
                return e
            }

            //殘留項目之路徑只寫日誌
            if (err.leftovers !== undefined) {
                return new Error(message)
            }

        }

        //原生錯誤之字串形式
        if (isestr(err)) {
            let m = /^Error: ([A-Z0-9_]+): /.exec(err)
            if (m !== null) {
                return `operation failed (code ${m[1]})`
            }
        }

    }
    catch (errRead) {} //讀取拋錯之值(已撤銷之Proxy等)原樣回傳

    return err
}


export default toFixedErr
