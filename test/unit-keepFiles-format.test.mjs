import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { spawnSync } from 'child_process'
import keepFiles from '../src/keepFiles.mjs'
import * as mKeepFiles from '../src/keepFiles.mjs'
import WBackup from '../src/WBackup.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R6(清理只刪「檔名完全符合 format, 解析出之日期有效, 且早於保留期限」者)
//  不符格式, 日期無效(如2月31日), 未來日期者一律不刪; 恰為保留期限當日者保留; 不支援之format於入口拒絕(固定訊息, 不回顯值)
//  支援之token: YYYY, YY(視為20YY), MM, DD, 年月日各恰一次, 其餘只可為分隔字元(英文字母含全形, 各種數字字元, [], 路徑分隔字元皆不可)
//  「檔名主名」為檔名去除最後一段副檔名, 檔名內之字元(含POSIX可用之反斜線)不得被當成路徑分隔
//固定「現在」: 以test/tools/withNow只改無引數之 new Date(), 使邊界(保留期限當日, 跨年, 閏日)可驗且不隨執行日期變動


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/keepFiles-format')

let msgFmt = 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators'


//mk, 建立乾淨之資料夾並寫入names, 內容逐筆相異
function mk(name, names) {
    let fd = path.join(fdTest, name)
    fs.rmSync(fd, { recursive: true, force: true })
    fs.mkdirSync(fd, { recursive: true })
    names.forEach((n, i) => {
        fs.writeFileSync(path.join(fd, n), `content-${i}-${n}`, 'utf8')
    })
    return fd
}


function left(fd) {
    return fs.readdirSync(fd).sort()
}


