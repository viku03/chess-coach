import test from "node:test"
import assert from "node:assert/strict"
import {steps, GOALS, dayStart} from "../app/js/today.js"
import {empty, record} from "../app/js/store.js"
import {learn, grade} from "../app/js/rep.js"
import {DAY} from "../app/js/srs.js"
import {recordSquare} from "../app/js/squares.js"

const T = new Date(2026, 11, 14, 18).getTime()
const set = (k, n) => new Set(Array.from({length: n}, (_, i) => k + i))
const ids = {openings: set("r", 100), blunders: set("1-", 50), middlegame: set("tm", 50), endgame: set("te", 3)}
const by = p => Object.fromEntries(steps(p, ids, T).map(s => [s.id, s]))

test("a fresh day: new moves and puzzles to do, nothing to review", () => {
    const s = by(empty())
    assert.deepEqual([s.learn.goal, s.review.goal, s.review.complete, s.middlegame.goal], [GOALS.learn, 0, true, GOALS.middlegame])
})
test("moves learned today come straight up for review, and grading them completes it", () => {
    const p = empty(); for (let i = 0; i < 10; i++) learn(p, "r" + i, T - 1000)
    assert.ok(by(p).learn.complete); assert.deepEqual([by(p).review.done, by(p).review.goal], [0, 10])
    for (let i = 0; i < 10; i++) grade(p, "r" + i, true, T - 500)
    assert.ok(by(p).review.complete)
})
test("extra practice doesn't tick off reviews that are still waiting", () => {
    const p = empty(); for (let i = 0; i < 40; i++) learn(p, "r" + i, T - 3 * DAY)
    for (let i = 0; i < 40; i++) p.cards["r" + i].due = i < 35 ? T + DAY : T - 1
    for (let i = 0; i < 35; i++) grade(p, "r" + i, true, T - 500, true)
    assert.equal(by(p).review.done, 0); assert.ok(!by(p).review.complete)
})
test("a big review pile stops new moves", () => {
    const p = empty(); for (let i = 0; i < 40; i++) learn(p, "r" + i, T - 3 * DAY)
    assert.equal(by(p).learn.goal, 0); assert.equal(by(p).review.goal, GOALS.review)
})
test("yesterday's work doesn't count today, and extra work never reopens a step", () => {
    const p = empty(); for (let i = 0; i < 8; i++) record(p, "tm" + i, true, dayStart(T) - 1000)
    assert.equal(by(p).middlegame.done, 0)
    for (let i = 10; i < 22; i++) record(p, "tm" + i, true, T - 1000)
    assert.ok(by(p).middlegame.complete)
})
test("a round of squares comes first and completes its own step only", () => {
    const p = empty()
    assert.equal(steps(p, ids, T)[0].id, "squares")
    for (let i = 0; i < 20; i++) recordSquare(p, "w", "e4", i % 2 === 0, T - 1000 + i)
    assert.ok(by(p).squares.complete); assert.equal(by(p).review.done, 0); assert.deepEqual(p.cards, {})
})
test("running out of puzzles completes the step", () => {
    const p = empty(); for (let i = 0; i < 3; i++) record(p, "te" + i, true, T - 1000)
    assert.ok(by(p).endgame.complete)
})
