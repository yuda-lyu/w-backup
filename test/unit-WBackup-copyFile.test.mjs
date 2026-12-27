import fs from 'fs'
import path from 'path'
import assert from 'assert'
import WBackup from '../src/WBackup.mjs'
import { rmTree, listTree } from './tools/linkTools.mjs'


//需求來源: 規則帳本 R9, R13, R14(第1498項). copyFile步驟用wsemi之fsCopyFile: 建立不存在之上層, 不寫穿硬連結, 目標與來源為同一檔者不寫; 指不出檔名之路徑與含NUL者以固定訊息拒絕
//系統錯誤回固定詞彙加錯誤碼, 原錯誤記於排錯行之copyErrors(rel為空字串)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-copyFile')
let msgTar = 'invalid fpTar: must be a file path'


function mk(name) {
    let fd = path.join(fdTest, name)
    fs.mkdirSync(fd, { recursive: true })
    let src = path.join(fd, 'a.txt')
    fs.writeFileSync(src, `a-${name}`, 'utf8')
    return { fd, src }
}


async function copy(src, tar, settings) {
    let log = console.log
    console.log = () => {}
    try {
        return { ok: true, value: await WBackup([...(settings ? [{ settings }] : []), { func: 'copyFile', src, tar }]) }
    }
    catch (err) {
        return { ok: false, value: err }
    }
    finally {
        console.log = log
    }
}


//codeOf, 執行fn之原生錯誤碼(隨平台而異)
function codeOf(fn) {
    try {
        fn()
    }
    catch (err) {
        return err.code
    }
    return ''
}


//checkCode, 以固定詞彙加錯誤碼失敗, 只帶code
function checkCode(r, code) {
    assert.ok(/^E[A-Z]+$/.test(code), code)
    assert.ok(r.ok === false && r.value instanceof Error, String(r.value))
    assert.strictEqual(r.value.message, `operation failed (code ${code})`)
    assert.deepStrictEqual(Object.keys(r.value), ['code'])
    assert.strictEqual(r.value.code, code)
}


