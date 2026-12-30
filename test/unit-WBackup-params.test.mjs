import fs from 'fs'
import path from 'path'
import assert from 'assert'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import keepFiles from '../src/keepFiles.mjs'


//需求來源: 規則帳本 R8(level為0~9之整數, 含0, 其餘取預設1), R11(src, tar須為非空字串, 否則以固定訊息reject)
//level以替身取代m7z之zipFile, zipFolder(只記錄引數)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-params')

let funcs = ['unzip', 'copyFile', 'zipFile', 'copyFolder', 'zipFolder']


async function settle(p) {
    try {
        return { ok: true, value: await p }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


describe('unit-WBackup-params', function() {

    let fpFile = path.join(fdTest, 'a.txt')
    let fdSrc = path.join(fdTest, 'src')
    let realZipFile = m7z.zipFile
    let realZipFolder = m7z.zipFolder
    let realUnzip = m7z.unzip
    let calls = []

    before(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
        fs.mkdirSync(fdSrc, { recursive: true })
        fs.writeFileSync(fpFile, 'a-params', 'utf8')
        fs.writeFileSync(path.join(fdSrc, 'b.txt'), 'b-params', 'utf8')
    })

    beforeEach(function() {
        calls = []
        let stub = async(src, tar, opt) => {
            calls.push({ src, tar, opt })
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar: path.resolve(tar) }
        }
        m7z.zipFile = stub
        m7z.zipFolder = stub
        m7z.unzip = stub
    })

    afterEach(function() {
        m7z.zipFile = realZipFile
        m7z.zipFolder = realZipFolder
        m7z.unzip = realUnzip
    })

    after(function() {
        fs.rmSync(fdTest, { recursive: true, force: true })
    })

    it('P01 level: 0~9(含0與數字字串)原值傳入壓縮, 其餘取預設1(zipFile與zipFolder)', async function() {
        let list = [
            [0, 0], ['0', 0], [9, 9], [' 5 ', 5], [undefined, 1], [null, 1],
            ['0x5', 1], [Infinity, 1], [2.5, 1], [-1, 1], [10, 1], [true, 1],
        ]
        for (let func of ['zipFile', 'zipFolder']) {
            let src = func === 'zipFile' ? fpFile : fdSrc
            for (let [i, [level, expected]] of list.entries()) {
                let n = calls.length
                let r = await settle(WBackup([{ func, src, tar: path.join(fdTest, 'o.7z'), level }]))
                assert.strictEqual(r.ok, true, `${func} list[${i}]`)
                assert.strictEqual(calls.length, n + 1)
                assert.strictEqual(calls[n].opt.level, expected, `${func} list[${i}]`)
            }
        }
    })

    it('P06 level讀取拋錯者與無效值同, 取預設1而照常壓縮(zipFile與zipFolder)', async function() {
        for (let func of ['zipFile', 'zipFolder']) {
            let step = { func, src: func === 'zipFile' ? fpFile : fdSrc, tar: path.join(fdTest, 'o.7z') }
            Object.defineProperty(step, 'level', {
                enumerable: true,
                get() {
                    throw new Error('level-boom')
                },
            })
            let n = calls.length
            let r = await settle(WBackup([step]))
            assert.strictEqual(r.ok, true, func)
            assert.deepStrictEqual(calls.slice(n).map((c) => c.opt.level), [1], func)
        }
    })

    it('P02 src非非空字串者以固定訊息reject', async function() {
        let bads = [undefined, null, '', 0, 5, true, {}, ['a'], () => 'x']
        for (let func of funcs) {
            for (let [i, src] of bads.entries()) {
                let r = await settle(WBackup([{ func, src, tar: path.join(fdTest, 'o') }]))
                assert.deepStrictEqual(r, { ok: false, value: 'invalid src: must be a non-empty string' }, `${func} bads[${i}]`)
            }
        }
        assert.strictEqual(calls.length, 0)
    })

    it('P03 tar非非空字串者以固定訊息reject', async function() {
        let bads = [undefined, null, '', 0, 5, true, {}, ['a'], () => 'x']
        for (let func of funcs) {
            let src = func === 'copyFolder' || func === 'zipFolder' ? fdSrc : fpFile
            for (let [i, tar] of bads.entries()) {
                let r = await settle(WBackup([{ func, src, tar }]))
                assert.deepStrictEqual(r, { ok: false, value: 'invalid tar: must be a non-empty string' }, `${func} bads[${i}]`)
            }
        }
        assert.strictEqual(calls.length, 0)
    })

    it('P04 src與tar皆為非空字串者照常執行(五個func)', async function() {
        for (let func of funcs) {
            let src = func === 'copyFolder' || func === 'zipFolder' ? fdSrc : fpFile
            let tar = path.join(fdTest, `ok-${func}`)
            let n = calls.length
            let r = await settle(WBackup([{ func, src, tar }]))
            assert.strictEqual(r.ok, true, func)
            assert.strictEqual(r.value[0], `${func} done: ${tar}`)
            if (func === 'copyFile') {
                assert.strictEqual(fs.readFileSync(tar, 'utf8'), 'a-params')
            }
            else if (func === 'copyFolder') {
                assert.deepStrictEqual(fs.readdirSync(tar), fs.readdirSync(fdSrc))
            }
            else {
                assert.strictEqual(calls.length, n + 1, func)
                assert.deepStrictEqual([calls[n].src, calls[n].tar], [src, tar], func)
            }
        }
    })

    it('P05 keepFiles之src非非空字串者以固定訊息reject; 非資料夾之字串亦以固定訊息(皆不回顯值)', async function() {
        let bads = [undefined, null, '', 0, 123, true, {}, ['a'], () => 'x']
        for (let [i, src] of bads.entries()) {
            let r = await settle(WBackup([{ func: 'keepFiles', src, dayLimit: 30 }]))
            assert.deepStrictEqual(r, { ok: false, value: 'invalid src: must be a non-empty string' }, `bads[${i}]`)
            let r2 = await settle(keepFiles(src, 30))
            assert.deepStrictEqual(r2, { ok: false, value: 'invalid src: must be a non-empty string' }, `直接呼叫 bads[${i}]`)
        }
        let none = path.join(fdTest, 'none')
        let r = await settle(WBackup([{ func: 'keepFiles', src: none, dayLimit: 30 }]))
        assert.deepStrictEqual(r, { ok: false, value: 'invalid src: must be an existing folder' })
    })

})
