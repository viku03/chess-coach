import test from "node:test"
import assert from "node:assert/strict"
import {existsSync, readFileSync} from "node:fs"
import {outcome, slipped, nextEnding, HOLD_MOVES} from "../app/js/playout.js"
import {parse} from "../app/js/engine.js"
import {empty, record} from "../app/js/store.js"
import {Chess} from "../app/vendor/chess.js/chess.js"

const c = f => new Chess(f)
test("engine output: last exact score and best move, mates signed", () => {
    assert.deepEqual(parse(["info depth 9 score cp 31 pv e2e4", "info depth 10 score cp 400 lowerbound", "bestmove e2e4 ponder e7e5"]), {cp: 31, uci: "e2e4"})
    assert.equal(parse(["info score mate 3"]).cp, 9997); assert.equal(parse(["info score mate -2", "bestmove (none)"]).cp, -9998)
})
test("mate, stalemate and draws are judged by the goal", () => {
    const win = {goal: "win", side: "w"}, hold = {goal: "hold", side: "b"}
    assert.equal(outcome(win, c("R5k1/5ppp/8/8/8/8/8/K7 b - - 0 1"), 0, 0, 1), "done")
    assert.equal(outcome(hold, c("R5k1/5ppp/8/8/8/8/8/K7 b - - 0 1"), 0, 0, 1), "failed")
    const stale = c("k7/8/1Q6/8/8/8/8/K7 b - - 0 1"); assert.equal(outcome(win, stale, 0, 0, 1), "failed"); assert.equal(outcome(hold, stale, 0, 0, 1), "done")
})
test("essentials aren't won until the job is done", () => {
    const q = {goal: "win", side: "w", name: "Q v P"}
    assert.equal(outcome(q, c("3Q4/8/8/8/8/K7/3pk3/8 w - - 0 1"), 9990, 9, 9), null)
    assert.equal(outcome(q, c("8/8/8/8/8/K7/3Qk3/8 w - - 0 1"), 9990, 0, 1), "done")
    assert.equal(outcome({...q, mate: true}, c("8/8/8/3k4/8/8/8/Q3K3 w - - 0 1"), 9990, 9, 9), null)
})
test("own wins need a steady decisive eval, holds need enough moves", () => {
    const pos = c("8/5k2/8/8/8/3R4/5K2/8 w - - 0 1")
    assert.equal(outcome({goal: "win", side: "w"}, pos, 1500, 2, 2), null); assert.equal(outcome({goal: "win", side: "w"}, pos, 1500, 3, 3), "done")
    assert.equal(outcome({goal: "hold", side: "b"}, pos, -50, 0, HOLD_MOVES - 1), null); assert.equal(outcome({goal: "hold", side: "b"}, pos, -50, 0, HOLD_MOVES), "done")
    assert.ok(slipped({goal: "win"}, 20)); assert.ok(!slipped({goal: "win"}, 300)); assert.ok(slipped({goal: "hold"}, -400)); assert.ok(!slipped({goal: "hold"}, -60))
})
test("missed endings come back, then new ones in order", () => {
    const p = empty(), l = [{id: "a"}, {id: "b"}, {id: "c"}]; record(p, "a", true, 1); record(p, "b", false, 1)
    assert.equal(nextEnding(l, p, 1e12).id, "b"); assert.equal(nextEnding(l, p, 2).id, "c")
})
test("every ending starts with him to move in a live position", {skip: !existsSync("app/data/endings.json")}, () => {
    const d = JSON.parse(readFileSync("app/data/endings.json"))
    for (const e of [...d.essentials, ...d.own]) { const x = c(e.fen); assert.equal(x.turn(), e.side); assert.ok(!x.isGameOver()); assert.equal(outcome(e, x, e.cp ?? 0, 0, 0), null, e.id) }
})
