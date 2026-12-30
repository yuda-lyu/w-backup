import fs from 'fs'
import path from 'path'
import assert from 'assert'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import keepFiles from '../src/keepFiles.mjs'
import backupFolder from '../src/backupFolder.mjs'
import getSrcReal from '../src/getSrcReal.mjs'
import withNow from './tools/withNow.mjs'
import { mkLink, mkFileLink, rmTree, listTree } from './tools/linkTools.mjs'


//需求來源: 規則帳本 R16(第1498項). 來源本身為連結者換成所指處之實際路徑再交給依賴元件; 一般來源(含上層為連結者)交出之路徑字串逐字不變; 懸空, 指向錯誤種類者同不存在
//回傳訊息與排錯行維持使用端所給之路徑; 清理對象與備份資料夾為連結者走所指處; 來源內部之連結不收
//m7z以替身取代(記錄來源路徑), Z01另以真7-Zip驗壓縮檔內之最上層名稱; 檔案之符號連結於Windows未取得權限時建不出, 該案略過


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/links')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let cNow = '2026-12-09'
let cYesterday = '20261208'
let msgFile = 'invalid src: must be an existing file'
let msgFolder = 'invalid src: must be an existing folder'
let msgFdSrc = 'invalid fdSrc: must be an existing folder'

let real7z = { unzip: m7z.unzip, zipFile: m7z.zipFile, zipFolder: m7z.zipFolder }
let calls = []


