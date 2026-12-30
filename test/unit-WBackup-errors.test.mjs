import fs from 'fs'
import path from 'path'
import assert from 'assert'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import keepFiles from '../src/keepFiles.mjs'
import backupFolder from '../src/backupFolder.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R13. 回傳之錯誤訊息為固定詞彙, 不帶路徑與輸入值; Node原生錯誤改'operation failed (code <碼>)'; 日誌保留原錯誤
//除E17外皆不需7-Zip: 原生錯誤取w-zip建立目標上層資料夾失敗者, 7-Zip尚未啟動


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-errors')
let msgFile = 'invalid src: must be an existing file'
let msgFolder = 'invalid src: must be an existing folder'
let cNow = '2026-12-09'


async function settle(p) {
    try {
        return { ok: true, value: await p }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


function mk(name) {
    let fd = path.join(fdTest, name)
    fs.rmSync(fd, { recursive: true, force: true })
    let fdSrc = path.join(fd, 'src')
    fs.mkdirSync(fdSrc, { recursive: true })
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, `data-${name}`, 'utf8')
    return { fd, fdSrc, fpSrc, none: path.join(fd, 'none'), fdTar: path.join(fd, 'tar') }
}


//assertFixed, 回傳值為Error物件且訊息為固定詞彙加錯誤碼, 不帶path等屬性
function assertFixed(r, code, label = '固定詞彙加錯誤碼') {
    assert.strictEqual(r.ok, false, label)
    assert.ok(r.value instanceof Error, label)
    assert.strictEqual(r.value.message, `operation failed (code ${code})`, label)
    assert.strictEqual(r.value.code, code, label)
    assert.deepStrictEqual(Object.keys(r.value), ['code'], label)
}


//codeMkdir, 建立資料夾fd之原生錯誤碼(隨平台而異)
function codeMkdir(fd) {
    let code = ''
    try {
        fs.mkdirSync(fd, { recursive: true })
    }
    catch (err) {
        code = err.code
    }
    assert.ok(/^E[A-Z]+$/.test(code), code)
    return code
}


//readLogs, 讀出logFd內全部日誌之內容
function readLogs(logFd) {
    return fs.readdirSync(logFd).map((n) => fs.readFileSync(path.join(logFd, n), 'utf8'))
}


//zipFail, 以拋出thrown之m7z.zipFolder替身, 依序執行zipFolder步驟與backupFolder, 回傳兩者之結果
async function zipFail(o, thrown, logFd = '') {
    let realZipFolder = m7z.zipFolder
    let log = console.log
    m7z.zipFolder = () => Promise.reject(thrown)
    console.log = () => {}
    try {
        return [
            await settle(WBackup([...(logFd === '' ? [] : [{ settings: { logFd } }]), { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fd, 'z.7z') }])),
            await settle(backupFolder(o.fdSrc, o.fdTar)),
        ]
    }
    finally {
        m7z.zipFolder = realZipFolder
        console.log = log
    }
}


