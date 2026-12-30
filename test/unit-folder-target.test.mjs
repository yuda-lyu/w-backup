import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import backupFolder from '../src/backupFolder.mjs'
import keepFiles from '../src/keepFiles.mjs'
import isRootFolder, { isRootPath } from '../src/isRootFolder.mjs'
import atBase, { getBase } from '../src/atBase.mjs'
import withNow from './tools/withNow.mjs'
import guardFs from './tools/guardFs.mjs'
import withPosix from './tools/withPosix.mjs'


//需求來源: 規則帳本 R18. 清理之資料夾即所給之資料夾: 於呼叫當下轉為絕對路徑才接檔名(不以字串硬接分隔字元, 不由組好之路徑反推上層), 磁碟根目錄與分享根一律拒絕
//涉及磁碟根目錄之案一律經guardFs: 對測試夾以外之寫入與刪除只記錄, 不列舉根目錄; m7z以替身取代, 不啟動7-Zip


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/folder-target')
let isWin = process.platform === 'win32'
let cNow = '2026-12-09'
let fnNew = '20261208.7z'
let msgTar = 'invalid fdTar: must not be a root folder'
let msgSrc = 'invalid src: must not be a root folder'

let real = { zipFolder: m7z.zipFolder, zipFile: m7z.zipFile, unzip: m7z.unzip, setProg: m7z.setProg }
let calls = []


async function settle(fn) {
    let log = console.log
    console.log = () => {}
    try {
        return { ok: true, value: await fn() }
    }
    catch (err) {
        return { ok: false, value: err }
    }
    finally {
        console.log = log
    }
}


//mk, 來源與備份資料夾, 後者內有names各檔
function mk(name, names = ['20200101.7z']) {
    let fd = path.join(fdTest, name)
    let fdSrc = path.join(fd, 'src')
    let fdTar = path.join(fd, 'tar')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdTar)
    fs.writeFileSync(path.join(fdSrc, 'data.txt'), `data-${name}`, 'utf8')
    names.forEach((n) => fs.writeFileSync(path.join(fdTar, n), n, 'utf8'))
    return { fd, fdSrc, fdTar, fpSrc: path.join(fdSrc, 'data.txt') }
}


//inFolder, 以fd為工作目錄執行fn
async function inFolder(fd, fn) {
    let cwd = process.cwd()
    process.chdir(fd)
    try {
        return await fn()
    }
    finally {
        process.chdir(cwd)
    }
}


//asCwd, 使fn執行期間取得之工作目錄為fd(不真的切換)
async function asCwd(fd, fn) {
    let cwd = process.cwd
    process.cwd = () => fd
    try {
        return await fn()
    }
    finally {
        process.cwd = cwd
    }
}


//linkTo, 使既有之資料夾fd於fn執行期間呈現為指向target之連結(不建立指向磁碟根目錄之真連結)
async function linkTo(fd, target, fn) {
    let reals = { lstatSync: fs.lstatSync, realpathSync: fs.realpathSync }
    let isFd = (p) => path.resolve(String(p)) === fd
    fs.lstatSync = (p, ...a) => {
        let st = reals.lstatSync(p, ...a)
        return isFd(p) ? Object.assign(st, { isDirectory: () => false, isSymbolicLink: () => true }) : st
    }
    let wrap = (f) => (p, ...a) => (isFd(p) ? target : f(p, ...a))
    fs.realpathSync = Object.assign(wrap(reals.realpathSync), { native: wrap(reals.realpathSync.native) })
    try {
        return await fn()
    }
    finally {
        Object.assign(fs, reals)
    }
}


