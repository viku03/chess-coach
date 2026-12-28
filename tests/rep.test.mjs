import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
import {grade, learn, want, wantRepeat, linesOf, needs, reply, status, isCard} from "../app/js/rep.js"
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
test("repeat asks learned moves only, shaky and just-missed ones most", () => {
    assert.equal(wantRepeat(undefined), 0)
    const solid = {ef: 2.6, lapses: 0}, shaky = {ef: 2.3, lapses: 1}
    assert.ok(wantRepeat(solid) > 0); assert.ok(wantRepeat(shaky) > 2 * wantRepeat(solid))
    assert.ok(wantRepeat(solid, -1) > wantRepeat(solid)); assert.equal(wantRepeat(shaky, 1), 0)      // right: done for this round
})
test("the list of lines: what's done, missed and left, move by move", () => {
    const n = (id, path, san) => ({id, path, san, sec: "w-c5"})
    const list = [n("a", "e4 c5", "Nc3"), n("b", "e4 c5 Nc3 Nc6", "f4"), n("c", "e4 c5 Nc3 d6", "f4")]
    const text = marks => linesOf(list, c => marks[c.id] || "left").map(l => l.state + ": " + l.moves.map(m => m.san + ({done: "+", missed: "!", left: "?"}[m.mark] || "")).join(" "))
    assert.deepEqual(text({}), ["left: e4 c5 Nc3? Nc6 f4?", "left: e4 c5 Nc3? d6 f4?"])
    assert.deepEqual(text({a: "done", b: "done", c: "missed"}), ["done: e4 c5 Nc3+ Nc6 f4+", "missed: e4 c5 Nc3+ d6 f4!"])
    assert.deepEqual(text({a: "missed"}), ["left: e4 c5 Nc3! Nc6 f4?", "left: e4 c5 Nc3! d6 f4?"])     // a shared early miss doesn't mark every line
})
test("repeat gives rare lines the same chance as common ones", () => {
    const nodes = [opp([.99, 1], [.01, 2]), card("a", null), card("b", null)], need = needs(nodes, () => 1, true)
    assert.equal(reply(nodes[0], need, .4, true)[3], 1); assert.equal(reply(nodes[0], need, .6, true)[3], 2)
})
test("practising a move early never moves its schedule, but a miss brings it back", () => {
    const p = empty(); learn(p, "r1", T); grade(p, "r1", true, T, true)
    assert.equal(p.log[0].length, 3)                    // it was due, so it's a real review
    const before = {...p.cards.r1}; grade(p, "r1", true, T + 5, true)
    assert.deepEqual(p.cards.r1, before); assert.equal(p.log[1][3], 1)
    grade(p, "r1", false, T + 6, true); assert.ok(p.cards.r1.due < T + DAY)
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
test("a player with lines for only one colour", () => assert.equal(needs([], () => 1)(0), 0))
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
