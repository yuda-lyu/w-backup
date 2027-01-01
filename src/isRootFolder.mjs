import path from 'path'
import fsIsRoot from 'wsemi/src/fsIsRoot.mjs'


//isRootPath, 只依寫法判定是否為磁碟根目錄或分享根, 不觸及檔案系統: 供執行前檢查用(R17: 不查檔案系統, 分享不連線), wsemi之fsIsRoot對寫法不是根者須查, 故不可代之
//  '\\?\C:\'等經path.resolve後即為其root; '\\?\UNC\<伺服器>\<分享>'之root不含伺服器與分享, 故另行比對
//  '\\.\<裝置>'、'\\?\<別名>\'等裝置命名空間寫法亦為是(其中有指向磁碟區之根者, 如'\\?\BootPartition\'), fsIsRoot對此類讀不到實際位置而回false
function isRootPath(p) {
    let abs = path.resolve(p)
    return path.parse(abs).root === abs || /^\\\\[?.]\\UNC\\[^\\]+\\[^\\]+$/i.test(abs)
}


//isRootFolder, 清理之目標是否為磁碟根目錄或分享根, 含經連結指到者與掛載於資料夾之磁碟區(wsemi之fsIsRoot)
//  fsIsRoot讀不到實際位置者回false, 故false不代表確定不是根; 讀不到之資料夾由呼叫處之其他檢查拒絕: keepFilesCore先以getSrcReal取得實際位置, backupFolder其後以fsCreateFolder確認為資料夾
function isRootFolder(p) {
    return isRootPath(p) || fsIsRoot(p)
}


export { isRootPath }
export default isRootFolder
