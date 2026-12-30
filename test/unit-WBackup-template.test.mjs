import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R19. 日期樣板'{today<格式>}', '{yesterday<格式>}': 六個步驟之src與五個步驟之tar皆置換; 樣板內不得再含大括號, 未閉合者原樣保留; 同一步驟之全部樣板用該步驟開始之時刻
//置換後之值由成功訊息或錯誤日誌之排錯行取得


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-template')
let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip }
let seq = 0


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


//diagOf, 執行必定失敗之單一步驟, 回傳錯誤日誌之排錯行
async function diagOf(step) {
    let logFd = path.join(fdTest, `log${++seq}`)
    let r = await run([{ settings: { logFd } }, step])
    assert.equal(r.ok, false)
    return JSON.parse(fs.readFileSync(path.join(logFd, fs.readdirSync(logFd)[0]), 'utf8').split('\n').pop())
}


//withTicks, fn執行期間無引數之new Date()依序回傳ts各時刻, 用完後固定為最後一個
async function withTicks(ts, fn) {
    let RealDate = globalThis.Date
    let i = 0
    globalThis.Date = new Proxy(RealDate, {
        construct: (T, args) => args.length === 0 ? new T(ts[Math.min(i++, ts.length - 1)]) : Reflect.construct(T, args),
    })
    try {
        return await fn()
    }
    finally {
        globalThis.Date = RealDate
    }
}


