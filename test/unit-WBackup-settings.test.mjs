import fs from 'fs'
import path from 'path'
import assert from 'assert'
import JSON5 from 'json5'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import { mkFileLink, rmTree } from './tools/linkTools.mjs'


//需求來源: 規則帳本 R10, R11, R14(第1498項). settings之path7zexe, logFd, settings本身無效者不中止備份, 於回傳之msg加固定之警告(不含路徑與輸入值); 有效設定之msg逐項不變
//警告於logWhenSuccess時隨msg寫入成功日誌, 失敗時以排錯行(step為settings)見於錯誤日誌; 只有警告者不寫錯誤日誌
//zipFile以替身取代(寫出目標檔, 供斷言有無產生壓縮檔); setProg以記錄引數之包裝取代而仍走w-zip之判定, 結束時重設為預設


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-settings')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let SECRET = 'Zq7-marker'
let wExe = 'warning: settings.path7zexe is not an existing file, using the default 7-Zip'
let wLog = 'warning: invalid settings.logFd, no log is written'
let wSet = 'warning: invalid settings, ignored'
let wType = 'warning: keepFiles does not filter by fileType'
let wKey = 'warning: unknown key in settings, ignored'

let realZipFile = m7z.zipFile
let realSetProg = m7z.setProg
let progs = []
let seq = 0


//mk, 每次建立新夾: 來源檔, 目標壓縮檔路徑, 日誌夾路徑, 假執行檔
function mk() {
    seq++
    let fd = path.join(fdTest, `c${seq}`)
    fs.mkdirSync(fd, { recursive: true })
    let src = path.join(fd, 'data.txt')
    let exe = path.join(fd, 'fake7z.exe')
    fs.writeFileSync(src, 'data', 'utf8')
    fs.writeFileSync(exe, 'exe', 'utf8')
    let tar = path.join(fd, 'x.7z')
    return { fd, src, exe, tar, logFd: path.join(fd, 'log'), step: { func: 'zipFile', src, tar }, done: `zipFile done: ${tar}` }
}


//run, 執行WBackup, 擋下日誌之console通報
async function run(inp) {
    let log = console.log
    console.log = () => {}
    try {
        return { ok: true, value: await WBackup(inp) }
    }
    catch (err) {
        return { ok: false, value: err }
    }
    finally {
        console.log = log
    }
}


//checkOk, 成功且msg逐項為items, 其後為finish at, 並已產生壓縮檔
function checkOk(o, r, items, label) {
    assert.strictEqual(r.ok, true, label)
    assert.deepStrictEqual(r.value.slice(0, -1), items, label)
    assert.ok(/^finish at \d{4}/.test(r.value[r.value.length - 1]), label)
    assert.strictEqual(fs.readFileSync(o.tar, 'utf8'), 'zipped', label)
}


//logs, 日誌夾內之檔名(前綴)與內容; 夾不存在為[]
function logs(logFd) {
    if (!fs.existsSync(logFd)) {
        return []
    }
    return fs.readdirSync(logFd).sort().map((n) => [n.split('-')[0], fs.readFileSync(path.join(logFd, n), 'utf8')])
}


//throwing, 讀取key即拋錯(訊息含SECRET)之物件
function throwing(key, o = {}) {
    return Object.defineProperty(o, key, {
        enumerable: true,
        get() {
            throw new Error(SECRET)
        },
    })
}


