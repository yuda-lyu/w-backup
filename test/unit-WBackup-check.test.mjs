import fs from 'fs'
import path from 'path'
import vm from 'vm'
import assert from 'assert/strict'
import JSON5 from 'json5'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import checkSteps, { stepKeys, settingsStepKeys, settingsKeys } from '../src/checkSteps.mjs'


//需求來源: 規則帳本 R17. 執行前檢查全部步驟, 任一不合即以固定訊息整次拒絕, 一步都不執行; 設定檔與直接傳入同一套根節點檢查; 各步驟之鍵名為封閉集合, 可用鍵只定義於src/checkSteps.mjs, README之表與之一致
//m7z以替身取代(記錄呼叫並寫出目標檔), 故「未執行」有鑑別力; 清理對象皆為本檔自建之夾. 錯誤日誌之內容另見unit-WBackup-faillog(F08, F09, F17)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-check')
let msgRoot = 'input is not a string for path of json file or not an array for settings'
let msgStep = 'invalid step: must be a plain object'
let msgFunc = 'invalid func'
let msgKey = 'invalid key of step'

let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip, setProg: m7z.setProg }
let calls = []
let seq = 0


//mk, 每次建立新夾: 來源, 內有3個逾期備份之清理對象, 各步驟之有效寫法(鍵齊全)
function mk() {
    seq++
    let fd = path.join(fdTest, `c${seq}`)
    let fdSrc = path.join(fd, 'src')
    let fdKeep = path.join(fd, 'keep')
    let fdOut = path.join(fd, 'out')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdKeep)
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, 'data', 'utf8')
    for (let n of ['20200101.7z', '20200102.7z', '20200103.7z']) {
        fs.writeFileSync(path.join(fdKeep, n), n, 'utf8')
    }
    let tar = (n) => path.join(fdOut, n)
    let steps = {
        zipFile: { func: 'zipFile', src: fpSrc, tar: tar('f.7z'), level: 1, pw: 'abc' },
        zipFolder: { func: 'zipFolder', src: fdSrc, tar: tar('d.7z'), level: 1, pw: 'abc' },
        unzip: { func: 'unzip', src: fpSrc, tar: tar('u') },
        copyFile: { func: 'copyFile', src: fpSrc, tar: tar('c.txt') },
        copyFolder: { func: 'copyFolder', src: fdSrc, tar: tar('c') },
        keepFiles: { func: 'keepFiles', src: fdKeep, dayLimit: 30, format: 'YYYYMMDD', fileType: '7z' },
    }
    return { fd, fdOut, fdKeep, fpSrc, steps, logFd: path.join(fd, 'log') }
}


//run, 執行WBackup, 擋下日誌之console通報; 回傳{ ok, value }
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


//checkNone, 以msg拒絕且一步都未執行: 無任何產出, 未呼叫7z與setProg, 舊備份全在
function checkNone(o, r, msg, label) {
    assert.deepEqual(r, { ok: false, value: msg }, label)
    assert.deepEqual(calls, [], label)
    assert.equal(fs.existsSync(o.fdOut), false, label)
    assert.deepEqual(fs.readdirSync(o.fdKeep), ['20200101.7z', '20200102.7z', '20200103.7z'], label)
}


//byBoth, 同一設定直接傳入與寫成設定檔各跑一次
async function byBoth(o, inp, fn) {
    await fn(await run(inp), '直接傳入')
    let fp = path.join(o.fd, 's.json')
    fs.writeFileSync(fp, JSON.stringify(inp), 'utf8')
    await fn(await run(fp), '設定檔')
}


