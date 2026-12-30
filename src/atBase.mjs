import path from 'path'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'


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
//  base為''(取不到工作目錄)而p為相對路徑者無從定位, 回傳''; 不得改以其後之工作目錄代之
function atBase(p, base) {
    if (base === '') {
        return path.isAbsolute(p) ? p : ''
    }
    let abs = path.resolve(base, p)
    let now = getBase()
    if (now !== '' && path.resolve(now, p) === abs) {
        return p
    }
    let c = `${base}${path.sep}${p}`
    return path.resolve(c) === abs ? c : abs
}


//hasUp, posix之路徑於某資料夾名稱之後接'..'者, 以該資料夾之實際位置起算(可為連結), 只看寫法無從得知其位置; 開頭之各個'..'以工作目錄起算(取得者即實際位置), 不在此列; Windows於開啟前即依寫法消去'..'
function hasUp(p) {
    let ss = p.split('/').filter((s) => s !== '' && s !== '.')
    return process.platform !== 'win32' && ss.some((s, i) => s === '..' && i > 0 && ss[i - 1] !== '..')
}


//atPlace, 路徑p實際所指之位置, 供讀寫與刪除: 定位同atBase, posix之路徑含'..'者另把最後一個'..'(含)以前換成作業系統所開啟之處, 使壓縮, 複製與清理不論其內如何組路徑皆為同一處
//  其後各段照所給之寫法(目標本身為連結者由依賴元件判定); 取不到實際位置者(循環之連結, 無權限)回傳'', 同無從定位
function atPlace(p, base) {
    let r = atBase(p, base)
    if (!hasUp(r)) {
        return r
    }
    let [, up, rest = ''] = /^(.*\/\.\.)(\/.*)?$/s.exec(path.isAbsolute(r) ? r : `${base}/${r}`)
    let real = fsRealPath(up)
    return real === null ? '' : path.join(real, rest)
}


export { getBase, hasUp, atPlace }
export default atBase
