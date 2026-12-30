import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import fsCopyFile from 'wsemi/src/fsCopyFile.mjs'
import fsCopyFolder from 'wsemi/src/fsCopyFolder.mjs'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import keepFiles from '../src/keepFiles.mjs'
import guardFs from './tools/guardFs.mjs'


//需求來源: 規則帳本 R17. 各步驟之參數中只看參數即知執行時必被拒絕者, 於執行前一併檢查: 任一不合即以執行時之同一訊息整次拒絕, 一步都不執行(排在前面之keepFiles不得已刪檔)
//來源是否存在等須看檔案系統者(可由前一步驟產生)仍於執行到該步驟時判定


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-precheck')
let root = path.parse(fdRoot).root
let isWin = process.platform === 'win32'
let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip }
let olds = ['20200101.7z', '20200102.7z', '20200103.7z']
let boom = 'read-boom'
let calls = []
let seq = 0

let msgSrc = 'invalid src: must be a non-empty string'
let msgTar = 'invalid tar: must be a non-empty string'
let msgPw = 'invalid pw: must be a string'
let msgPwNul = 'invalid opt.pw: must not contain a NUL character'
let msgDay = 'invalid dayLimit: must be a positive integer'
let msgFormat = 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators'
let msgName = 'invalid fpTar: must not contain a name that is reserved on Windows or ends with a dot or space'
let msgOverlap = 'invalid fpTar: must not be the same as, inside, or contain fpSrc'


//mk, 每次建立新夾: 來源, 內有3個逾期備份之清理對象, 各步驟之有效寫法
function mk() {
    let fd = path.join(fdTest, `c${++seq}`)
    let fdSrc = path.join(fd, 'src')
    let fdKeep = path.join(fd, 'keep')
    let fdOut = path.join(fd, 'out')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdKeep)
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, 'data', 'utf8')
    for (let n of olds) {
        fs.writeFileSync(path.join(fdKeep, n), n, 'utf8')
    }
    let steps = {
        zipFile: { func: 'zipFile', src: fpSrc, tar: `${fdOut}/f.7z` },
        zipFolder: { func: 'zipFolder', src: fdSrc, tar: `${fdOut}/d.7z` },
        unzip: { func: 'unzip', src: fpSrc, tar: `${fdOut}/u` },
        copyFile: { func: 'copyFile', src: fpSrc, tar: `${fdOut}/c.txt` },
        copyFolder: { func: 'copyFolder', src: fdSrc, tar: `${fdOut}/c` },
        keepFiles: { func: 'keepFiles', src: fdKeep, dayLimit: 30 },
    }
    return { fd, fdSrc, fdKeep, fdOut, fpSrc, steps, logFd: path.join(fd, 'log') }
}


//throwing, 物件o之鍵k讀取即拋出boom
function throwing(o, k) {
    return Object.defineProperty({ ...o }, k, {
        enumerable: true,
        get() {
            throw boom
        },
    })
}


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


//flat, 回傳之錯誤轉為可逐字比對之值: Error取訊息與其自有鍵(如code)
function flat(v) {
    return v instanceof Error ? { message: v.message, ...v } : v
}


