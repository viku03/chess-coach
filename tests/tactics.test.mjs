import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
import {firstTries, level, themeStats, weakest, pickTactic} from "../app/js/tactics.js"
import {PuzzleRun} from "../app/js/puzzle.js"
import {empty, record} from "../app/js/store.js"
import {DAY} from "../app/js/srs.js"

const T = 1_800_000_000_000
const list = Array.from({length: 60}, (_, i) => ({id: "t" + i, rating: 1500 + i * 15, themes: [i % 2 ? "A" : "B"]}))

test("level rises with wins, falls with misses, and only counts first tries", () => {
    assert.equal(level([]), 1800)
    const p = list[20]; assert.ok(level([[p, 1]]) > 1800); assert.ok(level([[p, 0]]) < 1800)
    assert.equal(firstTries(list, [[1, "t1", 0], [2, "t1", 1], [3, "r9", 1]]).length, 1)
})
test("weak themes come up more often", () => {
    const pr = empty(); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let i = 0; i < 20; i++) record(pr, "t" + i, i % 2 === 0, T)       // A always missed, B always solved
    for (const c of Object.values(pr.cards)) c.due = T + DAY
    assert.equal(weakest(themeStats(["A", "B"], firstTries(list, pr.log)))[0][0], "A")
    let a = 0; for (let i = 0; i < 300; i++) a += pickTactic(list, ["A", "B"], pr, "", T, rnd).puzzle.themes[0] === "A"
    assert.ok(a > 240, String(a))
})
test("reviews first, theme respected, null when finished", () => {
    const pr = empty(); record(pr, "t3", false, T)
    assert.equal(pickTactic(list, ["A", "B"], pr, "", T + DAY, Math.random).puzzle.id, "t3")
    assert.equal(pickTactic(list, ["A", "B"], pr, "B", T + DAY, Math.random).puzzle.themes[0], "B")
    for (const p of list) record(pr, p.id, true, T + DAY)
    assert.equal(pickTactic(list, ["A", "B"], pr, "", T + DAY, Math.random), null)
})
test("every tactics puzzle can be solved in the app", {skip: !existsSync("app/data/tactics.json")}, () => {
    const d = JSON.parse(readFileSync("app/data/tactics.json"))
    for (const ph of ["middlegame", "endgame"]) for (const p of d[ph]) {
        assert.ok(p.themes.length && p.themes.every(t => d.themes[ph].includes(t)), p.id)
        assert.equal(p.side, p.fen.split(" ")[1])
        const r = new PuzzleRun(p); let got
        for (;;) { got = r.try(p.solution[r.i]); if (got !== "right") break; r.reply() }
        assert.equal(got, "done", p.id); assert.equal(r.i, p.solution.length, p.id)
    }
})
