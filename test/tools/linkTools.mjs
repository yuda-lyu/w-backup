import fs from 'fs'
import path from 'path'


//mkLink, 建立指向資料夾target之連結fp(Windows為junction, 不需權限; 他平台為符號連結); target可不存在(懸空)
function mkLink(target, fp) {
    fs.symlinkSync(target, fp, 'junction')
}


//mkFileLink, 建立指向檔案target之符號連結fp; 回傳是否建成(Windows未取得權限者建不出, 供該案略過)
function mkFileLink(target, fp) {
    try {
        fs.symlinkSync(target, fp, 'file')
        return true
    }
    catch (err) {
        if (process.platform === 'win32' && err.code === 'EPERM') {
            return false
        }
        throw err
    }
}


//unlinkAll, 移除fd下(遞迴, 不跟進)之全部連結本身, 所指內容不動
function unlinkAll(fd) {
    for (let e of fs.readdirSync(fd, { withFileTypes: true })) {
        let fp = path.join(fd, e.name)
        if (e.isSymbolicLink()) {
            fs.unlinkSync(fp)
        }
        else if (e.isDirectory()) {
            unlinkAll(fp)
        }
    }
}


//rmTree, 刪除測試自建之資料夾: 先拆除其下之連結再遞迴刪除
function rmTree(fd) {
    if (!fs.existsSync(fd)) {
        return
    }
    unlinkAll(fd)
    fs.rmSync(fd, { recursive: true, force: true })
}


//listTree, 列出fd下全部項目之相對路徑(不跟進連結, 連結以'@'結尾), 供比對有無多寫或少寫
function listTree(fd, rel = '') {
    let r = []
    for (let e of fs.readdirSync(path.join(fd, rel), { withFileTypes: true })) {
        let p = rel === '' ? e.name : `${rel}/${e.name}`
        if (e.isSymbolicLink()) {
            r.push(`${p}@`)
        }
        else if (e.isDirectory()) {
            r.push(`${p}/`, ...listTree(fd, p))
        }
        else {
            r.push(p)
        }
    }
    return r.sort()
}


export { mkLink, mkFileLink, rmTree, listTree }