async function settle(fn) {
    try {
        return { ok: true, value: await fn() }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


//quiet, 擋下日誌之console通報
async function quiet(fn) {
    let log = console.log
    console.log = () => {}
    try {
        return await fn()
    }
    finally {
        console.log = log
    }
}


//mk, 建立real/a.txt, 指向real之lnk, 指向lnk之lnk2, 懸空之gone, 指向真檔案之上層連結(up/real即實際之real)
function mk(name) {
    let fd = path.join(fdTest, name)
    let fdReal = path.join(fd, 'real')
    fs.mkdirSync(fdReal, { recursive: true })
    fs.writeFileSync(path.join(fdReal, 'a.txt'), `a-${name}`, 'utf8')
    let lnk = path.join(fd, 'lnk')
    let lnk2 = path.join(fd, 'lnk2')
    let gone = path.join(fd, 'gone')
    let up = path.join(fd, 'up')
    mkLink(fdReal, lnk)
    mkLink(lnk, lnk2)
    mkLink(path.join(fd, 'nothing'), gone)
    mkLink(fd, up)
    return { fd, fdReal, fpReal: path.join(fdReal, 'a.txt'), lnk, lnk2, gone, up, out: path.join(fd, 'out') }
}


//asLink, 使既有之一般檔案fp於fn執行期間對lstat呈現為指向target之連結(Windows未取得權限者建不出檔案之符號連結, 以此代之)
async function asLink(fp, target, fn) {
    let real = { lstatSync: fs.lstatSync, realpathSync: fs.realpathSync }
    let isFp = (p) => path.resolve(String(p)) === fp
    fs.lstatSync = (p, ...a) => {
        let st = real.lstatSync(p, ...a)
        return isFp(p) ? Object.assign(st, { isFile: () => false, isSymbolicLink: () => true }) : st
    }
    let wrap = (f) => (p, ...a) => (isFp(p) ? target : f(p, ...a))
    fs.realpathSync = Object.assign(wrap(real.realpathSync), { native: wrap(real.realpathSync.native) })
    try {
        return await fn()
    }
    finally {
        Object.assign(fs, real)
    }
}


//lastDiag, 讀出logFd內唯一之錯誤日誌之最後一行
function lastDiag(logFd) {
    let names = fs.readdirSync(logFd)
    assert.strictEqual(names.length, 1, names.join(', '))
    return JSON.parse(fs.readFileSync(path.join(logFd, names[0]), 'utf8').split('\n').pop())
}


describe('unit-links', function() {
    this.timeout(30000)

    beforeEach(function() {
        calls = []
        for (let k of Object.keys(real7z)) {
            m7z[k] = async(src, tar) => {
                calls.push([k, src, tar])
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
        }
    })

    afterEach(function() {
        Object.assign(m7z, real7z)
    })

    after(function() {
        rmTree(fdTest)
    })

    it('L01 zipFolder步驟: 連結與連結之連結交出所指處, 一般資料夾(含上層為連結, 未正規化之寫法)逐字交出; 訊息不變', async function() {
        let o = mk('l01')
        let rel = `./${path.relative(process.cwd(), o.fdReal).split(path.sep).join('/')}/.`
        for (let [i, [src, expected]] of [[o.fdReal, o.fdReal], [rel, rel], [path.join(o.up, 'real'), path.join(o.up, 'real')], [o.lnk, o.fdReal], [o.lnk2, o.fdReal]].entries()) {
            let r = await settle(() => WBackup([{ func: 'zipFolder', src, tar: o.out }]))
            assert.strictEqual(r.ok, true, `[${i}] ${String(r.value)}`)
            assert.strictEqual(r.value[0], `zipFolder done: ${o.out}`)
            assert.deepStrictEqual(calls[i], ['zipFolder', expected, o.out], `[${i}]`)
        }
    })

    it('L02 copyFolder步驟: 連結與連結之連結複製所指處之內容, 來源不變', async function() {
        let o = mk('l02')
        for (let [i, src] of [o.fdReal, path.join(o.up, 'real'), o.lnk, o.lnk2].entries()) {
            let tar = path.join(o.fd, `out${i}`)
            let r = await settle(() => WBackup([{ func: 'copyFolder', src, tar }]))
            assert.strictEqual(r.ok, true, `[${i}] ${String(r.value)}`)
            assert.strictEqual(r.value[0], `copyFolder done: ${tar}`)
            assert.deepStrictEqual(listTree(tar), ['a.txt'], `[${i}]`)
            assert.strictEqual(fs.readFileSync(path.join(tar, 'a.txt'), 'utf8'), 'a-l02', `[${i}]`)
        }
        assert.ok(fs.lstatSync(o.lnk).isSymbolicLink() && fs.lstatSync(o.lnk2).isSymbolicLink())
    })

    it('L03 backupFolder: 來源為連結者壓縮所指處, 一般來源逐字交出', async function() {
        let o = mk('l03')
        for (let [i, [src, expected]] of [[o.fdReal, o.fdReal], [path.join(o.up, 'real'), path.join(o.up, 'real')], [o.lnk, o.fdReal], [o.lnk2, o.fdReal]].entries()) {
            let fdTar = path.join(o.fd, `tar${i}`)
            let r = await settle(() => withNow(cNow, () => backupFolder(src, fdTar)))
            assert.strictEqual(r.ok, true, `[${i}] ${String(r.value)}`)
            assert.deepStrictEqual(calls[i], ['zipFolder', expected, `${fdTar}/${cYesterday}.7z`], `[${i}]`)
        }
    })

    it('L04 收資料夾之三處: 懸空連結, 指向檔案之路徑者拒絕, 訊息同不存在', async function() {
        let o = mk('l04')
        let srcs = [o.gone, path.join(o.fd, 'none'), o.fpReal, path.join(o.lnk, 'a.txt')]
        let fl = path.join(o.fd, 'f.lnk')
        if (mkFileLink(o.fpReal, fl)) {
            srcs.push(fl)
        }
        for (let [i, src] of srcs.entries()) {
            for (let func of ['zipFolder', 'copyFolder']) {
                assert.deepStrictEqual(await settle(() => WBackup([{ func, src, tar: o.out }])), { ok: false, value: msgFolder }, `${func} [${i}]`)
            }
            assert.deepStrictEqual(await settle(() => backupFolder(src, o.out)), { ok: false, value: msgFdSrc }, `backupFolder [${i}]`)
        }
        assert.strictEqual(calls.length, 0)
        assert.ok(!fs.existsSync(o.out))
    })

    it('L05 收檔案之三個步驟: 一般檔案與上層為連結之檔案逐字交出', async function() {
        let o = mk('l05')
        for (let src of [o.fpReal, path.join(o.lnk, 'a.txt')]) {
            for (let func of ['unzip', 'zipFile']) {
                let n = calls.length
                assert.strictEqual((await settle(() => WBackup([{ func, src, tar: o.out }]))).ok, true, func)
                assert.deepStrictEqual(calls[n], [func, src, o.out])
            }
            let tar = path.join(o.fd, 'b.txt')
            assert.strictEqual((await settle(() => WBackup([{ func: 'copyFile', src, tar }]))).ok, true)
            assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-l05')
            fs.unlinkSync(tar)
        }
    })

    it('L06 收檔案之三個步驟: 懸空連結, 指向資料夾之連結者拒絕, 訊息同不存在', async function() {
        let o = mk('l06')
        for (let [i, src] of [o.gone, o.lnk, path.join(o.fd, 'none')].entries()) {
            for (let func of ['unzip', 'zipFile', 'copyFile']) {
                assert.deepStrictEqual(await settle(() => WBackup([{ func, src, tar: o.out }])), { ok: false, value: msgFile }, `${func} [${i}]`)
            }
        }
        assert.strictEqual(calls.length, 0)
        assert.ok(!fs.existsSync(o.out))
    })

    it('L07 收檔案之三個步驟: 檔案之連結與連結之連結交出所指處; 設定檔為連結者照用(建不出檔案連結則略過)', async function() {
        let o = mk('l07')
        let fl = path.join(o.fd, 'f.lnk')
        let fl2 = path.join(o.fd, 'f2.lnk')
        if (!mkFileLink(o.fpReal, fl) || !mkFileLink(fl, fl2)) {
            this.skip()
        }
        let real = fs.realpathSync(o.fpReal)
        for (let src of [fl, fl2]) {
            for (let func of ['unzip', 'zipFile']) {
                let n = calls.length
                assert.strictEqual((await settle(() => WBackup([{ func, src, tar: o.out }]))).ok, true, func)
                assert.deepStrictEqual(calls[n], [func, real, o.out])
            }
            let tar = path.join(o.fd, 'b.txt')
            assert.strictEqual((await settle(() => WBackup([{ func: 'copyFile', src, tar }]))).ok, true)
            assert.ok(fs.lstatSync(tar).isFile())
            assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-l07')
            fs.unlinkSync(tar)
        }
        let fpSetting = path.join(o.fd, 's.json')
        let fpSettingLink = path.join(o.fd, 's.lnk')
        fs.writeFileSync(fpSetting, JSON.stringify([{ func: 'copyFile', src: o.fpReal, tar: path.join(o.fd, 'c.txt') }]), 'utf8')
        mkFileLink(fpSetting, fpSettingLink)
        assert.strictEqual((await settle(() => WBackup(fpSettingLink))).ok, true)
        assert.strictEqual(fs.readFileSync(path.join(o.fd, 'c.txt'), 'utf8'), 'a-l07')
    })

    it('L08 設定檔之判定跟進連結: 懸空連結與指向資料夾之連結者拒絕', async function() {
        let o = mk('l08')
        for (let fp of [o.gone, o.lnk]) {
            assert.deepStrictEqual(await settle(() => WBackup(fp)), { ok: false, value: 'input path is not file' })
        }
        //所指為檔案之連結照用
        let fp = path.join(o.fd, 's.lnk')
        fs.writeFileSync(fp, '[{ settings: {} }]', 'utf8')
        let r = await asLink(fp, fp, () => settle(() => WBackup(fp)))
        assert.strictEqual(r.ok, true, String(r.value))
    })

    it('L16 收檔案之三個步驟: 來源為檔案之連結(以替身呈現)者交出所指處', async function() {
        let o = mk('l16')
        let fl = path.join(o.fd, 'f.lnk')
        fs.writeFileSync(fl, 'link itself', 'utf8')
        for (let func of ['unzip', 'zipFile']) {
            let r = await asLink(fl, o.fpReal, () => settle(() => WBackup([{ func, src: fl, tar: o.out }])))
            assert.strictEqual(r.ok, true, func)
            assert.deepStrictEqual(calls[calls.length - 1], [func, o.fpReal, o.out])
        }
        let tar = path.join(o.fd, 'b.txt')
        let r = await asLink(fl, o.fpReal, () => settle(() => WBackup([{ func: 'copyFile', src: fl, tar }])))
        assert.strictEqual(r.ok, true, String(r.value))
        assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-l16')
    })

    it('L09 步驟失敗時排錯行之src為使用端所給之連結路徑', async function() {
        let o = mk('l09')
        let fpBlock = path.join(o.fd, 'block.txt')
        fs.writeFileSync(fpBlock, 'x', 'utf8')
        m7z.zipFolder = async() => Promise.reject('stub')
        for (let func of ['zipFolder', 'copyFolder']) {
            let logFd = path.join(o.fd, `log-${func}`)
            let r = await quiet(() => settle(() => WBackup([{ settings: { logFd } }, { func, src: o.lnk, tar: path.join(fpBlock, 'sub') }])))
            assert.strictEqual(r.ok, false, func)
            assert.strictEqual(lastDiag(logFd).src, o.lnk, func)
        }
    })

    it('L10 清理之資料夾為連結(keepFiles與步驟): 刪所指處之逾期檔, 其餘不動, 連結保留, 成功訊息為所給之路徑', async function() {
        let o = mk('l10')
        for (let run of [(src) => keepFiles(src, 30, { format: 'YYYY-MM-DD' }), (src) => WBackup([{ func: 'keepFiles', src, dayLimit: 30, format: 'YYYY-MM-DD' }])]) {
            for (let src of [o.lnk, o.lnk2]) {
                fs.unlinkSync(o.fpReal)
                fs.writeFileSync(path.join(o.fdReal, '2026-12-08.7z'), 'new', 'utf8')
                fs.writeFileSync(path.join(o.fdReal, '2020-01-01.7z'), 'old', 'utf8')
                let r = await settle(() => withNow(cNow, () => run(src)))
                assert.strictEqual(r.ok, true, String(r.value))
                assert.strictEqual([r.value].flat()[0].replace(/^keepFiles /, ''), 'done: ' + src)
                assert.deepStrictEqual(fs.readdirSync(o.fdReal), ['2026-12-08.7z'])
                assert.ok(fs.lstatSync(src).isSymbolicLink())
                fs.writeFileSync(o.fpReal, 'a', 'utf8')
            }
        }
    })

    it('L11 清理之資料夾為連結而刪除失敗: 回傳只帶檔名, 排錯行之src為所給之路徑, deleteErrors為實際路徑', async function() {
        let o = mk('l11')
        fs.renameSync(o.fpReal, path.join(o.fdReal, '20200101.7z'))
        let logFd = path.join(o.fd, 'log')
        let unlinkSync = fs.unlinkSync
        fs.unlinkSync = (fp, ...a) => {
            if (String(fp).endsWith('20200101.7z')) {
                throw Object.assign(new Error('EBUSY: stub'), { code: 'EBUSY' })
            }
            return unlinkSync(fp, ...a)
        }
        let r
        try {
            r = await quiet(() => settle(() => WBackup([{ settings: { logFd } }, { func: 'keepFiles', src: o.lnk, dayLimit: 30 }])))
        }
        finally {
            fs.unlinkSync = unlinkSync
        }
        assert.deepStrictEqual(r, { ok: false, value: 'failed to delete file[20200101.7z] (code EBUSY)' })
        let d = lastDiag(logFd)
        assert.strictEqual(d.src, o.lnk)
        assert.deepStrictEqual(d.deleteErrors, [{ path: path.join(fs.realpathSync(o.fdReal), '20200101.7z'), code: 'EBUSY', message: 'EBUSY: stub' }])
    })

    it('L12 清理之資料夾為懸空連結, 指向檔案者: 拒絕, 訊息同不存在', async function() {
        let o = mk('l12')
        for (let src of [o.gone, path.join(o.lnk, 'a.txt')]) {
            assert.deepStrictEqual(await settle(() => keepFiles(src, 30)), { ok: false, value: msgFolder })
        }
    })

    it('L13 backupFolder之fdTar為連結: 壓縮檔寫入所指處, 逾期檔清除, 訊息為所給之路徑, 連結保留', async function() {
        let o = mk('l13')
        fs.unlinkSync(o.fpReal)
        fs.writeFileSync(path.join(o.fdReal, '20200101.7z'), 'old', 'utf8')
        let fdSrc = path.join(o.fd, 'src')
        fs.mkdirSync(fdSrc)
        m7z.zipFolder = async(src, tar) => {
            fs.writeFileSync(tar, 'zipped', 'utf8')
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
        let r = await settle(() => withNow(cNow, () => backupFolder(fdSrc, o.lnk)))
        assert.deepStrictEqual(r, { ok: true, value: { state: 'success', msg: { zip: `finish: ${o.lnk}/${cYesterday}.7z`, keep: `done: ${o.lnk}` } } })
        assert.deepStrictEqual(fs.readdirSync(o.fdReal), [`${cYesterday}.7z`])
        assert.ok(fs.lstatSync(o.lnk).isSymbolicLink())
    })

    it('L14 backupFolder之fdTar無效(懸空連結, 含NUL): reject, 不壓縮, 不建立所指處', async function() {
        let o = mk('l14')
        let r = await settle(() => backupFolder(o.fdReal, o.gone))
        assert.ok(r.ok === false && r.value instanceof Error, String(r.value))
        assert.strictEqual(r.value.message, 'failed to create fdTar')
        assert.ok(!fs.existsSync(path.join(o.fd, 'nothing')))
        assert.deepStrictEqual(await settle(() => backupFolder(o.fdReal, `${o.fd}/a\0b`)), { ok: false, value: 'invalid fdTar: must not contain a NUL character' })
        assert.strictEqual(calls.length, 0)
    })

    it('L15 來源內部之連結不收: copyFolder遇任何連結拒絕(wsemi之固定訊息, 帶code); zipFolder遇資料夾連結由w-zip拒絕(皆不啟動7-Zip)', async function() {
        let o = mk('l15')
        Object.assign(m7z, real7z)
        mkLink(o.fd, path.join(o.fdReal, 'inner'))
        for (let src of [o.fdReal, o.lnk]) {
            let r = await settle(() => WBackup([{ func: 'copyFolder', src, tar: path.join(o.fd, 'cp') }]))
            assert.ok(r.ok === false && r.value instanceof Error, String(r.value))
            assert.strictEqual(r.value.message, 'invalid fpSrc: must not contain a link')
            assert.deepStrictEqual({ ...r.value }, { code: 'EINVAL' })
            assert.deepStrictEqual(await settle(() => WBackup([{ func: 'zipFolder', src, tar: path.join(o.fd, 'z.7z') }])), { ok: false, value: 'invalid fpSrc: must not contain a link to a folder or a broken link' })
        }
        assert.ok(!fs.existsSync(path.join(o.fd, 'cp')) && !fs.existsSync(path.join(o.fd, 'z.7z')))
    })

    it('G01 getSrcReal: 一般者原字串; 連結者為實際路徑; 不存在, 種類不符, 取不到實際路徑者為空字串', function() {
        let o = mk('g01')
        let real = fs.realpathSync(o.fdReal)
        assert.strictEqual(getSrcReal(o.fdReal, 'folder'), o.fdReal)
        assert.strictEqual(getSrcReal(`${o.fdReal}/.`, 'folder'), `${o.fdReal}/.`)
        assert.strictEqual(getSrcReal(o.fpReal, 'file'), o.fpReal)
        assert.strictEqual(getSrcReal(o.lnk, 'folder'), real)
        assert.strictEqual(getSrcReal(o.lnk2, 'folder'), real)
        for (let [src, kind] of [[o.fpReal, 'folder'], [o.fdReal, 'file'], [o.lnk, 'file'], [o.gone, 'folder'], [o.gone, 'file'], [path.join(o.fd, 'none'), 'folder'], ['', 'folder'], [undefined, 'folder'], [null, 'file']]) {
            assert.strictEqual(getSrcReal(src, kind), '')
        }
        //取得實際路徑時失敗(判定之後所指處被移走, 無權限等)
        let saved = fs.realpathSync
        let fail = () => {
            throw Object.assign(new Error('EACCES: stub'), { code: 'EACCES' })
        }
        fs.realpathSync = Object.assign(fail, { native: fail })
        try {
            assert.strictEqual(getSrcReal(o.lnk, 'folder'), '')
        }
        finally {
            fs.realpathSync = saved
        }
    })

    it('Z01 真7-Zip: 來源為連結者壓縮檔內之最上層為所指處之名稱, 內容相同(無7-Zip則略過)', async function() {
        if (!fs.existsSync(fp7z)) {
            this.skip()
        }
        Object.assign(m7z, real7z)
        let o = mk('z01')
        let tar = path.join(o.fd, 'z.7z')
        let r = await settle(() => WBackup([{ func: 'zipFolder', src: o.lnk, tar }, { func: 'unzip', src: tar, tar: o.out }]))
        assert.strictEqual(r.ok, true, String(r.value))
        assert.deepStrictEqual(listTree(o.out), ['real/', 'real/a.txt'])
        assert.strictEqual(fs.readFileSync(path.join(o.out, 'real/a.txt'), 'utf8'), 'a-z01')
        let fdTar = path.join(o.fd, 'bk')
        let r2 = await settle(() => backupFolder(o.lnk, fdTar))
        assert.strictEqual(r2.ok, true, String(r2.value))
        let out2 = path.join(o.fd, 'out2')
        assert.strictEqual((await settle(() => WBackup([{ func: 'unzip', src: path.join(fdTar, fs.readdirSync(fdTar)[0]), tar: out2 }]))).ok, true)
        assert.deepStrictEqual(listTree(out2), ['real/', 'real/a.txt'])
    })

})
