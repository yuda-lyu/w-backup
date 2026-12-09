import fs from 'fs'
import path from 'path'
import assert from 'assert'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import WBackup from '../src/WBackup.mjs'


//需求來源: 規則帳本 R9(日誌寫入失敗不影響主流程之落定, 經console通報, 無未捕捉之例外), R10(settings之logFd/logWhenSuccess/logWhenError只作用於本次呼叫)
//步驟一律用copyFile(不需7-Zip)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-log')


function mk(name) {
    let fd = path.join(fdTest, name)
    fs.rmSync(fd, { recursive: true, force: true })
    fs.mkdirSync(fd, { recursive: true })
    fs.writeFileSync(path.join(fd, 'a.txt'), `a-${name}`, 'utf8')
    return fd
}


function stepCopy(fd, tar = 'b.txt') {
    return { func: 'copyFile', src: path.join(fd, 'a.txt'), tar: path.join(fd, tar) }
}


function logs(fd) {
    return fs.existsSync(fd) ? fs.readdirSync(fd).filter((n) => n.endsWith('.log')).sort() : []
}


//spyLogWrites, 記錄fn執行期間嘗試寫出之日誌檔路徑(原樣, 仍照常寫入)
async function spyLogWrites(fn) {
    let written = []
    let writeFileSync = fs.writeFileSync
    fs.writeFileSync = (fp, ...a) => {
        if (String(fp).endsWith('.log')) {
            written.push(fp)
        }
        return writeFileSync(fp, ...a)
    }
    try {
        let value = await fn()
        return { value, written }
    }
    finally {
        fs.writeFileSync = writeFileSync
    }
}


//run, 執行WBackup並記錄落定結果(3秒未落定記為pending), console.log之輸出, 未捕捉之拒絕; logImpl供替換console.log之行為
async function run(inps, { logImpl = null } = {}) {
    let out = []
    let rejs = []
    let onRej = (e) => {
        rejs.push(e)
    }
    let log = console.log
    console.log = (...a) => {
        out.push(a.join(' '))
        if (logImpl !== null) {
            logImpl()
        }
    }
    process.on('unhandledRejection', onRej)
    let results = null
    try {
        let pms = inps.map((inp) => {
            let timer = null
            let t = new Promise((resolve) => {
                timer = setTimeout(() => resolve({ state: 'pending' }), 3000)
            })
            let p = WBackup(inp).then(
                (value) => ({ state: 'resolved', value }),
                (value) => ({ state: 'rejected', value }),
            )
            return Promise.race([p, t]).finally(() => clearTimeout(timer))
        })
        results = await Promise.all(pms)
        await new Promise((resolve) => setImmediate(resolve))
        await new Promise((resolve) => setImmediate(resolve))
    }
    finally {
        console.log = log
        process.off('unhandledRejection', onRej)
    }
    return { r: results[0], results, out, rejs }
}


