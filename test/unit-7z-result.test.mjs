import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import backupFolder from '../src/backupFolder.mjs'
import chk7z from '../src/chk7z.mjs'
import withNow from './tools/withNow.mjs'


//需求來源: 規則帳本 R20. 沒有產出新備份者不得接著清理舊備份: 7-Zip有輸出而無'Everything is Ok'者該步驟以固定訊息失敗, 其後之步驟不執行; 離開碼0而另有警告者為成功
//Z案以真7-Zip驗其輸出確如判準(無7-Zip則略過)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/7z-result')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let msg = '7-Zip did not report success'
let PW = 'Zq7-Secret-pw'
let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip }

//outOk, 完成而另有警告之輸出; outBad, 未完成之輸出(含路徑與密碼樣文字)
let outOk = 'Extracting archive: a.7z\nWARNINGS:\nThere are data after the end of archive\n\nEverything is Ok\n\nArchives with Warnings: 1\nWarnings: 1\n'
let outBad = `WARNING: C:\\data\\x.txt\nWARNING: Cannot open 1 file\n-p${PW}\n`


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


function mk(name) {
    let fd = path.join(fdTest, name)
    let fdSrc = path.join(fd, 'src')
    let fdTar = path.join(fd, 'tar')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdTar)
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, `data-${name}`, 'utf8')
    fs.writeFileSync(path.join(fdTar, '20200101.7z'), 'old', 'utf8')
    let logFd = path.join(fd, 'log')
    let keep = { func: 'keepFiles', src: fdTar, dayLimit: 30 }
    let steps = {
        zipFile: { func: 'zipFile', src: fpSrc, tar: path.join(fd, 'o.7z'), pw: PW },
        zipFolder: { func: 'zipFolder', src: fdSrc, tar: path.join(fd, 'o.7z'), pw: PW },
        unzip: { func: 'unzip', src: fpSrc, tar: path.join(fd, 'u') },
    }
    return { fd, fdSrc, fpSrc, fdTar, logFd, keep, steps }
}


