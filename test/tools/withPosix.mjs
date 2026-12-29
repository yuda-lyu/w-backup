import fs from 'fs'
import path from 'path'


//withPosix, fn執行期間使path與process.platform呈現為POSIX, 檔案系統以記憶體內之清單代之(全程不觸及磁碟): 供於Windows驗「路徑含反斜線」之行為, 該類名稱於Windows建不出
//  fds為既有之資料夾, fps為既有之檔案(皆為絕對路徑); 不在清單內者為不存在
//  回傳{ value, listed, removed, made }: 依序為fn之結果, 列舉過之資料夾, 被刪除之檔案, 建立之資料夾
//  清單以外之fs同步函數一律拋錯, 以免有漏接者觸及磁碟
async function withPosix(fds, fps, fn) {
    let kinds = new Map([['/', 'd'], ...fds.map((p) => [p, 'd']), ...fps.map((p) => [p, 'f'])])
    let listed = []
    let removed = []
    let made = []
    let norm = (p) => path.posix.resolve(String(p))
    let miss = (p) => Object.assign(new Error('ENOENT'), { code: 'ENOENT', path: p })
    let kindOf = (p) => {
        let k = kinds.get(norm(p))
        if (k === undefined) {
            throw miss(p)
        }
        return k
    }
    let ent = (name, k, parentPath) => ({ name, parentPath, isFile: () => k === 'f', isDirectory: () => k === 'd', isSymbolicLink: () => false })
    let stat = (p, opt) => {
        if (opt && opt.throwIfNoEntry === false && !kinds.has(norm(p))) {
            return undefined
        }
        return { ...ent(path.posix.basename(norm(p)), kindOf(p), ''), dev: 1, ino: 1, nlink: 1, size: 1 }
    }
    let realpath = (p) => {
        kindOf(p)
        return norm(p)
    }
    realpath.native = realpath
    let fakes = {
        statSync: stat,
        lstatSync: stat,
        existsSync: (p) => kinds.has(norm(p)),
        accessSync: (p) => {
            kindOf(p)
        },
        realpathSync: realpath,
        readdirSync: (p, opt) => {
            kindOf(p)
            let fd = norm(p)
            listed.push(fd)
            let rs = [...kinds].filter(([x]) => x !== '/' && path.posix.dirname(x) === fd).map(([x, k]) => ent(path.posix.basename(x), k, String(p)))
            return opt && opt.withFileTypes ? rs : rs.map((e) => e.name)
        },
        unlinkSync: (p) => {
            kindOf(p)
            kinds.delete(norm(p))
            removed.push(norm(p))
        },
        mkdirSync: (p) => {
            kinds.set(norm(p), 'd')
            made.push(norm(p))
        },
    }

    let realFs = {}
    for (let k of Object.keys(fs).filter((k) => k.endsWith('Sync') && typeof fs[k] === 'function')) {
        realFs[k] = fs[k]
        fs[k] = fakes[k] ?? (() => {
            throw new Error(`withPosix: fs.${k} is not provided`)
        })
    }
    let realPath = { ...path }
    Object.assign(path, path.posix, { posix: realPath.posix, win32: realPath.win32 })
    let platform = Object.getOwnPropertyDescriptor(process, 'platform')
    Object.defineProperty(process, 'platform', { ...platform, value: 'linux' })
    try {
        return { value: await fn(), listed, removed, made }
    }
    finally {
        Object.defineProperty(process, 'platform', platform)
        Object.assign(path, realPath)
        Object.assign(fs, realFs)
    }
}


export default withPosix
