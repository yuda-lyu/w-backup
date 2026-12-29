import get from 'lodash-es/get.js'
import cstr from 'wsemi/src/cstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'


//chk7z, 判定w-zip之m7z回傳之結果, 回傳{ out, error }: out為7-Zip之輸出文字(無者為空字串), error為空字串即完成, 否則為固定訊息(不含輸出內容)
//  離開碼非0(含來源內有檔案開不了之警告, 此時壓縮檔不完整)者已由w-zip拒絕, 不會到此
//  離開碼為0者, 含'Everything is Ok'即完成(另有警告者亦然, 如壓縮檔尾端有多餘資料而已全部解出); 有輸出而無此字樣者不得當成已產出備份, 否則其後照樣清理舊備份
function chk7z(r) {
    let out = cstr(get(r, 'msg7z', ''))
    let bad = isestr(out) && out.indexOf('Everything is Ok') < 0
    return { out, error: bad ? '7-Zip did not report success' : '' }
}


export default chk7z
