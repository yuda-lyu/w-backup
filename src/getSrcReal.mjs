import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'


//getMsgNoSrc, 步驟之來源不存在或種類不符時之固定訊息; kind為'file'或'folder'
export function getMsgNoSrc(kind) {
    return `invalid src: must be an existing ${kind}`
}


//getSrcReal, 取得交給依賴元件之來源路徑: 依賴元件(w-zip, wsemi之複製與列舉函數)不收連結, 來源本身為連結者先換成所指處之實際路徑
//  kind為'file'或'folder'; 非連結者原字串照用(不做正規化); 不存在, 懸空連結, 所指之種類不符, 或取不到實際路徑者回傳''
//  只處理來源本身: 來源內部之連結由依賴元件依其規則處理
function getSrcReal(src, kind) {
    let is = kind === 'file' ? fsIsFile : fsIsFolder
    if (is(src)) {
        return src
    }
    if (!is(src, { followLink: true })) {
        return ''
    }
    let real = fsRealPath(src)
    return is(real) ? real : '' //取不到實際路徑時real為null, 亦判定不過
}


export default getSrcReal
