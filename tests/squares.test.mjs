import test from "node:test"
import assert from "node:assert/strict"
import {empty, merge} from "../app/js/store.js"
import {ROUND, sideAt, pickSquare, recordSquare, lastRound, squaresKnown} from "../app/js/squares.js"

test("each round is half from White's side, half from Black's", () => {
    const sides = Array.from({length: ROUND * 2}, (_, i) => sideAt(i))
    assert.equal(sides.slice(0, ROUND).filter(s => s === "w").length, ROUND / 2)
    assert.deepEqual(sides.slice(0, ROUND), sides.slice(ROUND))
})
test("every pick is a real square, and the last five never come straight back", () => {
    const p = empty()
    for (let i = 0; i < 200; i++) {
        const s = pickSquare(p, "b")
        assert.match(s, /^[a-h][1-8]$/)
        assert.ok(!p.log.slice(-5).some(e => e[1].endsWith(s)))
        recordSquare(p, "b", s, true, i)
    }
    assert.match(pickSquare(p, "w", () => 0.999999999), /^[a-h][1-8]$/)
})
test("a missed square comes up more than a known one, for that side only", () => {
    const p = empty()
    recordSquare(p, "b", "c6", false, 1); recordSquare(p, "b", "f6", true, 2)
    for (const s of ["a1", "a2", "a3", "a4", "a5"]) recordSquare(p, "w", s, true, 3)
    const share = (side, sq) => Array.from({length: 5000}, (_, i) => pickSquare(p, side, () => i / 5000)).filter(s => s === sq).length
    assert.ok(share("b", "c6") > 4 * share("b", "f6"))
    assert.ok(Math.abs(share("w", "c6") - share("w", "f6")) <= 1)
})
test("known squares are counted per side, by the last answer", () => {
    const p = empty(); recordSquare(p, "w", "e4", true, 1); recordSquare(p, "w", "d4", true, 2); recordSquare(p, "w", "d4", false, 3)
    assert.deepEqual([squaresKnown(p, "w"), squaresKnown(p, "b")], [1, 0])
})
test("the round result, and it survives merging two devices", () => {
    const p = empty()
    for (let i = 0; i < ROUND; i++) recordSquare(p, "w", i < 2 ? "b7" : "g2", i >= 2, i)
    assert.deepEqual(lastRound(p.log), {right: ROUND - 2, missed: ["b7"]})
    assert.deepEqual(lastRound(merge(p, empty()).log), lastRound(p.log))
})