describe('unit-7z-result', function() {
    this.timeout(60000)

    afterEach(function() {
        Object.assign(m7z, real)
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('R701 chk7z: 有輸出而無成功字樣者為固定訊息, 含成功字樣(含另有警告)與沒有輸出者為空字串', function() {
        for (let [r, expected] of [
            [{ msg7z: 'Everything is Ok' }, { out: 'Everything is Ok', error: '' }],
            [{ msg7z: outOk }, { out: outOk, error: '' }],
            [{ msg7z: outBad }, { out: outBad, error: msg }],
            [{ msg7z: 'everything is ok' }, { out: 'everything is ok', error: msg }],
            [{ msg7z: 0 }, { out: '0', error: msg }],
            [{ msg7z: '' }, { out: '', error: '' }],
            [{}, { out: '', error: '' }],
            [undefined, { out: '', error: '' }],
        ]) {
            assert.deepEqual(chk7z(r), expected, JSON.stringify(r))
        }
    })

    it('R702 三個步驟: 無成功字樣者以固定訊息拒絕, 其後之步驟不執行而舊備份仍在; 原輸出只寫入排錯行且遮罩密碼', async function() {
        for (let func of ['zipFile', 'zipFolder', 'unzip']) {
            let o = mk(`r702-${func}`)
            m7z[func] = async(src, tar) => ({ state: 'finish: ' + tar, msg7z: outBad, fpTar: path.resolve(tar) })
            let r = await settle(() => WBackup([{ settings: { logFd: o.logFd } }, o.steps[func], o.keep, o.steps.zipFile]))
            assert.deepEqual(r, { ok: false, value: msg }, func)
            assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'], func)
            let ls = fs.readFileSync(path.join(o.logFd, fs.readdirSync(o.logFd)[0]), 'utf8').split('\n').map((l) => JSON.parse(l))
            assert.deepEqual(ls, [msg, { step: func, src: o.steps[func].src, tar: o.steps[func].tar, error: msg, msg7z: outBad.replace(PW, '***') }], func)
        }
    })

    it('R703 backupFolder: 無成功字樣者以固定訊息拒絕, 不清理', async function() {
        let o = mk('r703')
        m7z.zipFolder = async(src, tar) => ({ state: 'finish: ' + tar, msg7z: outBad, fpTar: path.resolve(tar) })
        assert.deepEqual(await settle(() => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 })), { ok: false, value: msg })
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'])
    })

    it('R704 含成功字樣而另有警告, 或結果不含7-Zip輸出者: 視為完成, 其後之步驟照常執行', async function() {
        for (let [i, res] of [{ msg7z: outOk }, { msg7z: '' }, {}, { msg7z: outOk, state: undefined }].entries()) {
            for (let func of ['zipFile', 'zipFolder', 'unzip']) {
                let o = mk(`r704-${func}-${i}`)
                m7z[func] = async(src, tar) => ({ state: 'finish: ' + tar, ...res, fpTar: path.resolve(tar) })
                let r = await settle(() => WBackup([o.steps[func], o.keep]))
                assert.equal(r.ok, true, `${func} ${i}`)
                assert.equal(r.value[0], [`${func} done: ${o.steps[func].tar}`, `${func} [object Object]`, `${func} [object Object]`, `${func} `][i])
                assert.deepEqual(fs.readdirSync(o.fdTar), [], `${func} ${i}`)
            }
            let o = mk(`r704-backupFolder-${i}`)
            m7z.zipFolder = async(src, tar) => ({ state: 'finish: ' + tar, ...res, fpTar: path.resolve(tar) })
            let r = await settle(() => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 }))
            assert.equal(r.ok, true)
            assert.deepEqual(fs.readdirSync(o.fdTar), [])
        }
    })

    it('Z01 真7-Zip: 來源內有檔案開不了(壓縮檔不完整)者拒絕且不清理(步驟與backupFolder); 解除占用後照常', async function() {
        if (process.platform !== 'win32' || !fs.existsSync(fp7z)) {
            this.skip()
        }
        let o = mk('z01')
        let fpLock = path.join(o.fdSrc, 'lock.txt')
        fs.writeFileSync(fpLock, 'lock', 'utf8')
        let run = () => settle(() => withNow('2026-12-09', () => backupFolder(o.fdSrc, o.fdTar, { dayLimit: 30 })))
        let h = fs.openSync(fpLock, fs.constants.O_RDONLY | 0x10000000) //UV_FS_O_EXLOCK, 不與他行程共用
        try {
            for (let r of [await run(), await settle(() => WBackup([o.steps.zipFolder, o.keep]))]) {
                assert.equal(r.ok, false)
                assert.match(r.value, /^code\[1\]:/)
            }
        }
        finally {
            fs.closeSync(h)
        }
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20200101.7z'])
        assert.equal((await run()).ok, true)
        assert.deepEqual(fs.readdirSync(o.fdTar), ['20261208.7z'])
    })

    it('Z02 真7-Zip: 解壓縮檔尾端有多餘資料者, 輸出含警告與成功字樣而離開碼為0, 視為完成', async function() {
        if (process.platform !== 'win32' || !fs.existsSync(fp7z)) {
            this.skip()
        }
        let o = mk('z02')
        let fpZip = path.join(o.fd, 'n.7z')
        assert.equal((await settle(() => WBackup([{ func: 'zipFile', src: o.fpSrc, tar: fpZip }]))).ok, true)
        fs.appendFileSync(fpZip, 'tail')
        let out = ''
        m7z.unzip = async(...a) => {
            let r = await real.unzip(...a)
            out = r.msg7z
            return r
        }
        let r = await settle(() => WBackup([{ func: 'unzip', src: fpZip, tar: path.join(o.fd, 'u') }, o.keep]))
        assert.equal(r.ok, true, String(r.value))
        assert.match(out, /data after the end of archive[^]*Everything is Ok[^]*Warnings: 1/)
        assert.equal(fs.readFileSync(path.join(o.fd, 'u', 'data.txt'), 'utf8'), 'data-z02')
        assert.deepEqual(fs.readdirSync(o.fdTar), [])
    })

})