describe('unit-WBackup-copyFile', function() {
    this.timeout(30000)

    after(function() {
        rmTree(fdTest)
    })

    it('Y01 目標之上層不存在(多層): 建立後複製成功, 訊息為所給之路徑', async function() {
        let o = mk('y01')
        let tar = path.join(o.fd, 'x', 'y', 'b.txt')
        let r = await copy(o.src, tar)
        assert.strictEqual(r.ok, true, String(r.value))
        assert.strictEqual(r.value[0], `copyFile done: ${tar}`)
        assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-y01')
    })

    it('Y02 目標為他檔之硬連結: 換成新檔, 另一名稱之內容不變', async function() {
        let o = mk('y02')
        let other = path.join(o.fd, 'other.txt')
        let tar = path.join(o.fd, 'b.txt')
        fs.writeFileSync(other, 'other', 'utf8')
        fs.linkSync(other, tar)
        assert.strictEqual((await copy(o.src, tar)).ok, true)
        assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-y02')
        assert.strictEqual(fs.readFileSync(other, 'utf8'), 'other')
    })

    it('Y03 目標已存在之一般檔案覆寫; 目標即來源者成功而內容不變', async function() {
        let o = mk('y03')
        let tar = path.join(o.fd, 'b.txt')
        fs.writeFileSync(tar, 'old-longer-content', 'utf8')
        assert.strictEqual((await copy(o.src, tar)).ok, true)
        assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-y03')
        assert.strictEqual((await copy(o.src, o.src)).ok, true)
        assert.strictEqual(fs.readFileSync(o.src, 'utf8'), 'a-y03')
    })

    it('Y04 目標指不出檔名(以分隔字元結尾, 末段為.或..)或含NUL: 以固定訊息拒絕, 不建立任何項目', async function() {
        let o = mk('y04')
        let before = listTree(o.fd)
        let tars = [`${o.fd}/b.txt/`, `${o.fd}/sub/.`, `${o.fd}/sub/..`]
        if (process.platform === 'win32') {
            tars.push(`${o.fd}\\b.txt\\`)
        }
        for (let [i, tar] of tars.entries()) {
            assert.deepStrictEqual(await copy(o.src, tar), { ok: false, value: msgTar }, `[${i}]`)
        }
        assert.deepStrictEqual(await copy(o.src, `${o.fd}/b\0.txt`), { ok: false, value: 'invalid fpTar: must not contain a NUL character' })
        assert.deepStrictEqual(listTree(o.fd), before)
    })

    it('Y05 來源以分隔字元結尾而所指為檔案: 拒絕, 不建立目標', async function() {
        let o = mk('y05')
        let tar = path.join(o.fd, 'b.txt')
        //Windows之狀態查詢接受結尾之分隔字元而判為檔案, 由fsCopyFile拒絕; 他平台查無此檔
        let msg = process.platform === 'win32' ? 'invalid fpSrc: must be a file path' : 'invalid src: must be an existing file'
        for (let src of [`${o.src}/`, ...(process.platform === 'win32' ? [`${o.src}\\`] : [])]) {
            assert.deepStrictEqual(await copy(src, tar), { ok: false, value: msg })
        }
        assert.ok(!fs.existsSync(tar))
    })

    it('Y06 目標之上層為檔案: 固定詞彙加錯誤碼(各平台皆ENOTDIR), 該檔不變; 排錯行含路徑與原錯誤', async function() {
        let o = mk('y06')
        let block = path.join(o.fd, 'block')
        fs.writeFileSync(block, 'block', 'utf8')
        let logFd = path.join(o.fd, 'log')
        let tar = path.join(block, 'b.txt')
        let r = await copy(o.src, tar, { logFd })
        let code = 'ENOTDIR'
        let codeRaw = codeOf(() => fs.mkdirSync(block, { recursive: true })) //原生碼, 只見於copyErrors
        checkCode(r, code)
        assert.strictEqual(fs.readFileSync(block, 'utf8'), 'block')
        let lines = fs.readFileSync(path.join(logFd, fs.readdirSync(logFd)[0]), 'utf8').split('\n')
        let d = JSON.parse(lines[lines.length - 1])
        let { message } = d.copyErrors[0]
        assert.deepStrictEqual(d, { step: 'copyFile', src: o.src, tar, error: { code, message: `operation failed (code ${code})` }, copyErrors: [{ rel: '', code: codeRaw, message }] })
        assert.ok(message.startsWith(`${codeRaw}: `), message)
    })

    it('Y07 目標為既有資料夾: 固定詞彙加錯誤碼(各平台皆EISDIR), 該資料夾不變', async function() {
        let o = mk('y07')
        let tar = path.join(o.fd, 'dir')
        fs.mkdirSync(tar)
        checkCode(await copy(o.src, tar), 'EISDIR')
        assert.deepStrictEqual(fs.readdirSync(tar), [])
    })

    it('Y08 Windows: 目標之名稱以點或空白結尾, 或為不含副檔名之保留名(任一層)者拒絕, 不建立任何項目; 含副檔名者照常; copyFolder同', async function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        let o = mk('y08')
        let msg = 'invalid fpTar: must not contain a name that is reserved on Windows or ends with a dot or space'
        for (let n of ['b.txt.', 'b.txt ', 'nul', 'COM1', 'sub./b.txt', 'nul/b.txt']) {
            assert.deepStrictEqual(await copy(o.src, `${o.fd}/${n}`), { ok: false, value: msg }, n)
        }
        let fdSrc = path.join(o.fd, 'src')
        fs.mkdirSync(fdSrc)
        fs.writeFileSync(path.join(fdSrc, 'c.txt'), 'c', 'utf8')
        for (let n of ['cp.', 'nul', 'sub /cp']) {
            let r = await WBackup([{ func: 'copyFolder', src: fdSrc, tar: `${o.fd}/${n}` }]).then(() => 'resolved', (err) => err)
            assert.strictEqual(r, msg, n)
        }
        assert.deepStrictEqual(fs.readdirSync(o.fd).sort(), ['a.txt', 'src'])
        assert.strictEqual((await copy(o.src, path.join(o.fd, 'con.txt'))).ok, true)
        assert.strictEqual(fs.readFileSync(path.join(o.fd, 'con.txt'), 'utf8'), 'a-y08')
    })

})