describe('unit-WBackup-template', function() {
    this.timeout(30000)

    before(function() {
        fs.mkdirSync(fdTest, { recursive: true })
    })

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('TP01 有效樣板: 未給格式為YYYYMMDD, 給者依dayjs之格式, 可多個並用; 不是樣板者原樣', async function() {
        for (let [cDay, src, expected] of [
            ['2026-12-09', '{today}', '20261209'],
            ['2026-12-09', '{yesterday}', '20261208'],
            ['2026-01-01', 'a/{yesterday}/{today}.7z', 'a/20251231/20260101.7z'],
            ['2026-12-09', '{todayYYYY-MM-DD}', '2026-12-09'],
            ['2026-12-09', 'api.{yesterdayYYYY-MM-DD}.log', 'api.2026-12-08.log'],
            ['2026-12-09', '{todayYYYYMMDD-HHmmss}', '20261209-080700'],
            ['2026-12-09', '{todayYYYY}/{todayMM}/{todayYYYY}-{yesterdayDD}-{today}-{today}', '2026/12/2026-08-20261209-20261209'],
            ['2026-12-09', '{todayYY[y]MM[m]}', '26y12m'],
            ['2026-12-09', '{{today}}', '{20261209}'],
            ['2026-12-09', '{today }x', ' x'],
            ['2026-12-09', '{tomorrow}{Today}today{}', '{tomorrow}{Today}today{}'],
            ['2026-12-09', '$&{today}$1', '$&20261209$1'],
        ]) {
            let d = await withNow(cDay, () => diagOf({ func: 'copyFile', src, tar: `t-${src}` }), { hour: 8, minute: 7 })
            assert.deepEqual([d.src, d.tar], [expected, `t-${expected}`], src)
        }
    })

    it('TP02 只去除開頭之today, yesterday: 格式內之同字樣照用; 未閉合者原樣保留, 不與其後樣板之大括號配對', async function() {
        for (let [src, expected] of [
            ['{todayYYYY[today]MM}', '2026today12'],
            ['{yesterdayYYYY[yesterday]DD}', '2026yesterday08'],
            ['{today[{]YYYY}', '{today[{]YYYY}'],
            ['{today_bak/file-{todayYYYY-MM-DD}.txt', '{today_bak/file-2026-12-09.txt'],
            ['{yesterday-{today}', '{yesterday-20261209'],
            ['{today{today}}', '{today20261209}'],
            ['{today', '{today'],
            ['a{yesterdayYYYY', 'a{yesterdayYYYY'],
        ]) {
            let d = await withNow('2026-12-09', () => diagOf({ func: 'copyFile', src, tar: 'out' }))
            assert.equal(d.src, expected, src)
        }
    })

    it('TP03 同一步驟之src與tar用同一時刻(五個步驟); 各步驟各取其開始之時刻', async function() {
        //每次取現在即前進1小時: src與tar各自取時者, 其小時不同
        let ts = Array.from({ length: 200 }, (_, i) => new Date(2026, 11, 9, 0, 0, 0).getTime() + i * 3600000)
        for (let func of ['unzip', 'copyFile', 'zipFile', 'copyFolder', 'zipFolder']) {
            let d = await withTicks(ts, () => diagOf({ func, src: 's-{todayYYYYMMDDHH}-{yesterdayHH}', tar: 't-{todayYYYYMMDDHH}-{yesterdayHH}' }))
            assert.match(d.src, /^s-\d{10}-\d{2}$/, func)
            assert.equal(d.src.replace('s', 't'), d.tar, func)
        }
        let fp = path.join(fdTest, 'a.txt')
        fs.writeFileSync(fp, 'a', 'utf8')
        let step = { func: 'copyFile', src: fp, tar: path.join(fdTest, 'x-{todayYYYYMMDDHH}.txt') }
        let r = await withTicks(ts, () => run([step, step]))
        assert.equal(r.ok, true)
        assert.notEqual(r.value[0], r.value[1])
    })

    it('TP04 keepFiles之src置換後才清理: 只清理置換後之資料夾, 訊息與排錯行為置換後之值; 名稱即樣板字樣之資料夾不動', async function() {
        let fd = path.join(fdTest, 'tp04')
        for (let n of ['20261209', '{today}', '2026-12-08']) {
            fs.mkdirSync(path.join(fd, n), { recursive: true })
            fs.writeFileSync(path.join(fd, n, '20200101.7z'), n, 'utf8')
        }
        let left = () => ['20261209', '{today}', '2026-12-08'].map((n) => fs.readdirSync(path.join(fd, n)).length)
        let r = await withNow('2026-12-09', () => run([{ func: 'keepFiles', src: path.join(fd, '{today}'), dayLimit: 30 }]))
        assert.equal(r.value[0], `keepFiles done: ${path.join(fd, '20261209')}`)
        assert.deepEqual(left(), [0, 1, 1])
        r = await withNow('2026-12-09', () => run([{ func: 'keepFiles', src: path.join(fd, '{yesterdayYYYY-MM-DD}'), dayLimit: 30 }]))
        assert.equal(r.ok, true)
        assert.deepEqual(left(), [0, 1, 0])
        let d = await withNow('2026-12-09', () => diagOf({ func: 'keepFiles', src: path.join(fd, 'x{today}'), dayLimit: 30 }))
        assert.deepEqual([d.src, d.error], [path.join(fd, 'x20261209'), 'invalid src: must be an existing folder'])
    })

    it('TP05 keepFiles步驟之樣板與檔齡用同一時刻: 開始後跨過午夜者, 以開始之日計', async function() {
        let fd = path.join(fdTest, 'tp05')
        fs.mkdirSync(path.join(fd, '20261209'), { recursive: true })
        for (let n of ['20261208.7z', '20261207.7z']) {
            fs.writeFileSync(path.join(fd, '20261209', n), n, 'utf8')
        }
        let t1 = new Date(2026, 11, 9, 23, 59, 59, 999).getTime()
        let ts = [t1, t1, new Date(2026, 11, 10, 0, 0, 0, 1).getTime()] //依序為執行前檢查, 步驟開始, 其後
        let r = await withTicks(ts, () => run([{ func: 'keepFiles', src: path.join(fd, '{today}'), dayLimit: 1 }]))
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(fs.readdirSync(path.join(fd, '20261209')), ['20261208.7z'])
    })

    it('TP06 清理不刪同一次執行先前步驟所產出之檔: 壓縮於午夜前開始而清理於午夜後開始, 三種步驟皆保留, 其他逾期者刪除; 經連結指到同一夾者亦然; 下一次執行即依日期清理', async function() {
        let t1 = new Date(2026, 11, 9, 23, 59, 59).getTime()
        let t2 = new Date(2026, 11, 10, 0, 0, 1).getTime()
        let clock = { t: t1 }
        let ticks = new Proxy([], { get: (_, k) => k === 'length' ? Infinity : clock.t })
        let stub = async(src, tar) => {
            fs.writeFileSync(tar, 'new', 'utf8')
            clock.t = t2
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
        m7z.zipFile = stub
        m7z.zipFolder = stub
        let fpSrc = path.join(fdTest, 'tp06.txt')
        fs.writeFileSync(fpSrc, 'a', 'utf8')
        for (let func of ['zipFile', 'zipFolder', 'copyFile']) {
            for (let link of [false, true]) {
                let fd = path.join(fdTest, `tp06-${func}-${link}`)
                fs.mkdirSync(fd)
                fs.writeFileSync(path.join(fd, '20261207.7z'), 'old', 'utf8')
                let fdKeep = fd
                if (link) {
                    fdKeep = `${fd}-lk`
                    fs.symlinkSync(fd, fdKeep, 'junction')
                }
                clock.t = t1
                let steps = [{ func, src: func === 'zipFolder' ? fdTest : fpSrc, tar: path.join(fd, '{yesterday}.7z') }]
                if (func === 'copyFile') {
                    steps.push({ func: 'zipFile', src: fpSrc, tar: path.join(fdTest, 'tick.7z') }) //複製為同步, 以其後之步驟使時刻跨過午夜
                }
                steps.push({ func: 'keepFiles', src: fdKeep, dayLimit: 1 })
                let r = await withTicks(ticks, () => run(steps))
                assert.equal(r.ok, true, String(r.value))
                assert.deepEqual(fs.readdirSync(fd), ['20261208.7z'], `${func} ${link}`)
                r = await withTicks(ticks, () => run([{ func: 'keepFiles', src: fd, dayLimit: 1 }]))
                assert.equal(r.ok, true, String(r.value))
                assert.deepEqual(fs.readdirSync(fd), [], `${func} ${link} 下一次執行`)
            }
        }
    })

    it('TP07 只保留先前步驟所產出之檔: 他夾之同名檔, 複製資料夾所得之檔, 皆依檔名之日期清理', async function() {
        let fpSrc = path.join(fdTest, 'tp07.txt')
        fs.writeFileSync(fpSrc, 'a', 'utf8')
        let [fdA, fdB, fdC, fdD] = ['a', 'b', 'c', 'd'].map((n) => path.join(fdTest, `tp07-${n}`))
        for (let fd of [fdA, fdB, fdC]) {
            fs.mkdirSync(fd)
        }
        fs.writeFileSync(path.join(fdB, '20200101.txt'), 'b', 'utf8')
        fs.writeFileSync(path.join(fdC, '20200101.txt'), 'c', 'utf8')
        let r = await withNow('2026-12-09', () => run([
            { func: 'copyFile', src: fpSrc, tar: path.join(fdA, '20200101.TXT') },
            { func: 'copyFolder', src: fdC, tar: fdD },
            ...[fdA, fdB, fdD].map((src) => ({ func: 'keepFiles', src, dayLimit: 30 })),
        ]))
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual([fdA, fdB, fdC, fdD].map((fd) => fs.readdirSync(fd)), [['20200101.TXT'], [], ['20200101.txt'], []])
    })

    it('TP08 先前步驟所產出之檔取不到實際位置(占用)者不刪, 其他逾期者照常刪除', async function() {
        let fpSrc = path.join(fdTest, 'tp08.txt')
        fs.writeFileSync(fpSrc, 'a', 'utf8')
        let fd = path.join(fdTest, 'tp08')
        fs.mkdirSync(fd)
        fs.writeFileSync(path.join(fd, '20200102.txt'), 'b', 'utf8')
        let native = fs.realpathSync.native
        let n = 0
        fs.realpathSync.native = (p, ...args) => {
            if (path.basename(String(p)) === '20200101.txt') {
                n++
                throw Object.assign(new Error('busy'), { code: 'EBUSY' })
            }
            return native(p, ...args)
        }
        let r = null
        try {
            r = await withNow('2026-12-09', () => run([
                { func: 'copyFile', src: fpSrc, tar: path.join(fd, '20200101.txt') },
                { func: 'keepFiles', src: fd, dayLimit: 30 },
            ]))
        }
        finally {
            fs.realpathSync.native = native
        }
        assert.equal(r.ok, true, String(r.value))
        assert.ok(n > 0, '替身須確實生效')
        assert.deepEqual(fs.readdirSync(fd), ['20200101.txt'])
    })

})
