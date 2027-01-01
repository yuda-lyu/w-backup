import fs from 'fs'
import path from 'path'


//withPosix, fn執行期間使path與process.platform呈現為POSIX, 檔案系統以記憶體內之清單代之(全程不觸及磁碟): 供於Windows驗「路徑含反斜線」「路徑為連結後接'..'」之行為, 前者之名稱於Windows建不出, 後者於Windows依寫法換算
//  fds為既有之資料夾, fps為既有之檔案(皆為絕對路徑); 不在清單內者為不存在; links為連結之對照{ 連結: 所指之絕對路徑 }, 路徑逐段換算, 遇'..'為前一段所指處之上層
//  回傳{ value, listed, removed, made }: 依序為fn之結果, 列舉過之資料夾, 被刪除之檔案, 建立之資料夾
//  清單以外之fs同步函數一律拋錯, 以免有漏接者觸及磁碟
//  各項目之檔案識別(ino)互異, 同真實之檔案系統; binds為掛載之對照{ 資料夾: 掛載於其上之資料夾 }, 前者之實際位置不變而檔案識別同後者(bind掛載)
async function withPosix(fds, fps, fn, links = {}, binds = {}) {
    let kinds = new Map([['/', 'd'], ...fds.map((p) => [p, 'd']), ...fps.map((p) => [p, 'f']), ...Object.keys(links).map((p) => [p, 'l'])])
    let inos = new Map()
    let inoOf = (p) => {
        let k = binds[p] ?? p
        if (!inos.has(k)) {
            inos.set(k, inos.size + 1)
        }
        return inos.get(k)
    }
    let listed = []
    let removed = []
    let made = []
    let miss = (p) => Object.assign(new Error('ENOENT'), { code: 'ENOENT', path: p })
    let norm = (p, follow = true) => { //follow為false者不換算最後一段
        let s = String(p)
        let segs = (s.startsWith('/') ? s : path.posix.resolve(s)).split('/').filter((x) => x !== '' && x !== '.')
        let cur = '/'
        segs.forEach((x, i) => {
            if (x === '..') {
                if (!kinds.has(cur)) {
                    throw miss(p)
                }
                cur = path.posix.dirname(cur)
                return
            }
            cur = path.posix.join(cur, x)
            for (let n = 0; links[cur] !== undefined; n++) {
                if (!follow && i === segs.length - 1) {
                    break
                }
                if (n >= 40) {
                    throw Object.assign(new Error('ELOOP'), { code: 'ELOOP', path: p })
                }
                cur = links[cur]
            }
        })
        return cur
    }
    let has = (p, follow) => {
        try {
            return kinds.has(norm(p, follow))
        }
        catch (err) {
            return false
        }
    }
    let kindOf = (p, follow) => {
        let k = kinds.get(norm(p, follow))
        if (k === undefined) {
            throw miss(p)
        }
        return k
    }
    let ent = (name, k, parentPath) => ({ name, parentPath, isFile: () => k === 'f', isDirectory: () => k === 'd', isSymbolicLink: () => k === 'l' })
    let genStat = (follow) => (p, opt) => {
        if (opt && opt.throwIfNoEntry === false && !has(p, follow)) {
            return undefined
        }
        return { ...ent(path.posix.basename(norm(p, follow)), kindOf(p, follow), ''), dev: 1, ino: inoOf(norm(p, follow)), nlink: 1, size: 1 }
    }
    let realpath = (p) => {
        kindOf(p)
        return norm(p)
    }
    realpath.native = realpath
    let fakes = {
        statSync: genStat(true),
        lstatSync: genStat(false),
        existsSync: (p) => has(p, true),
        accessSync: (p) => {
            kindOf(p)
        },
        realpathSync: realpath,
        readlinkSync: (p) => {
            kindOf(p, false)
            return links[norm(p, false)]
        },
        readdirSync: (p, opt) => {
            kindOf(p)
            let fd = norm(p)
            listed.push(fd)
            let rs = [...kinds].filter(([x]) => x !== '/' && path.posix.dirname(x) === fd).map(([x, k]) => ent(path.posix.basename(x), k, String(p)))
            return opt && opt.withFileTypes ? rs : rs.map((e) => e.name)
        },
        unlinkSync: (p) => {
            kindOf(p, false)
            kinds.delete(norm(p, false))
            removed.push(norm(p, false))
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
