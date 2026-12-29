import path from 'path'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'


//isRootPath, 只依寫法判定是否為磁碟根目錄或分享根, 不觸及檔案系統
//  '\\?\C:\'等經path.resolve後即為其root; '\\?\UNC\<伺服器>\<分享>'之root不含伺服器與分享, 故另行比對
function isRootPath(p) {
    let abs = path.resolve(p)
    return path.parse(abs).root === abs || /^\\\\[?.]\\UNC\\[^\\]+\\[^\\]+$/i.test(abs)
}


//isRootFolder, 清理之目標是否為磁碟根目錄或分享根, 含經連結指到者; 取不到實際路徑者只依寫法判定
function isRootFolder(p) {
    if (isRootPath(p)) {
        return true
    }
    let real = fsRealPath(p)
    return real !== null && isRootPath(real)
}


export { isRootPath }
export default isRootFolder
