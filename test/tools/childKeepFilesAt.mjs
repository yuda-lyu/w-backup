import keepFiles from '../../src/keepFiles.mjs'
import withNow from './withNow.mjs'


//子行程用: 於環境變數TZ指定之時區, 固定本地時刻後執行keepFiles, 供驗證「今日」取本地曆日
//argv: 資料夾, 保留天數, 本地日期YYYY-MM-DD, 時, 分
//stdout: 一行JSON { offset } (該時刻之getTimezoneOffset, 供父行程確認TZ確已生效)


let [fd, dayLimit, cDay, hour, minute] = process.argv.slice(2)

let offset = await withNow(cDay, async() => {
    await keepFiles(fd, Number(dayLimit))
    return new Date().getTimezoneOffset()
}, { hour: Number(hour), minute: Number(minute) })

process.stdout.write(JSON.stringify({ offset }))
