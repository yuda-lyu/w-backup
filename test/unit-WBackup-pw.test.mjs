import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { spawnSync } from 'child_process'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import backupFolder from '../src/backupFolder.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R12. pw未給(undefined, null, '')不加密; 字串者以其加密; 給了而非字串者於產出任何檔之前以固定訊息reject(不回顯值)
//W01~W09以替身取代m7z之zipFile, zipFolder(記錄引數並產出目標檔, 故「未產生目標」有鑑別力); Z01~Z03以真7-Zip驗加密旗標與失敗訊息


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-pw')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let msgStep = 'invalid pw: must be a string'
let msgOpt = 'invalid opt.pw: must be a string'
let msgOptObj = 'invalid opt: must be a readable object'
let cNow = '2026-12-09'
let cYesterday = '20261208'

let realZipFile = m7z.zipFile
let realZipFolder = m7z.zipFolder
let calls = []


//bads, 給了而非字串之值 [名稱, 值]
let bads = () => [
    ['number', 123], ['zero', 0], ['true', true], ['false', false], ['object', { a: 'x' }], ['array', ['x']],
    ['wrapper', new String('x')], ['NaN', NaN], ['bigint', 1n], ['function', () => 'x'], ['symbol', Symbol('x')], //eslint-disable-line no-new-wrappers
]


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
    return { fd, fdSrc, fpSrc, fdTar: path.join(fd, 'tar') }
}


function stubZip() {
    calls = []
    let stub = async(src, tar, opt) => {
        calls.push({ src, tar, opt })
        fs.mkdirSync(path.dirname(tar), { recursive: true })
        fs.writeFileSync(tar, 'zipped', 'utf8')
        return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
    }
    m7z.zipFile = stub
    m7z.zipFolder = stub
}


function restoreZip() {
    m7z.zipFile = realZipFile
    m7z.zipFolder = realZipFolder
}


//testArchive, 以給定密碼測試解開壓縮檔, 回傳7z之結束碼(0為成功)
function testArchive(fp, pw) {
    let p = spawnSync(fp7z, ['t', `-p${pw}`, fp], { windowsHide: true, encoding: 'utf8', timeout: 30000 })
    return p.status
}


//encFlag, 以7z列出壓縮檔內名稱以name結尾之檔之Encrypted欄
function encFlag(fp, name, pw = '') {
    let p = spawnSync(fp7z, ['l', '-slt', '-sccUTF-8', `-p${pw}`, fp], { windowsHide: true, encoding: 'utf8', timeout: 30000 })
    assert.strictEqual(p.status, 0, p.stdout)
    let block = p.stdout.split(/\r?\n\r?\n/).find((b) => new RegExp(`^Path = .*${name.replace('.', '\\.')}$`, 'm').test(b))
    assert.ok(block, p.stdout)
    return /^Encrypted = (.)$/m.exec(block.replace(/\r/g, ''))[1]
}


