import fs from 'fs'
import path from 'path'
import assert from 'assert'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'


//需求來源: 規則帳本 R14. 失敗時之錯誤日誌另記一行排錯資訊(步驟名, src, tar, 原始錯誤), 不含pw; 回傳值照舊(固定詞彙, 不帶路徑與輸入值)
//錯誤日誌之格式: 原有之錯誤JSON, 其後每個失敗步驟一行JSON
//皆不需7-Zip: 7z失敗以替換m7z函數模擬


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-faillog')
let PW = 'Zq7-Secret-pw'
let msgFile = 'invalid src: must be an existing file'
let msgFolder = 'invalid src: must be an existing folder'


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


//run, 執行WBackup(inp), 擋下日誌之console通報
async function run(inp) {
    let log = console.log
    console.log = () => {}
    try {
        return await settle(WBackup(inp))
    }
    finally {
        console.log = log
    }
}


//runStep, 以獨立之logFd執行單一步驟, 其後可接其他步驟
async function runStep(o, key, step, rest = []) {
    let logFd = path.join(o.fd, `log-${key}`)
    let r = await run([{ settings: { logFd } }, step, ...rest])
    return { r, logFd }
}


//pwOf, 收pw之步驟給PW; 其餘步驟不收該鍵, 由later使PW列入遮罩清單
function pwOf(func) {
    return func === 'zipFile' || func === 'zipFolder' ? { pw: PW } : {}
}


//later, 接在失敗步驟之後而不會執行到之壓縮步驟, 帶密碼PW(遮罩清單含全部步驟之pw)
function later(o) {
    return [{ func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'later.7z'), pw: PW }]
}


//readLog, 讀出logFd內唯一之錯誤日誌
function readLog(logFd, label) {
    let names = fs.readdirSync(logFd)
    assert.strictEqual(names.length, 1, `${label}: ${names.join(', ')}`)
    assert.ok(names[0].startsWith('error-'), `${label}: ${names[0]}`)
    return fs.readFileSync(path.join(logFd, names[0]), 'utf8')
}


//checkLog, 錯誤日誌不含PW, 最後一行為排錯資訊, 其步驟名, src, tar須如預期; 回傳該行物件與其前之原有內容
function checkLog(logFd, expected, label) {
    let c = readLog(logFd, label)
    assert.ok(!c.includes(PW), `${label}: 日誌不得含pw`)
    let lines = c.split('\n')
    let d = JSON.parse(lines[lines.length - 1])
    assert.strictEqual(d.step, expected.step, `${label} step`)
    assert.strictEqual(d.src, expected.src, `${label} src`)
    assert.strictEqual(d.tar, expected.tar, `${label} tar`)
    return { d, head: lines.slice(0, -1).join('\n') }
}


//checkFixed, 回傳固定字串之失敗: 回傳值逐字, 日誌原有內容為該字串之JSON, 排錯行之原始錯誤為該字串
async function checkFixed(o, key, step, msg, expected) {
    let { r, logFd } = await runStep(o, key, step, later(o))
    assert.deepStrictEqual(r, { ok: false, value: msg }, key)
    let { d, head } = checkLog(logFd, expected, key)
    assert.strictEqual(head, JSON.stringify(msg), `${key}: 原有日誌內容不變`)
    assert.strictEqual(d.error, msg, `${key}: error`)
}


//checkNative, w-zip之檔案系統錯誤(目標上層為檔案): 回傳固定詞彙加錯誤碼, 日誌排錯行含code與w-zip之固定訊息(不帶路徑, 位置由src與tar得知)
async function checkNative(o, key, step, expected) {
    let { r, logFd } = await runStep(o, key, step, later(o))
    assert.strictEqual(r.ok, false, key)
    assert.ok(r.value instanceof Error, key)
    assert.strictEqual(r.value.message, `operation failed (code ${r.value.code})`, key)
    let { d, head } = checkLog(logFd, expected, key)
    assert.strictEqual(JSON.parse(head).code, r.value.code, `${key}: 原有日誌內容為原生錯誤`)
    assert.strictEqual(d.error.code, r.value.code, `${key}: error.code`)
    assert.strictEqual(d.error.message, 'failed to replace fpTar', key)
    return d
}


//with7z, 以rep替換m7z[name]執行fn
async function with7z(name, rep, fn) {
    let real = m7z[name]
    m7z[name] = rep
    try {
        return await fn()
    }
    finally {
        m7z[name] = real
    }
}


//out7z, 模擬回顯密碼之7z失敗輸出
let out7z = `code[2]:\nERROR: cannot open file\ncommand: 7z a x.7z -p${PW} -y\n`
let out7zMasked = `code[2]:\nERROR: cannot open file\ncommand: 7z a x.7z -p*** -y\n`


//check7z, 7z之輸出照舊原樣回傳, 日誌兩段皆遮罩密碼
async function check7z(o, name, step, expected) {
    let { r, logFd } = await with7z(name, () => Promise.reject(out7z), () => runStep(o, '7z', step, later(o)))
    assert.deepStrictEqual(r, { ok: false, value: out7z }, `${name}: 回傳值不變`)
    let { d, head } = checkLog(logFd, expected, name)
    assert.strictEqual(head, JSON.stringify(out7zMasked), `${name}: 原有日誌內容亦遮罩`)
    assert.strictEqual(d.error, out7zMasked, `${name}: error`)
}


//checkParams, 各步驟共有之src, tar檢查
async function checkParams(o, func) {
    let tar = path.join(o.fdTar, 'x.7z')
    await checkFixed(o, 'badsrc', { func, src: 5, tar, ...pwOf(func) }, 'invalid src: must be a non-empty string', { step: func, src: '5', tar })
    await checkFixed(o, 'badtar', { func, src: o.fpSrc, tar: '', ...pwOf(func) }, 'invalid tar: must be a non-empty string', { step: func, src: o.fpSrc, tar: '' })
}


//codeUnderFile, 於既有檔案之下建立資料夾之原生錯誤碼(隨平台而異; 目標為該檔之下sub內之檔案時, 複製檔案亦以此碼失敗)
function codeUnderFile(fp) {
    try {
        fs.mkdirSync(path.join(fp, 'sub'), { recursive: true })
    }
    catch (err) {
        return err.code
    }
    return ''
}


//codeMkdirOn, 對既有檔案建立資料夾之原生錯誤碼(隨平台而異; 該檔不變)
function codeMkdirOn(fp) {
    try {
        fs.mkdirSync(fp, { recursive: true })
    }
    catch (err) {
        return err.code
    }
    return ''
}


