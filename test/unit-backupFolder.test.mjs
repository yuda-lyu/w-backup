import fs from 'fs'
import path from 'path'
import assert from 'assert'
import m7z from 'w-zip/src/m7z.mjs'
import backupFolder from '../src/backupFolder.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R7(backupFolder之保留清理只認「前綴pre + 格式之日期」之檔名, pre為空字串時整個檔名即日期), R8(level 0~9, 含0)
//壓縮以替身取代m7z.zipFolder(只記錄引數並產出目標檔), 清理走真實之keepFiles; B07另以真7-Zip走完整流程
//當輪壓縮檔名取前一日之日期: B01~B06與B08固定「現在」為cNow, 不隨執行時刻(含跨午夜)變動


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/backupFolder')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let msgFmt = 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators'

let cNow = '2026-12-09'
let cYesterday = '20261208'

let realZipFolder = m7z.zipFolder
let calls = []


function mk(name, names) {
    let fd = path.join(fdTest, name)
    let fdSrc = path.join(fd, 'src')
    let fdTar = path.join(fd, 'tar')
    fs.rmSync(fd, { recursive: true, force: true })
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdTar, { recursive: true })
    fs.writeFileSync(path.join(fdSrc, 'data.txt'), `src-${name}`, 'utf8')
    names.forEach((n, i) => {
        fs.writeFileSync(path.join(fdTar, n), `content-${i}-${n}`, 'utf8')
    })
    return { fdSrc, fdTar }
}


function left(fd) {
    return fs.readdirSync(fd).sort()
}


function stubZip() {
    calls = []
    m7z.zipFolder = async(src, tar, opt) => {
        calls.push({ src, tar, opt })
        fs.writeFileSync(tar, 'zipped', 'utf8')
        return { state: 'finish: ' + tar, msg7z: 'Everything is Ok' }
    }
}


//run, 於固定之現在執行backupFolder
function run(fdSrc, fdTar, opt) {
    return withNow(cNow, () => backupFolder(fdSrc, fdTar, opt))
}