describe('unit-WBackup-pw', function() {
    this.timeout(60000)

    after(function() {
        restoreZip()
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    describe('替身壓縮', function() {

        beforeEach(function() {
            stubZip()
        })

        afterEach(function() {
            restoreZip()
        })

        it('W01 zipFile與zipFolder步驟: pw給了而非字串者以固定訊息reject, 壓縮未被呼叫且不產生目標', async function() {
            let o = mk('w01')
            for (let func of ['zipFile', 'zipFolder']) {
                let src = func === 'zipFile' ? o.fpSrc : o.fdSrc
                for (let [name, pw] of bads()) {
                    let tar = path.join(o.fdTar, `${func}-${name}.7z`)
                    let r = await settle(WBackup([{ func, src, tar, pw }]))
                    assert.deepStrictEqual(r, { ok: false, value: msgStep }, `${func} ${name}`)
                    assert.ok(!fs.existsSync(o.fdTar), `${func} ${name} 不得產生目標`)
                }
            }
            assert.strictEqual(calls.length, 0)
        })

        it('W02 pw未給, undefined, null, 空字串: 照常壓縮且傳入空字串(不加密)', async function() {
            let o = mk('w02')
            let cases = [['absent', {}], ['undefined', { pw: undefined }], ['null', { pw: null }], ['empty', { pw: '' }]]
            for (let func of ['zipFile', 'zipFolder']) {
                let src = func === 'zipFile' ? o.fpSrc : o.fdSrc
                for (let [name, kv] of cases) {
                    let n = calls.length
                    let tar = path.join(o.fdTar, `${func}-${name}.7z`)
                    let r = await settle(WBackup([{ func, src, tar, ...kv }]))
                    assert.strictEqual(r.ok, true, `${func} ${name}`)
                    assert.strictEqual(calls.length, n + 1)
                    assert.strictEqual(calls[n].opt.pw, '', `${func} ${name}`)
                }
            }
        })

        it('W03 pw為字串者原值傳入壓縮(含空白, 數字樣字串, 非ASCII)', async function() {
            let o = mk('w03')
            for (let func of ['zipFile', 'zipFolder']) {
                let src = func === 'zipFile' ? o.fpSrc : o.fdSrc
                for (let [i, pw] of ['abc', ' ', '0', 'false', '密碼 9!'].entries()) {
                    let n = calls.length
                    let r = await settle(WBackup([{ func, src, tar: path.join(o.fdTar, `${func}-${i}.7z`), pw }]))
                    assert.strictEqual(r.ok, true, `${func} [${i}]`)
                    assert.strictEqual(calls[n].opt.pw, pw, `${func} [${i}]`)
                }
            }
        })

        it('W04 pw之檢查先於來源之檢查(先於任何讀寫檔)', async function() {
            let o = mk('w04')
            let none = path.join(o.fd, 'none')
            for (let func of ['zipFile', 'zipFolder']) {
                let r = await settle(WBackup([{ func, src: none, tar: path.join(o.fdTar, 'x.7z'), pw: 0 }]))
                assert.deepStrictEqual(r, { ok: false, value: msgStep }, func)
            }
        })

        it('W05 經設定檔(JSON5)之步驟同樣reject, 不產生目標', async function() {
            let o = mk('w05')
            let lits = ['123', '0', 'true', 'false', '{ a: 1 }', '["x"]', 'NaN', 'Infinity']
            for (let func of ['zipFile', 'zipFolder']) {
                let src = func === 'zipFile' ? o.fpSrc : o.fdSrc
                for (let [i, lit] of lits.entries()) {
                    let tar = path.join(o.fdTar, `${func}-${i}.7z`)
                    let fpSetting = path.join(o.fd, `${func}-${i}.json`)
                    fs.writeFileSync(fpSetting, `[{ func: '${func}', src: ${JSON.stringify(src)}, tar: ${JSON.stringify(tar)}, pw: ${lit} }]`, 'utf8')
                    let r = await settle(WBackup(fpSetting))
                    assert.deepStrictEqual(r, { ok: false, value: msgStep }, `${func} lits[${i}]`)
                }
            }
            assert.ok(!fs.existsSync(o.fdTar))
            assert.strictEqual(calls.length, 0)
        })

        it('W06 pw非字串之步驟reject後, 其後之步驟不執行', async function() {
            let o = mk('w06')
            let fpAfter = path.join(o.fd, 'after.txt')
            let r = await settle(WBackup([
                { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'x.7z'), pw: 5 },
                { func: 'copyFile', src: o.fpSrc, tar: fpAfter },
            ]))
            assert.deepStrictEqual(r, { ok: false, value: msgStep })
            assert.ok(!fs.existsSync(fpAfter))
        })

        it('W07 backupFolder: opt.pw非字串者reject, 不建立目標資料夾, 壓縮未被呼叫', async function() {
            let o = mk('w07')
            for (let [name, pw] of bads()) {
                let r = await settle(withNow(cNow, () => backupFolder(o.fdSrc, o.fdTar, { pw })))
                assert.deepStrictEqual(r, { ok: false, value: msgOpt }, name)
                assert.ok(!fs.existsSync(o.fdTar), name)
            }
            assert.strictEqual(calls.length, 0)
            //來源不存在亦先報pw
            let r2 = await settle(backupFolder(path.join(o.fd, 'none'), o.fdTar, { pw: 1 }))
            assert.deepStrictEqual(r2, { ok: false, value: msgOpt })
            //當日壓縮檔已存在(略過壓縮)時亦於入口reject
            fs.mkdirSync(o.fdTar)
            fs.writeFileSync(path.join(o.fdTar, `${cYesterday}.7z`), 'old', 'utf8')
            let r3 = await settle(withNow(cNow, () => backupFolder(o.fdSrc, o.fdTar, { pw: 1 })))
            assert.deepStrictEqual(r3, { ok: false, value: msgOpt })
        })

        it('W07b backupFolder: opt.pw含NUL者以w-zip之同一訊息reject, 不建立目標資料夾, 壓縮未被呼叫', async function() {
            let o = mk('w07b')
            assert.deepStrictEqual(await settle(backupFolder(o.fdSrc, o.fdTar, { pw: 'a\0b' })), { ok: false, value: 'invalid opt.pw: must not contain a NUL character' })
            assert.ok(!fs.existsSync(o.fdTar))
            assert.strictEqual(calls.length, 0)
        })

        it('W08 backupFolder: opt.pw未給或空字串不加密, 字串者原值傳入; opt未給或null照常', async function() {
            let cases = [
                ['opt-undefined', undefined, ''], ['opt-null', null, ''], ['absent', {}, ''], ['undefined', { pw: undefined }, ''],
                ['null', { pw: null }, ''], ['empty', { pw: '' }, ''], ['str', { pw: 'abc' }, 'abc'], ['space', { pw: ' ' }, ' '],
            ]
            for (let [name, opt, expected] of cases) {
                let o = mk(`w08-${name}`)
                let n = calls.length
                let r = await settle(withNow(cNow, () => backupFolder(o.fdSrc, o.fdTar, opt)))
                assert.strictEqual(r.ok, true, name)
                assert.strictEqual(calls.length, n + 1, name)
                assert.strictEqual(calls[n].opt.pw, expected, name)
            }
        })

        it('W09 backupFolder: opt非一般物件或opt.pw不可讀者reject固定訊息, 不建立目標資料夾', async function() {
            let o = mk('w09')
            class C {
                pw = 'abc'
            }
            let opts = [['string', 'abc'], ['number', 5], ['array', ['abc']], ['instance', new C()], ['inherited', Object.create({ pw: 'abc' })]]
            for (let [name, opt] of opts) {
                let r = await settle(backupFolder(o.fdSrc, o.fdTar, opt))
                assert.deepStrictEqual(r, { ok: false, value: msgOptObj }, name)
            }
            let opt = {}
            Object.defineProperty(opt, 'pw', {
                enumerable: true,
                get() {
                    throw new Error('secret-from-getter')
                },
            })
            let r = await settle(backupFolder(o.fdSrc, o.fdTar, opt))
            assert.deepStrictEqual(r, { ok: false, value: msgOpt })
            assert.ok(!fs.existsSync(o.fdTar))
            assert.strictEqual(calls.length, 0)
        })

        it('W10 步驟之pw讀取拋錯者reject固定訊息, 回傳值, 日誌, 主控台不含該拋出之內容', async function() {
            let o = mk('w10')
            let secret = 'secret-from-step-getter'
            let logFd = path.join(o.fd, 'log')
            let log = console.log
            let out = []
            console.log = (...a) => {
                out.push(a.join(' '))
            }
            let rs = []
            try {
                for (let func of ['zipFile', 'zipFolder']) {
                    let step = { func, src: path.join(o.fd, 'none'), tar: path.join(o.fdTar, `${func}.7z`) }
                    Object.defineProperty(step, 'pw', {
                        enumerable: true,
                        get() {
                            throw new Error(secret)
                        },
                    })
                    rs.push(await settle(WBackup([{ settings: { logFd } }, step])))
                }
            }
            finally {
                console.log = log
            }
            assert.deepStrictEqual(rs, [{ ok: false, value: msgStep }, { ok: false, value: msgStep }])
            let logs = fs.readdirSync(logFd).map((n) => fs.readFileSync(path.join(logFd, n), 'utf8'))
            assert.ok(logs.length >= 1)
            assert.ok(!logs.join('\n').includes(secret), '日誌不得含拋出之內容')
            assert.ok(!out.join('\n').includes(secret), '主控台不得含拋出之內容')
            assert.ok(!fs.existsSync(o.fdTar))
            assert.strictEqual(calls.length, 0)
        })

    })

    describe('真7-Zip(無7-Zip則略過)', function() {

        before(function() {
            if (!fs.existsSync(fp7z)) {
                this.skip()
            }
        })

        it('Z01 字串pw者壓縮檔內之檔為加密(zipFile, zipFolder, 設定檔, backupFolder)', async function() {
            let o = mk('z01')
            let pw = 'Zq9 pw!'
            let tarFile = path.join(o.fdTar, 'file.7z')
            let tarFolder = path.join(o.fdTar, 'folder.7z')
            await WBackup([
                { func: 'zipFile', src: o.fpSrc, tar: tarFile, pw },
                { func: 'zipFolder', src: o.fdSrc, tar: tarFolder, pw },
            ])
            assert.strictEqual(encFlag(tarFile, 'data.txt', pw), '+')
            assert.strictEqual(encFlag(tarFolder, 'data.txt', pw), '+')

            let tarJson = path.join(o.fdTar, 'json.7z')
            let fpSetting = path.join(o.fd, 's.json')
            fs.writeFileSync(fpSetting, JSON.stringify([{ func: 'zipFolder', src: o.fdSrc, tar: tarJson, pw }]), 'utf8')
            await WBackup(fpSetting)
            assert.strictEqual(encFlag(tarJson, 'data.txt', pw), '+')

            let fdBk = path.join(o.fd, 'bk')
            await withNow(cNow, () => backupFolder(o.fdSrc, fdBk, { pw }))
            let tarBk = path.join(fdBk, `${cYesterday}.7z`)
            assert.strictEqual(encFlag(tarBk, 'data.txt', pw), '+')

            //加密所用即給定之密碼: 以其可解, 以他值不可解
            for (let fp of [tarFile, tarFolder, tarJson, tarBk]) {
                assert.strictEqual(testArchive(fp, pw), 0, path.basename(fp))
                assert.notStrictEqual(testArchive(fp, 'not-the-pw'), 0, path.basename(fp))
            }
        })

        it('Z02 pw為null或空字串者壓縮檔不加密', async function() {
            let o = mk('z02')
            for (let [i, pw] of [null, ''].entries()) {
                let tar = path.join(o.fdTar, `${i}.7z`)
                await WBackup([{ func: 'zipFolder', src: o.fdSrc, tar, pw }])
                assert.strictEqual(encFlag(tar, 'data.txt'), '-', `[${i}]`)
            }
        })

        it('Z03 7z失敗(來源檔被占用)之回傳值與日誌不含pw(僅Windows)', async function() {
            if (process.platform !== 'win32') {
                this.skip()
            }
            let o = mk('z03')
            let pw = 'Zq9-secret-pw'
            let logFd = path.join(o.fd, 'log')
            let h = fs.openSync(o.fpSrc, fs.constants.O_RDONLY | 0x10000000) //UV_FS_O_EXLOCK, 不共用
            let r
            let log = console.log
            let out = []
            console.log = (...a) => {
                out.push(a.join(' '))
            }
            try {
                r = await settle(WBackup([{ settings: { logFd } }, { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'x.7z'), pw }]))
            }
            finally {
                console.log = log
                fs.closeSync(h)
            }
            assert.strictEqual(r.ok, false)
            assert.ok(!String(r.value).includes(pw), '回傳值不得含pw')
            let names = fs.readdirSync(logFd)
            assert.strictEqual(names.length, 1)
            assert.ok(!fs.readFileSync(path.join(logFd, names[0]), 'utf8').includes(pw), '日誌不得含pw')
            assert.ok(!out.join('\n').includes(pw), '主控台不得含pw')
        })

    })

})
