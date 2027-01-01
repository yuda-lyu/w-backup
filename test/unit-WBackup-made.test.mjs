import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import m7z from 'w-zip/src/m7z.mjs'
import WBackup from '../src/WBackup.mjs'
import { keepFilesCore, toMade } from '../src/keepFiles.mjs'
import { mkFileLink, rmTree } from './tools/linkTools.mjs'


//需求來源: 規則帳本 R19. 清理不刪同一次執行先前之zipFile, zipFolder, copyFile步驟所產出之檔: 以實際產出之檔(不是設定所給之目標)於產出當下之實際位置認定, 不看檔名; 位置取不到者才比檔名
//Z案以真7-Zip驗其補副檔名與去除尾端字元後仍認得(無7-Zip則略過)


let fdRoot = path.resolve('.')
let fdTest = path.join(fdRoot, 'test/_tmp/WBackup-made')
let fp7z = 'C:\\Program Files\\7-Zip\\7z.exe'
let isWin = process.platform === 'win32'
let real = { zipFile: m7z.zipFile, zipFolder: m7z.zipFolder, unzip: m7z.unzip }
let realFs = { lstatSync: fs.lstatSync, copyFileSync: fs.copyFileSync, realpathSync: fs.realpathSync }
let seq = 0


async function run(inp) {
    try {
        return { ok: true, value: await WBackup(inp) }
    }
    catch (err) {
        return { ok: false, value: err }
    }
}


//mk, 每次建立新夾: 來源, 內有2個逾期舊備份之清理對象
function mk() {
    let fd = path.join(fdTest, `c${++seq}`)
    let fdSrc = path.join(fd, 'src')
    let fdKeep = path.join(fd, 'keep')
    fs.mkdirSync(fdSrc, { recursive: true })
    fs.mkdirSync(fdKeep)
    let fpSrc = path.join(fdSrc, 'data.txt')
    fs.writeFileSync(fpSrc, 'data', 'utf8')
    let put = (name, fdTo = fdKeep) => {
        fs.mkdirSync(fdTo, { recursive: true })
        fs.writeFileSync(path.join(fdTo, name), 'old', 'utf8')
    }
    put('20190101.7z')
    put('20190102.txt')
    return { fd, fdSrc, fdKeep, fpSrc, put, src: { zipFile: fpSrc, zipFolder: fdSrc, copyFile: fpSrc }, keep: { func: 'keepFiles', src: fdKeep, dayLimit: 30 }, ls: (fdOf = fdKeep) => fs.readdirSync(fdOf).sort() }
}


//stubZip, 壓縮替身: 產出於land(所給目標之檔名)所回傳之檔名, 並如w-zip以fpTar回傳實際產出之檔; after為產出後之動作
function stubZip(land, after = () => {}) {
    let f = async(src, tar) => {
        let fpTar = path.join(path.dirname(path.resolve(tar)), land(path.basename(tar)))
        fs.mkdirSync(path.dirname(fpTar), { recursive: true })
        fs.writeFileSync(fpTar, 'new', 'utf8')
        after(fpTar)
        return { state: 'finish: ' + tar, msg7z: 'Everything is Ok', fpTar }
    }
    m7z.zipFile = f
    m7z.zipFolder = f
}


//noReal, 使符合is(絕對路徑)者之實際位置取不到(占用); 回傳被攔之次數
function noReal(is) {
    let cnt = { n: 0 }
    let wrap = (f) => (p, ...a) => {
        if (is(path.resolve(String(p)))) {
            cnt.n++
            throw Object.assign(new Error('busy'), { code: 'EBUSY' })
        }
        return f(p, ...a)
    }
    fs.realpathSync = Object.assign(wrap(realFs.realpathSync), { native: wrap(realFs.realpathSync.native) })
    return cnt
}


