import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
import {grade, learn, want, needs, reply, status, isCard} from "../app/js/rep.js"
import {empty} from "../app/js/store.js"
import {DAY} from "../app/js/srs.js"
import {Chess} from "../app/vendor/chess.js/chess.js"

const T = 1_800_000_000_000
const card = (id, next, extra = {}) => ({id, san: "x", next, ...extra})
const opp = (...r) => ({replies: r.map(([f, i]) => ["u", "s", f, i, "club"])})

test("learned moves are due at once; passing early doesn't move the schedule", () => {
    const p = empty(); learn(p, "r1", T)
    assert.equal(status(p.cards.r1, T), "due")
    grade(p, "r1", true, T); const due = p.cards.r1.due; assert.equal(due, T + DAY)
    grade(p, "r1", true, T + 5); assert.equal(p.cards.r1.due, due); assert.equal(p.log.length, 2)
    grade(p, "r1", false, T + 6); assert.equal(p.cards.r1.lapses, 1)
})
test("what each mode wants", () => {
    const known = {due: T + DAY}, due = {due: T - 1, lapses: 1}
    assert.deepEqual([want("learn", {}, undefined, T), want("learn", {}, due, T)], [1, 0])
    assert.deepEqual([want("weak", {}, due, T), want("weak", {weak: 1}, due, T), want("weak", {weak: 1}, known, T)], [0, 1, 0])
    assert.ok(want("drill", {}, due, T) > want("drill", {}, undefined, T)); assert.ok(want("drill", {}, known, T) > 0)
})
test("replies follow frequency times need, and never lead nowhere", () => {
    const nodes = [opp([.9, 1], [.1, 2]), card("a", null), card("b", null)]
    const need = needs(nodes, n => n.id === "b" ? 1 : 0)
    for (const x of [0, .5, .999]) assert.equal(reply(nodes[0], need, x)[3], 2)
    assert.equal(reply(nodes[0], needs(nodes, () => 0), .5), null)
    const even = needs(nodes, () => 1)
    assert.equal(reply(nodes[0], even, .85)[3], 1); assert.equal(reply(nodes[0], even, .95)[3], 2)
})
test("repeated positions don't loop forever", () => {
    const nodes = [card("a", 1), opp([1, 0])]
    assert.equal(needs(nodes, () => 1)(0), 1)
})
test("app repertoire: every link is a legal move leading to the linked position", {skip: !existsSync("app/data/repertoire.json")}, () => {
    const rep = JSON.parse(readFileSync("app/data/repertoire.json")), key = f => f.split(" ").slice(0, 4).join(" ")
    const src = JSON.parse(readFileSync("data/repertoire.json"))
    const full = src.built === rep.built ? src.nodes : null     // a build in progress rewrites the source
    // python-chess writes the en passant square only when a capture is possible, as chess.js does
    const after = (fen, u) => { const c = new Chess(fen); c.move({from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4]}); return key(c.fen()) }
    for (const side of ["w", "b"]) for (const n of rep[side]) {
        assert.equal(isCard(n), n.fen.split(" ")[1] === side)
        if (isCard(n)) {
            if (full) assert.equal(n.uci, full[key(n.fen)].move.uci)
            assert.ok(rep.sections[n.sec])
            const to = after(n.fen, n.uci); if (n.next !== null) assert.equal(to, key(rep[side][n.next].fen))
        } else for (const r of n.replies) assert.equal(after(n.fen, r[0]), key(rep[side][r[3]].fen))
    }
})
