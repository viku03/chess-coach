import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
globalThis.localStorage = {getItem: () => null, setItem() {}}
const {ticks} = await import("../app/js/charts.js")
const {tiles} = await import("../app/js/dashview.js")

test("axis steps are round and cover the data", () => {
    assert.deepEqual(ticks(0, 1.5), [0, .5, 1, 1.5]); assert.deepEqual(ticks(0, 41), [0, 20, 40, 60])
    for (const [a, b] of [[413, 2023], [0, 5], [0, 0.97], [0, 0]]) { const t = ticks(a, b); assert.ok(t[0] <= a && t.at(-1) >= b && t.length > 1 && t.length < 8, String(t)) }
})
test("headline figures", {skip: !existsSync("app/data/dashboard.json")}, () => {
    const d = JSON.parse(readFileSync("app/data/dashboard.json")), t = tiles(d)
    assert.equal(t.length, 4); assert.ok(t.every(x => x.every(v => !/NaN|undefined/.test(v))))
    assert.equal(t[0][1], d.rating.rapid.at(-1)[1].toLocaleString())
})
