import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'


//需求來源: 規則帳本 R21. 直接傳入之設定於呼叫當下讀成快照(每鍵只讀一次), 其後使用端改動所傳入之陣列, 步驟與settings不影響本次執行; 設定須為真陣列
//m7z以替身取代, 記錄引數並可於呼叫時改動設定(步驟之間之時點)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-snapshot')
let msgRoot = 'input is not a string for path of json file or not an array for settings'
let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip, setProg: m7z.setProg }
let calls = []
let onZip = () => {}
let seq = 0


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


//mk, 每次建立新夾與一組七步設定(首步為壓縮, 供於其執行時改動其後各步); keep為清理對象, keep2為改動後才會指到者, 其內皆為逾期檔
function mk() {
    let fd = path.join(fdTest, `c${++seq}`)
    let at = (...p) => path.join(fd, ...p)
    for (let n of ['src', 'keep', 'keep2']) {
        fs.mkdirSync(at(n), { recursive: true })
    }
    fs.writeFileSync(at('src', 'a.txt'), 'a', 'utf8')
    fs.writeFileSync(at('src', 'b.txt'), 'b', 'utf8')
    fs.writeFileSync(at('keep', '01022020.txt'), 'x', 'utf8')
    fs.writeFileSync(at('keep2', '01022020.txt'), 'x', 'utf8')
    fs.writeFileSync(at('keep2', '20200102.txt'), 'x', 'utf8')
    let inp = [
        { func: 'zipFile', src: at('src', 'a.txt'), tar: at('first.7z') },
        { settings: { logFd: at('log'), logWhenSuccess: true, logWhenError: true, path7zexe: at('src', 'a.txt') } },
        { func: 'zipFolder', src: at('src'), tar: at('d.7z'), level: 5, pw: 'abc' },
        { func: 'copyFile', src: at('src', 'a.txt'), tar: at('c.txt') },
        { func: 'copyFolder', src: at('src'), tar: at('cf') },
        { func: 'unzip', src: at('src', 'a.txt'), tar: at('u') },
        { func: 'keepFiles', src: at('keep'), dayLimit: 30, format: 'DDMMYYYY' },
    ]
    return { fd, at, inp }
}


//changes, 使用端之各種改動
let changes = {
    改值: ({ at, inp }) => {
        Object.assign(inp[1].settings, { logFd: at('log2'), logWhenSuccess: false, path7zexe: at('src', 'b.txt') })
        Object.assign(inp[2], { func: 'zipFile', tar: at('d2.7z'), level: 9, pw: 'xyz' })
        Object.assign(inp[3], { src: at('src', 'b.txt'), tar: at('c2.txt') })
        Object.assign(inp[4], { tar: at('cf2') })
        Object.assign(inp[5], { tar: at('u2') })
        Object.assign(inp[6], { src: at('keep2'), dayLimit: 1, format: 'YYYYMMDD' })
    },
    刪鍵: ({ inp }) => {
        inp.slice(1).forEach((v) => Object.keys(v.settings ?? {}).forEach((k) => delete v.settings[k]))
        inp.slice(1).forEach((v) => Object.keys(v).forEach((k) => delete v[k]))
    },
    補鍵: ({ at, inp }) => {
        inp[1].settings.logfd = 'x'
        inp[2].password = 'x'
        inp[3].settings = { logFd: at('log2') }
        inp[4].x = 1
        inp[6].fileType = 'txt'
    },
    改陣列: ({ inp }) => {
        inp.splice(1, 6, { func: 'nope' })
    },
}


//check, 執行結果須與未改動者相同
function check(o, r, label) {
    assert.equal(r.ok, true, `${label}: ${r.value}`)
    let { at } = o
    assert.deepEqual(r.value.slice(0, -1), [
        `zipFile done: ${at('first.7z')}`,
        `zipFolder done: ${at('d.7z')}`,
        `copyFile done: ${at('c.txt')}`,
        `copyFolder done: ${at('cf')}`,
        `unzip done: ${at('u')}`,
        `keepFiles done: ${at('keep')}`,
    ], label)
    assert.deepEqual(calls, [
        ['zipFile', at('first.7z'), 1, ''],
        ['setProg', at('src', 'a.txt')],
        ['zipFolder', at('d.7z'), 5, 'abc'],
        ['unzip', at('u')],
    ], label)
    assert.deepEqual(fs.readdirSync(o.fd).sort(), ['c.txt', 'cf', 'keep', 'keep2', 'log', 'src'], label)
    assert.equal(fs.readFileSync(at('c.txt'), 'utf8'), 'a', label)
    assert.equal(fs.readdirSync(at('log')).filter((n) => n.startsWith('success-')).length, 1, label)
    assert.deepEqual(fs.readdirSync(at('keep')), [], label)
    assert.equal(fs.readdirSync(at('keep2')).length, 2, label)
}