describe('unit-WBackup-settings', function() {
    this.timeout(30000)

    beforeEach(function() {
        progs = []
        m7z.setProg = (...a) => {
            progs.push(a)
            return realSetProg(...a)
        }
        m7z.zipFile = async(src, tar) => {
            fs.writeFileSync(tar, 'zipped', 'utf8')
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
    })

    afterEach(function() {
        m7z.zipFile = realZipFile
        m7z.setProg = realSetProg
        realSetProg()
    })

    after(function() {
        rmTree(fdTest)
    })

    it('T01 path7zexe無效(不存在, 資料夾, 非字串, 空字串, 含NUL, 讀取拋錯): 照常備份並加一則警告, 不含路徑; 給logFd與否皆同', async function() {
        let bads = [`./${SECRET}/7z.exe`, fdTest, 123, '', `a\0${SECRET}`, {}, true, ['x']].map((v) => ({ path7zexe: v })).concat(throwing('path7zexe'))
        for (let [i, s] of bads.entries()) {
            for (let withLog of [false, true]) {
                let o = mk()
                let settings = withLog ? Object.defineProperties({ logFd: o.logFd, logWhenSuccess: true }, Object.getOwnPropertyDescriptors(s)) : s
                let r = await run([{ settings }, o.step])
                checkOk(o, r, [wExe, o.done], `[${i}] ${withLog}`)
                assert.deepStrictEqual(logs(o.logFd), withLog ? [['success', JSON.stringify(r.value, null, 2)]] : [], `[${i}] ${withLog}: 只寫成功日誌, 內容即回傳值`)
            }
        }
        assert.ok(progs.every((a) => a.length === 1 && a[0] !== undefined), '不得以undefined呼叫setProg(會重設執行檔)')
        assert.strictEqual(progs.length, 16, '讀取拋錯者不呼叫setProg')
    })

    it('T02 path7zexe有效或未給(undefined, null): 無警告, 有效者交給setProg', async function() {
        for (let [i, path7zexe] of [undefined, null].entries()) {
            let o = mk()
            checkOk(o, await run([{ settings: { path7zexe } }, o.step]), [o.done], `[${i}]`)
        }
        assert.strictEqual(progs.length, 0)
        let o = mk()
        checkOk(o, await run([{ settings: { path7zexe: o.exe } }, o.step]), [o.done], '有效')
        assert.deepStrictEqual(progs, [[o.exe]])
        let fl = path.join(o.fd, 'l.exe')
        if (mkFileLink(o.exe, fl)) { //執行檔為連結者照用; Windows未取得權限者建不出
            checkOk(o, await run([{ settings: { path7zexe: fl } }, o.step]), [o.done], '連結')
            assert.deepStrictEqual(progs[1], [fl])
        }
    })

    it('T03 執行檔為連結者之判定全交setProg, 不先自行篩掉(以替身模擬收下)', async function() {
        let o = mk()
        m7z.setProg = (p) => {
            progs.push([p])
            return { success: 'done: ' + p }
        }
        checkOk(o, await run([{ settings: { path7zexe: 'any-link' } }, o.step]), [o.done], 't03')
        assert.deepStrictEqual(progs, [['any-link']])
    })

    it('T04 logFd給了而非字串, 或讀取拋錯: 照常備份, 不寫日誌, 加一則警告; 先前設定步驟之logFd亦不沿用', async function() {
        for (let [i, s] of [123, 0, false, {}, [SECRET]].map((v) => ({ logFd: v, logWhenSuccess: true })).concat(throwing('logFd', { logWhenSuccess: true })).entries()) {
            let o = mk()
            checkOk(o, await run([{ settings: { logFd: o.logFd } }, { settings: s }, o.step]), [wLog, o.done], `[${i}]`)
            assert.deepStrictEqual(logs(o.logFd), [], `[${i}]`)
        }
    })

    it('T05 logFd未給(undefined, null)或為空字串: 不警告, 沿用先前設定步驟之logFd, 先前亦未給者不寫日誌', async function() {
        for (let [i, logFd] of [undefined, null, ''].entries()) {
            let o = mk()
            let logged = []
            let write = fs.writeFileSync
            fs.writeFileSync = (fp, ...a) => {
                if (/\.log$/.test(String(fp))) {
                    logged.push(fp)
                    return
                }
                return write(fp, ...a)
            }
            try {
                checkOk(o, await run([{ settings: { logFd, logWhenSuccess: true } }, o.step]), [o.done], `[${i}]`)
            }
            finally {
                fs.writeFileSync = write
            }
            assert.deepStrictEqual(logged, [], `[${i}]`)
            let p = mk()
            let r = await run([{ settings: { logFd: p.logFd, logWhenSuccess: true } }, { settings: { logFd } }, p.step])
            checkOk(p, r, [p.done], `[${i}]`)
            assert.deepStrictEqual(logs(p.logFd), [['success', JSON.stringify(r.value, null, 2)]], `[${i}]`)
        }
    })

    it('T06 settings給了而非物件(字串, 數字, 陣列, 布林, 函數, 已撤銷之Proxy): 忽略並加一則警告, 其後步驟照常, 先前之設定不受影響', async function() {
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        for (let [i, settings] of [SECRET, '', 123, 0, [], [{ logFd: 'x' }], true, false, () => {}, proxy].entries()) {
            let o = mk()
            let r = await run([{ settings: { logFd: o.logFd, logWhenSuccess: true } }, { settings }, o.step])
            checkOk(o, r, [wSet, o.done], `[${i}]`)
            assert.deepStrictEqual(logs(o.logFd), [['success', JSON.stringify(r.value, null, 2)]], `[${i}]`)
        }
        assert.strictEqual(progs.length, 0)
    })

    it('T07 settings為類別實例, 帶繼承鍵之物件者照用; null視為未給(該步驟既非設定步驟亦無func)', async function() {
        class Settings {
            constructor(logFd) {
                this.logFd = logFd
                this.logWhenSuccess = true
            }
        }
        for (let [i, f] of [(d) => new Settings(d), (d) => Object.create({ logFd: d, logWhenSuccess: true }), (d) => Object.assign(Object.create(null), { logFd: d, logWhenSuccess: true })].entries()) {
            let o = mk()
            let r = await run([{ settings: f(o.logFd) }, o.step])
            checkOk(o, r, [o.done], `[${i}]`)
            assert.deepStrictEqual(logs(o.logFd), [['success', JSON.stringify(r.value, null, 2)]], `[${i}]`)
        }
        let o = mk()
        assert.deepStrictEqual(await run([{ settings: null }, o.step]), { ok: false, value: 'invalid func' }, 'null')
        assert.ok(!fs.existsSync(o.tar), 'null')
    })

    it('T13 settings內有未宣告之鍵(如把logFd寫成logfd): 照常備份, 每個設定步驟加一則警告; 已宣告之鍵照用; 列舉鍵名拋錯者不警告', async function() {
        let o = mk()
        let r = await run([{ settings: { logfd: o.logFd, note: 'x' } }, o.step])
        checkOk(o, r, [wKey, o.done], 'logfd')
        assert.ok(!fs.existsSync(o.logFd), '寫錯者不生效')

        //與其他警告並存: 依序為未宣告之鍵, logFd, path7zexe; 其後之有效設定照用
        let p = mk()
        let r2 = await run([{ settings: { logFd: 5, path7zexe: 'nope', a: 1 } }, { settings: { logFd: p.logFd, logWhenSuccess: true } }, p.step])
        checkOk(p, r2, [wKey, wLog, wExe, p.done], '並存')
        assert.deepStrictEqual(logs(p.logFd), [['success', JSON.stringify(r2.value, null, 2)]])

        //列舉鍵名拋錯(Proxy)
        let q = mk()
        let px = new Proxy({ logFd: q.logFd }, {
            ownKeys() {
                throw new Error(SECRET)
            },
        })
        checkOk(q, await run([{ settings: px }, q.step]), [q.done], 'ownKeys')
    })

    it('T14 其後步驟失敗: 錯誤日誌之警告行列出鍵名, 不含其值(含路徑內出現者), 其後之警告行不帶鍵名', async function() {
        let o = mk()
        m7z.zipFile = async() => {
            throw new Error('x')
        }
        let r = await run([{ settings: { logFd: o.logFd, path7zexe: 'nope', password: SECRET } }, { ...o.step, tar: path.join(o.fd, `${SECRET}.7z`) }])
        assert.strictEqual(r.ok, false)
        let [[type, c]] = logs(o.logFd)
        assert.strictEqual(type, 'error')
        assert.ok(!c.includes(SECRET), c)
        let ls = c.split('\n').filter((l) => l.startsWith('{"step"')).map((l) => JSON.parse(l))
        assert.deepStrictEqual(ls.slice(0, 2), [
            { step: 'settings', src: null, tar: null, error: wKey, keys: ['password'] },
            { step: 'settings', src: null, tar: null, error: wExe },
        ])
        assert.strictEqual(path.basename(ls[2].tar), '***.7z')
    })

    it('T08 logWhenSuccess, logWhenError非布林或讀取拋錯者維持原值(預設只寫錯誤日誌)', async function() {
        for (let [i, f] of [(o) => Object.assign(o, { logWhenSuccess: 1, logWhenError: 0 }), (o) => throwing('logWhenError', throwing('logWhenSuccess', o))].entries()) {
            let o = mk()
            checkOk(o, await run([{ settings: f({ logFd: o.logFd }) }, o.step]), [o.done], `[${i}]`)
            assert.deepStrictEqual(logs(o.logFd), [], `[${i}]`)
            let r = await run([{ settings: f({ logFd: o.logFd }) }, { ...o.step, src: path.join(o.fd, 'none') }])
            assert.strictEqual(r.ok, false)
            assert.deepStrictEqual(logs(o.logFd).map((v) => v[0]), ['error'], `[${i}]`)
        }
    })

    it('T09 其後步驟失敗: 錯誤日誌依發生次序含各警告之排錯行(step為settings), 不含路徑', async function() {
        let o = mk()
        let src = path.join(o.fd, 'none')
        let r = await run([
            { settings: SECRET },
            { settings: { logFd: 5 } },
            { settings: { logFd: o.logFd, path7zexe: `./${SECRET}` } },
            { func: 'zipFile', src, tar: o.tar },
        ])
        assert.deepStrictEqual(r, { ok: false, value: 'invalid src: must be an existing file' })
        let ls = logs(o.logFd)
        assert.strictEqual(ls.length, 1)
        assert.strictEqual(ls[0][0], 'error')
        assert.ok(!ls[0][1].includes(SECRET))
        assert.deepStrictEqual(ls[0][1].split('\n').map((v) => JSON.parse(v)), [
            'invalid src: must be an existing file',
            { step: 'settings', src: null, tar: null, error: wSet },
            { step: 'settings', src: null, tar: null, error: wLog },
            { step: 'settings', src: null, tar: null, error: wExe },
            { step: 'zipFile', src, tar: o.tar, error: 'invalid src: must be an existing file' },
        ])
    })

    it('T10 執行前檢查不合者: 設定步驟未執行(不呼叫setProg, 無警告), 只取其日誌設定寫錯誤日誌; 只有警告者不寫錯誤日誌', async function() {
        let o = mk()
        assert.deepStrictEqual(await run([{ settings: { logFd: o.logFd, logWhenSuccess: true, path7zexe: o.exe } }, { settings: SECRET }, { func: 'nope' }]), { ok: false, value: 'invalid func' })
        assert.deepStrictEqual(logs(o.logFd), [['error', `"invalid func"\n${JSON.stringify({ step: 'nope', src: null, tar: null, error: 'invalid func', stepNo: 3 })}`]])
        assert.strictEqual(progs.length, 0)
        let p = mk()
        checkOk(p, await run([{ settings: { logFd: p.logFd, path7zexe: 5 } }, p.step]), [wExe, p.done], '只有警告')
        assert.deepStrictEqual(logs(p.logFd), [])
    })

    it('T11 keepFiles步驟給了fileType(含讀取拋錯): 於清理結果之前加一則警告, 仍不依副檔名清理; 未給者無警告', async function() {
        let mkKeep = () => {
            let o = mk()
            let fd = path.join(o.fd, 'keep')
            fs.mkdirSync(fd)
            fs.writeFileSync(path.join(fd, '20200101.zip'), 'a', 'utf8')
            fs.writeFileSync(path.join(fd, '20200102.7z'), 'b', 'utf8')
            return { o, fd }
        }
        for (let [i, [f, warned]] of [[(s) => ({ ...s, fileType: 'zip' }), true], [(s) => ({ ...s, fileType: '' }), true], [(s) => throwing('fileType', s), true], [(s) => ({ ...s, fileType: undefined }), false], [(s) => ({ ...s, fileType: null }), false], [(s) => s, false]].entries()) {
            let { fd } = mkKeep()
            let r = await run([f({ func: 'keepFiles', src: fd, dayLimit: 30 })])
            assert.strictEqual(r.ok, true, `[${i}]`)
            assert.deepStrictEqual(r.value.slice(0, -1), [...(warned ? [wType] : []), `keepFiles done: ${fd}`], `[${i}]`)
            assert.deepStrictEqual(fs.readdirSync(fd), [], `[${i}]`)
        }
        //清理失敗者之錯誤日誌亦見得到
        let { o, fd } = mkKeep()
        let fdNone = path.join(fd, 'none')
        await run([{ settings: { logFd: o.logFd } }, { func: 'keepFiles', src: fdNone, dayLimit: 30, fileType: 'zip' }])
        assert.deepStrictEqual(logs(o.logFd)[0][1].split('\n').slice(1).map((v) => JSON.parse(v)), [
            { step: 'keepFiles', src: fdNone, tar: null, error: wType },
            { step: 'keepFiles', src: fdNone, tar: null, error: 'invalid src: must be an existing folder' },
        ])
    })

    it('T12 兩個範例設定檔之keepFiles步驟不給fileType', function() {
        for (let fn of ['setting-7z.json', 'setting-zip.json']) {
            let steps = JSON5.parse(fs.readFileSync(path.join(fdRoot, fn), 'utf8')).filter((v) => v.func === 'keepFiles')
            assert.deepStrictEqual(steps.map((v) => Object.keys(v)), [['func', 'src', 'format', 'dayLimit']], fn)
        }
    })

    it('Z01 真7-Zip: path7zexe不存在者以預設執行檔產生壓縮檔並警告(無7-Zip則略過)', async function() {
        if (!fs.existsSync(fp7z)) {
            this.skip()
        }
        m7z.zipFile = realZipFile
        let o = mk()
        let r = await run([{ settings: { path7zexe: path.join(o.fd, SECRET) } }, o.step])
        assert.deepStrictEqual(r.value.slice(0, 2), [wExe, o.done])
        assert.strictEqual(fs.readFileSync(o.tar).subarray(0, 2).toString('latin1'), '7z')
    })

})