describe('unit-WBackup-made', function() {
    this.timeout(60000)

    afterEach(function() {
        Object.assign(m7z, real)
        Object.assign(fs, realFs)
    })

    after(function() {
        rmTree(fdTest)
    })

    it('MK01 產出之檔名與所給目標不同(補副檔名, 去除尾端字元): 不刪, 其他逾期者照刪, 訊息仍為所給之目標; 檔名相同者亦不刪', async function() {
        for (let func of ['zipFile', 'zipFolder']) {
            for (let [name, made] of [['20200102', '20200102.7z'], ['20200103.7z.', '20200103.7z'], ['20200104.7z ', '20200104.7z'], ['20200101.7z', '20200101.7z']]) {
                let o = mk()
                stubZip(() => made)
                let tar = `${o.fdKeep}/${name}`
                let r = await run([{ func, src: o.src[func], tar }, o.keep])
                assert.equal(r.ok, true, `${func} ${name}: ${r.value}`)
                assert.deepEqual(r.value.slice(0, 2), [`${func} done: ${tar}`, `keepFiles done: ${o.fdKeep}`])
                assert.deepEqual(o.ls(), [made], `${func} ${name}`)
            }
        }
    })

    it('MK02 copyFile之目標為指向另一檔名之連結(替身): 所指之檔即產出, 不刪, 其他逾期者照刪', async function() {
        let o = mk()
        let fpReal = path.join(o.fdKeep, '20200105.txt')
        let fpLink = path.join(o.fd, 'latest.txt')
        o.put('20200105.txt')
        fs.writeFileSync(fpLink, '', 'utf8')
        //fpLink於取狀態, 取實際位置與寫入時皆呈現為指向fpReal之連結
        let isLink = (p) => path.resolve(String(p)) === fpLink
        let wrap = (f) => (p, ...a) => (isLink(p) ? fpReal : f(p, ...a))
        fs.lstatSync = (p, ...a) => {
            let st = realFs.lstatSync(p, ...a)
            return isLink(p) ? Object.assign(st, { isFile: () => false, isSymbolicLink: () => true }) : st
        }
        fs.realpathSync = Object.assign(wrap(realFs.realpathSync), { native: wrap(realFs.realpathSync.native) })
        fs.copyFileSync = (a, b, ...rest) => realFs.copyFileSync(a, isLink(b) ? fpReal : b, ...rest)
        let r = await run([{ func: 'copyFile', src: o.fpSrc, tar: fpLink }, o.keep])
        Object.assign(fs, realFs)
        assert.equal(r.ok, true, String(r.value))
        assert.equal(fs.readFileSync(fpReal, 'utf8'), 'data', '前提: 寫入連結所指之檔')
        assert.deepEqual(o.ls(), ['20200105.txt'])
    })

    it('MK03 copyFile之目標為指向另一檔名之連結(真的符號連結; Windows無權限建立者略過): 同MK02', async function() {
        let o = mk()
        let fpReal = path.join(o.fdKeep, '20200105.txt')
        let fpLink = path.join(o.fd, 'latest.txt')
        o.put('20200105.txt')
        if (!mkFileLink(fpReal, fpLink)) {
            this.skip()
        }
        let r = await run([{ func: 'copyFile', src: o.fpSrc, tar: fpLink }, o.keep])
        assert.equal(r.ok, true, String(r.value))
        assert.equal(fs.readFileSync(fpReal, 'utf8'), 'data')
        assert.deepEqual(o.ls(), ['20200105.txt'])
    })

    it('MK04 實際位置不同之同名檔(他夾)照常依日期清理; unzip所產出之檔亦同', async function() {
        let o = mk()
        let fdA = path.join(o.fd, 'a')
        let fdU = path.join(o.fd, 'u')
        stubZip((n) => n)
        o.put('20200101.7z')
        m7z.unzip = async(src, tar) => {
            o.put('20200106.txt', tar)
            return { state: 'finish: ' + tar, msg7z: 'Everything is Ok' }
        }
        let r = await run([
            { func: 'zipFile', src: o.fpSrc, tar: path.join(fdA, '20200101.7z') },
            { func: 'unzip', src: path.join(fdA, '20200101.7z'), tar: fdU },
            ...[o.fdKeep, fdA, fdU].map((src) => ({ ...o.keep, src })),
        ])
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual([o.ls(), o.ls(fdA), o.ls(fdU)], [[], ['20200101.7z'], []])
    })

    it('MK05 產出當下取不到實際位置: 改比實際產出之檔名(不分大小寫), 相同者不刪, 不同者照常清理', async function() {
        for (let [ret, made] of [['20200102.7z', '20200102.7z'], ['20200102.7z', '20200102.7Z'], ['20200102.7Z', '20200102.7z']]) {
            let o = mk()
            let cnt = null
            stubZip(() => made, () => {
                cnt = noReal((p) => p === path.join(o.fdKeep, ret))
            })
            let zip = m7z.zipFile
            m7z.zipFile = async(...a) => ({ ...await zip(...a), fpTar: path.join(o.fdKeep, ret) })
            let r = await run([{ func: 'zipFile', src: o.fpSrc, tar: path.join(o.fdKeep, '20200102') }, o.keep])
            assert.equal(r.ok, true, String(r.value))
            assert.ok(cnt.n > 0, '替身須確實生效')
            assert.deepEqual(o.ls(), [made], `${ret} ${made}`)
        }
    })

    it('MK06 清理時取不到某檔之實際位置: 與產出者同名者不刪, 不同名者照常清理, 不影響其他檔', async function() {
        let o = mk()
        let fdA = path.join(o.fd, 'a')
        stubZip((n) => n)
        for (let n of ['20200101.7Z', '20200107.7z', '20200108.7z']) {
            o.put(n)
        }
        let cnt = noReal((p) => p === path.join(o.fdKeep, '20200101.7Z') || p === path.join(o.fdKeep, '20200107.7z'))
        let r = await run([{ func: 'zipFile', src: o.fpSrc, tar: path.join(fdA, '20200101.7z') }, o.keep])
        assert.equal(r.ok, true, String(r.value))
        assert.ok(cnt.n >= 2, '替身須確實生效')
        assert.deepEqual(o.ls(), ['20200101.7Z'])
    })

    it('MK07 產出之檔於其後之步驟中被移走: 仍依產出當下之位置認定, 不影響其他檔(含他夾之同名檔)之清理', async function() {
        for (let func of ['zipFile', 'copyFile']) {
            let o = mk()
            let fdA = path.join(o.fd, 'a')
            let fpMade = path.join(fdA, '20200101.7z')
            stubZip((n) => n)
            o.put('20200101.7z')
            m7z.unzip = async(src, tar) => {
                fs.renameSync(fpMade, path.join(o.fd, 'moved.7z'))
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok' }
            }
            let r = await run([{ func, src: o.src[func], tar: fpMade }, { func: 'unzip', src: o.fpSrc, tar: path.join(o.fd, 'u') }, o.keep])
            assert.equal(r.ok, true, String(r.value))
            assert.equal(fs.existsSync(path.join(o.fd, 'moved.7z')), true, '前提: 已被移走')
            assert.deepEqual(o.ls(), [], func)
        }
    })

    it('MK08 實際位置於產出當下取得並保存: 目標所經之資料夾連結於其後之步驟中被移除, 清理時已無從換算者仍不刪, 其他逾期者照刪', async function() {
        for (let func of ['zipFile', 'zipFolder', 'copyFile']) {
            let o = mk()
            let fdLink = path.join(o.fd, 'link')
            fs.symlinkSync(o.fdKeep, fdLink, 'junction')
            stubZip((n) => n)
            m7z.unzip = async(src, tar) => {
                fs.unlinkSync(fdLink)
                return { state: 'finish: ' + tar, msg7z: 'Everything is Ok' }
            }
            let r = await run([{ func, src: o.src[func], tar: path.join(fdLink, '20200101.7z') }, { func: 'unzip', src: o.fpSrc, tar: path.join(o.fd, 'u') }, o.keep])
            assert.equal(r.ok, true, String(r.value))
            assert.equal(fs.existsSync(fdLink), false, '前提: 連結已移除')
            assert.deepEqual(o.ls(), ['20200101.7z'], func)
        }
    })

    it('MK09 copyFile之目標即來源本身(含不同寫法): 沒有寫入, 不是本次之產出, 逾期者照刪; 複製到他處者不刪', async function() {
        let o = mk()
        let fp = path.join(o.fdKeep, '20190102.txt')
        let r = await run([
            { func: 'copyFile', src: fp, tar: fp },
            { func: 'copyFile', src: fp, tar: `${o.fd}/src/../keep/./20190102.txt` },
            { func: 'copyFile', src: fp, tar: path.join(o.fdKeep, '20190103.txt') },
            o.keep,
        ])
        assert.equal(r.ok, true, String(r.value))
        assert.deepEqual(o.ls(), ['20190103.txt'])
    })

    it('MK10 位置取不到而比檔名者: 逐字元不分大小寫, 含整串轉小寫時依位置而異之希臘字母Σ; 不同名者照刪', async function() {
        for (let [made, name] of [['ΑΣ_20200101.7z', 'ασ_20200101.7z'], ['ασ_20200101.7z', 'ΑΣ_20200101.7z'], ['ΑΣ_20200101.7Z', 'ασ_20200101.7z']]) {
            let o = mk()
            o.put(name)
            o.put('ασ_20200102.7z')
            let fpMade = path.join(o.fd, 'other', made)
            noReal((p) => p === fpMade)
            let mades = [toMade(fpMade)]
            Object.assign(fs, realFs)
            assert.equal(mades[0].real, null, '前提: 取不到實際位置')
            await keepFilesCore(o.fdKeep, 30, { funParseFileName: (n) => n.slice(3, 11) }, { today: '2026-12-09', mades }).catch(() => {}) //mk所備之2檔主名不合, 列於拒絕之訊息
            assert.deepEqual(o.ls().filter((n) => n.includes('_')), [name], `${made} ${name}`)
        }
    })

    it('Z01 真7-Zip:目標沒有副檔名, 以句點或空白結尾(後二者僅Windows): 產出之檔不刪, 其他逾期者照刪(無7-Zip則略過)', async function() {
        if (!fs.existsSync(fp7z)) {
            this.skip()
        }
        for (let func of ['zipFile', 'zipFolder']) {
            for (let [name, made] of [['20200102', '20200102.7z'], ...(isWin ? [['20200103.7z.', '20200103.7z'], ['20200104.7z ', '20200104.7z']] : [])]) {
                let o = mk()
                let r = await run([{ func, src: o.src[func], tar: `${o.fdKeep}/${name}` }, o.keep])
                assert.equal(r.ok, true, `${func} ${name}: ${r.value}`)
                assert.deepEqual(o.ls(), [made], `${func} ${name}`)
                assert.equal(fs.readFileSync(path.join(o.fdKeep, made)).subarray(0, 2).toString('latin1'), '7z', `${func} ${name}`)
            }
        }
    })

})
