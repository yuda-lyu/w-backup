let wb = require('../dist/w-backup.umd.js')

let get = (v, i) => {
    let r = null
    try {
        r = v[i]
    }
    catch (err) {}
    return r
}

//argv, 第0個為nodejs, 第1個為compile.js, 之後才是參數
let argv = process.argv

//fpSetting
let fpSetting = get(argv, 2, null)

//check, 缺設定檔路徑即沒有備份: 同為失敗, 訊息印至stderr, 離開碼1
if (!fpSetting) {
    console.error('invalid file path for settings')
    process.exitCode = 1
}
else {
    wb(fpSetting)
        .then((msg) => {
            console.log(msg)
        })
        .catch((err) => {
            //任一步驟reject或拋錯: stderr印回傳之訊息(Error取訊息, 不印堆疊), 離開碼1
            let m = get(err, 'message')
            console.error(typeof m === 'string' && m !== '' ? m : err)
            process.exitCode = 1
        })
}


//Node內建單一執行檔(SEA)之主程式內無法require檔案, 故先用rollup編譯出dist/w-backup.umd.js, 再由compileBySea.mjs把dist內嵌至本檔(取代第1行之require)後打包
//第1行之寫法不可改, compileBySea.mjs以此行為取代依據
//node toolg/gDistRollup.mjs
//node toolg/compileBySea.mjs