//cases, 各步驟之每一種[只看參數即知]之不合: [名稱, 由有效步驟s產生不合步驟之函數, 訊息]
function cases(func) {
    let isZip = func === 'zipFile' || func === 'zipFolder'
    if (func === 'keepFiles') {
        return [
            ['src未給', (s) => ({ ...s, src: undefined }), msgSrc],
            ['src為空字串', (s) => ({ ...s, src: '' }), msgSrc],
            ['src非字串', (s) => ({ ...s, src: 0 }), msgSrc],
            ['src讀取拋錯', (s) => throwing(s, 'src'), boom],
            ['src為根目錄', (s) => ({ ...s, src: root }), 'invalid src: must not be a root folder'],
            ['src含NUL', (s) => ({ ...s, src: `${s.src}\0` }), 'invalid src: must be an existing folder'],
            ['dayLimit未給', (s) => ({ ...s, dayLimit: undefined }), msgDay],
            ['dayLimit為0', (s) => ({ ...s, dayLimit: 0 }), msgDay],
            ['dayLimit讀取拋錯', (s) => throwing(s, 'dayLimit'), msgDay],
            ['format不支援', (s) => ({ ...s, format: 'YYYY' }), msgFormat],
            ['format非字串', (s) => ({ ...s, format: 1 }), msgFormat],
            ['format讀取拋錯', (s) => throwing(s, 'format'), 'invalid opt.format: must be a readable string'],
        ]
    }
    let kind = ['zipFolder', 'copyFolder'].includes(func) ? 'folder' : 'file'
    let r = [
        ['src未給', (s) => ({ ...s, src: undefined }), msgSrc],
        ['src為空字串', (s) => ({ ...s, src: '' }), msgSrc],
        ['src非字串', (s) => ({ ...s, src: 0 }), msgSrc],
        ['src讀取拋錯', (s) => throwing(s, 'src'), boom],
        ['src含NUL', (s) => ({ ...s, src: `${s.src}\0` }), `invalid src: must be an existing ${kind}`],
        ['tar未給', (s) => ({ ...s, tar: undefined }), msgTar],
        ['tar為空字串', (s) => ({ ...s, tar: '' }), msgTar],
        ['tar非字串', (s) => ({ ...s, tar: ['a'] }), msgTar],
        ['tar讀取拋錯', (s) => throwing(s, 'tar'), boom],
    ]
    if (isZip) {
        r.push(
            ['pw非字串', (s) => ({ ...s, pw: 0 }), msgPw],
            ['pw讀取拋錯', (s) => throwing(s, 'pw'), msgPw],
            ['pw含NUL', (s) => ({ ...s, pw: 'a\0b' }), msgPwNul],
        )
    }
    if (func === 'copyFile' || func === 'copyFolder') {
        r.push(['tar含NUL', (s) => ({ ...s, tar: `${s.tar}\0` }), 'invalid fpTar: must not contain a NUL character'])
        if (func === 'copyFile') {
            r.push(
                ['src以分隔字元結尾', (s) => ({ ...s, src: `${s.src}/` }), 'invalid fpSrc: must be a file path'],
                ['src末段為.', (s) => ({ ...s, src: `${s.src}/.` }), 'invalid fpSrc: must be a file path'],
                ['tar以分隔字元結尾', (s) => ({ ...s, tar: `${s.tar}/` }), 'invalid fpTar: must be a file path'],
                ['tar末段為..', (s) => ({ ...s, tar: `${s.tar}/..` }), 'invalid fpTar: must be a file path'],
            )
        }
        else {
            r.push(
                ['tar即src', (s) => ({ ...s, tar: s.src }), { message: msgOverlap, code: 'EINVAL' }],
                ['tar在src之內', (s) => ({ ...s, tar: `${s.src}/a/b` }), { message: msgOverlap, code: 'EINVAL' }],
            )
            if (isWin) { //posix之'..'須看實際位置, 不於執行前判定(PC09)
                r.push(
                    ['tar即src, src含..', (s) => ({ ...s, src: `${s.src}/../src`, tar: s.src }), { message: msgOverlap, code: 'EINVAL' }],
                    ['tar即src, tar含..', (s) => ({ ...s, tar: `${s.src}/../src` }), { message: msgOverlap, code: 'EINVAL' }],
                )
            }
        }
        if (isWin) {
            r.push(
                ['tar之上層以句點結尾', (s) => ({ ...s, tar: `${s.tar}./x` }), msgName],
                ['tar為保留名', (s) => ({ ...s, tar: `${s.tar}/nul` }), msgName],
            )
        }
        return r
    }
    r.push(
        ['tar含NUL', (s) => ({ ...s, tar: `${s.tar}\0` }), 'invalid fpTar'],
        ['tar為根目錄', (s) => ({ ...s, tar: root }), 'unsafe fpTar'],
        ['tar為工作目錄', (s) => ({ ...s, tar: '.' }), 'unsafe fpTar'],
        ['tar為工作目錄之上層', (s) => ({ ...s, tar: '..' }), 'unsafe fpTar'],
        ['tar即src', (s) => ({ ...s, tar: `${path.dirname(s.src)}/./${path.basename(s.src)}` }), 'unsafe fpTar'],
    )
    if (isZip) {
        r.push(['tar為src之上層', (s) => ({ ...s, tar: path.dirname(s.src) }), 'unsafe fpTar'])
    }
    if (isWin) {
        r.push(
            ['tar即src, src含..', (s) => ({ ...s, src: `${path.dirname(s.src)}/x/../${path.basename(s.src)}`, tar: s.src }), 'unsafe fpTar'],
            ['tar之上層以句點結尾', (s) => ({ ...s, tar: `${s.tar}./x` }), { message: 'failed to replace fpTar' }],
            ['tar之上層含?', (s) => ({ ...s, tar: `${s.tar}?/x` }), { message: 'failed to replace fpTar' }],
            ['tar之上層以句點結尾(裝置形式)', (s) => ({ ...s, tar: `\\\\?\\${path.resolve(s.tar)}.\\x` }), { message: 'failed to replace fpTar' }],
        )
        if (func === 'unzip') {
            r.push(['tar以句點結尾', (s) => ({ ...s, tar: `${s.tar}.` }), { message: 'failed to replace fpTar' }])
        }
    }
    return r
}
let funcs = ['zipFile', 'zipFolder', 'unzip', 'copyFile', 'copyFolder', 'keepFiles']