describe('unit-WBackup-log', function() {
    this.timeout(30000)

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('L01 logFd指向既有檔案(成功情形): 照常resolve, 通報寫入失敗, 無未捕捉之例外', async function() {
        let fd = mk('l01')
        let logFd = path.join(fd, 'a.txt') //既有檔案
        let { r, out, rejs } = await run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]])
        assert.strictEqual(r.state, 'resolved')
        assert.strictEqual(r.value[0], `copyFile done: ${path.join(fd, 'b.txt')}`)
        assert.ok(r.value[1].startsWith('finish at '))
        assert.strictEqual(fs.readFileSync(path.join(fd, 'b.txt'), 'utf8'), 'a-l01')
        assert.ok(out.some((s) => s.startsWith('output success failed: ')), '應通報日誌寫入失敗')
        assert.ok(!out.some((s) => s.startsWith('output success to:')), '寫入失敗時不得宣稱已輸出')
        assert.strictEqual(rejs.length, 0)
        assert.strictEqual(fs.readFileSync(logFd, 'utf8'), 'a-l01', '既有檔案不得被改寫')
    })

    it('L02 logFd指向既有檔案(失敗情形): 以原錯誤reject', async function() {
        let fd = mk('l02')
        let logFd = path.join(fd, 'a.txt')
        let src = path.join(fd, 'none.txt')
        let { r, out, rejs } = await run([[{ settings: { logFd } }, { func: 'copyFile', src, tar: path.join(fd, 'b.txt') }]])
        assert.deepStrictEqual(r, { state: 'rejected', value: 'invalid src: must be an existing file' })
        assert.ok(out.some((s) => s.startsWith('output error failed: ')))
        assert.strictEqual(rejs.length, 0)
    })

    it('L03 logFd之上層為檔案(建立資料夾失敗): 照常落定', async function() {
        let fd = mk('l03')
        let logFd = path.join(fd, 'a.txt', 'sub')
        let { r, out, rejs } = await run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]])
        assert.strictEqual(r.state, 'resolved')
        assert.ok(out.some((s) => s.startsWith('output success failed: ')))
        assert.strictEqual(rejs.length, 0)
    })

    it('L04 寫檔本身拋錯(資料夾存在): 照常落定並通報', async function() {
        let fd = mk('l04')
        let logFd = path.join(fd, 'log')
        let writeFileSync = fs.writeFileSync
        fs.writeFileSync = (fp, ...a) => {
            if (String(fp).endsWith('.log')) {
                throw new Error('ENOSPC: fake disk full')
            }
            return writeFileSync(fp, ...a)
        }
        let o = null
        try {
            o = await run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]])
        }
        finally {
            fs.writeFileSync = writeFileSync
        }
        assert.strictEqual(o.r.state, 'resolved')
        assert.ok(o.out.some((s) => s === 'output success failed: ENOSPC: fake disk full'))
        assert.strictEqual(o.rejs.length, 0)
    })

    it('L05 logFd不存在之多層資料夾: 建立並寫出, 路徑不論有無尾端分隔字元', async function() {
        let fd = mk('l05')
        for (let [i, logFd] of [path.join(fd, 'x/y'), path.join(fd, 'z') + path.sep].entries()) {
            let { value: o, written } = await spyLogWrites(() => run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]]))
            let { r, out } = o
            assert.strictEqual(r.state, 'resolved')
            assert.strictEqual(logs(logFd).length, 1, `logFd[${i}]`)
            let fn = path.resolve(logFd, logs(logFd)[0])
            assert.ok(out.includes(`output success to: ${fn}`), `logFd[${i}]`)
            assert.deepStrictEqual(JSON.parse(fs.readFileSync(fn, 'utf8')), r.value)
            //資料夾與檔名之間恰一個分隔字元(已帶尾端分隔字元者不再補)
            assert.deepStrictEqual(written, [path.join(logFd, logs(logFd)[0])], `logFd[${i}]`)
        }
    })

    it('L06 logFd為指向資料夾之junction: 仍寫出(僅Windows)', async function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        let fd = mk('l06')
        let real = path.join(fd, 'real')
        let link = path.join(fd, 'link')
        fs.mkdirSync(real)
        fs.symlinkSync(real, link, 'junction')
        try {
            let { r, out } = await run([[{ settings: { logFd: link, logWhenSuccess: true } }, stepCopy(fd)]])
            assert.strictEqual(r.state, 'resolved')
            assert.strictEqual(logs(real).length, 1)
            assert.ok(!out.some((s) => s.startsWith('output success failed')))
        }
        finally {
            fs.unlinkSync(link) //移除連結本身
        }
    })

    it('L07 logFd不沿用至下一次呼叫', async function() {
        let fd = mk('l07')
        let logFd = path.join(fd, 'log')
        let o1 = await run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]])
        assert.strictEqual(o1.r.state, 'resolved')
        assert.strictEqual(logs(logFd).length, 1)
        fs.rmSync(logFd, { recursive: true, force: true })
        let o2 = await run([[stepCopy(fd, 'c.txt')]])
        assert.strictEqual(o2.r.state, 'resolved')
        assert.deepStrictEqual(logs(logFd), [])
        assert.ok(!o2.out.some((s) => s.startsWith('output ')))
    })

    it('L08 logWhenSuccess不沿用至下一次呼叫(預設false)', async function() {
        let fd = mk('l08')
        await run([[{ settings: { logFd: path.join(fd, 'A'), logWhenSuccess: true } }, stepCopy(fd)]])
        let logFd = path.join(fd, 'B')
        let o = await run([[{ settings: { logFd } }, stepCopy(fd, 'c.txt')]])
        assert.strictEqual(o.r.state, 'resolved')
        assert.deepStrictEqual(logs(logFd), [])
    })

    it('L09 logWhenError不沿用至下一次呼叫(預設true)', async function() {
        let fd = mk('l09')
        let bad = { func: 'copyFile', src: path.join(fd, 'none.txt'), tar: path.join(fd, 'b.txt') }
        let o1 = await run([[{ settings: { logFd: path.join(fd, 'A'), logWhenError: false } }, bad]])
        assert.strictEqual(o1.r.state, 'rejected')
        assert.deepStrictEqual(logs(path.join(fd, 'A')), [])
        let logFd = path.join(fd, 'B')
        let o2 = await run([[{ settings: { logFd } }, bad]])
        assert.strictEqual(o2.r.state, 'rejected')
        assert.strictEqual(logs(logFd).length, 1)
    })

    it('L10 同時進行之兩次呼叫各寫各的logFd', async function() {
        let fa = mk('l10a')
        let fb = mk('l10b')
        let o = await run([
            [{ settings: { logFd: path.join(fa, 'log'), logWhenSuccess: true } }, stepCopy(fa), stepCopy(fa, 'c.txt')],
            [{ settings: { logFd: path.join(fb, 'log'), logWhenSuccess: true } }, stepCopy(fb), stepCopy(fb, 'c.txt')],
        ])
        assert.deepStrictEqual(o.results.map((v) => v.state), ['resolved', 'resolved'])
        for (let fd of [fa, fb]) {
            let names = logs(path.join(fd, 'log'))
            assert.strictEqual(names.length, 1, fd)
            let c = fs.readFileSync(path.join(fd, 'log', names[0]), 'utf8')
            assert.ok(c.includes(JSON.stringify(path.join(fd, 'b.txt')).slice(1, -1)), `${fd} 之日誌須為本次呼叫之內容`)
        }
    })

    it('L11 日誌檔名為<success|error>-<14位時間>.log, 內容為2格縮排之JSON, 錯誤日誌其後另附一行排錯資訊', async function() {
        let fd = mk('l11')
        let bad = { func: 'copyFile', src: path.join(fd, 'none.txt'), tar: path.join(fd, 'b.txt') }
        for (let [type, step] of [['success', stepCopy(fd)], ['error', bad]]) {
            let logFd = path.join(fd, type)
            let { r } = await run([[{ settings: { logFd, logWhenSuccess: true } }, step]])
            let names = logs(logFd)
            assert.strictEqual(names.length, 1, type)
            assert.ok(new RegExp(`^${type}-\\d{14}\\.log$`).test(names[0]), `${type}: ${names[0]}`)
            let line = type === 'error' ? '\n' + JSON.stringify({ step: 'copyFile', src: bad.src, tar: bad.tar, error: r.value }) : ''
            assert.strictEqual(fs.readFileSync(path.join(logFd, names[0]), 'utf8'), JSON.stringify(r.value, null, 2) + line, type)
        }
    })

    it('L12 建立日誌資料夾失敗時不嘗試寫檔, 通報之原因為建立資料夾之原因', async function() {
        let fd = mk('l12')
        let logFd = path.join(fd, 'a.txt') //既有檔案
        let reason = fsCreateFolder(logFd + path.sep, { followLink: true }).error
        assert.ok(reason, '前提: 對既有檔案建立資料夾應回報錯誤')
        let { value: o, written } = await spyLogWrites(() => run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]]))
        assert.strictEqual(o.r.state, 'resolved')
        assert.deepStrictEqual(written, [])
        assert.deepStrictEqual(o.out.filter((s) => s.startsWith('output ')), [`output success failed: ${getErrorMessage(reason)}`])
    })

    it('L13 通報本身拋錯(宿主替換之console.log拋錯)時照常落定, 無未捕捉之例外', async function() {
        let broken = () => {
            throw new Error('console broken')
        }
        let fd = mk('l13')
        let bad = path.join(fd, 'a.txt') //既有檔案, 使寫日誌失敗而走通報分支
        let o1 = await run([[{ settings: { logFd: bad, logWhenSuccess: true } }, stepCopy(fd)]], { logImpl: broken })
        assert.strictEqual(o1.r.state, 'resolved')
        assert.strictEqual(o1.rejs.length, 0)

        let src = path.join(fd, 'none.txt')
        let o2 = await run([[{ settings: { logFd: bad } }, { func: 'copyFile', src, tar: path.join(fd, 'b.txt') }]], { logImpl: broken })
        assert.deepStrictEqual(o2.r, { state: 'rejected', value: 'invalid src: must be an existing file' })
        assert.strictEqual(o2.rejs.length, 0)

        let logFd = path.join(fd, 'log') //寫檔成功, 其後之通報拋錯
        let o3 = await run([[{ settings: { logFd, logWhenSuccess: true } }, stepCopy(fd)]], { logImpl: broken })
        assert.strictEqual(o3.r.state, 'resolved')
        assert.strictEqual(o3.rejs.length, 0)
        assert.strictEqual(logs(logFd).length, 1)
    })

})
