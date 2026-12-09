import isestr from 'wsemi/src/isestr.mjs'


//toFixedErr, 供回傳值(非日誌)使用, 使錯誤不帶路徑: 帶字串code之Error(Node原生錯誤)改固定詞彙加錯誤碼; w-zip之unzip把原生錯誤轉成之字串('Error: CODE: ...')同樣處理; 其餘(固定訊息字串, 外部程式之輸出, 不帶字串code之拋出值)原樣回傳
//本函數不得拋錯: 呼叫處在主流程之catch內, 拋錯會使回傳之Promise永不落定
function toFixedErr(err) {
    try {

        //原生錯誤
        if (err instanceof Error && isestr(err.code)) {
            let e = new Error(`operation failed (code ${err.code})`)
            e.code = err.code
            return e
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
