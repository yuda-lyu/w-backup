import assert from 'assert'
import genCopyFunLog from '../src/genCopyFunLog.mjs'


//需求來源: 第1043項(主控裁示)與規則帳本R14. copyFolder交給wsemi fsCopyFolder之funLog: 依detail{ rel, err }推入{ rel, code, message }; 收集不得拋錯而影響備份流程(讀不到之欄為(unreadable), 整筆失敗即略過)
//wsemi之呼叫形式: fsCopyFolder為funLog(label, { errType, errCode }, { rel, err }), err為原錯誤之遮罩副本; fsCopyFile之第3引數即該遮罩副本本身


let U = '(unreadable)'


//revoked, 已撤銷之Proxy(讀取即拋錯); 不放入斷言訊息
function revoked() {
    let { proxy, revoke } = Proxy.revocable({}, {})
    revoke()
    return proxy
}


//throwGet, 讀取指定鍵即拋錯之物件
function throwGet(o, key) {
    return Object.defineProperty(o, key, {
        get() {
            throw new Error('boom')
        },
        enumerable: true,
    })
}


describe('unit-genCopyFunLog', function() {

    it('G01 一般之細節: 推入rel, code, message; 字串原樣, 非字串轉字串; 回傳undefined', function() {
        let list = []
        let fl = genCopyFunLog(list)
        let err = Object.assign(new Error('EEXIST: file already exists, mkdir \'***\''), { code: 'EEXIST', syscall: 'mkdir', path: '***' })
        assert.strictEqual(fl('[wsemi fsCopyFolder] can not copy folder', { errType: 'Error', errCode: 'EEXIST' }, { rel: 'lv1/k2', err }), undefined)
        fl('label', {}, { rel: '', err: { code: 5, message: 7 } })
        assert.deepStrictEqual(list, [
            { rel: 'lv1/k2', code: 'EEXIST', message: 'EEXIST: file already exists, mkdir \'***\'' },
            { rel: '', code: '5', message: '7' },
        ])
    })

    it('G02 欄位未給(undefined, null)為null', function() {
        let list = []
        let fl = genCopyFunLog(list)
        fl('label', {}, { rel: null, err: { code: undefined, message: null } })
        fl('label', {}, { err: { code: null } })
        assert.deepStrictEqual(list, [
            { rel: null, code: null, message: null },
            { rel: null, code: null, message: null },
        ])
    })

    it('G03 細節之形狀非預期(未給, null, 字串, 已撤銷之Proxy, 讀取或轉字串拋錯): 不拋錯, 讀不到之欄為(unreadable), 其餘照取', function() {
        let list = []
        let fl = genCopyFunLog(list)
        let bad = {
            toString() {
                throw new Error('boom')
            },
        }
        let cases = [
            [undefined, { rel: U, code: U, message: U }],
            [null, { rel: U, code: U, message: U }],
            ['(unprintable)', { rel: null, code: U, message: U }],
            [revoked(), { rel: U, code: U, message: U }],
            [{ rel: bad, err: revoked() }, { rel: U, code: U, message: U }],
            [{ rel: 'a/b', err: throwGet({ code: 'EBUSY' }, 'message') }, { rel: 'a/b', code: 'EBUSY', message: U }],
            [throwGet({ err: { code: 'EPERM', message: 'm' } }, 'rel'), { rel: U, code: 'EPERM', message: 'm' }],
            [{ rel: Symbol('s'), err: { code: bad, message: 'm2' } }, { rel: 'Symbol(s)', code: U, message: 'm2' }],
        ]
        for (let i = 0; i < cases.length; i++) {
            assert.doesNotThrow(() => fl('label', {}, cases[i][0]), `case ${i}`)
        }
        fl('label', {}) //wsemi之funLog不取細節者(noDetail)只給2引數
        assert.deepStrictEqual(list, [...cases.map((c) => c[1]), { rel: U, code: U, message: U }])
    })

    it('G04 list無法推入(凍結之陣列): 略過, 不拋錯', function() {
        let list = Object.freeze([])
        let fl = genCopyFunLog(list)
        assert.doesNotThrow(() => fl('label', {}, { rel: 'a', err: { code: 'EPERM', message: 'm' } }))
        assert.strictEqual(list.length, 0)
    })

    it('G05 細節為錯誤物件本身(fsCopyFile): rel為空字串, code與message取自該錯誤; 讀取拋錯之欄為(unreadable)', function() {
        let list = []
        let fl = genCopyFunLog(list)
        fl('[wsemi fsCopyFile] can not copy file', { errType: 'Error', errCode: 'ENOTDIR' }, Object.assign(new Error('ENOTDIR: not a directory, mkdir \'***\''), { code: 'ENOTDIR' }))
        fl('label', {}, new TypeError('m'))
        fl('label', {}, throwGet(Object.assign(new Error('x'), { code: 'EBUSY' }), 'message'))
        assert.deepStrictEqual(list, [
            { rel: '', code: 'ENOTDIR', message: 'ENOTDIR: not a directory, mkdir \'***\'' },
            { rel: '', code: null, message: 'm' },
            { rel: '', code: 'EBUSY', message: U },
        ])
    })

})