describe('unit-folder-target', function() {
    this.timeout(30000)

    beforeEach(function() {
        calls = []
        let stub = async(src, tar) => {
            calls.push(path.resolve(tar))
            if (path.resolve(tar).startsWith(fdTest + path.sep)) {
                fs.writeFileSync(tar, 'zip', 'utf8')
            }
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
        Object.assign(m7z, { zipFolder: stub, zipFile: stub })
    })

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('RT01 isRootPath: 依寫法判定磁碟根目錄與分享根, 其下之資料夾與只有磁碟代號者(目前目錄)不是', function() {
        let list = isWin
            ? [
                ['C:\\', true], ['C:/', true], ['c:\\', true], ['Q:\\', true], ['C:\\a\\..', true], ['C:\\.', true], ['\\', true], ['/', true],
                ['\\\\?\\C:\\', true], ['\\\\.\\C:\\', true], ['\\\\srv\\share', true], ['\\\\srv\\share\\', true], ['//srv/share', true], ['\\\\srv\\share\\a\\..', true],
                ['\\\\?\\UNC\\srv\\share', true], ['\\\\?\\UNC\\srv\\share\\', true], ['\\\\?\\unc\\srv\\share', true],
                ['C:\\a', false], ['C:/a/', false], ['\\\\?\\C:\\a', false], ['\\\\srv\\share\\a', false], ['\\\\?\\UNC\\srv\\share\\a', false], ['.', false], ['a', false], ['C:', false],
                ['C:\\UNC\\srv\\share', false], ['C:\\x\\UNC\\srv\\share', false],
            ]
            : [['/', true], ['//', true], ['/a/..', true], ['/a', false], ['/\\', false], ['.', false]]
        for (let [p, expected] of list) {
            assert.equal(isRootPath(p), expected, p)
            assert.equal(isRootFolder(p), expected, p)
        }
    })

    it('RT02 backupFolder: fdTar為磁碟根目錄(含經連結指到者)者拒絕, 不建立, 不壓縮, 不列舉, 不刪檔', async function() {
        let o = mk('rt02')
        let root = path.parse(o.fd).root
        let run = (fdTar) => guardFs(o.fd, () => withNow(cNow, () => settle(() => backupFolder(o.fdSrc, fdTar, { dayLimit: 30 }))))
        for (let fdTar of [root, `${o.fd}${'/..'.repeat(30)}`, ...(isWin ? [root.replace('\\', '/'), '\\', `\\\\?\\${root}`, '\\\\localhost\\none'] : [])]) {
            let r = await run(fdTar)
            assert.deepEqual(r, { value: { ok: false, value: msgTar }, out: [] }, fdTar)
        }
        let r = await linkTo(o.fdTar, root, () => run(o.fdTar))
        assert.deepEqual(r, { value: { ok: false, value: msgTar }, out: [] }, '連結')
        assert.deepEqual(calls, [])
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'])
        //對照: 同一夾不經替身者照常備份並清理
        r = await run(o.fdTar)
        assert.equal(r.value.ok, true)
        assert.deepEqual(fs.readdirSync(o.fdTar), [fnNew])
    })

    it('RT03 keepFiles與keepFiles步驟: 資料夾為磁碟根目錄(含經連結指到, 目前目錄即根目錄者)者拒絕, 不列舉, 不刪檔', async function() {
        let o = mk('rt03')
        let root = path.parse(o.fd).root
        let runs = {
            keepFiles: (fd) => keepFiles(fd, 30),
            step: (fd) => WBackup([{ func: 'keepFiles', src: fd, dayLimit: 30 }]),
        }
        for (let [k, fn] of Object.entries(runs)) {
            let run = (fd) => guardFs(o.fd, () => settle(() => fn(fd)))
            for (let fd of [root, ...(isWin ? ['\\', '/', '\\\\?\\UNC\\localhost\\none'] : [])]) {
                assert.deepEqual(await run(fd), { value: { ok: false, value: msgSrc }, out: [] }, `${k} ${fd}`)
            }
            assert.deepEqual(await linkTo(o.fdTar, root, () => run(o.fdTar)), { value: { ok: false, value: msgSrc }, out: [] }, `${k} 連結`)
            assert.deepEqual(await asCwd(root, () => run('.')), { value: { ok: false, value: msgSrc }, out: [] }, `${k} 目前目錄`)
        }
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'])
    })

    it('RT04 只有磁碟代號(如C:)者為該磁碟之目前目錄: 壓縮檔, 清理, 日誌皆落於該處, 不觸及磁碟根目錄(僅Windows)', async function() {
        if (!isWin) {
            this.skip()
        }
        let o = mk('rt04')
        let drive = path.parse(o.fd).root.slice(0, 2)
        await inFolder(o.fdTar, async () => {
            let r = await guardFs(o.fd, () => withNow(cNow, () => settle(() => backupFolder(o.fdSrc, drive, { dayLimit: 30 }))))
            assert.deepEqual(r.out, [])
            assert.equal(r.value.ok, true)
            assert.equal(r.value.value.msg.keep, `done: ${drive}`)
            assert.deepEqual(calls, [path.join(o.fdTar, fnNew)])
            assert.deepEqual(fs.readdirSync(o.fdTar), [fnNew])

            fs.writeFileSync('20200103.7z', 'x', 'utf8')
            r = await guardFs(o.fd, () => withNow(cNow, () => settle(() => WBackup([{ settings: { logFd: drive, logWhenSuccess: true } }, { func: 'keepFiles', src: drive, dayLimit: 30 }]))))
            assert.deepEqual(r.out, [])
            assert.equal(r.value.value[0], `keepFiles done: ${drive}`)
            assert.equal(fs.readdirSync('.').filter((n) => n.startsWith('success-')).length, 1)
            assert.equal(fs.existsSync('20200103.7z'), false)
        })
    })

    it('RT05 fdTar以各種寫法指同一資料夾: 壓縮檔之路徑沿用所給之寫法, 只清理該夾', async function() {
        let o = mk('rt05', [])
        let other = path.join(o.fd, '20200101.7z') //上一層之逾期檔不得被清理
        fs.writeFileSync(other, 'x', 'utf8')
        await inFolder(o.fd, async () => {
            for (let fdTar of ['tar', './tar', 'tar/', 'src/../tar', o.fdTar, `${o.fdTar}${path.sep}`]) {
                fs.rmSync(o.fdTar, { recursive: true })
                fs.mkdirSync(o.fdTar)
                fs.writeFileSync(path.join(o.fdTar, '20200102.7z'), 'x', 'utf8')
                let r = await withNow(cNow, () => settle(() => backupFolder(o.fdSrc, fdTar, { dayLimit: 30 })))
                assert.deepEqual(r, { ok: true, value: { state: 'success', msg: { zip: `finish: ${fdTar}/${fnNew}`, keep: `done: ${fdTar}` } } }, fdTar)
                assert.deepEqual(fs.readdirSync(o.fdTar), [fnNew], fdTar)
            }
        })
        assert.equal(fs.existsSync(other), true)
    })

    it('RT06 清理之資料夾即fdTar, 不清理其他資料夾(POSIX之各種資料夾名, 以替身呈現)', async function() {
        for (let fdTar of ['/box/bk\\', '/box/a\\bk', '/box/bk\\/']) {
            let fd = path.posix.resolve(fdTar)
            let fds = ['/box', '/box/src', '/box/bk', '/box/a', '/box/a/bk', fd]
            let olds = [...new Set(['/box', '/box/bk', '/box/a/bk', fd])].map((p) => `${p}/20200101.7z`)
            m7z.zipFolder = async(src, tar) => {
                calls.push(tar)
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
            for (let [k, fn] of Object.entries({
                backupFolder: () => backupFolder('/box/src', fdTar, { dayLimit: 30 }),
                keepFiles: () => keepFiles(fdTar, 30),
            })) {
                let r = await withPosix(fds, olds, () => settle(fn))
                assert.equal(r.value.ok, true, `${k} ${fdTar}: ${r.value.value}`)
                assert.deepEqual([r.listed, r.removed, r.made], [[fd], [`${fd}/20200101.7z`], []], `${k} ${fdTar}`)
            }
        }
        assert.deepEqual(calls.length, 3)
    })

    it('RT07 相對路徑以呼叫當下之工作目錄為起點: 執行中改變工作目錄者, 其後各步驟, 清理與日誌仍落於原處', async function() {
        let o = mk('rt07', ['20200101.7z'])
        let fdOther = path.join(o.fd, 'other')
        fs.mkdirSync(path.join(fdOther, 'tar'), { recursive: true })
        fs.writeFileSync(path.join(fdOther, 'tar', '20200101.7z'), 'x', 'utf8')
        let progs = []
        m7z.setProg = (fp) => {
            progs.push(fp)
            return { success: 'done' }
        }
        let inp = [
            { settings: { logFd: 'log', logWhenSuccess: true, path7zexe: 'src/data.txt' } },
            { func: 'zipFile', src: 'src/data.txt', tar: 'z.7z' },
            { settings: { path7zexe: 'src/data.txt' } },
            { func: 'zipFile', src: 'src/data.txt', tar: 'z2.7z' },
            { func: 'zipFolder', src: 'src', tar: 'zf.7z' },
            { func: 'unzip', src: 'src/data.txt', tar: 'u' },
            { func: 'copyFile', src: 'src/data.txt', tar: 'c.txt' },
            { func: 'copyFolder', src: 'src', tar: 'cf' },
            { func: 'keepFiles', src: 'tar', dayLimit: 30 },
        ]
        let gots = [] //依賴元件依其被呼叫時之工作目錄解析所得之來源與目標
        for (let k of ['zipFile', 'zipFolder', 'unzip']) {
            m7z[k] = async (src, tar) => {
                gots.push([k, path.resolve(src), path.resolve(tar)])
                process.chdir(fdOther)
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
        }
        await inFolder(o.fd, async () => {
            let r = await settle(() => WBackup(inp))
            assert.equal(r.ok, true, String(r.value))
            assert.deepEqual(r.value.slice(4, 7), ['copyFile done: c.txt', 'copyFolder done: cf', 'keepFiles done: tar'])
        })
        assert.deepEqual(gots, [
            ['zipFile', o.fpSrc, path.join(o.fd, 'z.7z')],
            ['zipFile', o.fpSrc, path.join(o.fd, 'z2.7z')],
            ['zipFolder', o.fdSrc, path.join(o.fd, 'zf.7z')],
            ['unzip', o.fpSrc, path.join(o.fd, 'u')],
        ])
        assert.deepEqual([progs[0], path.resolve(progs[1])], ['src/data.txt', o.fpSrc])
        assert.deepEqual(fs.readdirSync(o.fd).sort(), ['c.txt', 'cf', 'log', 'other', 'src', 'tar'])
        assert.deepEqual(fs.readdirSync(fdOther), ['tar'])
        assert.deepEqual([fs.readdirSync(o.fdTar), fs.readdirSync(path.join(fdOther, 'tar'))], [[], ['20200101.7z']])

        //backupFolder同: 壓縮期間改變工作目錄
        fs.writeFileSync(path.join(o.fdTar, '20200101.7z'), 'x', 'utf8')
        await inFolder(o.fd, async () => {
            m7z.zipFolder = async (src, tar) => {
                fs.writeFileSync(tar, 'zip', 'utf8')
                process.chdir(fdOther)
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
            let r = await withNow(cNow, () => settle(() => backupFolder('src', 'tar', { dayLimit: 30 })))
            assert.equal(r.value.msg.keep, 'done: tar')
        })
        assert.deepEqual([fs.readdirSync(o.fdTar), fs.readdirSync(path.join(fdOther, 'tar'))], [[fnNew], ['20200101.7z']])
    })

    it('RT08 atBase: 工作目錄未變或絕對路徑者原字串照用; 已變者接上原工作目錄並保留寫法(尾端分隔字元等); 取不到工作目錄者為空字串', async function() {
        let o = mk('rt08')
        let base = process.cwd()
        for (let p of ['a', './a/', 'a/..', o.fd, `${o.fd}/`]) {
            assert.equal(atBase(p, base), p, p)
        }
        await inFolder(o.fd, async () => {
            assert.equal(getBase(), o.fd)
            assert.equal(atBase(o.fd, base), o.fd)
            assert.equal(atBase('a/', base), `${base}${path.sep}a/`)
            assert.equal(atBase('./x/.', base), `${base}${path.sep}./x/.`)
            if (isWin) {
                let drive = base.slice(0, 2)
                assert.equal(atBase(`${drive}a`, base), path.join(base, 'a'))
                assert.equal(atBase(drive, base), base)
            }
        })
        let cwd = process.cwd
        process.cwd = () => {
            throw new Error('ENOENT')
        }
        try {
            assert.equal(getBase(), '')
        }
        finally {
            process.cwd = cwd
        }
        assert.equal(getBase(), base)
    })

})