describe('unit-WBackup-precheck', function() {
    this.timeout(60000)

    beforeEach(function() {
        calls = []
        for (let k of Object.keys(real)) {
            m7z[k] = async(src, tar) => {
                calls.push(k)
                fs.mkdirSync(path.dirname(tar), { recursive: true })
                fs.writeFileSync(tar, 'out', 'utf8')
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
            }
        }
    })

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    //前提, 清理先於不合之步驟執行者, 舊備份即被刪; 每案皆含此步驟
    it('PC00 前提: 不合之步驟換成有效者, 排在前面之複製與清理皆執行', async function() {
        for (let func of funcs) {
            let o = mk()
            let r = await run([o.steps.copyFile, o.steps.keepFiles, { ...o.steps[func], ...(func === 'copyFile' ? { tar: `${o.fdOut}/c2.txt` } : {}) }])
            assert.equal(r.ok, true, `${func}: ${r.value}`)
            assert.deepEqual(fs.readdirSync(o.fdKeep), [], func)
            assert.equal(fs.existsSync(`${o.fdOut}/c.txt`), true, func)
        }
    })

    for (let func of funcs) {
        for (let [name, bad, msg] of cases(func)) {
            it(`PC01 ${func} ${name}: 整次拒絕, 前後之步驟皆未執行, 排錯行寫明第幾步`, async function() {
                let o = mk()
                let { value: r, out } = await guardFs(o.fd, () => run([o.steps.copyFile, o.steps.keepFiles, bad(o.steps[func]), o.steps.keepFiles, { settings: { logFd: o.logFd } }]))
                assert.equal(r.ok, false)
                assert.deepEqual(flat(r.value), msg)
                assert.deepEqual(calls, [])
                assert.equal(fs.existsSync(o.fdOut), false, '前面之步驟沒有產出')
                assert.deepEqual(fs.readdirSync(o.fdKeep), olds, '沒有刪任何檔')
                assert.deepEqual(out, [], '沒有對測試夾以外之寫入, 刪除與列舉根目錄')
                let ls = fs.readFileSync(path.join(o.logFd, fs.readdirSync(o.logFd)[0]), 'utf8').split('\n')
                let d = JSON.parse(ls.pop())
                assert.equal(d.step, func)
                assert.equal(d.stepNo, 3)
                assert.deepEqual(d.error, msg)
            })
        }
    }

    it('PC02 訊息與依賴元件於執行時所給者逐字相同(zipFile, zipFolder, unzip, copyFile, copyFolder之目標與pw, copyFile之來源)', async function() {
        Object.assign(m7z, real)
        for (let func of ['zipFile', 'zipFolder', 'unzip', 'copyFile', 'copyFolder']) {
            for (let [name, bad, msg] of cases(func).filter(([name]) => /^tar(含|以|末|即|在|之|為(?!空))|^src(以|末)|^pw含/.test(name))) {
                let o = mk()
                let s = bad(o.steps[func])
                let { value: error, out } = await guardFs(o.fd, async() => {
                    if (func.startsWith('copy')) {
                        return (func === 'copyFile' ? fsCopyFile : fsCopyFolder)(s.src, s.tar).error
                    }
                    return m7z[func](s.src, s.tar, func === 'unzip' ? undefined : { level: 1, pw: s.pw ?? '' }).then(() => '(成功)', (err) => err)
                })
                assert.deepEqual(flat(error), msg, `${func} ${name}`)
                assert.deepEqual(out, [], `${func} ${name}`)
            }
        }
    })

    it('PC03 多步不合(含步驟型別與鍵名不合者): 以第一個不合者之訊息拒絕, 錯誤日誌依步驟次序各一行, 樣板不置換', async function() {
        let o = mk()
        let src = o.fpSrc
        let r = await run([
            { settings: { logFd: o.logFd } },
            { func: 'copyFile', src, tar: `${o.fdOut}/{today}/` },
            { func: 'nope' },
            { ...o.steps.keepFiles, dayLimit: 'x', format: 'x' },
            { func: 'zipFile', src: 5, tar: 6, pw: 90817263 },
            o.steps.copyFile,
        ])
        assert.deepEqual(r, { ok: false, value: 'invalid fpTar: must be a file path' })
        assert.equal(fs.existsSync(o.fdOut), false)
        assert.deepEqual(fs.readdirSync(o.fdKeep), olds)
        assert.deepEqual(fs.readFileSync(path.join(o.logFd, fs.readdirSync(o.logFd)[0]), 'utf8').split('\n').map((l) => JSON.parse(l)), [
            'invalid fpTar: must be a file path',
            { step: 'copyFile', src, tar: `${o.fdOut}/{today}/`, error: 'invalid fpTar: must be a file path', stepNo: 2 },
            { step: 'nope', src: null, tar: null, error: 'invalid func', stepNo: 3 },
            { step: 'keepFiles', src: o.fdKeep, tar: null, error: msgDay, stepNo: 4 },
            { step: 'zipFile', src: '5', tar: '6', error: msgSrc, stepNo: 5 },
        ])
    })

    it('PC04 同一步驟多項不合: 依執行時之次序取第一項(src, tar, pw之型別, src之NUL, pw之NUL, tar之寫法)', async function() {
        let o = mk()
        let s = o.steps.zipFile
        for (let [bad, msg] of [
            [{ src: 0, tar: 0, pw: 0 }, msgSrc],
            [{ tar: 0, pw: 0 }, msgTar],
            [{ src: 'a\0', tar: '.', pw: 0 }, msgPw],
            [{ src: 'a\0', tar: '.', pw: '\0' }, 'invalid src: must be an existing file'],
            [{ tar: '.', pw: '\0' }, msgPwNul],
            [{ tar: '.' }, 'unsafe fpTar'],
        ]) {
            assert.deepEqual(await run([{ ...s, ...bad }]), { ok: false, value: msg })
        }
        assert.deepEqual(await guardFs(o.fd, () => run([{ ...o.steps.keepFiles, src: root, dayLimit: 0 }])), { value: { ok: false, value: 'invalid src: must not be a root folder' }, out: [] })
        assert.deepEqual(await run([{ ...o.steps.keepFiles, dayLimit: 0, format: 'x' }]), { ok: false, value: msgDay })
    })

    it('PC10 以設定檔執行而讀檔期間改變工作目錄: 呼叫當下之工作目錄與其上層同樣不得為壓縮、解壓之目標; 其內者照常執行', async function() {
        let o = mk()
        let p = mk()
        let fdCwd = path.join(o.fd, 'w/in') //呼叫當下之工作目錄, 其上層不含來源與改變後之工作目錄
        fs.mkdirSync(fdCwd, { recursive: true })
        let fpSet = path.join(p.fd, 'set.json')
        let call = async (step) => {
            fs.writeFileSync(fpSet, JSON.stringify([step]), 'utf8')
            process.chdir(fdCwd)
            try {
                let pm = run(fpSet)
                process.chdir(p.fd)
                return await pm
            }
            finally {
                process.chdir(fdRoot)
            }
        }
        for (let func of ['zipFile', 'zipFolder', 'unzip']) {
            for (let tar of [fdCwd, path.dirname(fdCwd)]) {
                assert.deepEqual(await call({ ...p.steps[func], tar }), { ok: false, value: 'unsafe fpTar' }, `${func} ${tar}`)
            }
            assert.deepEqual(calls, [], func)
            let r = await call({ ...p.steps[func], tar: `${func}.7z` })
            assert.equal(r.ok, true, `${func}: ${r.value}`)
            assert.equal(fs.existsSync(path.join(fdCwd, `${func}.7z`)), true, func)
            calls = []
        }
    })

    it('PC05 須看檔案系統者不於執行前拒絕: 來源由前一步驟產生者照常執行; 來源不存在者於執行到該步驟才失敗, 之前步驟之產出保留', async function() {
        let o = mk()
        let made = `${o.fdOut}/c.txt`
        for (let func of ['zipFile', 'unzip', 'copyFile']) {
            fs.rmSync(o.fdOut, { recursive: true, force: true })
            let r = await run([o.steps.copyFile, { ...o.steps[func], src: made, tar: `${o.fdOut}/x` }])
            assert.equal(r.ok, true, `${func}: ${r.value}`)
        }
        let p = mk()
        let r = await run([p.steps.copyFile, p.steps.keepFiles, { ...p.steps.zipFile, src: `${p.fd}/none` }])
        assert.deepEqual(r, { ok: false, value: 'invalid src: must be an existing file' })
        assert.equal(fs.existsSync(`${p.fdOut}/c.txt`), true)
        assert.deepEqual(fs.readdirSync(p.fdKeep), [])
    })

    it('PC06 有效之寫法不得於執行前誤拒: 相對路徑, 上層尚不存在, 尾端分隔字元, 保留名加副檔名, 裝置形式, 樣板, 選配之鍵未給', async function() {
        let o = mk()
        let rel = path.relative(fdRoot, o.fdOut).split(path.sep).join('/')
        let steps = [
            { ...o.steps.zipFile, tar: `./${rel}/a/{today}.7z`, level: 'x', pw: undefined },
            { ...o.steps.zipFolder, tar: `${rel}/b`, pw: '' },
            { ...o.steps.unzip, tar: `${rel}/u1/u2` },
            { ...o.steps.copyFile, tar: `${rel}/con.txt/a.txt` },
            { ...o.steps.copyFolder, tar: `${rel}/cf/` },
            { ...o.steps.copyFolder, tar: `${rel}/cg/..cf` },
            { ...o.steps.keepFiles, src: `${path.relative(fdRoot, o.fdKeep)}/`, dayLimit: '30', format: null },
        ]
        if (isWin) {
            steps.push({ ...o.steps.zipFile, tar: `\\\\.\\${path.join(o.fdOut, 'dev.7z')}` }, { ...o.steps.unzip, tar: `\\\\?\\${path.join(o.fdOut, 'dev')}` })
        }
        for (let s of steps) {
            let r = await run([s])
            assert.equal(r.ok, true, `${s.func} ${s.tar}: ${String(r.value)}`)
        }
        assert.deepEqual(fs.readdirSync(o.fdKeep), [])
    })

    it('PC07 直接呼叫keepFiles者訊息之次序不變: 資料夾之問題(含不存在)先於dayLimit與opt', async function() {
        let o = mk()
        let settle = (...a) => keepFiles(...a).then(() => '(成功)', (err) => err)
        assert.equal(await settle(`${o.fd}/none`, 0, { format: 'x' }), 'invalid src: must be an existing folder')
        assert.equal(await settle(o.fdKeep, 0, { format: 'x' }), msgDay)
        assert.equal(await settle(o.fdKeep, 30, { format: 'x' }), msgFormat)
        assert.equal(await settle(`${o.fdKeep}\0`, 0), 'invalid src: must be an existing folder')
        assert.deepEqual(fs.readdirSync(o.fdKeep), olds)
    })

    it('PC08 解壓縮之目標為來源之上層者不於執行前拒絕: 來源本身為連結時交給依賴元件者為其實際位置, 可不在目標之內', async function() {
        let o = mk()
        m7z.unzip = async(...a) => {
            calls.push(a.slice(0, 2))
            return { state: 'ok', msg7z: 'Everything is Ok' }
        }
        let step = { ...o.steps.unzip, tar: o.fdSrc }
        assert.equal((await run([step])).ok, true)
        assert.deepEqual(calls, [[o.fpSrc, o.fdSrc]])
    })

    it('PC09 posix之路徑含[連結/..]者依實際位置判定: 寫法同一處而實際不同處者照常執行(Windows依寫法換算, 略過)', async function() {
        if (isWin) {
            this.skip()
        }
        let o = mk()
        fs.mkdirSync(`${o.fd}/z/q`, { recursive: true })
        fs.mkdirSync(`${o.fd}/z/d`)
        fs.writeFileSync(`${o.fd}/z/d/a.txt`, 'z', 'utf8')
        fs.symlinkSync(`${o.fd}/z/q`, `${o.fd}/l`)
        fs.symlinkSync(o.fpSrc, `${o.fd}/z/k`)
        let r = await run([
            { func: 'copyFolder', src: `${o.fd}/l/../d`, tar: `${o.fd}/d` },
            { func: 'copyFolder', src: `${o.fd}/d`, tar: `${o.fd}/l/../d/in` },
            { func: 'zipFile', src: `${o.fd}/l/../k`, tar: `${o.fd}/k` },
        ])
        assert.equal(r.ok, true, String(r.value?.message ?? r.value))
        assert.equal(fs.readFileSync(`${o.fd}/d/a.txt`, 'utf8'), 'z')
        assert.equal(fs.readFileSync(`${o.fd}/z/d/in/a.txt`, 'utf8'), 'z')
        assert.deepEqual(calls, ['zipFile'])
    })

})
