import {test} from "node:test"
import assert from "node:assert/strict"
import {Sync} from "../app/js/sync.js"
import {empty, record, merge} from "../app/js/store.js"

const account = () => ({row: null, puts: 0,
    async get() { return this.row && structuredClone(this.row) },
    async put(data, rev) {
        this.puts++
        if ((this.row ? this.row.rev : null) !== rev) return null
        this.row = {data: structuredClone(data), rev: (rev || 0) + 1}
        return this.row.rev
    }})
const device = remote => { const d = {p: empty()}; d.sync = new Sync({remote, merge, read: () => structuredClone(d.p), write: p => { d.p = structuredClone(p) }}); return d }
const ids = p => p.log.map(e => e[1])

test("the second device gets the first one's progress", async () => {
    const a = account(), mac = device(a), phone = device(a)
    record(mac.p, "x", true, 1); await mac.sync.run(); await phone.sync.run()
    assert.deepEqual(phone.p.log, mac.p.log); assert.equal(phone.p.seen.x, 1)
})
test("two devices used at once: neither one's attempts are lost", async () => {
    const a = account(), mac = device(a), phone = device(a)
    await mac.sync.run(); await phone.sync.run()
    record(mac.p, "m", true, 1); record(phone.p, "p", false, 2)
    await mac.sync.run(); await phone.sync.run(); await mac.sync.run(true)
    for (const p of [mac.p, phone.p, a.row.data]) assert.deepEqual(ids(p), ["m", "p"])
    assert.ok(mac.p.cards.p)
})
test("progress made while offline goes up later", async () => {
    const a = account(), mac = device(a), get = a.get
    a.get = async () => { throw new Error("offline") }
    record(mac.p, "x", true, 1)
    await assert.rejects(mac.sync.run()); assert.deepEqual(ids(mac.p), ["x"])
    a.get = get; await mac.sync.run(); assert.deepEqual(ids(a.row.data), ["x"])
})
test("nothing new, nothing sent", async () => {
    const a = account(), mac = device(a)
    record(mac.p, "x", true, 1); await mac.sync.run(); await mac.sync.run(); await mac.sync.run(true)
    assert.equal(a.puts, 1)
})
test("saves run one after another", async () => {
    const a = account(), mac = device(a)
    const all = []
    for (let i = 0; i < 5; i++) { record(mac.p, "x" + i, true, i + 1); all.push(mac.sync.run()) }
    await Promise.all(all); assert.equal(a.row.data.log.length, 5)
})