describe('unit-WBackup-snapshot', function() {
    this.timeout(30000)

    beforeEach(function() {
        calls = []
        onZip = () => {}
        for (let k of ['zipFile', 'zipFolder', 'unzip']) {
            m7z[k] = async(src, tar, opt) => {
                calls.push(k === 'unzip' ? [k, tar] : [k, tar, opt.level, opt.pw])
                onZip(k)
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
        }
        m7z.setProg = (fp) => {
            calls.push(['setProg', fp])
            return { success: 'done' }
        }
    })

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('SN01 呼叫後立即改動(改值, 刪鍵, 補鍵, 換掉陣列項目): 仍依呼叫當下之設定執行', async function() {
        for (let [k, change] of Object.entries({ 不改: () => {}, ...changes })) {
            calls = []
            let o = mk()
            let r = await settle(() => {
                let p = WBackup(o.inp)
                change(o)
                return p
            })
            check(o, r, k)
        }
    })

    it('SN02 於步驟執行期間改動(其後之步驟尚未開始): 仍依呼叫當下之設定執行', async function() {
        for (let [k, change] of Object.entries(changes)) {
            calls = []
            let o = mk()
            let n = 0
            onZip = () => {
                if (n++ === 0) {
                    change(o)
                }
            }
            check(o, await settle(() => WBackup(o.inp)), k)
        }
    })

    it('SN03 每一步驟與settings之每一鍵, 以及陣列之每一項, 皆於呼叫返回前讀一次, 其後不再讀', async function() {
        let o = mk()
        let reads = {}
        let watch = (x, name) => {
            let r = Array.isArray(x) ? [] : {}
            for (let k of Object.keys(x)) {
                let key = `${name}.${k}`
                reads[key] = 0
                let v = typeof x[k] === 'object' ? watch(x[k], key) : x[k]
                Object.defineProperty(r, k, {
                    enumerable: true,
                    get() {
                        reads[key]++
                        return v
                    },
                })
            }
            return r
        }
        let inp = watch(o.inp, 'inp')
        let sync = null
        let r = await settle(() => {
            let p = WBackup(inp)
            sync = { ...reads }
            return p
        })
        check(o, r, 'reads')
        assert.deepEqual(sync, Object.fromEntries(Object.keys(reads).map((k) => [k, 1])))
        assert.deepEqual(reads, sync)
    })

    it('SN04 步驟之鍵讀取拋錯: 執行前即以拋出之值整次拒絕, 前後之步驟皆不執行, 該鍵只讀一次', async function() {
        for (let k of ['src', 'tar']) {
            calls = []
            let o = mk()
            let step = { ...o.inp[3] }
            let n = 0
            Object.defineProperty(step, k, {
                enumerable: true,
                get() {
                    n++
                    throw 'read-boom' //eslint-disable-line no-throw-literal
                },
            })
            let r = await settle(() => WBackup([o.inp[0], { settings: { logFd: o.at('log') } }, step, o.inp[6]]))
            assert.deepEqual(r, { ok: false, value: 'read-boom' }, k)
            assert.deepEqual(calls, [], k)
            assert.equal(fs.readdirSync(o.at('keep')).length, 1, k)
            assert.equal(n, 1, k)
            //排錯行: 讀得到之欄為設定值, 讀不到者如實註明
            let d = JSON.parse(fs.readFileSync(o.at('log', fs.readdirSync(o.at('log'))[0]), 'utf8').split('\n').pop())
            assert.deepEqual(d, { step: 'copyFile', src: o.inp[3].src, tar: o.inp[3].tar, error: 'read-boom', stepNo: 3, [k]: '(unreadable)' }, k)
        }
    })

    it('SN05 設定須為真陣列: 帶Symbol.toStringTag而冒充陣列之物件拒絕, 陣列帶該標籤者照用, 已撤銷之Proxy以固定訊息拒絕', async function() {
        let o = mk()
        let step = o.inp[3]
        let { proxy, revoke } = Proxy.revocable([step], {})
        revoke()
        for (let [k, inp] of Object.entries({
            tag: { [Symbol.toStringTag]: 'Array', length: 1, 0: step },
            arguments: (function() {
                return arguments //eslint-disable-line prefer-rest-params
            })(step),
            revoked: proxy,
            empty: [],
        })) {
            assert.deepEqual(await settle(() => WBackup(inp)), { ok: false, value: msgRoot }, k)
            assert.equal(fs.existsSync(o.at('c.txt')), false, k)
        }
        let r = await settle(() => WBackup(Object.assign([step], { [Symbol.toStringTag]: 'X' })))
        assert.equal(r.ok, true, String(r.value))
        assert.equal(fs.existsSync(o.at('c.txt')), true)
    })

})
