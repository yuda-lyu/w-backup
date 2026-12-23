import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { spawnSync } from 'child_process'


//需求來源: 規則帳本 R15. 指令列(src/compile.js, 打包為bin/wb.exe)於整次拒絕(含執行前檢查不合), 任一步驟reject或拋錯, 或缺設定檔路徑時離開碼1, stderr印固定訊息; 全部完成為0
//以子行程實跑src/compile.js之複本: 其第1行require之../dist/w-backup.umd.js於複本內改為轉接目前之src(不建置, 不寫入dist/與bin/)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/cli')
let fpCli = path.join(fdTest, 'src/compile.js')


function mk(name) {
    let fd = path.join(fdTest, name)
    fs.rmSync(fd, { recursive: true, force: true })
    let fdSrc = path.join(fd, 'src')
    fs.mkdirSync(fdSrc, { recursive: true })
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, `data-${name}`, 'utf8')
    return { fd, fdSrc, fpSrc, none: path.join(fd, 'none') }
}


//cli, 以settings為設定檔內容(字串者原樣寫出, null者不寫)執行指令列; args為指令列參數, 未給取該設定檔路徑
function cli(o, settings, env = {}, args = [path.join(o.fd, 's.json')]) {
    if (settings !== null) {
        fs.writeFileSync(path.join(o.fd, 's.json'), typeof settings === 'string' ? settings : JSON.stringify(settings), 'utf8')
    }
    let r = spawnSync(process.execPath, [fpCli, ...args], { cwd: o.fd, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 30000 })
    assert.strictEqual(r.error, undefined)
    return { code: r.status, out: r.stdout, err: r.stderr.replace(/\r\n/g, '\n') }
}


