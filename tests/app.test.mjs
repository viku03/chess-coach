import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {review, isDue, DAY} from "../app/js/srs.js"
import {empty, record, merge, validate, playerOf, dotsOn} from "../app/js/store.js"
import {PuzzleRun, pickNext, forcing, evalText, matches} from "../app/js/puzzle.js"

const T = 1_800_000_000_000
// Scholar's mate pattern: Qxf7# is the answer.
const MATE = {id: "m", fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", side: "w", solution: ["h5f7"],
    played_uci: "h5f3", played: "Qf3", second: "Qxe5+", game_end: 2, phase: "opening", family: "w-e5", missed_win: true}
const LINE = {id: "l", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", side: "w", solution: ["e2e4", "e7e5", "g1f3"],
    played_uci: "a2a3", played: "a3", second: "d4", game_end: 1, phase: "late", family: "w-other", missed_win: false}

test("intervals grow on success and reset on failure", () => {
    let c = review(null, true, T); assert.equal(c.ivl, 1)
    c = review(c, true, T); assert.equal(c.ivl, 3)
    c = review(c, true, T); assert.ok(c.ivl > 3)
    c = review(c, false, T); assert.equal(c.ivl, 0); assert.equal(c.lapses, 1)
    assert.ok(!isDue(c, T)); assert.ok(isDue(c, T + DAY))
})
test("a puzzle solved first try gets no card, a failed one does", () => {
    const p = empty(); record(p, "a", true, T); record(p, "b", false, T)
    assert.ok(!p.cards.a); assert.ok(p.cards.b); assert.deepEqual(p.seen, {a: 1, b: 0})
})
test("merge keeps both logs, the latest card, and is idempotent", () => {
    const a = empty(), b = empty()
    record(a, "x", false, T); record(b, "x", false, T + 5); record(b, "x", true, T + 9); record(a, "y", true, T + 1)
    const m = merge(a, b)
    assert.equal(m.log.length, 4); assert.equal(m.cards.x.last, T + 9); assert.equal(m.seen.x, 1)
    assert.deepEqual(merge(m, b), m)
})
test("foreign files are refused", () => {
    for (const x of [null, [], {}, {app: "chess-coach", v: 1, cards: [], seen: {}, log: []}]) assert.throws(() => validate(x))
})
test("solving, his game move, the second-best move and illegal moves", () => {
    const r = new PuzzleRun(MATE)
    assert.equal(r.try("h5h8"), "illegal"); assert.equal(r.failed, false)
    assert.equal(r.try("h5f3"), "played"); assert.equal(r.try("h5e5"), "second"); assert.equal(r.try("a2a3"), "wrong")
    assert.equal(r.chess.fen(), MATE.fen)
    assert.equal(r.try("h5f7"), "done"); assert.equal(r.failed, true)
})
test("another checkmate counts as solved", () => {
    const r = new PuzzleRun({...MATE, solution: ["c4f7", "e8e7", "h5e5"]}); assert.equal(r.try("h5f7"), "done")
})
test("multi-move solutions play the reply", () => {
    const r = new PuzzleRun(LINE)
    assert.equal(r.try("e2e4"), "right"); assert.equal(r.reply(), "e5"); assert.equal(r.try("g1f3"), "done"); assert.equal(r.failed, false)
})
test("due reviews come before new puzzles, and filters apply", () => {
    const p = empty()
    assert.equal(pickNext([LINE, MATE], p, {}, T).puzzle.id, "m")
    record(p, "l", false, T)
    assert.deepEqual([pickNext([LINE, MATE], p, {}, T + DAY).puzzle.id, pickNext([LINE, MATE], p, {}, T + DAY).why], ["l", "review"])
    assert.equal(pickNext([LINE, MATE], p, {phase: "late"}, T), null)
    assert.ok(!matches(LINE, {missed: true}))
})
test("blunder check lists both sides' checks and captures", () => {
    const f = forcing(MATE.fen)
    const sans = l => l.map(m => m.san)
    assert.ok(sans(f.mine.checks).includes("Qxf7#")); assert.ok(sans(f.theirs.captures).includes("Nxh5"))
})
test("the blunder check never locks the board: he can move without ticking anything", () => {
    const js = readFileSync(new URL("../app/js/main.js", import.meta.url), "utf8")
    const start = js.slice(js.indexOf("async function start("), js.indexOf("const ask ="))
    assert.match(start, /if \(mine === turn\) ask\(\)/)
    assert.doesNotMatch(js, /unlocked/)
})
test("move dots are off until he switches them on", () => {
    assert.equal(dotsOn({}), false); assert.equal(dotsOn({dots: false}), false); assert.equal(dotsOn({dots: true}), true)
})
test("threats: Nd5 hits the queen in his Vienna game, but a move that just hangs the piece isn't one", () => {
    const f = forcing("r1b1k1nr/ppp1q2p/2np1pp1/2b1p3/2B1P3/2NP1Q2/PPP1NPPP/R1B1K2R w KQkq - 1 8")
    assert.equal(f.mine.threats.find(m => m.san === "Nd5").hits, "queen on e7")
    assert.ok(!f.mine.threats.some(m => m.san === "Bg5" ))       // f6 pawn takes it
    assert.ok(f.theirs.threats.some(m => m.san === "Nd4" || m.san === "Bg4"))
})
test("in check there is no 'theirs' list", () => {
    assert.equal(forcing("4k3/8/8/8/8/8/4r3/4K3 w - - 0 1").theirs, null)
})
test("eval text", () => {
    assert.equal(evalText(134), "+1.3"); assert.equal(evalText(-50), "−0.5"); assert.equal(evalText(9997), "you mate in 3")
    assert.equal(evalText(-9998), "you get mated in 2"); assert.equal(evalText(0), "0.0")
})