describe('unit-backupFolder', function() {

    beforeEach(function() {
        stubZip()
    })

    afterEach(function() {
        m7z.zipFolder = realZipFolder
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('B01 pre未給: 逾期之日期檔刪除, 當輪壓縮檔與非日期檔保留並回報', async function() {
        let { fdSrc, fdTar } = mk('b01', ['20200101.7z', '20200102.7z', 'notes.txt'])
        let r = await run(fdSrc, fdTar)
        assert.deepStrictEqual(left(fdTar), [`${cYesterday}.7z`, 'notes.txt'].sort())
        assert.strictEqual(r.state, 'success')
        assert.strictEqual(r.msg.keep, 'invalid fnt[notes]')
    })

    it('B02 pre非空: 只刪「pre+日期」之逾期檔, 他前綴與無前綴者保留', async function() {
        let keeps = ['20200101.7z', 'web-20200101.7z', 'x-db-20200101.7z', '2020db-0101.7z', 'db-note.7z']
        let { fdSrc, fdTar } = mk('b02', [...keeps, 'db-20200101.7z', 'db-20200102.7z'])
        let r = await run(fdSrc, fdTar, { pre: 'db-' })
        assert.deepStrictEqual(left(fdTar), [...keeps, `db-${cYesterday}.7z`].sort())
        assert.strictEqual(r.state, 'success')
        let reported = [...r.msg.keep.matchAll(/invalid fnt\[([^\]]*)\]/g)].map((m) => m[1]).sort()
        assert.deepStrictEqual(reported, ['2020db-0101.7z', '20200101.7z', 'note', 'web-20200101.7z', 'x-db-20200101.7z'].sort())
    })

    it('B03 pre帶點與regex字元仍逐字比對前綴', async function() {
        let { fdSrc, fdTar } = mk('b03', ['db.20200101.7z', 'dbx20200102.7z', '(a)+20200103.7z'])
        await run(fdSrc, fdTar, { pre: 'db.' })
        assert.deepStrictEqual(left(fdTar), ['(a)+20200103.7z', `db.${cYesterday}.7z`, 'dbx20200102.7z'].sort())
        let o = mk('b03b', ['(a)+20200103.7z', 'a+20200104.7z'])
        await run(o.fdSrc, o.fdTar, { pre: '(a)+' })
        assert.deepStrictEqual(left(o.fdTar), [`(a)+${cYesterday}.7z`, 'a+20200104.7z'].sort())
    })

    it('B04 pre給了而非字串: reject固定訊息, 不壓縮, 不刪檔(不當成未給而清掉不帶前綴之檔)', async function() {
        let { fdSrc, fdTar } = mk('b04', ['20200101.7z'])
        for (let [i, pre] of [123, 0, false, ['A-'], {}].entries()) {
            let r = null
            try {
                await run(fdSrc, fdTar, { pre })
            }
            catch (err) {
                r = err
            }
            assert.ok(typeof r === 'string' && r.startsWith('invalid opt.pre: must be a string'), `[${i}] ${String(r)}`)
            assert.deepStrictEqual(left(fdTar), ['20200101.7z'], `[${i}]`)
        }
        assert.strictEqual(calls.length, 0)
    })

    it('B05 level: 0~9(含0與數字字串)原值傳入壓縮, 其餘取預設1', async function() {
        let list = [
            [0, 0], ['0', 0], [9, 9], [' 5 ', 5], [undefined, 1], [null, 1],
            ['0x5', 1], [Infinity, 1], [2.5, 1], [-1, 1], [10, 1], [true, 1],
        ]
        for (let [i, [level, expected]] of list.entries()) {
            let { fdSrc, fdTar } = mk(`b05-${i}`, [])
            await run(fdSrc, fdTar, { level })
            assert.strictEqual(calls.length, i + 1)
            assert.strictEqual(calls[i].opt.level, expected, `list[${i}]`)
        }
    })

    it('B06 opt.format: 未給取預設; 不支援者只清理失敗(記於msg.keep), 壓縮照常, 不刪檔', async function() {
        let o = mk('b06a', ['20200101.7z'])
        let r = await run(o.fdSrc, o.fdTar, { format: '' })
        assert.deepStrictEqual(left(o.fdTar), [`${cYesterday}.7z`])
        assert.strictEqual(r.msg.keep, 'done: ' + o.fdTar)

        for (let [i, format] of ['YYYYMM', 123].entries()) {
            let p = mk(`b06b-${i}`, ['20200101.7z'])
            let r2 = await run(p.fdSrc, p.fdTar, { format })
            assert.strictEqual(r2.state, 'success')
            assert.strictEqual(r2.msg.keep, msgFmt, `format[${i}]`)
            assert.deepStrictEqual(left(p.fdTar), ['20200101.7z', `${cYesterday}.7z`].sort())
        }
    })

    it('B07 真7-Zip: level 0僅儲存(壓縮檔不小於原始內容), pre未給之清理生效(無7-Zip則略過)', async function() {
        if (!fs.existsSync(fp7z)) {
            this.skip()
        }
        m7z.zipFolder = realZipFolder
        let o = mk('b07', ['20200101.7z'])
        let size = 200 * 1024
        fs.writeFileSync(path.join(o.fdSrc, 'data.txt'), 'a'.repeat(size), 'utf8')
        let r = await backupFolder(o.fdSrc, o.fdTar, { level: 0 })
        assert.strictEqual(r.state, 'success')
        //不固定時鐘(走真實流程), 故只認「當輪產出之8位日期.7z」恰一個且舊檔已清
        let names = left(o.fdTar)
        assert.strictEqual(names.length, 1, names.join(','))
        assert.ok(/^\d{8}\.7z$/.test(names[0]) && names[0] !== '20200101.7z', names[0])
        let fp = path.join(o.fdTar, names[0])
        assert.ok(fs.statSync(fp).size >= size, `level 0 之壓縮檔應不小於原始內容, size=${fs.statSync(fp).size}`)
    })

    it('B08 dayLimit為1: 當輪壓縮檔(距今1日)保留, 更早者刪除', async function() {
        let { fdSrc, fdTar } = mk('b08', ['20261206.7z', '20261207.7z'])
        let r = await run(fdSrc, fdTar, { dayLimit: 1 })
        assert.deepStrictEqual(left(fdTar), [`${cYesterday}.7z`])
        assert.strictEqual(r.msg.keep, 'done: ' + fdTar)
    })

    it('B09 檔名含反斜線或以句點結尾者不當成日期檔(僅POSIX, Windows無法建立此類檔名)', async function() {
        if (process.platform === 'win32') {
            this.skip()
        }
        let keeps = ['unrelated\\20000101.7z', '20000101.', 'db-x\\20000101.7z']
        let o = mk('b09', [...keeps, '20000102.7z'])
        await run(o.fdSrc, o.fdTar)
        assert.deepStrictEqual(left(o.fdTar), [...keeps, `${cYesterday}.7z`].sort())
        let p = mk('b09b', ['x\\db-20000101.7z', 'db-20000101.', 'db-20000102.7z'])
        await run(p.fdSrc, p.fdTar, { pre: 'db-' })
        assert.deepStrictEqual(left(p.fdTar), ['db-20000101.', `db-${cYesterday}.7z`, 'x\\db-20000101.7z'].sort())
    })

    it('B10 fdTar非非空字串: reject固定訊息, 不建立任何資料夾或檔案, 不呼叫壓縮', async function() {
        let { fdSrc } = mk('b10', [])
        let fdCwd = path.join(fdTest, 'b10', 'cwd') //以空資料夾為工作目錄, 相對路徑之建立(如./undefined/)必落於此
        fs.mkdirSync(fdCwd)
        //壓縮替身只記錄並拒絕: 不寫檔, 且使修前之程式不走到清理('/20261208.7z'之清理對象為磁碟根)
        m7z.zipFolder = async(src, tar) => {
            calls.push({ src, tar })
            return Promise.reject('stub')
        }
        let cwd = process.cwd()
        process.chdir(fdCwd)
        let rs = []
        try {
            for (let fdTar of [undefined, null, '', 123, 0, true, {}, ['x'], new String('x')]) { //eslint-disable-line no-new-wrappers
                try {
                    await run(fdSrc, fdTar)
                    rs.push('resolved')
                }
                catch (err) {
                    rs.push(err)
                }
            }
        }
        finally {
            process.chdir(cwd)
        }
        assert.deepStrictEqual(rs, Array(9).fill('invalid fdTar: must be a non-empty string'))
        assert.strictEqual(calls.length, 0)
        assert.deepStrictEqual(fs.readdirSync(fdCwd), [])
    })

    it('B11 fdTar為尚不存在之資料夾路徑字串: 建立後照常備份', async function() {
        let o = mk('b11', [])
        let fdTar = path.join(o.fdTar, 'a', 'b')
        let r = await run(o.fdSrc, fdTar)
        assert.strictEqual(r.state, 'success')
        assert.deepStrictEqual(left(fdTar), [`${cYesterday}.7z`])
        assert.strictEqual(calls.length, 1)
    })

})
