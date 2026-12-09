import assert from 'assert'
import ot from 'dayjs'


//withNow, 於fn執行期間使無引數之new Date()回傳指定之本地時刻(預設當日正午); 以Proxy只改無引數之建構, 其餘照舊
async function withNow(cDay, fn, { hour = 12, minute = 0 } = {}) {
    let RealDate = globalThis.Date
    let [y, m, d] = cDay.split('-').map(Number)
    let fixed = new RealDate(y, m - 1, d, hour, minute, 0).getTime()
    globalThis.Date = new Proxy(RealDate, {
        construct(T, args) {
            return args.length === 0 ? new T(fixed) : Reflect.construct(T, args)
        },
    })
    try {
        assert.strictEqual(ot().format('YYYY-MM-DD'), cDay, '假時鐘須確實生效')
        return await fn()
    }
    finally {
        globalThis.Date = RealDate
    }
}


export default withNow