test("each player's copy keeps its own progress", () => {
    assert.equal(playerOf("/"), ""); assert.equal(playerOf("/index.html"), "")
    assert.equal(playerOf("/p/Some_Player/"), "some_player"); assert.equal(playerOf("/p/x-1/index.html"), "x-1")
    assert.equal(playerOf("/p/"), ""); assert.equal(playerOf(undefined), "")
})

test("the board's pictures come with the app, never as a separate download", async () => {
    // Regression: on a phone one dropped download left every board without pieces, with no error and no retry.
    const {readFileSync, readdirSync} = await import("node:fs"), dir = "app/vendor/cm-chessboard/"
    const {addPictures} = await import("../app/js/pictures.js"), page = {}
    const doc = {getElementById: id => page[id] || null, createElement: () => ({style: {}, setAttribute() {}}), body: {appendChild: n => { page[n.id] = n }}}
    addPictures(doc)
    const first = {...page}
    addPictures(doc)
    assert.ok(Object.keys(first).every(id => page[id] === first[id]), "added once")
    const code = readdirSync(dir + "src", {recursive: true}).filter(f => f.endsWith(".js")).map(f => readFileSync(dir + "src/" + f, "utf8")).join("\n")
    const wanted = [...code.matchAll(/cacheSpriteToDiv\("([^"]+)"/g)].map(m => m[1]).sort()
    assert.equal(wanted.length, 3)
    assert.deepEqual(Object.keys(page).sort(), wanted)
    for (const [id, f] of [["cm-chessboard-sprite", "pieces/staunty.svg"], ["cm-chessboard-markers", "extensions/markers/markers.svg"], ["cm-chessboard-arrows", "extensions/arrows/arrows.svg"]])
        assert.equal(page[id].innerHTML, readFileSync(`${dir}assets/${f}`, "utf8"), `${f}: run tools/build_pictures.py`)
    for (const p of ["wk", "wq", "wr", "wb", "wn", "wp", "bk", "bq", "br", "bb", "bn", "bp"]) assert.ok(page["cm-chessboard-sprite"].innerHTML.includes(`id="${p}"`), p)
})