describe('unit-WBackup-faillog', function() {
    this.timeout(30000)

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('F01 unzip之失敗: 日誌含步驟名, src, tar與原始錯誤', async function() {
        let o = mk('f01')
        let func = 'unzip'
        await checkParams(o, func)
        let tar = path.join(o.fdTar, 'out')
        await checkFixed(o, 'nofile', { func, src: o.none, tar }, msgFile, { step: func, src: o.none, tar })

        let tarBad = path.join(o.fpSrc, 'sub', 'out')
        let d = await checkNative(o, 'native', { func, src: o.fpSrc, tar: tarBad }, { step: func, src: o.fpSrc, tar: tarBad })
        assert.strictEqual(d.error.code, codeUnderFile(o.fpSrc))

        await check7z(o, 'unzip', { func, src: o.fpSrc, tar }, { step: func, src: o.fpSrc, tar })
    })

    it('F02 copyFile之失敗: 日誌含步驟名, src, tar(日期樣板置換後)與原始錯誤, 路徑內之密碼遮罩', async function() {
        let o = mk('f02')
        let func = 'copyFile'
        await checkParams(o, func)
        let tar = path.join(o.fdTar, 'x.txt')
        await checkFixed(o, 'nofile', { func, src: o.none, tar }, msgFile, { step: func, src: o.none, tar })

        let tarBad = path.join(o.fpSrc, 'sub', `{today}_${PW}.txt`)
        let code = codeUnderFile(o.fpSrc)
        let { r, logFd } = await runStep(o, 'native', { func, src: o.fpSrc, tar: tarBad }, later(o))
        assert.strictEqual(r.value.message, `operation failed (code ${code})`)
        let c = readLog(logFd, 'native')
        assert.ok(!c.includes(PW), '日誌不得含pw')
        let d = JSON.parse(c.split('\n').pop())
        assert.strictEqual(d.step, func)
        assert.strictEqual(d.src, o.fpSrc)
        assert.strictEqual(path.dirname(d.tar), path.join(o.fpSrc, 'sub'))
        assert.ok(/^\d{8}_\*\*\*\.txt$/.test(path.basename(d.tar)), d.tar)
        //wsemi之fsCopyFile回傳之原生錯誤已改固定詞彙加錯誤碼; 原錯誤由其funLog交出, 記於copyErrors(出錯處即該檔, rel為'')
        assert.deepStrictEqual(d.error, { code, message: `operation failed (code ${code})` })
        assert.strictEqual(d.copyErrors.length, 1)
        assert.deepStrictEqual([d.copyErrors[0].rel, d.copyErrors[0].code], ['', code])
        assert.ok(d.copyErrors[0].message.startsWith(`${code}: `), d.copyErrors[0].message)
    })

    it('F03 zipFile之失敗: 日誌含步驟名, src, tar與原始錯誤', async function() {
        let o = mk('f03')
        let func = 'zipFile'
        await checkParams(o, func)
        let tar = path.join(o.fdTar, 'x.7z')
        await checkFixed(o, 'nofile', { func, src: o.none, tar, pw: PW }, msgFile, { step: func, src: o.none, tar })

        //非字串之密碼(數字)亦不得入日誌
        let tarNum = path.join(o.fdTar, '778899.7z')
        let { r, logFd } = await runStep(o, 'pw', { func, src: o.fpSrc, tar: tarNum, pw: 778899 })
        assert.deepStrictEqual(r, { ok: false, value: 'invalid pw: must be a string' })
        assert.ok(!readLog(logFd, 'pw').includes('778899'), '日誌不得含pw')
        checkLog(logFd, { step: func, src: o.fpSrc, tar: path.join(o.fdTar, '***.7z') }, 'pw')

        await checkNative(o, 'native', { func, src: o.fpSrc, tar: path.join(o.fpSrc, 'sub', 'x.7z'), pw: PW }, { step: func, src: o.fpSrc, tar: path.join(o.fpSrc, 'sub', 'x.7z') })
        await check7z(o, 'zipFile', { func, src: o.fpSrc, tar, pw: PW }, { step: func, src: o.fpSrc, tar })
    })

    it('F04 copyFolder之失敗: 日誌含步驟名, src, tar與原始錯誤', async function() {
        let o = mk('f04')
        let func = 'copyFolder'
        await checkParams(o, func)
        let tar = path.join(o.fdTar, 'out')
        await checkFixed(o, 'nofolder', { func, src: o.none, tar }, msgFolder, { step: func, src: o.none, tar })
        let fpBlock = path.join(o.fd, 'block.txt') //須在來源之外
        fs.writeFileSync(fpBlock, 'x', 'utf8')
        let tarBad = path.join(fpBlock, 'sub')
        //wsemi之fsCopyFolder回傳之原生錯誤已改固定詞彙加錯誤碼(不含路徑與原訊息); 出錯處與原錯誤由其funLog交出, 記於copyErrors(另見F29)
        let { r, logFd } = await runStep(o, 'native', { func, src: o.fdSrc, tar: tarBad }, later(o))
        assert.strictEqual(r.value.message, `operation failed (code ${r.value.code})`)
        let { d } = checkLog(logFd, { step: func, src: o.fdSrc, tar: tarBad }, 'native')
        assert.deepStrictEqual(d.error, { code: r.value.code, message: r.value.message })
        assert.deepStrictEqual(d.copyErrors.map((v) => [v.rel, v.code]), [['data.txt', r.value.code]]) //出錯處為來源根之檔(其目標上層資料夾建不成)
    })

    it('F05 zipFolder之失敗: 日誌含步驟名, src, tar與原始錯誤', async function() {
        let o = mk('f05')
        let func = 'zipFolder'
        await checkParams(o, func)
        let tar = path.join(o.fdTar, 'x.7z')
        await checkFixed(o, 'nofolder', { func, src: o.none, tar, pw: PW }, msgFolder, { step: func, src: o.none, tar })
        await checkFixed(o, 'pw', { func, src: o.fdSrc, tar, pw: false }, 'invalid pw: must be a string', { step: func, src: o.fdSrc, tar })
        let tarBad = path.join(o.fpSrc, 'sub', 'x.7z')
        await checkNative(o, 'native', { func, src: o.fdSrc, tar: tarBad, pw: PW }, { step: func, src: o.fdSrc, tar: tarBad })
        await check7z(o, 'zipFolder', { func, src: o.fdSrc, tar, pw: PW }, { step: func, src: o.fdSrc, tar })
    })

    it('F06 keepFiles之參數與檔名失敗: 日誌含步驟名, src與原始錯誤', async function() {
        let o = mk('f06')
        let func = 'keepFiles'
        let tar = null
        await checkFixed(o, 'badsrc', { func, src: '', dayLimit: 30 }, 'invalid src: must be a non-empty string', { step: func, src: '', tar })
        await checkFixed(o, 'nofolder', { func, src: o.none, dayLimit: 30 }, msgFolder, { step: func, src: o.none, tar })
        await checkFixed(o, 'day', { func, src: o.fdSrc, dayLimit: 0 }, 'invalid dayLimit: must be a positive integer', { step: func, src: o.fdSrc, tar })
        await checkFixed(o, 'format', { func, src: o.fdSrc, dayLimit: 30, format: 'YYYY' }, 'invalid format: only YYYY or YY, MM and DD (each exactly once) with non-alphanumeric separators', { step: func, src: o.fdSrc, tar })
        await checkFixed(o, 'fnt', { func, src: o.fdSrc, dayLimit: 30 }, 'invalid fnt[data]', { step: func, src: o.fdSrc, tar })
        let d = JSON.parse(readLog(path.join(o.fd, 'log-fnt'), 'fnt').split('\n').pop())
        assert.ok(!('deleteErrors' in d), '無刪除失敗者不列deleteErrors')
    })

    it('F07 清理之刪除失敗: 回傳值只帶檔名與錯誤碼, 日誌含原生錯誤與完整路徑', async function() {
        let o = mk('f07')
        fs.mkdirSync(o.fdTar)
        for (let n of ['20200101.7z', '20200102.7z', '20200103.7z']) {
            fs.writeFileSync(path.join(o.fdTar, n), n, 'utf8')
        }
        let src = path.relative(process.cwd(), o.fdTar) //給相對路徑: 日誌仍須為完整路徑
        let unlinkSync = fs.unlinkSync
        let thrown = [] //替身拋出之原訊息
        fs.unlinkSync = (fp, ...a) => {
            if (String(fp).endsWith('20200101.7z') || String(fp).endsWith('20200103.7z')) {
                thrown.push(`EBUSY: resource busy or locked, unlink '${fp}'`)
                throw Object.assign(new Error(thrown[thrown.length - 1]), { code: 'EBUSY', path: fp })
            }
            return unlinkSync(fp, ...a)
        }
        let r
        let logFd
        try {
            ({ r, logFd } = await runStep(o, 'del', { func: 'keepFiles', src, dayLimit: 30 }, later(o)))
        }
        finally {
            fs.unlinkSync = unlinkSync
        }
        let items = ['failed to delete file[20200101.7z] (code EBUSY)', 'failed to delete file[20200103.7z] (code EBUSY)']
        assert.strictEqual(r.ok, false)
        assert.deepStrictEqual(r.value.split(', ').sort(), items, '回傳值不變')
        let { d } = checkLog(logFd, { step: 'keepFiles', src, tar: null }, 'del')
        assert.strictEqual(d.error, r.value)
        let es = d.deleteErrors.slice().sort((a, b) => a.path.localeCompare(b.path))
        assert.deepStrictEqual(es.map((e) => e.path), [path.join(o.fdTar, '20200101.7z'), path.join(o.fdTar, '20200103.7z')])
        for (let e of es) {
            assert.strictEqual(e.code, 'EBUSY')
        }
        assert.deepStrictEqual(es.map((e) => e.message), thrown.slice().sort(), '原生訊息逐字')
        assert.deepStrictEqual(fs.readdirSync(o.fdTar).sort(), ['20200101.7z', '20200103.7z'], '其餘逾期檔照常刪除')
    })

    it('F08 不認得之func: 整次拒絕, 錯誤日誌逐步記一行並寫明第幾步; 不寫成功日誌', async function() {
        let o = mk('f08')
        let logFd = path.join(o.fd, 'log')
        let r = await run([
            { settings: { logFd, logWhenSuccess: true } },
            { func: 'nope', src: 'a', tar: 'b', pw: PW },
            { func: PW },
            { src: o.fpSrc },
        ])
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        let cErr = readLog(logFd, 'f08') //唯一之日誌即錯誤日誌
        assert.ok(!cErr.includes(PW), '日誌不得含pw')
        assert.deepStrictEqual(cErr.split('\n').map((l) => JSON.parse(l)), [
            'invalid func',
            { step: 'nope', src: 'a', tar: 'b', error: 'invalid func', stepNo: 2 },
            { step: '***', src: null, tar: null, error: 'invalid func', stepNo: 3 },
            { step: null, src: o.fpSrc, tar: null, error: 'invalid func', stepNo: 4 },
        ])
    })

    it('F09 不認得之func之後另有會失敗之步驟: 後者未執行, 錯誤日誌只列不合之步驟; 執行中失敗之排錯行無stepNo', async function() {
        let o = mk('f09')
        let logFd = path.join(o.fd, 'log')
        let tar = path.join(o.fdTar, 'x.txt')
        let r = await run([{ settings: { logFd } }, { func: 'nope' }, { func: 'copyFile', src: o.none, tar }])
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        assert.deepStrictEqual(readLog(logFd, 'f09').split('\n').map((l) => JSON.parse(l)), [
            'invalid func',
            { step: 'nope', src: null, tar: null, error: 'invalid func', stepNo: 2 },
        ])
        let { logFd: logFd2 } = await runStep(o, 'run', { func: 'copyFile', src: o.none, tar })
        assert.deepStrictEqual(readLog(logFd2, 'f09-2').split('\n').map((l) => JSON.parse(l)), [
            msgFile,
            { step: 'copyFile', src: o.none, tar, error: msgFile },
        ])
    })

    it('F10 settings步驟拋錯: 步驟名為settings, 拋出之訊息內之密碼遮罩, 回傳原拋出值', async function() {
        let o = mk('f10')
        let logFd = path.join(o.fd, 'log')
        let thrown = new Error(`boom ${PW}`)
        let r = await run([
            { settings: { logFd } },
            {
                pw: PW,
                get settings() {
                    throw thrown
                },
            },
        ])
        assert.ok(r.ok === false && r.value === thrown)
        let { d } = checkLog(logFd, { step: 'settings', src: null, tar: null }, 'f10')
        assert.deepStrictEqual(d.error, { message: 'boom ***' })
        assert.strictEqual(d.stepNo, 2)
    })

    it('F11 設定檔內任一步驟之密碼(含特殊字元)皆不入錯誤日誌', async function() {
        let o = mk('f11')
        let logFd = path.join(o.fd, 'log')
        let pw2 = 'q"w\\e r\ns' //引號, 反斜線, 空白, 換行
        let tar = path.join(o.fpSrc, 'sub', `${PW}.txt`)
        let code = codeUnderFile(o.fpSrc)
        let fpSetting = path.join(o.fd, 's.json')
        fs.writeFileSync(fpSetting, JSON.stringify([
            { settings: { logFd } },
            { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'a.7z'), pw: PW },
            { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'b.7z'), pw: pw2 },
            { func: 'copyFile', src: o.fpSrc, tar },
        ]), 'utf8')
        let r = await with7z('zipFolder', async(src, tar) => ({ state: 'finish: a', msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }), () => {
            return with7z('zipFile', async(src, tar) => ({ state: 'finish: b', msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }), () => run(fpSetting))
        })
        assert.strictEqual(r.value.message, `operation failed (code ${code})`)
        let c = readLog(logFd, 'f11')
        assert.ok(!c.includes(PW), '日誌不得含前一步驟之pw')
        assert.ok(c.includes('***.txt'))

        //本步驟之密碼含特殊字元: 原樣與JSON跳脫形皆遮罩
        let logFd2 = path.join(o.fd, 'log2')
        let fpSetting2 = path.join(o.fd, 's2.json')
        fs.writeFileSync(fpSetting2, JSON.stringify([{ settings: { logFd: logFd2 } }, { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'c.7z'), pw: pw2 }]), 'utf8')
        let out = `code[2]:\nbad -p${pw2} end`
        let r2 = await with7z('zipFolder', () => Promise.reject(out), () => run(fpSetting2))
        assert.deepStrictEqual(r2, { ok: false, value: out })
        let c2 = readLog(logFd2, 'f11-2')
        for (let [i, s] of [pw2, JSON.stringify(pw2).slice(1, -1), 'q"w', 'q\\"w'].entries()) {
            assert.ok(!c2.includes(s), `日誌不得含pw [${i}]`)
        }
        assert.strictEqual(JSON.parse(c2.split('\n').pop()).error, 'code[2]:\nbad -p*** end')

        //尚未執行之後續步驟之密碼亦遮罩
        let logFd3 = path.join(o.fd, 'log3')
        let r3 = await run([
            { settings: { logFd: logFd3 } },
            { func: 'copyFile', src: o.fpSrc, tar },
            { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'd.7z'), pw: PW },
        ])
        assert.strictEqual(r3.value.code, code)
        let c3 = readLog(logFd3, 'f11-3')
        assert.ok(!c3.includes(PW), '日誌不得含後續步驟之pw')
        assert.ok(c3.includes('***.txt'))
    })

    it('F12 長輸出(逾20000字元)之日誌不截斷, 尾端之密碼仍遮罩', async function() {
        let o = mk('f12')
        let out = `code[2]:\n${'x'.repeat(30000)}\nERROR: tail-marker -p${PW}`
        let { r, logFd } = await with7z('zipFolder', () => Promise.reject(out), () => runStep(o, 'long', { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'x.7z'), pw: PW }))
        assert.strictEqual(r.value, out)
        let c = readLog(logFd, 'f12')
        assert.ok(!c.includes(PW), '日誌不得含pw')
        let d = JSON.parse(c.split('\n').pop())
        assert.strictEqual(d.error, out.split(PW).join('***'))
        assert.strictEqual(JSON.parse(c.split('\n')[0]), out.split(PW).join('***'))

        //密碼跨越強制分段之切點(16000字元)
        let out2 = `code[2]:\n${'y'.repeat(15996)}${PW}${'z'.repeat(14000)}`
        let { r: r2, logFd: logFd2 } = await with7z('zipFolder', () => Promise.reject(out2), () => runStep(o, 'long2', { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'y.7z'), pw: PW }))
        assert.strictEqual(r2.value, out2)
        let c2 = readLog(logFd2, 'f12-2')
        assert.ok(!c2.includes(PW), '日誌不得含pw')
        assert.strictEqual(JSON.parse(c2.split('\n')[0]), out2.split(PW).join('***'))
    })

    it('F15 很短之密碼(單一字元)只遮罩字串值, JSON之鍵與結構不被破壞', async function() {
        let o = mk('f15')
        let tar = path.join(o.fpSrc, 'sub', 'x.txt')
        let code = codeUnderFile(o.fpSrc)
        for (let [i, pw] of ['"', 'e', ' ', '\\', 'step'].entries()) {
            let logFd = path.join(o.fd, `log${i}`)
            let r = await with7z('zipFolder', async(src, tar) => ({ state: 'finish: a', msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }), () => run([
                { settings: { logFd } },
                { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, `a${i}.7z`), pw },
                { func: 'copyFile', src: o.fpSrc, tar },
            ]))
            assert.strictEqual(r.value.code, code, pw)
            let lines = readLog(logFd, `pw[${i}]`).split('\n')
            let d = JSON.parse(lines[lines.length - 1]) //最後一行須仍為合法JSON
            assert.deepStrictEqual(Object.keys(d), ['step', 'src', 'tar', 'error', 'copyErrors'], pw)
            assert.deepStrictEqual(Object.keys(d.error), ['code', 'message'], pw)
            assert.strictEqual(d.step, 'copyFile'.split(pw).join('***'), pw) //值內之密碼被取代
            JSON.parse(lines.slice(0, -1).join('\n')) //原有之錯誤段亦仍為合法JSON
            assert.deepStrictEqual(d.copyErrors.map((v) => Object.keys(v)), [['rel', 'code', 'message']], pw)
            for (let v of [d.src, d.tar, d.error.message, d.copyErrors[0].message]) {
                assert.ok(!v.includes(pw), `${pw}: ${v}`)
            }
        }
    })

    it('F16 pw為陣列或物件(步驟被拒絕)者, 其內之字串與數字亦不入日誌', async function() {
        let o = mk('f16')
        let cases = [
            { pw: ['arrsecret', 9091, ['deepsecret']], words: ['arrsecret', '9091', 'deepsecret'] },
            { pw: { a: 'objsecret', b: { c: 'innersecret' } }, words: ['objsecret', 'innersecret'] },
        ]
        for (let [i, c] of cases.entries()) {
            let { r, logFd } = await runStep(o, `n${i}`, { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, `${c.words.join('-')}.7z`), pw: c.pw })
            assert.deepStrictEqual(r, { ok: false, value: 'invalid pw: must be a string' })
            let log = readLog(logFd, `n${i}`)
            for (let w of c.words) {
                assert.ok(!log.includes(w), `日誌不得含${w}`)
            }
            assert.ok(log.includes(`${c.words.map(() => '***').join('-')}.7z`), log)
        }

        //巢狀超過3層者不展開(有界), 循環參照不致無窮遞迴
        let circ = { a: 'circsecret' }
        circ.self = circ
        let { r, logFd } = await runStep(o, 'circ', { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'circsecret.7z'), pw: circ })
        assert.strictEqual(r.value, 'invalid pw: must be a string')
        assert.ok(!readLog(logFd, 'circ').includes('circsecret'))
        let { logFd: logFd2 } = await runStep(o, 'deep', { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'deepest.7z'), pw: [[[['deepest']]]] })
        assert.ok(readLog(logFd2, 'deep').includes('deepest.7z'), '第4層以下不展開')
    })

    it('F17 執行前檢查不合者(R17): 錯誤日誌寫明第幾步與鍵名, 不含該鍵之值(含路徑內出現者, 字串與數字, 巢狀), 鍵名不遮罩', async function() {
        let o = mk('f17')
        let line = (logFd, key) => {
            let c = readLog(logFd, key)
            assert.ok(!c.includes(PW), `${key}: 日誌不得含未宣告之鍵之值`)
            let lines = c.split('\n').map((l) => JSON.parse(l))
            assert.strictEqual(lines[0], 'invalid key of step', key)
            return lines.slice(1)
        }
        let step = { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, `${PW}-x.7z`) }
        for (let [key, kv, keys] of [
            ['str', { password: PW }, ['password']],
            ['nest', { opt: { a: [PW] } }, ['opt']],
            ['multi', { PW: 1, pw: 'abc', Password: PW }, ['PW', 'Password']],
        ]) {
            let { r, logFd } = await runStep(o, key, { ...step, ...kv })
            assert.deepStrictEqual(r, { ok: false, value: 'invalid key of step' }, key)
            assert.deepStrictEqual(line(logFd, key).map((d) => [d.step, d.error, d.stepNo, d.keys, path.basename(d.tar)]), [['zipFile', 'invalid key of step', 2, keys, '***-x.7z']], key)
        }

        //值為數字者同; 值即鍵名之一部分者, 鍵名仍逐字
        let { logFd } = await runStep(o, 'num', { func: 'copyFile', src: o.fpSrc, tar: path.join(o.fdTar, 'q778899.txt'), pass778899: 778899 })
        let [d] = line(logFd, 'num')
        assert.deepStrictEqual([d.tar, d.keys], [path.join(o.fdTar, 'q***.txt'), ['pass778899']])

        //func不認得者無從核對鍵名, 其各步驟皆不收之鍵之值同樣不入日誌; 存取器不讀
        let n = 0
        let bad = { func: 'zipFlie', src: o.fpSrc, tar: path.join(o.fdTar, `${PW}.7z`), password: PW }
        Object.defineProperty(bad, 'secret', {
            enumerable: true,
            get() {
                n++
                return 'x'
            },
        })
        let { r, logFd: logFd2 } = await runStep(o, 'func', bad)
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        let c = readLog(logFd2, 'func')
        assert.ok(!c.includes(PW), '日誌不得含未宣告之鍵之值')
        assert.ok(c.includes('***.7z'), c)
        assert.strictEqual(n, 0)

        //不是一般物件之步驟(字串, 陣列)不逐字列入遮罩, 其餘內容照常可讀
        let { logFd: logFd3 } = await runStep(o, 'plain', 'abcdefghijklmnopqrstuvwxyz', [{ ...step, tar: path.join(o.fdTar, 'y.7z'), lvl: true }])
        assert.deepStrictEqual(readLog(logFd3, 'plain').split('\n').map((l) => JSON.parse(l)), [
            'invalid step: must be a plain object',
            { step: null, src: null, tar: null, error: 'invalid step: must be a plain object', stepNo: 2 },
            { step: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'y.7z'), error: 'invalid key of step', stepNo: 3, keys: ['lvl'] },
        ])
    })

    it('F33 settings內未宣告之鍵之值: 執行前檢查不合者, 以及尚未執行到該設定步驟即失敗者, 同樣不寫入錯誤日誌', async function() {
        let o = mk('f33')
        let line = (logFd, key) => {
            let c = readLog(logFd, key)
            assert.ok(!c.includes(PW), `${key}: 日誌不得含未宣告之鍵之值`)
            return JSON.parse(c.split('\n').pop())
        }
        let logFd = path.join(o.fd, 'log-check')
        let r = await run([{ settings: { logFd, password: PW, nest: { a: [`${PW}-2`] } } }, { func: 'nope', src: `${PW}-2.txt`, tar: path.join(o.fdTar, `${PW}.7z`) }])
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        let d = line(logFd, 'check')
        assert.deepStrictEqual([d.src, d.tar], ['***.txt', path.join(o.fdTar, '***.7z')])

        let logFd2 = path.join(o.fd, 'log-later')
        r = await run([{ settings: { logFd: logFd2 } }, { func: 'copyFile', src: o.none, tar: path.join(o.fdTar, `${PW}.txt`) }, { settings: { password: PW } }])
        assert.deepStrictEqual(r, { ok: false, value: msgFile })
        assert.strictEqual(line(logFd2, 'later').tar, path.join(o.fdTar, '***.txt'))
    })

    it('F13 無密碼者日誌內容不遮罩; logWhenError為false者不寫日誌', async function() {
        let o = mk('f13')
        let tar = path.join(o.fpSrc, 'sub', 'x.txt')
        let code = codeUnderFile(o.fpSrc)
        let { r, logFd } = await runStep(o, 'nopw', { func: 'copyFile', src: o.fpSrc, tar })
        assert.strictEqual(r.value.code, code)
        let { d } = checkLog(logFd, { step: 'copyFile', src: o.fpSrc, tar }, 'nopw') //路徑原樣
        assert.deepStrictEqual(d.error, { code, message: `operation failed (code ${code})` })

        let logFd2 = path.join(o.fd, 'log2')
        let r2 = await run([{ settings: { logFd: logFd2, logWhenError: false } }, { func: 'copyFile', src: o.fpSrc, tar }])
        assert.strictEqual(r2.value.code, code)
        assert.ok(!fs.existsSync(logFd2))
        let r3 = await run([{ settings: { logFd: logFd2, logWhenError: false } }, { func: 'nope' }])
        assert.deepStrictEqual(r3, { ok: false, value: 'invalid func' })
        assert.ok(!fs.existsSync(logFd2))
    })

    it('F14 步驟之func, pw, src, tar各只讀一次: 檢查、執行、遮罩與排錯行用同一份讀得之值', async function() {
        let o = mk('f14')
        let counts = {}
        //mkStep, vals之各鍵為計次之存取器; func與pw第2次起回另一值
        let mkStep = (func, vals) => {
            vals = { func, ...vals }
            counts = {}
            let s = {}
            for (let k of Object.keys(vals)) {
                counts[k] = 0
                Object.defineProperty(s, k, {
                    enumerable: true,
                    get() {
                        counts[k]++
                        return (k === 'pw' || k === 'func') && counts[k] > 1 ? 'later-value' : vals[k]
                    },
                })
            }
            return s
        }
        let tar = path.join(o.fdTar, 'x.7z')

        let used = null
        let r = await with7z('zipFile', async(src, fp, opt) => {
            used = opt.pw
            return { state: 'finish: x', msg7z: 'Everything is Ok', fpTar: path.resolve(fp) }
        }, () => run([mkStep('zipFile', { src: o.fpSrc, tar, pw: '' })]))
        assert.strictEqual(r.ok, true)
        assert.strictEqual(used, '', '壓縮用之pw即第1次讀得者')
        assert.deepStrictEqual(counts, { func: 1, src: 1, tar: 1, pw: 1 })

        //於日期樣板置換前即失敗者, 排錯行不另讀src, tar
        for (let func of ['unzip', 'copyFile', 'zipFile', 'copyFolder', 'zipFolder']) {
            let vals = { src: o.fpSrc, tar: '', ...pwOf(func) }
            let { r: r2, logFd } = await runStep(o, func, mkStep(func, vals))
            assert.deepStrictEqual(r2, { ok: false, value: 'invalid tar: must be a non-empty string' }, func)
            assert.deepStrictEqual(Object.keys(counts), ['func', ...Object.keys(vals)], func)
            assert.deepStrictEqual([...new Set(Object.values(counts))], [1], func)
            checkLog(logFd, { step: func, src: o.fpSrc, tar: '' }, func)
        }

        let { r: r3, logFd } = await runStep(o, 'keep', mkStep('keepFiles', { src: o.fdSrc, dayLimit: 0 }))
        assert.deepStrictEqual(r3, { ok: false, value: 'invalid dayLimit: must be a positive integer' })
        assert.deepStrictEqual(counts, { func: 1, src: 1, dayLimit: 1 })
        checkLog(logFd, { step: 'keepFiles', src: o.fdSrc, tar: null }, 'keep')
    })

    it('F18 排錯資訊不因讀不到或無法轉字串之值而拋錯: 記為(unreadable)', async function() {
        let o = mk('f18')

        //排錯行讀取src, tar時才拋錯(不認得之func不讀它們)
        let { r, logFd } = await runStep(o, 'get', {
            func: 'nope',
            pw: PW,
            get src() {
                throw new Error('boom')
            },
            get tar() {
                throw new Error('boom')
            },
        })
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        assert.deepStrictEqual(JSON.parse(readLog(logFd, 'get').split('\n').pop()), { step: 'nope', src: '(unreadable)', tar: '(unreadable)', error: 'invalid func', stepNo: 2 })

        //無原型之物件無法轉字串
        await checkFixed(o, 'nullproto', { func: 'copyFile', src: Object.create(null), tar: 't' }, 'invalid src: must be a non-empty string', { step: 'copyFile', src: '(unreadable)', tar: 't' })
    })

    it('F19 清理之刪除失敗恰一個: 排錯行仍列deleteErrors', async function() {
        let o = mk('f19')
        fs.mkdirSync(o.fdTar)
        fs.writeFileSync(path.join(o.fdTar, '20200101.7z'), 'a', 'utf8')
        let unlinkSync = fs.unlinkSync
        fs.unlinkSync = (fp, ...a) => {
            if (String(fp).endsWith('20200101.7z')) {
                throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${fp}'`), { code: 'EBUSY', path: fp })
            }
            return unlinkSync(fp, ...a)
        }
        let r
        let logFd
        try {
            ({ r, logFd } = await runStep(o, 'del', { func: 'keepFiles', src: o.fdTar, dayLimit: 30 }))
        }
        finally {
            fs.unlinkSync = unlinkSync
        }
        assert.deepStrictEqual(r, { ok: false, value: 'failed to delete file[20200101.7z] (code EBUSY)' })
        let { d } = checkLog(logFd, { step: 'keepFiles', src: o.fdTar, tar: null }, 'del')
        assert.strictEqual(d.deleteErrors.length, 1)
        assert.strictEqual(d.deleteErrors[0].path, path.join(o.fdTar, '20200101.7z'))
        assert.strictEqual(d.deleteErrors[0].code, 'EBUSY')
    })

    it('F20 pw為巢狀陣列: 前3層內之字串遮罩, 第4層起不展開', async function() {
        let o = mk('f20')
        let { r, logFd } = await runStep(o, 'nest', { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'lvl0-lvl1-lvl2-lvl3.7z'), pw: ['lvl0', ['lvl1', ['lvl2', ['lvl3']]]] })
        assert.deepStrictEqual(r, { ok: false, value: 'invalid pw: must be a string' })
        let { d } = checkLog(logFd, { step: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, '***-***-***-lvl3.7z') }, 'nest')
        assert.strictEqual(d.error, 'invalid pw: must be a string')
    })

    it('F21 成功日誌不遮罩(只有錯誤日誌遮罩密碼)', async function() {
        let o = mk('f21')
        let logFd = path.join(o.fd, 'log')
        //成功日誌之內容含finish at, 密碼取同字串
        let r = await with7z('zipFile', async(src, tar) => ({ state: 'finish: x', msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }), () => run([
            { settings: { logFd, logWhenSuccess: true } },
            { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'x.7z'), pw: 'finish' },
        ]))
        assert.strictEqual(r.ok, true)
        let names = fs.readdirSync(logFd)
        assert.strictEqual(names.length, 1, names.join(', '))
        assert.ok(names[0].startsWith('success-'), names[0])
        let c = fs.readFileSync(path.join(logFd, names[0]), 'utf8')
        assert.strictEqual(c, JSON.stringify(r.value, null, 2))
        assert.ok(c.includes('finish at '), c)
    })

    it('F31 未宣告之鍵為他步驟可用之鍵(keepFiles給tar, 設定步驟給src與tar, copyFile給format): 其值不寫入日誌, src與tar欄記為***', async function() {
        let o = mk('f28')
        let last = async(key, step) => {
            let { r, logFd } = await runStep(o, key, step)
            assert.deepStrictEqual(r, { ok: false, value: 'invalid key of step' }, key)
            let c = readLog(logFd, key)
            assert.ok(!c.includes(PW), `${key}: ${c}`)
            return JSON.parse(c.split('\n').pop())
        }
        assert.deepStrictEqual(await last('keep', { func: 'keepFiles', src: o.fdSrc, dayLimit: 30, tar: `${PW}-t` }), { step: 'keepFiles', src: o.fdSrc, tar: '***', error: 'invalid key of step', stepNo: 2, keys: ['tar'] })
        assert.deepStrictEqual(await last('set', { settings: {}, src: PW, tar: `x${PW}` }), { step: 'settings', src: '***', tar: '***', error: 'invalid key of step', stepNo: 2, keys: ['src', 'tar'] })
        assert.deepStrictEqual(await last('fmt', { func: 'copyFile', src: o.fpSrc, tar: path.join(o.fdTar, `${PW}.txt`), format: PW }), { step: 'copyFile', src: o.fpSrc, tar: path.join(o.fdTar, '***.txt'), error: 'invalid key of step', stepNo: 2, keys: ['format'] })
    })

    it('F32 未宣告之鍵之值少於4字元: 不列入遮罩, 固定訊息, 步驟名與路徑照常可讀; 4字元者照遮', async function() {
        let o = mk('f29')
        for (let [key, v, tar] of [['num', 1, 'a1b.7z'], ['one', 'e', 'e.7z'], ['three', 'abc', 'abc.7z'], ['four', 'abcd', '***.7z']]) {
            let fp = path.join(o.fdTar, key === 'four' ? 'abcd.7z' : tar)
            let { logFd } = await runStep(o, key, { func: 'zipFile', src: o.fpSrc, tar: fp, levle: v })
            assert.deepStrictEqual(readLog(logFd, key).split('\n').map((l) => JSON.parse(l)), [
                'invalid key of step',
                { step: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, tar), error: 'invalid key of step', stepNo: 2, keys: ['levle'] },
            ], key)
        }
    })

    it('F22 設定步驟拋錯, 或僅一個步驟(其內含logFd與密碼)而不合: 密碼仍遮罩', async function() {
        let o = mk('f22')
        let logFd = path.join(o.fd, 'log')
        let r = await with7z('setProg', () => {
            throw new Error(`boom ${PW}`)
        }, () => run([{ settings: { logFd, path7zexe: 'x' } }, ...later(o)]))
        assert.strictEqual(r.ok, false)
        let c = readLog(logFd, 'f22')
        assert.ok(!c.includes(PW), '日誌不得含pw')
        assert.ok(c.includes('boom ***'), c)

        let logFd2 = path.join(o.fd, 'log2')
        assert.deepStrictEqual(await run([{ settings: { logFd: logFd2 }, src: PW, pw: PW }]), { ok: false, value: 'invalid key of step' })
        assert.deepStrictEqual(JSON.parse(readLog(logFd2, 'f22-2').split('\n').pop()), { step: 'settings', src: '***', tar: null, error: 'invalid key of step', stepNo: 1, keys: ['src', 'pw'] })
    })

    it('F23 遮罩只取代已知之密碼(路徑內之憑證樣式文字不變); 遮罩時原有錯誤段仍為縮排2格之格式化JSON', async function() {
        let o = mk('f23')
        let src = path.join(o.fd, 'password=hello.txt')
        let tar = path.join(o.fdTar, 'x.txt')
        await checkFixed(o, 'cred', { func: 'copyFile', src, tar }, msgFile, { step: 'copyFile', src, tar })

        let { r, logFd } = await runStep(o, 'pretty', { func: 'copyFile', src: o.fpSrc, tar: path.join(o.fpSrc, 'sub', 'x.txt') }, later(o))
        assert.strictEqual(r.value.code, codeUnderFile(o.fpSrc))
        let lines = readLog(logFd, 'pretty').split('\n')
        assert.strictEqual(lines[0], '{')
        assert.ok(/^ {2}"[a-z]+": /.test(lines[1]), lines[1])
    })

    it('F24 步驟以undefined拒絕(原錯誤段為空字串): 遮罩時仍寫出日誌', async function() {
        let o = mk('f24')
        let { r, logFd } = await with7z('zipFile', () => Promise.reject(undefined), () => runStep(o, 'undef', { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'x.7z'), pw: PW }))
        assert.strictEqual(r.ok, false)
        let lines = readLog(logFd, 'undef').split('\n')
        assert.deepStrictEqual(JSON.parse(lines[lines.length - 1]), { step: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'x.7z'), error: null })
    })

    it('F25 各步驟成功之訊息為步驟之結果(zipFolder等經await取得)', async function() {
        let o = mk('f25')
        let ok = (c) => async(src, tar) => ({ state: `finish: ${c}`, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) })
        let r = await with7z('unzip', ok('u'), () => with7z('zipFile', ok('f'), () => with7z('zipFolder', ok('z'), () => run([
            { func: 'unzip', src: o.fpSrc, tar: path.join(o.fdTar, 'u') },
            { func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdTar, 'f.7z') },
            { func: 'zipFolder', src: o.fdSrc, tar: path.join(o.fdTar, 'z.7z') },
        ]))))
        assert.strictEqual(r.ok, true)
        assert.deepStrictEqual(r.value.slice(0, 3), ['unzip done: u', 'zipFile done: f', 'zipFolder done: z'])
    })

    it('F26 日期樣板置換後失敗: 排錯行之src, tar為置換後之值', async function() {
        let o = mk('f26')
        let re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        for (let [func, msg] of [['unzip', msgFile], ['copyFile', msgFile], ['zipFile', msgFile], ['copyFolder', msgFolder], ['zipFolder', msgFolder]]) {
            let { r, logFd } = await runStep(o, func, { func, src: `${o.none}-{today}`, tar: path.join(o.fdTar, `${func}-{yesterday}.out`), ...pwOf(func) })
            assert.deepStrictEqual(r, { ok: false, value: msg }, func)
            let lines = readLog(logFd, func).split('\n')
            let d = JSON.parse(lines[lines.length - 1])
            assert.ok(new RegExp(`^${re(o.none)}-\\d{8}$`).test(d.src), `${func} src: ${d.src}`)
            assert.ok(new RegExp(`^${re(o.fdTar)}[\\\\/]${func}-\\d{8}\\.out$`).test(d.tar), `${func} tar: ${d.tar}`)
        }
    })

    it('F27 僅一個不認得之func: 錯誤日誌為固定訊息與該步驟之排錯行', async function() {
        let o = mk('f27')
        let logFd = path.join(o.fd, 'log')
        let r = await run([{ settings: { logFd } }, { func: 'nope', src: 'a', tar: 'b' }])
        assert.deepStrictEqual(r, { ok: false, value: 'invalid func' })
        assert.deepStrictEqual(readLog(logFd, 'f27').split('\n').map((l) => JSON.parse(l)), ['invalid func', { step: 'nope', src: 'a', tar: 'b', error: 'invalid func', stepNo: 2 }])
    })

    it('F28 刪除失敗之原生錯誤取不到訊息: 排錯行記為(unreadable), 清理照常繼續, 回傳值不變', async function() {
        let o = mk('f28')
        fs.mkdirSync(o.fdTar)
        for (let n of ['20200101.7z', '20200102.7z']) {
            fs.writeFileSync(path.join(o.fdTar, n), n, 'utf8')
        }
        let unlinkSync = fs.unlinkSync
        fs.unlinkSync = (fp, ...a) => {
            if (String(fp).endsWith('20200101.7z')) {
                let err = Object.assign(new Error('x'), { code: 'EBUSY' })
                Object.defineProperty(err, 'message', {
                    get() {
                        throw new Error('boom')
                    },
                })
                throw err
            }
            return unlinkSync(fp, ...a)
        }
        let r
        let logFd
        try {
            ({ r, logFd } = await runStep(o, 'del', { func: 'keepFiles', src: o.fdTar, dayLimit: 30 }))
        }
        finally {
            fs.unlinkSync = unlinkSync
        }
        assert.deepStrictEqual(r, { ok: false, value: 'failed to delete file[20200101.7z] (code EBUSY)' })
        let { d } = checkLog(logFd, { step: 'keepFiles', src: o.fdTar, tar: null }, 'del')
        assert.deepStrictEqual(d.deleteErrors, [{ path: path.join(o.fdTar, '20200101.7z'), code: 'EBUSY', message: '(unreadable)' }])
        assert.deepStrictEqual(fs.readdirSync(o.fdTar), ['20200101.7z'], '其餘逾期檔照常刪除')
    })

    //需求來源: 第1043項(主控裁示). copyFolder傳入wsemi fsCopyFolder之funLog, 系統錯誤之出錯處(自來源起之相對路徑)與原錯誤之code記於該步驟排錯行之copyErrors; 回傳值與reject之固定詞彙不變; 排錯行只寫入錯誤日誌, 不含pw
    it('F29 copyFolder之子資料夾建不成(目標內有同名之檔): 回傳不變, 排錯行之copyErrors含出錯處之相對路徑與原錯誤之code, 不含pw, 不寫主控台', async function() {
        let o = mk('f29')
        let name = `k_${PW}` //出錯處之名稱含pw: 檢驗排錯行之遮罩
        fs.mkdirSync(path.join(o.fdSrc, 'lv1', name), { recursive: true })
        fs.writeFileSync(path.join(o.fdSrc, 'lv1', name, 'in.txt'), 'in', 'utf8')
        let fpBlock = path.join(o.fdTar, 'lv1', name) //目標內與來源子資料夾同名之檔
        fs.mkdirSync(path.dirname(fpBlock), { recursive: true })
        fs.writeFileSync(fpBlock, 'block', 'utf8')
        let code = 'ENOTDIR' //上層有一段為檔案: wsemi各平台一律為此碼
        let codeRaw = codeMkdirOn(fpBlock) //原生碼, 只見於copyErrors
        assert.ok(/^E[A-Z]+$/.test(codeRaw), codeRaw)

        let outs = []
        let saved = { log: console.log, info: console.info, warn: console.warn, error: console.error }
        for (let k of Object.keys(saved)) {
            console[k] = (...a) => outs.push([k, a.map(String).join(' ')])
        }
        let logFd = path.join(o.fd, 'log')
        let r
        try {
            r = await settle(WBackup([{ settings: { logFd } }, { func: 'copyFolder', src: o.fdSrc, tar: o.fdTar }, ...later(o)]))
        }
        finally {
            Object.assign(console, saved)
        }

        //①回傳值逐字不變: 固定詞彙加錯誤碼之Error, 只帶code
        assert.strictEqual(r.ok, false)
        assert.ok(r.value instanceof Error)
        assert.strictEqual(r.value.message, `operation failed (code ${code})`)
        assert.deepStrictEqual(Object.keys(r.value), ['code'])
        assert.strictEqual(r.value.code, code)

        //②排錯行: copyErrors為出錯處自來源起之相對路徑與原錯誤之code, message(原訊息內之路徑已由wsemi遮為***); ③不含pw(checkLog), 名稱內之pw遮罩
        let { d, head } = checkLog(logFd, { step: 'copyFolder', src: o.fdSrc, tar: o.fdTar }, 'f29')
        assert.deepStrictEqual(JSON.parse(head), { code }, '原有日誌內容不變')
        assert.deepStrictEqual(d.error, { code, message: `operation failed (code ${code})` })
        assert.strictEqual(d.copyErrors.length, 1)
        assert.deepStrictEqual(Object.keys(d.copyErrors[0]), ['rel', 'code', 'message'])
        assert.strictEqual(d.copyErrors[0].rel, 'lv1/k_***')
        assert.strictEqual(d.copyErrors[0].code, codeRaw)
        assert.ok(d.copyErrors[0].message.startsWith(`${codeRaw}: `) && d.copyErrors[0].message.includes('mkdir'), d.copyErrors[0].message)

        //排錯行只寫入錯誤日誌: 主控台只有日誌位置之通報
        assert.deepStrictEqual(outs.map((v) => v[0]), ['log'], JSON.stringify(outs))
        assert.ok(outs[0][1].startsWith('output error to: '), outs[0][1])
    })

    it('F30 copyFolder成功或以固定訊息失敗: 排錯行無copyErrors', async function() {
        let o = mk('f30')

        //④成功之複製, 其後步驟失敗: 只有該步驟之排錯行, 且無copyErrors
        let tarOk = path.join(o.fdTar, 'ok')
        let tarX = path.join(o.fdTar, 'x.txt')
        let logFd = path.join(o.fd, 'log-ok')
        let r = await run([{ settings: { logFd } }, { func: 'copyFolder', src: o.fdSrc, tar: tarOk }, { func: 'copyFile', src: o.none, tar: tarX }])
        assert.deepStrictEqual(r, { ok: false, value: msgFile })
        assert.strictEqual(fs.readFileSync(path.join(tarOk, 'data.txt'), 'utf8'), 'data-f30')
        let lines = readLog(logFd, 'ok').split('\n')
        assert.strictEqual(lines.length, 2, lines.join('\n'))
        assert.deepStrictEqual(JSON.parse(lines[1]), { step: 'copyFile', src: o.none, tar: tarX, error: msgFile })

        //固定訊息之失敗(目標為來源之上層者為帶code之Error, 訊息原樣; 來源不存在者為字串): wsemi不交診斷, 無copyErrors
        //  目標在來源之內者於執行前即拒絕, 不經此路徑(unit-WBackup-precheck之PC01)
        for (let [key, src, tar, msg, code] of [
            ['overlap', o.fdSrc, path.dirname(o.fdSrc), 'invalid fpTar: must not be the same as, inside, or contain fpSrc', 'EINVAL'],
            ['nofolder', o.none, path.join(o.fdTar, 'n'), msgFolder, ''],
        ]) {
            let { r, logFd } = await runStep(o, key, { func: 'copyFolder', src, tar })
            assert.strictEqual(r.ok, false, key)
            if (code === '') {
                assert.strictEqual(r.value, msg, key)
            }
            else {
                assert.ok(r.value instanceof Error, key)
                assert.strictEqual(r.value.message, msg, key)
                assert.deepStrictEqual({ ...r.value }, { code }, key)
            }
            let { d } = checkLog(logFd, { step: 'copyFolder', src, tar }, key)
            assert.deepStrictEqual(d, { step: 'copyFolder', src, tar, error: code === '' ? msg : { code, message: msg } }, key)
        }
    })

})
