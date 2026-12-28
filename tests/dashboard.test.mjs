import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
globalThis.localStorage = {getItem: () => null, setItem() {}}
const {monthLabels, ticks} = await import("../app/js/charts.js")
const {tiles} = await import("../app/js/dashview.js")

test("axis steps are round and cover the data", () => {
    assert.deepEqual(ticks(0, 1.5), [0, .5, 1, 1.5]); assert.deepEqual(ticks(0, 41), [0, 20, 40, 60])
    for (const [a, b] of [[413, 2023], [0, 5], [0, 0.97], [0, 0]]) { const t = ticks(a, b); assert.ok(t[0] <= a && t.at(-1) >= b && t.length > 1 && t.length < 8, String(t)) }
})
test("the rating chart's dates never crowd", () => {
    // Regression: with years of games every month was labelled, one on top of the other.
    const at = (...d) => +new Date(...d)
    const one = monthLabels(at(2026, 0, 27), at(2026, 11, 14), 24)
    assert.equal(one.length, 11); assert.equal(one[0][0], at(2026, 1, 1))
    for (const room of [5, 6, 12, 24]) for (const from of [2018, 2023, 2026]) {
        const l = monthLabels(at(from, 0, 27), at(2026, 11, 26), room)
        assert.ok(l.length > 0 && l.length <= room, `${from}, room ${room}: ${l.length}`)
        assert.ok(l.every(([t]) => t >= at(from, 0, 27) && t <= at(2026, 11, 26)))
    }
    assert.deepEqual(monthLabels(at(2018, 2, 1), at(2026, 11, 26), 10).map(l => l[1]), ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"])
})
test("headline figures", {skip: !existsSync("app/data/dashboard.json")}, () => {
    const d = JSON.parse(readFileSync("app/data/dashboard.json")), t = tiles(d)
    assert.equal(t.length, 4); assert.ok(t.every(x => x.every(v => !/NaN|undefined/.test(v))))
    assert.equal(t[0][1], d.rating.rapid.at(-1)[1].toLocaleString())
})
