import path from 'path'


//getBase, 呼叫當下之工作目錄, 供其後各步驟定位相對路徑; 取不到(該資料夾已不存在)者回傳'', 只影響相對路徑
function getBase() {
    try {
        return process.cwd()
    }
    catch (err) {
        return ''
    }
}


//atBase, 路徑p依呼叫當下之工作目錄base所指之位置: 工作目錄未改變, 或p為絕對路徑者原字串照用; 執行中已改變者接上base, 仍保留p之寫法(尾端分隔字元等由依賴元件判定)
//  'C:'等只有磁碟代號者為該磁碟之目前目錄, 不可直接接上字串, 故以絕對路徑代之
function atBase(p, base) {
    let abs = path.resolve(base, p)
    if (path.resolve(p) === abs) {
        return p
    }
    let c = `${base}${path.sep}${p}`
    return path.resolve(c) === abs ? c : abs
}


export { getBase }
export default atBase