describe('api-cli', function() {
    this.timeout(60000)

    before(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
        fs.mkdirSync(path.join(fdTest, 'src'), { recursive: true })
        fs.mkdirSync(path.join(fdTest, 'dist'), { recursive: true })
        fs.copyFileSync(path.join(fdRoot, 'src/compile.js'), fpCli)
        //轉接檔; 環境變數WB_TEST_7Z_FAIL給值時, unzip之7z以該字串失敗(不需7-Zip即可得多行之失敗輸出)
        fs.writeFileSync(path.join(fdTest, 'dist/w-backup.umd.js'), [
            `let m7z = require(${JSON.stringify(path.join(fdRoot, 'node_modules/w-zip/src/m7z.mjs'))}).default`,
            `if (process.env.WB_TEST_7Z_FAIL) {`,
            `    m7z.unzip = () => Promise.reject(process.env.WB_TEST_7Z_FAIL)`,
            `}`,
            `module.exports = require(${JSON.stringify(path.join(fdRoot, 'src/WBackup.mjs'))}).default`,
            ``,
        ].join('\n'), 'utf8')
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('C01 成功: 離開碼0, stdout含結果, stderr為空', function() {
        let o = mk('c01')
        let tar = path.join(o.fd, 'b.txt')
        let r = cli(o, [{ func: 'copyFile', src: o.fpSrc, tar }])
        assert.strictEqual(r.code, 0, r.err)
        assert.strictEqual(r.err, '')
        assert.ok(r.out.includes('copyFile done: '), r.out)
        assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'data-c01')
    })

    it('C02 步驟reject固定訊息: 離開碼1, stderr恰為該訊息', function() {
        let o = mk('c02')
        let r = cli(o, [{ func: 'copyFile', src: o.none, tar: path.join(o.fd, 'b.txt') }])
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, 'invalid src: must be an existing file\n')
        assert.strictEqual(r.out, '')
    })

    it('C03 步驟之原生錯誤: 離開碼1, stderr恰為固定詞彙加錯誤碼(不含堆疊與路徑)', function() {
        let o = mk('c03')
        //目標上層為檔案; code為同一建夾動作之原生錯誤碼(隨平台而異)
        let fdBad = path.join(o.fpSrc, 'sub')
        let code = ''
        try {
            fs.mkdirSync(fdBad, { recursive: true })
        }
        catch (err) {
            code = err.code
        }
        assert.ok(code !== '')
        let r = cli(o, [{ func: 'copyFile', src: o.fpSrc, tar: path.join(fdBad, 'b.txt') }])
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, `operation failed (code ${code})\n`)
        assert.strictEqual(r.out, '')
    })

    it('C04 設定檔不存在或內容不是JSON5: 離開碼1, stderr為固定訊息', function() {
        let o = mk('c04')
        let r = cli(o, null)
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, 'input path is not file\n')
        let r2 = cli(o, '[{ x y }]')
        assert.strictEqual(r2.code, 1)
        assert.strictEqual(r2.err, 'invalid inp: must be a valid JSON5 file (line 1, column 6)\n')
    })

    it('C05 清理之失敗(keepFiles步驟reject): 離開碼1, stderr為回傳之清單; 日誌另有排錯行', function() {
        let o = mk('c05')
        let logFd = path.join(o.fd, 'log')
        let r = cli(o, [{ settings: { logFd } }, { func: 'keepFiles', src: o.fdSrc, dayLimit: 30 }])
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, 'invalid fnt[data]\n')
        let names = fs.readdirSync(logFd)
        assert.strictEqual(names.length, 1)
        let d = JSON.parse(fs.readFileSync(path.join(logFd, names[0]), 'utf8').split('\n').pop())
        assert.deepStrictEqual(d, { step: 'keepFiles', src: o.fdSrc, tar: null, error: 'invalid fnt[data]' })
    })

    it('C06 前步驟成功而後步驟失敗: 離開碼1', function() {
        let o = mk('c06')
        let r = cli(o, [{ func: 'copyFile', src: o.fpSrc, tar: path.join(o.fd, 'b.txt') }, { func: 'copyFolder', src: o.none, tar: path.join(o.fd, 'c') }])
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, 'invalid src: must be an existing folder\n')
    })

    it('C07 執行前檢查不合(func不認得, 未宣告之鍵, 步驟不是物件, 根節點不是非空陣列): 離開碼1, stderr恰為固定訊息, 其後之清理不刪舊備份', function() {
        let msgRoot = 'input is not a string for path of json file or not an array for settings'
        let o = mk('c07')
        let fdKeep = path.join(o.fd, 'keep')
        fs.mkdirSync(fdKeep)
        let fpOld = path.join(fdKeep, '20200101.7z')
        fs.writeFileSync(fpOld, 'old', 'utf8')
        let keep = { func: 'keepFiles', src: fdKeep, dayLimit: 30 }
        for (let [i, [settings, msg]] of [
            [[{ func: 'zipFoldr', src: o.fdSrc, tar: path.join(fdKeep, 'x.7z') }, keep], 'invalid func'],
            [[{ func: 'zipFolder', src: o.fdSrc, tar: path.join(fdKeep, 'x.7z'), password: 'abc' }, keep], 'invalid key of step'],
            [[null, keep], 'invalid step: must be a plain object'],
            [{ a: keep }, msgRoot],
            [[], msgRoot],
        ].entries()) {
            let r = cli(o, settings)
            assert.deepStrictEqual(r, { code: 1, out: '', err: `${msg}\n` }, `[${i}]`)
            assert.deepStrictEqual(fs.readdirSync(fdKeep), ['20200101.7z'], `[${i}]`)
        }
        //對照: 設定合於規定者離開碼0, 同一清理會刪除該檔
        assert.strictEqual(cli(o, [keep]).code, 0)
        assert.deepStrictEqual(fs.readdirSync(fdKeep), [])
    })

    it('C08 7z之多行失敗輸出: 離開碼1, stderr為整段輸出', function() {
        let o = mk('c08')
        let out = 'code[2]:\n\n7-Zip (x64)\n\nERROR: data.txt\nCannot open the file as archive'
        let r = cli(o, [{ func: 'unzip', src: o.fpSrc, tar: path.join(o.fd, 'un') }], { WB_TEST_7Z_FAIL: out })
        assert.strictEqual(r.code, 1)
        assert.strictEqual(r.err, `${out}\n`)
        assert.strictEqual(r.out, '')
    })

    it('C09 缺設定檔路徑(未給, 空字串): 離開碼1, 訊息印至stderr', function() {
        let o = mk('c09')
        for (let [i, args] of [[], ['']].entries()) {
            assert.deepStrictEqual(cli(o, null, {}, args), { code: 1, out: '', err: 'invalid file path for settings\n' }, `[${i}]`)
        }
    })

})