//settle, 回傳 { ok, value } 或 { ok:false, value }(不拋錯)
async function settle(p) {
    try {
        return { ok: true, value: await p }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


describe('unit-keepFiles-format', function() {

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('K01 預設格式: 非日期檔名全部保留, 僅逾期之日期檔刪除', async function() {
        let keeps = [
            '12345.pdf', 'log-2019.txt', 'report 2019.docx', 'v 1.txt', '2020.zip',
            '202001.zip', '2020-01-01.zip', '20200101 (1).zip', '20200101a.zip', 'a20200101.zip',
            '020200101.zip', '20200101.tar.gz', '2020010.zip', 'desktop.ini', '.gitignore',
            '２０２００１０１.zip',
        ]
        let fd = mk('k01', [...keeps, '20200102.zip'])
        let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.deepStrictEqual(left(fd), [...keeps].sort(), '非日期檔名不得被刪, 逾期之20200102.zip應刪')
        assert.strictEqual(r.ok, false, '有非日期檔名時回報')
    })

    it('K02 日期無效者保留(2月31日, 13月, 0日, 非閏年之2月29日); 閏日有效且逾期者刪除', async function() {
        let keeps = ['20200231.zip', '20201301.zip', '20200100.zip', '20190229.zip', '20200001.zip']
        let fd = mk('k02', [...keeps, '20200229.zip'])
        await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.deepStrictEqual(left(fd), [...keeps].sort())
    })

    it('K03 未來日期保留且不列為錯誤', async function() {
        let fd = mk('k03', ['29991231.zip', '20261210.zip', '20200101.zip'])
        let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.deepStrictEqual(left(fd), ['20261210.zip', '29991231.zip'])
        assert.deepStrictEqual(r, { ok: true, value: 'done: ' + fd })
    })

    it('K04 邊界: 恰為保留期限當日保留, 再早一日刪除, 當日保留', async function() {
        let fd = mk('k04', ['20261209.zip', '20261109.zip', '20261108.zip'])
        await withNow('2026-12-09', () => keepFiles(fd, 30))
        assert.deepStrictEqual(left(fd), ['20261109.zip', '20261209.zip'])
    })

    it('K05 邊界: 跨年', async function() {
        let fd = mk('k05', ['20251226.zip', '20251225.zip'])
        await withNow('2026-01-05', () => keepFiles(fd, 10))
        assert.deepStrictEqual(left(fd), ['20251226.zip'])
    })

    it('K06 邊界: 閏年與平年之2月底', async function() {
        let fd = mk('k06a', ['20240229.zip', '20240228.zip'])
        await withNow('2024-03-01', () => keepFiles(fd, 1))
        assert.deepStrictEqual(left(fd), ['20240229.zip'])
        let fd2 = mk('k06b', ['20230228.zip', '20230227.zip'])
        await withNow('2023-03-01', () => keepFiles(fd2, 1))
        assert.deepStrictEqual(left(fd2), ['20230228.zip'])
    })

    it('K07 DDMMYYYY: 刪舊留新(昨天與5天前保留, 40天前刪除)', async function() {
        let fd = mk('k07', ['08122026.zip', '04122026.zip', '30102026.zip', '20200101.zip'])
        await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format: 'DDMMYYYY' })))
        assert.deepStrictEqual(left(fd), ['04122026.zip', '08122026.zip', '20200101.zip'])
    })

    it('K08 YYMMDD: 刪舊留新, 兩位數年視為20YY(991231為未來, 保留)', async function() {
        let fd = mk('k08', ['261208.zip', '261204.zip', '261030.zip', '991231.zip'])
        let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format: 'YYMMDD' })))
        assert.deepStrictEqual(left(fd), ['261204.zip', '261208.zip', '991231.zip'])
        assert.strictEqual(r.ok, true)
    })

    it('K09 帶分隔字元之格式: 逐一刪舊留新', async function() {
        let list = [
            ['YYYY-MM-DD', '2026-12-08', '2026-10-30'],
            ['DD-MM-YYYY', '08-12-2026', '30-10-2026'],
            ['YYYY_MM_DD', '2026_12_08', '2026_10_30'],
            ['YYYY.MM.DD', '2026.12.08', '2026.10.30'],
            ['YYYY年MM月DD日', '2026年12月08日', '2026年10月30日'],
            ['MM DD YYYY', '12 08 2026', '10 30 2026'],
            ['(YY)(MM)(DD)', '(26)(12)(08)', '(26)(10)(30)'],
        ]
        for (let [i, [format, cNew, cOld]] of list.entries()) {
            let fd = mk(`k09-${i}`, [`${cNew}.zip`, `${cOld}.zip`])
            let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format })))
            assert.deepStrictEqual(left(fd), [`${cNew}.zip`], `format[${format}]`)
            assert.strictEqual(r.ok, true, `format[${format}]`)
        }
    })

    it('K10 分隔字元須逐字相符(格式之.不得當成任意字元)', async function() {
        let fd = mk('k10', ['2020x01x01.zip', '2020.01.02.zip'])
        await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format: 'YYYY.MM.DD' })))
        assert.deepStrictEqual(left(fd), ['2020x01x01.zip'])
    })

    it('K11 不支援之format於入口拒絕, 訊息固定不含值, 不刪任何檔', async function() {
        let bads = [
            'YYYYMM', 'MMDD', 'YYYYMMDDD', 'yyyymmdd', 'YYYY-M-D', '[x]YYYYMMDD', 'YYYYMMDD HH',
            'abc', 'YYYY/MM/DD', 'YYYY\\MM\\DD', 'YYYYMMDDYYYY', 'YYYYMMDDYY', 'YYYYMMDD1', 'YYYYYMMDD',
            'YYYY１MMDD', 'YYYY①MM①DD', 'YYYYＡMMDD', 'YYYYｚMMDD',
            123, true, {}, ['YYYYMMDD'],
        ]
        let fd = mk('k11', ['20200101.zip'])
        for (let [i, format] of bads.entries()) {
            let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format })))
            assert.deepStrictEqual(r, { ok: false, value: msgFmt }, `bads[${i}]`)
            assert.deepStrictEqual(left(fd), ['20200101.zip'], `bads[${i}]不得刪檔`)
        }
    })

    it('K12 format未給(undefined, null, 空字串)取預設YYYYMMDD', async function() {
        for (let [i, format] of [undefined, null, ''].entries()) {
            let fd = mk(`k12-${i}`, ['20200101.zip', '20261208.zip'])
            let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { format })))
            assert.deepStrictEqual(left(fd), ['20261208.zip'])
            assert.strictEqual(r.ok, true)
        }
        let fd = mk('k12-none', ['20200101.zip'])
        await withNow('2026-12-09', () => keepFiles(fd, 30))
        assert.deepStrictEqual(left(fd), [])
    })

    it('K13 回報之清單與實際一致: 回報恰為留存之不符格式檔, 刪除者不在回報內', async function() {
        let bad = ['12345.pdf', '20200231.zip', 'report 2019.docx', '.gitignore']
        let ok = ['20261208.zip', '29991231.zip']
        let del = ['20200101.zip', '20200102.zip']
        let fd = mk('k13', [...bad, ...ok, ...del])
        let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.strictEqual(r.ok, false)
        let reported = [...r.value.matchAll(/invalid fnt\[([^\]]*)\]/g)].map((m) => m[1]).sort()
        assert.deepStrictEqual(reported, ['.gitignore', '12345', '20200231', 'report 2019'])
        assert.strictEqual(r.value.split(', ').length, bad.length, '回報不含其他項目')
        assert.deepStrictEqual(left(fd), [...bad, ...ok].sort())
    })

    it('K14 刪除失敗列於回報且檔案留存, 其他逾期檔照常刪除', async function() {
        let fd = mk('k14', ['20200101.zip', '20200102.zip', '20200103.zip'])
        let unlinkSync = fs.unlinkSync
        fs.unlinkSync = (fp) => {
            if (path.basename(fp) === '20200102.zip') {
                throw Object.assign(new Error(`EPERM: fake locked, unlink '${fp}'`), { code: 'EPERM' })
            }
            return unlinkSync(fp)
        }
        let r = null
        try {
            r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        }
        finally {
            fs.unlinkSync = unlinkSync
        }
        assert.strictEqual(r.ok, false)
        assert.strictEqual(r.value, 'failed to delete file[20200102.zip] (code EPERM)', '刪除失敗須回報檔名與錯誤碼')
        assert.deepStrictEqual(left(fd), ['20200102.zip'])
    })

    it('K15 funParseFileName回傳非字串或空字串者不刪, 以檔名回報', async function() {
        for (let [i, ret] of [undefined, null, 20200101, ''].entries()) {
            let fd = mk(`k15-${i}`, ['20200101.zip'])
            let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { funParseFileName: () => ret })))
            assert.deepStrictEqual(left(fd), ['20200101.zip'], `ret[${i}]`)
            assert.deepStrictEqual(r, { ok: false, value: 'invalid fnt[20200101.zip]' }, `ret[${i}]`)
        }
    })

    it('K16 經WBackup之keepFiles步驟: format傳入清理函數, 不支援者整體reject且不刪', async function() {
        let fd = mk('k16', ['08122026.zip', '30102026.zip'])
        let r = await withNow('2026-12-09', () => settle(WBackup([{ func: 'keepFiles', src: fd, dayLimit: 30, format: 'DDMMYYYY' }])))
        assert.strictEqual(r.ok, true)
        assert.strictEqual(r.value[0], `keepFiles done: ${fd}`)
        assert.deepStrictEqual(left(fd), ['08122026.zip'])

        let fd2 = mk('k16b', ['20200101.zip'])
        let r2 = await withNow('2026-12-09', () => settle(WBackup([{ func: 'keepFiles', src: fd2, dayLimit: 30, format: 'YYYYMM' }])))
        assert.deepStrictEqual(r2, { ok: false, value: msgFmt })
        assert.deepStrictEqual(left(fd2), ['20200101.zip'])
    })

    it('K16c 經WBackup: 清理步驟reject(format不支援, 或有不符格式之檔)時其後之步驟不執行', async function() {
        let list = [
            ['k16c', ['20200101.zip'], 'YYYYMM', msgFmt, ['20200101.zip']],
            ['k16d', ['20200101.zip', 'notes.txt'], 'YYYYMMDD', 'invalid fnt[notes]', ['notes.txt']],
        ]
        for (let [name, names, format, msg, remain] of list) {
            let fd = mk(name, names)
            let fdAfter = mk(`${name}-after`, ['x.txt'])
            let steps = [
                { func: 'keepFiles', src: fd, dayLimit: 30, format },
                { func: 'copyFile', src: path.join(fdAfter, 'x.txt'), tar: path.join(fdAfter, 'y.txt') },
            ]
            let r = await withNow('2026-12-09', () => settle(WBackup(steps)))
            assert.deepStrictEqual(r, { ok: false, value: msg }, name)
            assert.deepStrictEqual(left(fd), remain, name)
            assert.deepStrictEqual(left(fdAfter), ['x.txt'], `${name}: 其後之步驟不得執行`)
        }
    })

    it('K17 「今日」取本地曆日: 時區與午夜前後, 夏令結束日(子行程指定TZ)', function() {
        let cases = [
            //[時區, 本地日期, 時, 分, 該時刻之getTimezoneOffset, 保留者(距今1日), 刪除者(距今2日)]
            ['Asia/Taipei', '2026-12-09', 0, 30, -480, '20261208.zip', '20261207.zip'], //UTC仍為12-08
            ['America/New_York', '2026-12-09', 23, 30, 300, '20261208.zip', '20261207.zip'], //UTC已為12-10
            ['America/New_York', '2026-11-02', 12, 0, 300, '20261101.zip', '20261031.zip'], //11-01為25小時之日
        ]
        for (let [i, [TZ, cDay, hour, minute, offset, keep, del]] of cases.entries()) {
            let fd = mk(`k17-${i}`, [keep, del])
            let r = spawnSync(process.execPath, [path.join(fdRoot, 'test/tools/childKeepFilesAt.mjs'), fd, '1', cDay, String(hour), String(minute)], {
                env: { ...process.env, TZ },
                encoding: 'utf8',
                windowsHide: true,
            })
            assert.strictEqual(r.status, 0, `cases[${i}] ${r.stderr}`)
            assert.strictEqual(JSON.parse(r.stdout).offset, offset, `cases[${i}] TZ須確實生效`)
            assert.deepStrictEqual(left(fd), [keep], `cases[${i}]`)
        }
    })

    it('K18 主名為檔名去除最後一段副檔名: 反斜線不當路徑分隔, 句點結尾者不去除', function() {
        let getMainName = mKeepFiles.getMainName
        assert.strictEqual(typeof getMainName, 'function')
        let list = [
            ['20200101.zip', '20200101'],
            ['a.tar.gz', 'a.tar'],
            ['noext', 'noext'],
            ['.gitignore', ''],
            ['20000101.', '20000101.'],
            ['unrelated\\20000101.zip', 'unrelated\\20000101'],
            ['20200101.a\nb', '20200101'], //副檔名含換行類字元者照去(POSIX之檔名可含之)
            ['20200101.a\rb', '20200101'],
            ['20200101.a\u2028b', '20200101'],
            ['20200101.a\u2029b', '20200101'],
            ['20200101\n.zip', '20200101\n'],
        ]
        for (let [name, expected] of list) {
            assert.strictEqual(getMainName(name), expected, name)
        }
    })

    it('K19 副檔名不限(大小寫, 無副檔名皆可); 多段者只去最後一段', async function() {
        let fd = mk('k19a', ['20200101.ZIP', '20200102.PdF', '20200103', '20200104.tar.gz'])
        await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.deepStrictEqual(left(fd), ['20200104.tar.gz'])
        //格式含句點而檔名無副檔名時, 末段被視為副檔名, 主名不符故保留
        let fd2 = mk('k19b', ['2020.01.01', '2020.01.02.zip'])
        await withNow('2026-12-09', () => settle(keepFiles(fd2, 30, { format: 'YYYY.MM.DD' })))
        assert.deepStrictEqual(left(fd2), ['2020.01.01'])
    })

    it('K20 檔名含反斜線或以句點結尾者不當成日期檔(僅POSIX, Windows無法建立此類檔名)', async function() {
        if (process.platform === 'win32') {
            this.skip()
        }
        let keeps = ['unrelated\\20000101.zip', '20000101.']
        let fd = mk('k20', [...keeps, '20000102.zip'])
        await withNow('2026-12-09', () => settle(keepFiles(fd, 30)))
        assert.deepStrictEqual(left(fd), [...keeps].sort())
    })

    it('K21 funParseFileName為非同步函數, 或回傳帶then之物件: 該檔不刪並以檔名回報, 不論該Promise成敗皆無未捕捉之拒絕', async function() {
        let rejs = []
        let onRej = (e) => {
            rejs.push(String(e))
        }
        process.on('unhandledRejection', onRej)
        try {
            for (let [key, fun] of Object.entries({
                reject: async() => {
                    throw new Error('boom')
                },
                rejectLater: () => new Promise((resolve, reject) => setTimeout(() => reject(new Error('boom')), 5)),
                resolve: async() => '20200101',
                number: () => 20200101,
                thenable: () => ({
                    then() {
                        throw new Error('boom')
                    },
                }),
            })) {
                let fd = mk(`k21-${key}`, ['20200101.zip', '20200102.zip'])
                let r = await withNow('2026-12-09', () => settle(keepFiles(fd, 30, { funParseFileName: fun })))
                assert.deepStrictEqual(r, { ok: false, value: 'invalid fnt[20200101.zip], invalid fnt[20200102.zip]' }, key)
                assert.deepStrictEqual(left(fd), ['20200101.zip', '20200102.zip'], key)
            }
            await new Promise((resolve) => setTimeout(resolve, 20))
        }
        finally {
            process.off('unhandledRejection', onRej)
        }
        assert.deepStrictEqual(rejs, [])
    })

    it('K22 opt各鍵只讀一次, debug與funLog於全部業務鍵之後讀取', async function() {
        let fd = mk('k22', ['20200101.zip'])
        let vs = { debug: true, funLog: () => {}, format: 'YYYYMMDD', funParseFileName: (n) => n.slice(0, 8) }
        let order = []
        let opt = {}
        for (let k of Object.keys(vs)) {
            Object.defineProperty(opt, k, {
                enumerable: true,
                get() {
                    order.push(k)
                    return vs[k]
                },
            })
        }
        assert.strictEqual((await settle(keepFiles(fd, 30, opt))).ok, true)
        assert.deepStrictEqual(order.slice(0, 2), ['format', 'funParseFileName'], order.join())
        assert.deepStrictEqual(order.filter((k) => ['format', 'funParseFileName'].includes(k)).length, 2)
        assert.deepStrictEqual(left(fd), [])
    })

})
