import fs from 'fs'
import path from 'path'
import assert from 'assert'
import ot from 'dayjs'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import keepFiles from '../src/keepFiles.mjs'
import backupFolder from '../src/backupFolder.mjs'
import withNow from './tools/withNow.mjs'
import { mkLink, rmTree, listTree } from './tools/linkTools.mjs'


//需求來源: 規則帳本 R6, R7, R11, R13(第1498項). 決定刪除範圍之參數(dayLimit, opt, format, funParseFileName, pre)給了而無效者一律於列舉, 建夾, 壓縮與刪除之前拒絕, 不改用預設, 訊息不含傳入之值
//拒絕者以「留存檔名集合不變」為主要斷言; 壓縮以替身取代m7z.zipFolder; 「現在」固定為cNow; 試刪只對自建之夾, 且外包一層自建空夾(box)以承接修前之錯誤清理範圍


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/keep-params')
let cNow = '2026-12-09'
let cYesterday = '20261208'
let msgDay = 'invalid dayLimit: must be a positive integer'
let msgOptDay = 'invalid opt.dayLimit: must be a positive integer'
let msgOpt = 'invalid opt: must be a readable object'
let msgFmt = 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators'
let msgPre = 'invalid opt.pre: must be a string that makes a single file name (no path separators, no control characters or <>:"|?*, not a Windows reserved device name)'
let SECRET = 'Zq7-marker'

//ages, 檔齡(日); 含30與31(界線: 檔齡須大於保留天數才刪)
let ages = [1, 2, 5, 10, 20, 30, 31, 40, 365, 366, 400]

//bads, 給了而無效之保留天數
let bads = ['0x10', '0b11', '0o17', Infinity, '1e400', 1e20, '9007199254740993', 0, -1, -5, 1.5, NaN, '', ' ', 'abc', '30天', true, [30], {}, 30n]

let realZipFolder = m7z.zipFolder
let calls = []
let seq = 0


function nameOf(age, pre = '') {
    return `${pre}${ot(cNow).add(-age, 'day').format('YYYYMMDD')}.7z`
}


//kept, 保留天數為n時應留存之檔名(排序後)
function kept(n) {
    return ages.filter((a) => a <= n).map((a) => nameOf(a)).sort()
}


//mk, 建立box/tar(內含names各檔)與box/src
function mk(names = ages.map((a) => nameOf(a))) {
    seq++
    let box = path.join(fdTest, `c${seq}`, 'box')
    let fdTar = path.join(box, 'tar')
    let fdSrc = path.join(box, 'src')
    fs.mkdirSync(fdTar, { recursive: true })
    fs.mkdirSync(fdSrc)
    fs.writeFileSync(path.join(fdSrc, 'data.txt'), 'data', 'utf8')
    for (let n of names) {
        fs.writeFileSync(path.join(fdTar, n), n, 'utf8')
    }
    return { box, fdTar, fdSrc }
}


function left(fd) {
    return fs.readdirSync(fd).sort()
}