describe('unit-WBackup-check', function() {
    this.timeout(30000)

    beforeEach(function() {
        calls = []
        for (let k of ['zipFile', 'zipFolder', 'unzip']) {
            m7z[k] = async(src, tar) => {
                calls.push(k)
                fs.mkdirSync(path.dirname(tar), { recursive: true })
                fs.writeFileSync(tar, 'out', 'utf8')
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
        }
        m7z.setProg = () => {
            calls.push('setProg')
            return { success: 'done' }
        }
    })

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('V01 任一步驟之func不認得或漏給: 整次以invalid func拒絕, 其前與其後之步驟皆不執行, keepFiles不刪檔', async function() {
        let bads = ['zipFlie', 'ZipFile', ' zipFile', '', 'settings', 'constructor', '__proto__', 'toString', null, 0, true, {}, ['zipFile']]
        for (let [i, func] of [...bads, undefined].entries()) {
            for (let at of [0, 1, 2]) {
                let o = mk()
                let { src, tar } = o.steps.zipFile
                let inp = [o.steps.copyFile, o.steps.keepFiles]
                inp.splice(at, 0, func === undefined ? { src, tar } : { func, src, tar })
                await byBoth(o, inp, (r, by) => checkNone(o, r, msgFunc, `[${i}] 第${at + 1}步 ${by}`))
            }
        }
        //對照: 同一組步驟而func正確者, 三步皆執行且舊備份已刪
        let o = mk()
        let r = await run([o.steps.zipFile, o.steps.copyFile, o.steps.keepFiles])
        assert.equal(r.ok, true)
        assert.deepEqual(calls, ['zipFile'])
        assert.deepEqual(fs.readdirSync(o.fdOut).sort(), ['c.txt', 'f.7z'])
        assert.deepEqual(fs.readdirSync(o.fdKeep), [])
    })

    it('V02 根節點須為非空陣列: 設定檔與直接傳入同一訊息, 不寫日誌, 物件之各值不執行', async function() {
        let o = mk()
        let step = { settings: { logFd: o.logFd } }
        for (let [i, inp] of [[], {}, o.steps.keepFiles, { a: step, b: o.steps.keepFiles }, { length: 2, 0: step, 1: o.steps.keepFiles }, 5, true, null].entries()) {
            await byBoth(o, inp, (r, by) => checkNone(o, r, msgRoot, `[${i}] ${by}`))
        }
        let fp = path.join(o.fd, 's.json') //內容為字串者不當成另一設定檔之路徑
        let fp2 = path.join(o.fd, 's2.json')
        fs.writeFileSync(fp2, JSON.stringify([o.steps.keepFiles]), 'utf8')
        fs.writeFileSync(fp, JSON.stringify(fp2), 'utf8')
        checkNone(o, await run(fp), msgRoot, '內容為字串')
        checkNone(o, await run(undefined), msgRoot, 'undefined')
        checkNone(o, await run(''), msgRoot, '空字串')
        assert.equal(fs.existsSync(o.logFd), false)
    })

    it('V03 每一步須為一般物件: 其餘(含恰一項者)以固定訊息拒絕; 無原型與他realm之一般物件照用', async function() {
        class Step {
            constructor(s) {
                Object.assign(this, s)
            }
        }
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        let list = (s) => [null, 'zipFile', '', 5, true, [], [s], new Step(s), Object.create(s), new Map(), () => {}, proxy, undefined]
        for (let i = 0; i < list({}).length; i++) {
            let o = mk()
            let bad = list(o.steps.copyFile)[i]
            checkNone(o, await run([bad]), msgStep, `[${i}] 恰一項`)
            checkNone(o, await run([o.steps.copyFile, bad, o.steps.keepFiles]), msgStep, `[${i}]`)
        }
        let o = mk()
        checkNone(o, await run([o.steps.keepFiles, , o.steps.keepFiles]), msgStep, '空位') //eslint-disable-line no-sparse-arrays
        checkNone(o, await run([{}]), msgFunc, '空物件為漏給func')
        let c = vm.runInNewContext('JSON.parse(c)', { c: JSON.stringify(o.steps.copyFile) })
        assert.notEqual(Object.getPrototypeOf(c), Object.prototype)
        let r = await run([c, Object.assign(Object.create(null), o.steps.zipFile)])
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(fs.readdirSync(o.fdOut).sort(), ['c.txt', 'f.7z'])
    })

    it('V04 各步驟出現未宣告之鍵(不論其值): 以固定訊息拒絕, 一步都不執行; 該步驟之鍵齊給者照常執行', async function() {
        let all = [...new Set([...stepKeys.values()].flat())]
        for (let func of stepKeys.keys()) {
            calls = []
            let o = mk()
            let step = o.steps[func]
            assert.deepEqual(Object.keys(step), stepKeys.get(func), `${func}: 前提, 有效寫法含全部可用鍵`)
            let others = all.filter((k) => !(k in step)) //他步驟可用而本步驟不收者
            for (let k of ['password', 'PW', 'Pw', 'pw ', 'Func', 'dayLimt', '', '__proto__', 'settings', ...others]) {
                for (let v of ['x', null, undefined]) {
                    if (k === 'settings' && v === 'x') {
                        continue //給了settings者為設定步驟, 見V05
                    }
                    let bad = { ...step }
                    Object.defineProperty(bad, k, { value: v, enumerable: true })
                    let label = `${func} '${k}' ${v}`
                    checkNone(o, await run([o.steps.copyFile, bad, o.steps.keepFiles]), msgKey, label)
                }
            }
            let r = await run([step])
            assert.equal(r.ok, true, `${func}: ${r.value}`)
            assert.ok(r.value.some((c) => c.startsWith(`${func} done: `)), `${func}: ${r.value}`)
        }
        //經設定檔(JSON5)者同: 把pw寫成password
        calls = []
        let o = mk()
        let { pw, ...step } = o.steps.zipFile
        await byBoth(o, [{ ...step, password: pw }, o.steps.keepFiles], (r, by) => checkNone(o, r, msgKey, by))
    })

    it('V05 設定步驟只收settings: 與func並列, 或日誌設定寫在外層者拒絕; settings物件內之未宣告鍵不拒絕(只警告)', async function() {
        assert.deepEqual(settingsStepKeys, ['settings'])
        for (let settings of [{}, { logWhenSuccess: false }, 'x']) {
            for (let kv of [{ func: 'copyFile' }, { logFd: 'x' }, { pw: 'abc' }]) {
                let o = mk()
                checkNone(o, await run([{ settings, ...kv }, o.steps.keepFiles]), msgKey, JSON.stringify([settings, kv]))
            }
        }
        let o = mk()
        let r = await run([{ settings: { other: 1 } }, o.steps.copyFile])
        assert.equal(r.ok, true)
        assert.deepEqual(r.value.slice(0, -1), ['warning: unknown key in settings, ignored', `copyFile done: ${o.steps.copyFile.tar}`])
    })

    it('V06 多個步驟不合: 以第一個不合者之訊息拒絕, 錯誤日誌逐步列出; 設定步驟在其後者照取日誌設定, 不套用path7zexe', async function() {
        let o = mk()
        let { src, tar } = o.steps.copyFile
        let inp = [
            { ...o.steps.copyFile, pw: 'Zq7-1', fmt: 'Zq7-2' },
            o.steps.keepFiles,
            5,
            { settings: { logFd: o.logFd, logWhenSuccess: true, path7zexe: o.fpSrc }, func: 'x' },
            { func: 'nope' },
        ]
        checkNone(o, await run(inp), msgKey)
        let names = fs.readdirSync(o.logFd)
        assert.equal(names.length, 1)
        assert.ok(names[0].startsWith('error-'), names[0])
        let c = fs.readFileSync(path.join(o.logFd, names[0]), 'utf8')
        assert.ok(!c.includes('Zq7'), '日誌不得含未宣告之鍵之值')
        assert.deepEqual(c.split('\n').map((l) => JSON.parse(l)), [
            msgKey,
            { step: 'copyFile', src, tar, error: msgKey, stepNo: 1, keys: ['pw', 'fmt'] },
            { step: null, src: null, tar: null, error: msgStep, stepNo: 3 },
            { step: 'settings', src: null, tar: null, error: msgKey, stepNo: 4, keys: ['func'] },
            { step: 'nope', src: null, tar: null, error: msgFunc, stepNo: 5 },
        ])

        //後一設定步驟之logFd無效: 同執行時之規定, 不寫日誌
        let p = mk()
        checkNone(p, await run([{ settings: { logFd: p.logFd } }, { settings: { logFd: 5 } }, { func: 'nope' }]), msgFunc)
        assert.equal(fs.existsSync(p.logFd), false)
    })

    it('V07 settings與func於檢查時各讀一次, 執行用同一份; 未宣告之鍵不讀其值; 讀取拋錯者原樣拒絕且一步都不執行', async function() {
        let o = mk()
        //once, 第2次起讀得later之存取器
        let once = (s, k, v, later) => {
            let n = 0
            return Object.defineProperty(s, k, {
                enumerable: true,
                configurable: true,
                get() {
                    n++
                    return n === 1 ? v : later
                },
            })
        }
        let { src, tar } = o.steps.copyFile
        let r = await run([once({}, 'settings', { logFd: o.logFd, logWhenSuccess: true }, null), once({ src, tar }, 'func', 'copyFile', 'keepFiles')])
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(r.value.slice(0, -1), [`copyFile done: ${tar}`])
        assert.equal(fs.readdirSync(o.logFd).length, 1, '日誌設定取第1次讀得者')

        let n = 0
        let p = mk()
        let bad = Object.defineProperty({ ...p.steps.copyFile }, 'password', {
            enumerable: true,
            get() {
                n++
                return 'x'
            },
        })
        checkNone(p, await run([bad, p.steps.keepFiles]), msgKey)
        assert.equal(n, 0)

        let thrown = new Error('boom')
        let throwing = (k) => Object.defineProperty({}, k, {
            enumerable: true,
            get() {
                throw thrown
            },
        })
        for (let [i, s] of [throwing('settings'), throwing('func'), new Proxy({ ...p.steps.copyFile }, {
            ownKeys() {
                throw thrown
            },
        })].entries()) {
            let r = await run([p.steps.copyFile, s, p.steps.keepFiles])
            assert.equal(r.value, thrown, `[${i}]`)
            checkNone(p, { ok: r.ok, value: '' }, '', `[${i}]`)
        }
        let u = await run([Object.defineProperty({}, 'func', {
            enumerable: true,
            get() {
                throw undefined //eslint-disable-line no-throw-literal
            },
        }), p.steps.keepFiles])
        checkNone(p, u, undefined, '拋出undefined者仍為不合')
    })

    it('V08 README〈各步驟可用之鍵〉之表與stepKeys, settingsStepKeys, settingsKeys一致(步驟, 鍵名與次序)', function() {
        let c = fs.readFileSync(path.join(fdRoot, 'README.md'), 'utf8').replace(/\r\n/g, '\n')
        let sec = c.split('\n### 各步驟可用之鍵\n')
        assert.equal(sec.length, 2)
        let rows = sec[1].split('\n### ')[0].split('\n').filter((l) => l.startsWith('| ')).slice(2).map((l) => l.split('|').slice(1, -1).map((v) => v.trim()))
        let names = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1])
        let table = rows.map((v) => {
            assert.equal(v.length, 3, v.join('|'))
            return [names(v[0])[0] ?? '', [...names(v[1]), ...names(v[2])]]
        })
        assert.deepEqual(table, [['', settingsStepKeys], ...stepKeys])

        //settings物件內可用之鍵
        let ls = sec[1].split('\n### ')[0].split('\n').filter((l) => l.startsWith('- `settings`物件內可用之鍵:'))
        assert.equal(ls.length, 1)
        assert.deepEqual(names(ls[0].split('.')[0]).slice(1), settingsKeys)
    })

    it('V09 兩個範例設定檔與README〈用法〉之設定皆通過檢查', function() {
        for (let fn of ['setting-7z.json', 'setting-zip.json']) {
            let s = JSON5.parse(fs.readFileSync(path.join(fdRoot, fn), 'utf8'))
            assert.ok(s.length > 1, fn)
            assert.deepEqual(checkSteps(s).filter((t) => t.failed), [], fn)
        }
        let c = fs.readFileSync(path.join(fdRoot, 'README.md'), 'utf8')
        let m = c.match(/await WBackup\((\[[\s\S]+?\n\])\)/)
        assert.deepEqual(checkSteps(JSON5.parse(m[1])).map((t) => [t.func, t.failed]), [['zipFolder', undefined], ['keepFiles', undefined]])
    })

})