describe('unit-WBackup-errors', function() {
    this.timeout(30000)

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('E01 unzip, copyFile, zipFile: 來源不是檔案(不存在或為資料夾)回固定訊息, 不帶路徑', async function() {
        let o = mk('e01')
        for (let func of ['unzip', 'copyFile', 'zipFile']) {
            for (let [i, src] of [o.none, o.fdSrc].entries()) {
                let r = await settle(WBackup([{ func, src, tar: path.join(o.fdTar, 'x.7z') }]))
                assert.deepStrictEqual(r, { ok: false, value: msgFile }, `${func} [${i}]`)
            }
        }
        assert.ok(!fs.existsSync(o.fdTar))
    })

    it('E02 copyFolder, zipFolder: 來源不是資料夾(不存在或為檔案)回固定訊息, 不帶路徑', async function() {
        let o = mk('e02')
        for (let func of ['copyFolder', 'zipFolder']) {
            for (let [i, src] of [o.none, o.fpSrc].entries()) {
                let r = await settle(WBackup([{ func, src, tar: path.join(o.fdTar, 'x.7z') }]))
                assert.deepStrictEqual(r, { ok: false, value: msgFolder }, `${func} [${i}]`)
            }
        }
        assert.ok(!fs.existsSync(o.fdTar))
    })

    it('E03 keepFiles(步驟與直接呼叫): 來源不是資料夾回固定訊息, 不帶路徑', async function() {
        let o = mk('e03')
        for (let [i, src] of [o.none, o.fpSrc].entries()) {
            let r = await settle(WBackup([{ func: 'keepFiles', src, dayLimit: 30 }]))
            assert.deepStrictEqual(r, { ok: false, value: msgFolder }, `[${i}]`)
            let r2 = await settle(keepFiles(src, 30))
            assert.deepStrictEqual(r2, { ok: false, value: msgFolder }, `直接呼叫 [${i}]`)
        }
    })

    it('E04 backupFolder: 來源不是資料夾(不存在, 檔案, 非字串)reject固定訊息, 不建立目標資料夾', async function() {
        let o = mk('e04')
        for (let [i, src] of [o.none, o.fpSrc, '', undefined, null, 123].entries()) {
            let r = await settle(backupFolder(src, o.fdTar))
            assert.deepStrictEqual(r, { ok: false, value: 'invalid fdSrc: must be an existing folder' }, `[${i}]`)
        }
        assert.ok(!fs.existsSync(o.fdTar))
    })

    it('E05 copyFile之原生錯誤(目標上層為檔案): 回傳固定詞彙加錯誤碼, 日誌之排錯行含路徑與原錯誤', async function() {
        let o = mk('e05')
        let logFd = path.join(o.fd, 'log')
        let fpBlock = path.join(o.fd, 'block.txt')
        fs.writeFileSync(fpBlock, 'block', 'utf8')
        let tar = path.join(fpBlock, 'sub', 'x.txt')
        let code = codeMkdir(path.dirname(tar))
        let log = console.log
        console.log = () => {}
        let r
        try {
            r = await settle(WBackup([{ settings: { logFd } }, { func: 'copyFile', src: o.fpSrc, tar }]))
        }
        finally {
            console.log = log
        }
        assertFixed(r, code)
        let cs = readLogs(logFd)
        assert.strictEqual(cs.length, 1)
        //最後一行為排錯資訊(R14), 其前為wsemi fsCopyFile回傳之錯誤(固定詞彙加錯誤碼); 原錯誤由其funLog交出, 記於copyErrors
        let lines = cs[0].split('\n')
        assert.deepStrictEqual(JSON.parse(lines.slice(0, -1).join('\n')), { code })
        let d = JSON.parse(lines[lines.length - 1])
        assert.strictEqual(d.tar, tar)
        assert.deepStrictEqual(d.copyErrors.map((v) => [v.rel, v.code]), [['', code]])
        assert.ok(d.copyErrors[0].message.startsWith(`${code}: `), d.copyErrors[0].message)
        assert.strictEqual(fs.readFileSync(fpBlock, 'utf8'), 'block')
    })

    it('E06 w-zip之檔案系統錯誤(目標上層為檔案): zipFile, zipFolder, unzip皆回固定Error並帶錯誤碼', async function() {
        let o = mk('e06')
        let tar = path.join(o.fpSrc, 'sub', 'x.7z')
        let a = await settle(WBackup([{ func: 'zipFile', src: o.fpSrc, tar }]))
        let b = await settle(WBackup([{ func: 'zipFolder', src: o.fdSrc, tar }]))
        //code, 同一建夾動作之原生錯誤碼(隨平台而異)
        let code = ''
        try {
            fs.mkdirSync(path.dirname(tar), { recursive: true })
        }
        catch (err) {
            code = err.code
        }
        assert.ok(code !== '')
        assertFixed(a, code, 'zipFile')
        assertFixed(b, code, 'zipFolder')
        let c = await settle(WBackup([{ func: 'unzip', src: o.fpSrc, tar: path.join(o.fpSrc, 'sub', 'out') }]))
        assertFixed(c, code, 'unzip')
    })

    it('E07 w-zip之固定訊息原樣回傳(目標為既有資料夾)', async function() {
        let o = mk('e07')
        let r = await settle(WBackup([{ func: 'zipFolder', src: o.fdSrc, tar: o.fd }]))
        assert.strictEqual(r.ok, false)
        assert.ok(typeof r.value === 'string' && !r.value.includes(o.fd), String(r.value))
        assert.ok(r.value === 'unsafe fpTar' || r.value === 'invalid fpTar: must be a file or not exist', r.value)
    })

    it('E08 backupFolder: 備份資料夾建立失敗(路徑為既有檔案, 或在檔案之下)reject固定訊息之Error, 皆帶錯誤碼, 不壓縮, 該檔不變', async function() {
        let o = mk('e08')
        let fpBlock = path.join(o.fd, 'block.txt')
        fs.writeFileSync(fpBlock, 'block', 'utf8')
        let n = 0
        let realZipFolder = m7z.zipFolder
        m7z.zipFolder = async() => {
            n++
            return Promise.reject('stub')
        }
        let rs = []
        try {
            for (let fdTar of [fpBlock, path.join(fpBlock, 'sub')]) {
                rs.push(await settle(backupFolder(o.fdSrc, fdTar)))
            }
        }
        finally {
            m7z.zipFolder = realZipFolder
        }
        for (let [i, r] of rs.entries()) {
            assert.strictEqual(r.ok, false, `[${i}]`)
            assert.ok(r.value instanceof Error, `[${i}]`)
            assert.strictEqual(r.value.message, 'failed to create fdTar', `[${i}]`)
            assert.ok(!('path' in r.value) && !('dest' in r.value), `[${i}] 不帶路徑`)
        }
        assert.strictEqual(rs[0].value.code, 'ENOTDIR', '既有檔案')
        assert.strictEqual(rs[1].value.code, codeMkdir(path.join(fpBlock, 'sub')), '在檔案之下: 系統錯誤之碼')
        assert.strictEqual(n, 0)
        assert.strictEqual(fs.readFileSync(fpBlock, 'utf8'), 'block')
    })

    it('E09 清理之刪除失敗: 回報檔名與錯誤碼, 不帶路徑(keepFiles步驟與backupFolder之msg.keep)', async function() {
        let o = mk('e09')
        fs.mkdirSync(o.fdTar)
        for (let n of ['20200101.7z', '20200102.7z', 'note.txt']) {
            fs.writeFileSync(path.join(o.fdTar, n), n, 'utf8')
        }
        let unlinkSync = fs.unlinkSync
        let realZipFolder = m7z.zipFolder
        fs.unlinkSync = (fp, ...a) => {
            if (String(fp).endsWith('20200101.7z')) {
                throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${fp}'`), { code: 'EBUSY', path: fp })
            }
            return unlinkSync(fp, ...a)
        }
        m7z.zipFolder = async(src, tar) => {
            fs.writeFileSync(tar, 'zipped', 'utf8')
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
        //清單之項目順序隨列舉順序, 不比順序
        let items = (c) => c.split(', ').sort()
        let expected = items('failed to delete file[20200101.7z] (code EBUSY), invalid fnt[note]')
        try {
            let r = await settle(WBackup([{ func: 'keepFiles', src: o.fdTar, dayLimit: 30 }]))
            assert.strictEqual(r.ok, false)
            assert.deepStrictEqual(items(r.value), expected)
            assert.deepStrictEqual(fs.readdirSync(o.fdTar).sort(), ['20200101.7z', 'note.txt'], '其餘逾期檔照常刪除')
            let r2 = await settle(withNow(cNow, () => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 })))
            assert.strictEqual(r2.ok, true)
            assert.deepStrictEqual(items(r2.value.msg.keep), expected)
        }
        finally {
            fs.unlinkSync = unlinkSync
            m7z.zipFolder = realZipFolder
        }
    })

    it('E10 設定檔解析失敗: 回固定訊息加行列, 不帶檔案內容', async function() {
        let o = mk('e10')
        let fpSetting = path.join(o.fd, 's.json')
        fs.writeFileSync(fpSetting, '[\n  { pw: "abc" x }\n]', 'utf8')
        let r = await settle(WBackup(fpSetting))
        assert.deepStrictEqual(r, { ok: false, value: 'invalid inp: must be a valid JSON5 file (line 2, column 15)' })
        fs.writeFileSync(fpSetting, '[{ func: "copyFile"', 'utf8')
        let r2 = await settle(WBackup(fpSetting))
        assert.deepStrictEqual(r2, { ok: false, value: 'invalid inp: must be a valid JSON5 file (line 1, column 20)' })
    })

    it('E11 設定檔讀取失敗之原生錯誤: 回固定詞彙加錯誤碼', async function() {
        let o = mk('e11')
        let fpSetting = path.join(o.fd, 's.json')
        fs.writeFileSync(fpSetting, '[]', 'utf8')
        let readFileSync = fs.readFileSync
        fs.readFileSync = (fp, ...a) => {
            if (fp === fpSetting) {
                throw Object.assign(new Error(`EACCES: permission denied, open '${fp}'`), { code: 'EACCES', path: fp })
            }
            return readFileSync(fp, ...a)
        }
        let r
        try {
            r = await settle(WBackup(fpSetting))
        }
        finally {
            fs.readFileSync = readFileSync
        }
        assertFixed(r, 'EACCES')
    })

    it('E12 不帶字串code之拋出值原樣回傳; 讀取其屬性即拋錯者亦不使呼叫懸置', async function() {
        this.timeout(5000)
        class ErrCodeThrows extends Error {
            get code() {
                throw new Error('getter')
            }
        }
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        for (let [i, thrown] of [new Error('thrown by caller object'), new ErrCodeThrows('x'), proxy].entries()) {
            let r = await settle(WBackup([{
                get settings() {
                    throw thrown
                },
            }]))
            assert.ok(r.ok === false && r.value === thrown, `[${i}] 原樣回傳`)
        }
    })

    it('E13 執行前檢查不合者(R17): 皆為固定訊息, 不帶func之值, 鍵名與第幾步', async function() {
        let o = mk('e13')
        let step = { func: 'copyFile', src: o.fpSrc, tar: path.join(o.fd, 'after.txt') }
        for (let [i, [bad, msg]] of [
            [{ func: path.join(o.fd, 'private') }, 'invalid func'],
            [{ src: o.fpSrc }, 'invalid func'],
            [{ ...step, private1: o.fd }, 'invalid key of step'],
            [o.fd, 'invalid step: must be a plain object'],
        ].entries()) {
            assert.deepStrictEqual(await settle(WBackup([step, bad, step])), { ok: false, value: msg }, `[${i}]`)
        }
    })

    it('E14 copyFolder之檔案系統錯誤(目標上層為檔案): 回固定詞彙加錯誤碼', async function() {
        let o = mk('e14')
        let fpBlock = path.join(o.fd, 'block.txt') //須在來源之外, 否則先回「目標位於來源內」之固定訊息
        fs.writeFileSync(fpBlock, 'x', 'utf8')
        let r = await settle(WBackup([{ func: 'copyFolder', src: o.fdSrc, tar: path.join(fpBlock, 'sub') }]))
        assert.strictEqual(r.ok, false)
        assert.ok(r.value instanceof Error, String(r.value))
        assert.ok(/^E[A-Z]+$/.test(r.value.code), String(r.value.code)) //錯誤碼隨平台而異
        assertFixed(r, r.value.code)
    })

    it('E15 帶code之錯誤: 訊息為「invalid <參數>: 」起首之固定訊息者保留訊息, 其餘改固定詞彙; 皆只帶code(步驟與backupFolder)', async function() {
        let o = mk('e15')
        let fixed = 'invalid fpTar: must be a file or not exist'
        for (let [thrown, message, code] of [
            [Object.assign(new Error(fixed), { code: 'EISDIR', path: o.fdSrc, leftovers: [o.fdSrc] }), fixed, 'EISDIR'],
            [Object.assign(new Error(`EINVAL: invalid argument, open '${o.fdSrc}'`), { code: 'EINVAL', path: o.fdSrc }), 'operation failed (code EINVAL)', 'EINVAL'],
            [Object.assign(new Error(`EPERM: x\ninvalid fpTar: ${o.fdSrc}`), { code: 'EPERM' }), 'operation failed (code EPERM)', 'EPERM'],
            [Object.assign(new Error(`invalid path ${o.fdSrc}: x`), { code: 'ENOENT' }), 'operation failed (code ENOENT)', 'ENOENT'],
            [Object.assign(new Error('failed to replace fpTar'), { code: 'EBUSY', leftovers: [`${o.fdSrc}.wzip-tmp-1`] }), 'operation failed (code EBUSY)', 'EBUSY'],
        ]) {
            for (let [i, r] of (await zipFail(o, thrown)).entries()) {
                let label = `[${i}] ${thrown.message}`
                assert.ok(r.ok === false && r.value instanceof Error, label)
                assert.strictEqual(r.value.message, message, label)
                assert.deepStrictEqual({ ...r.value }, { code }, label)
            }
        }
    })

    it('E16 w-zip之錯誤帶leftovers(殘留項目之絕對路徑)而無code: 回傳只留固定訊息, 路徑只寫錯誤日誌; 沒有leftovers者原樣回傳', async function() {
        let o = mk('e16')
        let left = path.join(o.fdTar, '.wzip-old-1-z.7z')
        let thrown = Object.assign(new Error('failed to replace fpTar'), { leftovers: [left] })
        let logFd = path.join(o.fd, 'log')
        for (let [i, r] of (await zipFail(o, thrown, logFd)).entries()) {
            assert.ok(r.ok === false && r.value instanceof Error, `[${i}]`)
            assert.strictEqual(r.value.message, 'failed to replace fpTar', `[${i}]`)
            assert.deepStrictEqual(Object.getOwnPropertyNames(r.value).sort(), ['message', 'stack'], `[${i}]`)
        }
        assert.deepStrictEqual(thrown.leftovers, [left], '原錯誤不變')
        let logs = readLogs(logFd)
        assert.strictEqual(logs.length, 1)
        assert.deepStrictEqual(JSON.parse(logs[0].split('\n').slice(0, -1).join('\n')).leftovers, [left]) //末行為排錯行
        let plain = new Error('failed to replace fpTar')
        for (let [i, r] of (await zipFail(o, plain)).entries()) {
            assert.ok(r.ok === false && r.value === plain, `[${i}] 原樣回傳`)
        }
    })

    it('E17 真w-zip於7-Zip完成後失敗而暫存清不掉(就位被拒者有code, 產出不見者無code): 回傳之訊息與全部屬性(含leftovers, cause)皆不含路徑, 暫存之位置只寫錯誤日誌(無7-Zip則略過)', async function() {
        if (!fs.existsSync('C:\\Program Files\\7-Zip\\7z.exe')) {
            this.skip()
        }
        let isTmp = (p) => String(p).includes('.wzip-tmp-')
        let deny = (k) => (p, ...a) => {
            if (isTmp(p)) {
                throw Object.assign(new Error(`EPERM: operation not permitted, ${k} '${p}'`), { code: 'EPERM', syscall: k, path: String(p) })
            }
            return real[k](p, ...a)
        }
        let real = {}
        let ks = ['renameSync', 'rmSync', 'rmdirSync', 'unlinkSync', 'readdirSync']
        ks.forEach((k) => {
            real[k] = fs[k]
        })
        for (let [name, patch, message, code] of [
            ['就位被拒', { renameSync: deny('renameSync') }, 'operation failed (code EPERM)', 'EPERM'],
            ['產出不見', { readdirSync: (p, ...a) => (isTmp(p) ? [] : real.readdirSync(p, ...a)) }, 'invalid output count[0]', undefined],
        ]) {
            let o = mk('e17')
            let logFd = path.join(o.fd, 'log')
            let log = console.log
            let rs = []
            console.log = () => {}
            Object.assign(fs, { rmSync: deny('rmSync'), rmdirSync: deny('rmdirSync'), unlinkSync: deny('unlinkSync') }, patch)
            try {
                rs.push(await settle(WBackup([{ settings: { logFd } }, { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fd, 'z.7z') }])))
                rs.push(await settle(backupFolder(o.fdSrc, o.fdTar)))
            }
            finally {
                Object.assign(fs, real)
                console.log = log
            }
            for (let [i, r] of rs.entries()) {
                let label = `${name}[${i}]`
                assert.ok(r.ok === false && r.value instanceof Error, label)
                assert.strictEqual(r.value.message, message, label)
                assert.deepStrictEqual(Object.getOwnPropertyNames(r.value).sort(), [...(code === undefined ? [] : ['code']), 'message', 'stack'], label)
                assert.strictEqual(r.value.code, code, label)
            }
            let { leftovers } = JSON.parse(readLogs(logFd)[0].split('\n').slice(0, -1).join('\n')) //末行為排錯行
            assert.strictEqual(leftovers.length, 1, name)
            assert.ok(leftovers[0].startsWith(path.join(o.fd, '')) && isTmp(leftovers[0]) && fs.existsSync(leftovers[0]), `${name}: 前提, 暫存確實殘留而由w-zip附上位置`)
        }
    })

})