async function settle(fn) {
    try {
        return { ok: true, value: await withNow(cNow, fn) }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


//throwing, 讀取key即拋錯(訊息含SECRET)之一般物件
function throwing(key, o = {}) {
    return Object.defineProperty(o, key, {
        enumerable: true,
        get() {
            throw new Error(SECRET)
        },
    })
}


//badOpts, 給了而非一般物件之opt; 帶format者使修前依該格式或預設格式清理
function badOpts() {
    class Opt {
        constructor() {
            this.format = 'YYYY-MM-DD'
        }
    }
    let { proxy, revoke } = Proxy.revocable({}, {})
    revoke()
    return [
        ['字串', 'YYYY-MM-DD'],
        ['陣列', ['YYYY-MM-DD']],
        ['數字', 123],
        ['布林', true],
        ['函數', () => {}],
        ['類別實例', new Opt()],
        ['繼承鍵', Object.create({ format: 'YYYY-MM-DD' })],
        ['已撤銷之Proxy', proxy],
    ]
}


describe('unit-keep-params', function() {
    this.timeout(30000)

    beforeEach(function() {
        calls = []
        m7z.zipFolder = async(src, tar, opt) => {
            calls.push({ src, tar, opt })
            fs.writeFileSync(tar, 'zipped', 'utf8')
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
    })

    afterEach(function() {
        m7z.zipFolder = realZipFolder
    })

    after(function() {
        rmTree(fdTest)
    })

    describe('保留天數', function() {

        it('D01 keepFiles, keepFiles步驟, backupFolder: 正整數與十進位數字字串照常, 只刪檔齡大於天數者(等於者保留)', async function() {
            for (let [i, [v, n]] of [[30, 30], ['30', 30], [' 30 ', 30], ['3e1', 30], [1, 1], ['1', 1], [365, 365]].entries()) {
                let a = mk()
                assert.deepStrictEqual(await settle(() => keepFiles(a.fdTar, v)), { ok: true, value: 'done: ' + a.fdTar }, `keepFiles [${i}]`)
                assert.deepStrictEqual(left(a.fdTar), kept(n), `keepFiles [${i}]`)

                let b = mk()
                let rb = await settle(() => WBackup([{ func: 'keepFiles', src: b.fdTar, dayLimit: v }]))
                assert.strictEqual(rb.ok, true, `步驟 [${i}]`)
                assert.strictEqual(rb.value[0], 'keepFiles done: ' + b.fdTar)
                assert.deepStrictEqual(left(b.fdTar), kept(n), `步驟 [${i}]`)

                //當輪壓縮檔即檔齡1者, 其名已存在時會略過, 故不放該檔
                let c = mk(ages.filter((x) => x !== 1).map((x) => nameOf(x)))
                let rc = await settle(() => backupFolder(c.fdSrc, c.fdTar, { dayLimit: v }))
                assert.deepStrictEqual(rc, { ok: true, value: { state: 'success', msg: { zip: `finish: ${c.fdTar}/${cYesterday}.7z`, keep: 'done: ' + c.fdTar } } }, `backupFolder [${i}]`)
                assert.deepStrictEqual(left(c.fdTar), kept(n), `backupFolder [${i}]`)
            }
        })

        it('D02 keepFiles: 無效, 未給者reject固定訊息, 不刪任何檔案(含非十進位, 無限大, 大於安全整數)', async function() {
            for (let [i, v] of [...bads, undefined, null].entries()) {
                let o = mk()
                let r = await settle(() => keepFiles(o.fdTar, v))
                assert.deepStrictEqual(left(o.fdTar), kept(Infinity), `[${i}] 留存檔`)
                assert.deepStrictEqual(r, { ok: false, value: msgDay }, `[${i}]`)
            }
        })

        it('D03 keepFiles步驟: 無效, 未給, 讀取拋錯者reject固定訊息, 不刪任何檔案', async function() {
            let steps = [...bads, undefined, null].map((dayLimit) => ({ dayLimit }))
            steps.push({}, throwing('dayLimit'))
            for (let [i, s] of steps.entries()) {
                let o = mk()
                Object.defineProperties(s, { func: { value: 'keepFiles', enumerable: true }, src: { value: o.fdTar, enumerable: true } })
                let r = await settle(() => WBackup([s]))
                assert.deepStrictEqual(left(o.fdTar), kept(Infinity), `[${i}] 留存檔`)
                assert.deepStrictEqual(r, { ok: false, value: msgDay }, `[${i}]`)
            }
        })

        it('D04 backupFolder: 無效, 讀取拋錯者reject固定訊息, 不壓縮, 不刪檔, 不建立備份資料夾', async function() {
            //不放檔齡1者(當輪壓縮檔之名), 否則略過而不走到清理
            let names = ages.filter((x) => x !== 1).map((x) => nameOf(x))
            for (let [i, opt] of [...bads.map((dayLimit) => ({ dayLimit })), throwing('dayLimit')].entries()) {
                let o = mk(names)
                let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, opt))
                assert.deepStrictEqual(left(o.fdTar), names.slice().sort(), `[${i}] 留存檔`)
                assert.deepStrictEqual(r, { ok: false, value: msgOptDay }, `[${i}]`)
                let none = path.join(o.box, 'none')
                assert.deepStrictEqual(await settle(() => backupFolder(o.fdSrc, none, opt)), { ok: false, value: msgOptDay }, `[${i}] 不存在之夾`)
                assert.ok(!fs.existsSync(none), `[${i}] 不建立`)
            }
            assert.strictEqual(calls.length, 0)
        })

        it('D05 backupFolder: 未給(undefined, null)維持預設365日', async function() {
            for (let [i, opt] of [{}, { dayLimit: undefined }, { dayLimit: null }, undefined, null].entries()) {
                let o = mk(ages.filter((x) => x !== 1).map((x) => nameOf(x)))
                let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, opt))
                assert.strictEqual(r.ok, true, `[${i}]`)
                assert.deepStrictEqual(left(o.fdTar), kept(365), `[${i}]`)
            }
        })

    })

    describe('opt與其鍵', function() {

        it('O01 keepFiles: opt給了而非一般物件者reject, 不刪檔(把格式直接當第3參數者不得改以預設格式清理)', async function() {
            for (let [label, opt] of badOpts()) {
                let o = mk(['20200101.zip', '2020-01-03.zip'])
                let r = await settle(() => keepFiles(o.fdTar, 30, opt))
                assert.deepStrictEqual(left(o.fdTar), ['2020-01-03.zip', '20200101.zip'], `${label}: 留存檔`)
                assert.deepStrictEqual(r, { ok: false, value: msgOpt }, label)
            }
        })

        it('O02 keepFiles: opt未給(undefined, null), 空物件, 無原型之物件照常', async function() {
            for (let [i, opt] of [undefined, null, {}, Object.create(null)].entries()) {
                let o = mk()
                assert.deepStrictEqual(await settle(() => keepFiles(o.fdTar, 30, opt)), { ok: true, value: 'done: ' + o.fdTar }, `[${i}]`)
                assert.deepStrictEqual(left(o.fdTar), kept(30), `[${i}]`)
            }
        })

        it('O03 keepFiles: funParseFileName給了而非函數, 或讀取拋錯者reject, 不刪檔; 未給取檔名主名; 函數者用其回傳', async function() {
            for (let [i, opt] of ['x', {}, 123, true].map((v) => ({ funParseFileName: v })).concat(throwing('funParseFileName')).entries()) {
                let o = mk()
                let r = await settle(() => keepFiles(o.fdTar, 30, opt))
                assert.deepStrictEqual(left(o.fdTar), kept(Infinity), `[${i}] 留存檔`)
                assert.deepStrictEqual(r, { ok: false, value: 'invalid opt.funParseFileName: must be a function' }, `[${i}]`)
            }
            for (let [i, v] of [undefined, null].entries()) {
                let o = mk()
                assert.strictEqual((await settle(() => keepFiles(o.fdTar, 30, { funParseFileName: v }))).ok, true, `[${i}]`)
                assert.deepStrictEqual(left(o.fdTar), kept(30), `[${i}]`)
            }
            let o = mk(['x20200101.zip', '20200102.zip'])
            let r = await settle(() => keepFiles(o.fdTar, 30, { funParseFileName: (n) => n.slice(1, 9) }))
            assert.deepStrictEqual(left(o.fdTar), ['20200102.zip'])
            assert.deepStrictEqual(r, { ok: false, value: 'invalid fnt[0200102.]' })
        })

        it('O04 format讀取拋錯者拒絕而非當成未給: keepFiles, 步驟, backupFolder皆不刪檔, 訊息不含拋出之內容', async function() {
            let msg = 'invalid opt.format: must be a readable string'
            let a = mk()
            assert.deepStrictEqual(await settle(() => keepFiles(a.fdTar, 30, throwing('format'))), { ok: false, value: msg })
            assert.deepStrictEqual(left(a.fdTar), kept(Infinity))
            let b = mk()
            assert.deepStrictEqual(await settle(() => WBackup([throwing('format', { func: 'keepFiles', src: b.fdTar, dayLimit: 30 })])), { ok: false, value: msg })
            assert.deepStrictEqual(left(b.fdTar), kept(Infinity))
            let c = mk([nameOf(400)])
            assert.deepStrictEqual(await settle(() => backupFolder(c.fdSrc, c.fdTar, throwing('format'))), { ok: false, value: msg })
            assert.deepStrictEqual(left(c.fdTar), [nameOf(400)])
            assert.strictEqual(calls.length, 0)
        })

        it('O05 backupFolder: opt給了而非一般物件者reject, 不壓縮, 不刪檔, 不建立備份資料夾', async function() {
            for (let [label, opt] of badOpts()) {
                let o = mk(['20200101.zip', '2020-01-03.zip'])
                assert.deepStrictEqual(await settle(() => backupFolder(o.fdSrc, o.fdTar, opt)), { ok: false, value: msgOpt }, label)
                assert.deepStrictEqual(left(o.fdTar), ['2020-01-03.zip', '20200101.zip'], `${label}: 留存檔`)
                let none = path.join(o.box, 'none')
                await settle(() => backupFolder(o.fdSrc, none, opt))
                assert.ok(!fs.existsSync(none), `${label}: 不建立`)
            }
            assert.strictEqual(calls.length, 0)
        })

        it('O06 backupFolder: opt之判定先於來源檢查(來源與opt皆無效者回opt之訊息)', async function() {
            let o = mk()
            for (let [opt, msg] of [[{ pw: 1 }, 'invalid opt.pw: must be a string'], [{ dayLimit: 0 }, msgOptDay], [{ pre: 'a/' }, msgPre], [throwing('format'), 'invalid opt.format: must be a readable string'], ['x', msgOpt]]) {
                assert.deepStrictEqual(await settle(() => backupFolder(path.join(o.box, 'none'), o.fdTar, opt)), { ok: false, value: msg })
            }
        })

        it('O07 backupFolder: level讀取拋錯者取預設1, 照常備份', async function() {
            let o = mk([])
            let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, throwing('level')))
            assert.strictEqual(r.ok, true)
            assert.strictEqual(calls[0].opt.level, 1)
        })

        it('O08 backupFolder: level無效者取預設1; opt.debug為true時另以一則警告指出本函數, 該鍵, 應為何種與所用之預設', async function() {
            let o = mk([])
            let logs = []
            let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, { level: SECRET, debug: true, funLog: (label) => logs.push(label) }))
            assert.strictEqual(r.ok, true)
            assert.strictEqual(calls[0].opt.level, 1)
            assert.deepStrictEqual(logs, ['[w-backup backupFolder] invalid opt.level: must be an integer from 0 to 9, using default 1'])
        })

    })

    describe('pre', function() {

        it('R01 可接成單一檔名之前綴照常: 壓縮檔為「pre+昨日」, 只清以其起首之逾期檔', async function() {
            for (let [i, pre] of ['A-', 'db.', '(a)+', '備份 ', undefined, null, ''].entries()) {
                let p = pre === undefined || pre === null ? '' : pre
                let o = mk([`${p}20200101.7z`, 'other-20200101.7z'])
                let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, { pre }))
                assert.strictEqual(r.ok, true, `[${i}] ${String(r.value)}`)
                assert.strictEqual(calls[i].tar, `${o.fdTar}/${p}${cYesterday}.7z`, `[${i}]`)
                assert.deepStrictEqual(left(o.fdTar), [`${p}${cYesterday}.7z`, 'other-20200101.7z'].sort(), `[${i}]`)
            }
        })

        it('R02 非字串, 或接上日期後不是單一檔名者reject: 不壓縮, 不刪檔, 不寫到備份資料夾之外, 訊息不含傳入之值', async function() {
            let pres = [123, ['A-'], true, {}, `../${SECRET}-`, `${SECRET}/`, `a\\${SECRET}`, `${SECRET}\0b`, 'db:', '*', 'con.', 'nul.', 'com1.']
            for (let [i, opt] of [...pres.map((pre) => ({ pre })), throwing('pre')].entries()) {
                let o = mk(['20200101.7z', 'A-20200101.7z'])
                fs.writeFileSync(path.join(o.box, '20200101.7z'), 'outside', 'utf8') //備份資料夾上層之逾期檔: 清理範圍跑到上層者會刪掉它
                fs.writeFileSync(path.join(o.box, `${SECRET}-20200101.7z`), 'outside', 'utf8')
                let before = listTree(o.box)
                let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, opt))
                assert.deepStrictEqual(listTree(o.box), before, `[${i}] 檔案樹不變`)
                assert.deepStrictEqual(r, { ok: false, value: msgPre }, `[${i}]`)
            }
            assert.strictEqual(calls.length, 0)
        })

    })

    describe('清理條件', function() {

        it('K01 只刪第1層之檔案, 主名須整串為有效日期, 檔齡須大於天數; 子資料夾, 指向資料夾之連結, 他名, 無效日期, 未來日期皆留', async function() {
            let o = mk(['20200101.7z', 'x20200101.7z', '20200101x.7z', '20200231.7z', '20270101.7z', nameOf(30), nameOf(31)])
            let fdOut = path.join(o.box, 'out')
            fs.mkdirSync(fdOut)
            fs.writeFileSync(path.join(fdOut, '20200105.7z'), 'out', 'utf8')
            fs.mkdirSync(path.join(o.fdTar, '20200102'))
            fs.writeFileSync(path.join(o.fdTar, '20200102', '20200103.7z'), 'nested', 'utf8')
            mkLink(fdOut, path.join(o.fdTar, '20200104')) //名為逾期日期之資料夾連結
            let r = await settle(() => keepFiles(o.fdTar, 30))
            assert.strictEqual(r.ok, false)
            assert.deepStrictEqual(r.value.split(', ').sort(), ['invalid fnt[20200101x]', 'invalid fnt[20200231]', 'invalid fnt[x20200101]'])
            assert.deepStrictEqual(listTree(o.box).filter((v) => !v.startsWith('src')), [
                'out/',
                'out/20200105.7z',
                'tar/',
                'tar/20200101x.7z',
                'tar/20200102/',
                'tar/20200102/20200103.7z',
                'tar/20200104@',
                'tar/20200231.7z',
                'tar/20270101.7z',
                `tar/${nameOf(30)}`,
                'tar/x20200101.7z',
            ].sort())
        })

        it('K02 名為逾期日期之懸空連結: 只移除連結本身', async function() {
            let o = mk([])
            mkLink(path.join(o.box, 'gone'), path.join(o.fdTar, '20200101'))
            assert.strictEqual((await settle(() => keepFiles(o.fdTar, 30))).ok, true)
            assert.deepStrictEqual(listTree(o.box), ['src/', 'src/data.txt', 'tar/'])
        })

        it('K03 壓縮失敗者不清理', async function() {
            let o = mk()
            fs.unlinkSync(path.join(o.fdTar, nameOf(1)))
            m7z.zipFolder = async() => Promise.reject('stub')
            assert.deepStrictEqual(await settle(() => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 1 })), { ok: false, value: 'stub' })
            assert.deepStrictEqual(left(o.fdTar), kept(Infinity).filter((n) => n !== nameOf(1)))
        })

        it('K04 不支援之format: keepFiles拒絕而不刪檔, backupFolder壓縮照常而清理失敗記於msg.keep', async function() {
            for (let [i, format] of ['YYYYMM', 123, {}, 'YYYY[-]MMDD'].entries()) {
                let a = mk()
                assert.deepStrictEqual(await settle(() => keepFiles(a.fdTar, 30, { format })), { ok: false, value: msgFmt }, `[${i}]`)
                assert.deepStrictEqual(left(a.fdTar), kept(Infinity), `[${i}]`)
                let b = mk([nameOf(400)])
                let r = await settle(() => backupFolder(b.fdSrc, b.fdTar, { format }))
                assert.strictEqual(r.value.msg.keep, msgFmt, `[${i}]`)
                assert.deepStrictEqual(left(b.fdTar), [nameOf(400), `${cYesterday}.7z`].sort(), `[${i}]`)
            }
        })

    })

})
