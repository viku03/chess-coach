import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {Chess} from "../app/vendor/chess.js/chess.js"
import {linesOf} from "../app/js/rep.js"

const text = readFileSync(new URL("../app/demo.json", import.meta.url), "utf8"), d = JSON.parse(text)
const uci = m => ({from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4]})
const pos = fen => fen.split(" ").slice(0, 3).join(" ")

test("the demo stays small", () => {
    assert.equal(linesOf(d.repertoire.w.filter(n => n.san), () => "left").length, 3)
    assert.equal(d.puzzles.puzzles.length, 3)
    assert.ok(text.length < 30000)
})
test("nobody's games are in the demo", () => {
    assert.ok(!text.includes("chess.com") && !text.includes('"mine"'))
    for (const p of d.puzzles.puzzles) assert.equal(p.url, undefined)
})
test("every demo move is legal and leads where it says", () => {
    const nodes = d.repertoire.w
    for (const n of nodes) for (const [m, to] of n.san ? [[n.uci, n.next]] : n.replies.map(r => [r[0], r[3]])) {
        const c = new Chess(n.fen); c.move(uci(m))
        if (to !== null) assert.equal(pos(c.fen()), pos(nodes[to].fen))
    }
    for (const p of [...d.puzzles.puzzles, ...d.tactics.middlegame, ...d.tactics.endgame]) {
        const c = new Chess(p.fen); for (const m of p.solution) c.move(uci(m))
    }
})
