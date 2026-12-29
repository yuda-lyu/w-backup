import fs from 'fs'
import path from 'path'


//twoPaths, 引數含來源與目標兩個路徑者
let twoPaths = ['renameSync', 'copyFileSync', 'linkSync', 'symlinkSync', 'cpSync']


//guardFs, fn執行期間凡對fdBox以外之寫入與刪除只記錄而不執行; 列舉磁碟根目錄者亦只記錄, 呈現為空資料夾
//回傳{ value, out }: out為被攔下者[函數名, 絕對路徑...]. 供「目標為磁碟根目錄」之案使用, 不得真的觸及根目錄
async function guardFs(fdBox, fn) {
    let box = path.resolve(fdBox).toLowerCase() + path.sep
    let out = []
    let real = {}
    let inside = (p) => (path.resolve(String(p)).toLowerCase() + path.sep).startsWith(box)
    let isRoot = (p) => path.parse(path.resolve(String(p))).root === path.resolve(String(p))
    for (let k of ['writeFileSync', 'appendFileSync', 'unlinkSync', 'rmSync', 'rmdirSync', 'mkdirSync', ...twoPaths]) {
        real[k] = fs[k]
        fs[k] = (...a) => {
            let ps = twoPaths.includes(k) ? [a[0], a[1]] : [a[0]]
            if (ps.every(inside)) {
                return real[k](...a)
            }
            out.push([k, ...ps.map((p) => path.resolve(String(p)))])
            return undefined
        }
    }
    real.openSync = fs.openSync
    fs.openSync = (p, flags, ...a) => {
        if (inside(p) || flags === undefined || flags === 'r') {
            return real.openSync(p, flags, ...a)
        }
        out.push(['openSync', path.resolve(String(p))])
        throw Object.assign(new Error('blocked'), { code: 'EACCES' })
    }
    real.readdirSync = fs.readdirSync
    fs.readdirSync = (p, ...a) => {
        if (isRoot(p)) {
            out.push(['readdirSync', path.resolve(String(p))])
            return []
        }
        return real.readdirSync(p, ...a)
    }
    try {
        return { value: await fn(), out }
    }
    finally {
        Object.assign(fs, real)
    }
}


export default guardFs
