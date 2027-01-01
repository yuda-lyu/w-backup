import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import backupFolder from '../src/backupFolder.mjs'
import keepFiles from '../src/keepFiles.mjs'
import isRootFolder, { isRootPath } from '../src/isRootFolder.mjs'
import atBase, { getBase, atPlace } from '../src/atBase.mjs'
import { mkLink, rmTree, listTree } from './tools/linkTools.mjs'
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


//patchStat, fn執行期間取得之狀態與實際位置先經chg(狀態或實際位置, 絕對路徑): 可改寫狀態, 或拋錯以呈現讀不到
async function patchStat(chg, fn) {
    let reals = { lstatSync: fs.lstatSync, statSync: fs.statSync, realpathSync: fs.realpathSync }
    let wrap = (f) => (p, ...a) => chg(f(p, ...a), path.resolve(String(p)))
    Object.assign(fs, { lstatSync: wrap(reals.lstatSync), statSync: wrap(reals.statSync) })
    let wrapReal = (f) => (p, ...a) => {
        chg({ dev: 0 }, path.resolve(String(p))) //只供拋錯
        return f(p, ...a)
    }
    fs.realpathSync = Object.assign(wrapReal(reals.realpathSync), { native: wrapReal(reals.realpathSync.native) })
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
        rmTree(fdTest)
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
            assert.equal(atBase('a/', base), `${base}${path.sep}a/`, '執行中取不到工作目錄者仍以原工作目錄為起點')
        }
        finally {
            process.cwd = cwd
        }
        assert.equal(getBase(), base)
        //base取不到者: 相對路徑無從定位, 不得改以目前之工作目錄代之
        for (let p of ['a', './a/', '.', '..']) {
            assert.equal(atBase(p, ''), '', p)
        }
        assert.equal(atBase(`${o.fd}/`, ''), `${o.fd}/`)
    })

    //posix之路徑依作業系統逐段開啟: '..'為前一段所指處之上層
    let links = { '/box/l': '/box/z/q', '/box/dang': '/usr/none', '/box/loop': '/box/loop', '/box/r': '/usr' }
    let fdsLink = ['/usr', '/box', '/box/src', '/box/bk', '/box/z', '/box/z/q', '/box/z/bk', '/box/z/src']

    it('RT09 atPlace: posix之路徑含[連結/..]者為作業系統所開啟之處, 不含[..]與只以[..]起首者原字串照用; 連結之目標尚不存在者依其所指, 循環者為空字串(以替身呈現)', async function() {
        let cs = [
            ['/box/l/../bk', '/box/z/bk'],
            ['/box/l/../bk/', '/box/z/bk/'],
            ['/box/l/..', '/box/z'],
            ['/box/l/./../../bk', '/box/bk'],
            ['/box//bk/../bk', '/box/bk'],
            ['/box/new/../bk', '/box/bk'],
            ['/box/l/new/../x', '/box/z/q/x'],
            ['/box/bk/../l', '/box/l'],
            ['/box/r/..', '/'],
            ['/box/r/../', '/'],
            ['/../box', '/../box'],
            ['../bk', '../bk'],
            ['../l/../bk', '/box/z/bk'],
            ['/box/dang/../bk', '/usr/bk'],
            ['/box/loop/../bk', ''],
            ['/box/l/bk', '/box/l/bk'],
            ['/box/./l/', '/box/./l/'],
            ['/box/..bk/x', '/box/..bk/x'],
            ['l/../bk', '/box/z/bk'],
        ]
        await withPosix(fdsLink, [], async () => {
            for (let [p, expected] of cs) {
                let base = p.startsWith('../') ? '/box/src' : '/box'
                assert.equal(await asCwd(base, () => atPlace(p, base)), expected, p)
                if (!p.startsWith('/')) { //工作目錄已改變者亦為同一處
                    let got = await asCwd('/usr', () => atPlace(p, base))
                    assert.equal(got, path.resolve(base, expected), `${p} (工作目錄已改變)`)
                }
            }
        }, links)
        assert.equal(atPlace('a/..', process.cwd()), isWin ? 'a/..' : process.cwd())
        assert.equal(atPlace('a/..', ''), '')
    })

    it('RT10 posix之[連結/..]: 壓縮, 清理與日誌皆於作業系統所開啟之處, 依寫法消去[..]所得之資料夾不動(以替身呈現)', async function() {
        let olds = ['/box/bk/20200101.7z', '/box/z/bk/20200101.7z', '/box/z/s.txt']
        m7z.zipFile = async(src, tar) => {
            calls.push([src, tar])
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: tar }
        }
        m7z.zipFolder = m7z.zipFile
        for (let [k, fn, zip] of [
            ['keepFiles', () => keepFiles('/box/l/../bk', 30)],
            ['backupFolder', () => withNow(cNow, () => backupFolder('/box/l/../src', '/box/l/../bk', { dayLimit: 30 })), ['/box/l/../src', `/box/z/bk/${fnNew}`]],
            ['WBackup', () => WBackup([
                { func: 'zipFile', src: '/box/l/../s.txt', tar: '/box/l/../bk/n.7z' },
                { func: 'keepFiles', src: '/box/l/../bk', dayLimit: 30 },
            ]), ['/box/z/s.txt', '/box/z/bk/n.7z']],
        ]) {
            calls = []
            let r = await withPosix(fdsLink, olds, () => settle(fn), links)
            assert.equal(r.value.ok, true, `${k}: ${r.value.value}`)
            assert.deepEqual([r.listed, r.removed, r.made], [['/box/z/bk'], ['/box/z/bk/20200101.7z'], []], k)
            assert.deepEqual(calls, zip === undefined ? [] : [zip], k)
        }
        let r = await withPosix(fdsLink, olds, () => settle(() => WBackup([{ settings: { logFd: '/box/l/../log', logWhenSuccess: true } }])), links)
        assert.equal(r.value.ok, true)
        assert.deepEqual(r.made, ['/box/z/log'])
    })

    it('RT11 posix之[連結/..]為根目錄者拒絕, 不列舉不刪除; 循環之連結視同不存在(以替身呈現)', async function() {
        for (let [p, msg, msgBf] of [
            ['/box/r/..', msgSrc, msgTar],
            ['/box/loop/../bk', 'invalid src: must be an existing folder', 'failed to create fdTar'],
        ]) {
            for (let [k, fn, expected] of [
                ['keepFiles', () => keepFiles(p, 30), msg],
                ['WBackup', () => WBackup([{ func: 'keepFiles', src: p, dayLimit: 30 }]), msg],
                ['backupFolder', () => backupFolder('/box/src', p, { dayLimit: 30 }), msgBf],
            ]) {
                let r = await withPosix(fdsLink, ['/20200101.7z', '/box/bk/20200101.7z', '/box/z/bk/20200101.7z'], () => settle(fn), links)
                assert.equal(r.value.ok, false, `${k} ${p}`)
                assert.equal(r.value.value.message ?? r.value.value, expected, `${k} ${p}`)
                assert.deepEqual([r.listed, r.removed, r.made], [[], [], []], `${k} ${p}`)
            }
        }
        assert.deepEqual(calls, [])
    })

    it('RT12 posix之[連結/..]以真連結執行: 複製, 備份, 清理與日誌為同一處(Windows依寫法換算, 略過)', async function() {
        if (isWin) {
            this.skip()
        }
        let o = mk('rt12')
        for (let p of ['z/q', 'z/tar', 'z/bf']) {
            fs.mkdirSync(`${o.fd}/${p}`, { recursive: true })
        }
        for (let p of ['z/tar', 'z/bf']) {
            fs.writeFileSync(`${o.fd}/${p}/20200102.7z`, 'x', 'utf8')
        }
        mkLink(`${o.fd}/z/q`, `${o.fd}/l`)
        let up = `${o.fd}/l/..`
        let r = await settle(() => WBackup([
            { settings: { logFd: `${up}/log`, logWhenSuccess: true } },
            { func: 'copyFile', src: o.fpSrc, tar: `${up}/tar/c.txt` },
            { func: 'copyFolder', src: o.fdSrc, tar: `${up}/cf` },
            { func: 'zipFile', src: `${up}/tar/c.txt`, tar: `${up}/tar/z.7z` },
            { func: 'keepFiles', src: `${up}/tar`, dayLimit: 30 },
        ]))
        assert.equal(r.ok, false)
        assert.equal(r.value, 'invalid fnt[c], invalid fnt[z]') //非日期檔名者照常回報
        r = await withNow(cNow, () => settle(() => backupFolder(o.fdSrc, `${up}/bf`, { dayLimit: 30 })))
        assert.equal(r.value.msg?.keep, `done: ${up}/bf`, String(r.value))
        let ls = listTree(o.fd)
        assert.equal(ls.filter((p) => /^z\/log\/error-\d+\.log$/.test(p)).length, 1)
        assert.deepEqual(ls.filter((p) => !p.startsWith('z/log/')), ['l@', 'src/', 'src/data.txt', 'tar/', 'tar/20200101.7z', 'z/', 'z/bf/', `z/bf/${fnNew}`, 'z/cf/', 'z/cf/data.txt', 'z/q/', 'z/tar/', 'z/tar/c.txt', 'z/tar/z.7z'])
    })

    it('RT13 取不到工作目錄: 相對路徑以固定訊息拒絕, 不改以其他位置代之, 絕對路徑照常執行; 日誌寫不出只通報', async function() {
        let o = mk('rt13')
        let cwd = process.cwd
        let logs = []
        let noCwd = async (fn) => {
            let log = console.log
            process.cwd = () => {
                throw Object.assign(new Error('ENOENT: no such file or directory, uv_cwd'), { code: 'ENOENT' })
            }
            console.log = (...a) => logs.push(a.join(' '))
            try {
                return await Promise.resolve().then(fn).then((value) => ({ ok: true, value }), (err) => ({ ok: false, value: err?.message ?? err }))
            }
            finally {
                process.cwd = cwd
                console.log = log
            }
        }
        let [msgFile, msgFolder] = ['file', 'folder'].map((k) => `invalid src: must be an existing ${k}`)
        for (let [step, msg] of [
            [{ func: 'zipFile', src: 'a.txt', tar: `${o.fd}/x.7z` }, msgFile],
            [{ func: 'unzip', src: 'a.7z', tar: `${o.fd}/x` }, msgFile],
            [{ func: 'copyFile', src: 'a.txt', tar: `${o.fd}/x.txt` }, msgFile],
            [{ func: 'zipFolder', src: '.', tar: `${o.fd}/x.7z` }, msgFolder],
            [{ func: 'copyFolder', src: 'src', tar: `${o.fd}/x` }, msgFolder],
            [{ func: 'keepFiles', src: 'tar', dayLimit: 30 }, msgFolder],
            [{ func: 'zipFile', src: o.fpSrc, tar: 'x.7z' }, 'invalid fpTar'],
            [{ func: 'copyFile', src: o.fpSrc, tar: 'x.txt' }, 'invalid fpTar: must be a non-empty string'],
        ]) {
            assert.deepEqual(await noCwd(() => WBackup([step])), { ok: false, value: msg }, `${step.func} ${step.src}`)
        }
        assert.deepEqual(await noCwd(() => keepFiles('tar', 30)), { ok: false, value: msgFolder })
        assert.deepEqual(await noCwd(() => backupFolder(o.fdSrc, 'tar', { dayLimit: 30 })), { ok: false, value: 'failed to create fdTar' })
        assert.deepEqual(listTree(o.fd), ['src/', 'src/data.txt', 'tar/', 'tar/20200101.7z'])

        let r = await noCwd(() => WBackup([
            { settings: { logFd: 'log', logWhenSuccess: true } },
            { func: 'copyFile', src: o.fpSrc, tar: `${o.fd}/c.txt` },
            { func: 'keepFiles', src: o.fdTar, dayLimit: 30 },
        ]))
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(logs, ['output success failed: can not locate logFd'])
        assert.deepEqual(listTree(o.fd), ['c.txt', 'src/', 'src/data.txt', 'tar/'])
    })

    it('RT14 沒有磁碟代號之磁碟區根(以裝置寫法指定, 或掛載於資料夾)同為根目錄: 拒絕清理, 不列舉, 不刪檔(僅Windows; 掛載以替身呈現)', async function() {
        if (!isWin) {
            this.skip()
        }
        let o = mk('rt14')

        //裝置寫法: 只依寫法即可判定, 不觸及該磁碟區
        for (let p of ['\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1\\', '\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1', '\\\\?\\BootPartition\\', '\\\\?\\Volume{00000000-0000-0000-0000-000000000000}\\']) {
            assert.equal(isRootFolder(p), true, p)
            let r = await guardFs(o.fd, () => withNow(cNow, () => settle(() => backupFolder(o.fdSrc, p, { dayLimit: 30 }))))
            assert.deepEqual(r, { value: { ok: false, value: msgTar }, out: [] }, p)
        }
        assert.equal(isRootFolder('\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1\\a'), false)

        //掛載於資料夾之磁碟區: 該資料夾與其上層不在同一磁碟區
        let mounted = (fn) => patchStat((st, p) => (p === o.fdTar ? Object.assign(st, { dev: typeof st.dev === 'bigint' ? st.dev + 1n : st.dev + 1 }) : st), () => guardFs(o.fd, () => withNow(cNow, () => settle(fn))))
        assert.deepEqual(await mounted(() => keepFiles(o.fdTar, 30)), { value: { ok: false, value: msgSrc }, out: [] })
        assert.deepEqual(await mounted(() => WBackup([{ func: 'keepFiles', src: o.fdTar, dayLimit: 30 }])), { value: { ok: false, value: msgSrc }, out: [] })
        assert.deepEqual(await mounted(() => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 })), { value: { ok: false, value: msgTar }, out: [] })
        assert.deepEqual(calls, [])
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'])

        //對照: 掛載處之下之資料夾照常清理
        let fdSub = path.join(o.fdTar, 'sub')
        fs.mkdirSync(fdSub)
        fs.writeFileSync(path.join(fdSub, '20200101.7z'), 'x', 'utf8')
        let r = await patchStat((st, p) => (p.startsWith(o.fdTar) ? Object.assign(st, { dev: typeof st.dev === 'bigint' ? st.dev + 1n : st.dev + 1 }) : st), () => settle(() => keepFiles(fdSub, 30)))
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(fs.readdirSync(fdSub), [])
    })

    it('RT15 讀不到狀態之資料夾: 無從判定是否為根目錄, 仍為拒絕, 不壓縮, 不列舉, 不刪檔', async function() {
        let o = mk('rt15')
        for (let code of ['EACCES', 'EPERM', 'EBUSY', 'UNKNOWN']) {
            let run = async (fn) => {
                let n = 0
                let lists = []
                let readdirSync = fs.readdirSync
                fs.readdirSync = (p, ...a) => {
                    lists.push(path.resolve(String(p)))
                    return readdirSync(p, ...a)
                }
                try {
                    let r = await patchStat((st, p) => {
                        if (p === o.fdTar) {
                            n++
                            throw Object.assign(new Error(code), { code })
                        }
                        return st
                    }, () => withNow(cNow, () => settle(fn)))
                    assert.ok(n > 0, '替身須確實生效')
                    assert.deepEqual(lists, [], code)
                    assert.equal(r.ok, false, code)
                    return String(r.value?.message ?? r.value)
                }
                finally {
                    fs.readdirSync = readdirSync
                }
            }
            assert.equal(await run(() => keepFiles(o.fdTar, 30)), 'invalid src: must be an existing folder', code)
            assert.equal(await run(() => WBackup([{ func: 'keepFiles', src: o.fdTar, dayLimit: 30 }])), 'invalid src: must be an existing folder', code)
            assert.match(await run(() => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 })), /^failed to create fdTar/, code)
            assert.deepEqual(calls, [], code)
            assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'], code)
        }
    })

    it('RT16 posix之資料夾為根目錄另行掛載之處(bind掛載)者同為根目錄: 拒絕清理, 不列舉不刪除; 其下之資料夾照常清理(以替身呈現)', async function() {
        let fds = ['/box', '/box/src', '/box/all', '/box/all/bk']
        let fps = ['/box/all/20200101.7z', '/box/all/bk/20200101.7z']
        for (let [k, fn, expected] of [
            ['keepFiles', (p) => keepFiles(p, 30), msgSrc],
            ['WBackup', (p) => WBackup([{ func: 'keepFiles', src: p, dayLimit: 30 }]), msgSrc],
            ['backupFolder', (p) => backupFolder('/box/src', p, { dayLimit: 30 }), msgTar],
        ]) {
            let run = (p, binds) => withPosix(fds, fps, () => settle(() => fn(p)), {}, binds)
            let r = await run('/box/all', { '/box/all': '/' })
            assert.deepEqual(r, { value: { ok: false, value: expected }, listed: [], removed: [], made: [] }, k)
            assert.deepEqual(calls, [], k)

            //對照: 掛載處之下之資料夾, 與掛載於其上者不是根目錄之資料夾
            for (let [p, binds] of [['/box/all/bk', { '/box/all': '/' }], ['/box/all', { '/box/all': '/box/src' }]]) {
                r = await run(p, binds)
                assert.equal(r.value.ok, true, `${k} ${p}: ${r.value.value}`)
                assert.deepEqual([r.listed, r.removed], [[p], [`${p}/20200101.7z`]], `${k} ${p}`)
            }
            calls = []
        }
    })

})
