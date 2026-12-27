// The coordinate drill screen: a square's name is shown, he clicks it on an empty board.
import {Board} from "./board.js"
import {$, colour, wait, state, change, saveSettings, sayIn} from "./ui.js"
import {ROUND, isSquare, sideAt, pickSquare, recordSquare, lastRound, squaresKnown} from "./squares.js"
import {sideList, countRow} from "./side.js"
import {dayStart} from "./today.js"

const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1"
let board = null, want = null, side = "w", turn = 0

const doneToday = () => state.progress.log.filter(e => isSquare(e[1]) && e[0] >= dayStart(Date.now())).length
const showEdge = on => $("s-board").classList.toggle("no-edge", !on)

function counts() {
    const [w, b] = ["w", "b"].map(s => squaresKnown(state.progress, s))
    sideList($("s-side"), {title: "Squares you know", done: w + b, total: 128, text: `${w + b} of 128 (64 from each side) right the last time you were asked.`,
        groups: [{rows: [countRow({name: "From White's side", done: w, total: 64}), countRow({name: "From Black's side", done: b, total: 64})]}]})
}

async function ask() {
    const mine = ++turn, done = doneToday()
    want = null
    side = sideAt(done)
    $("s-next").hidden = true
    await board.show(EMPTY, side, null, false)
    if (mine !== turn) return
    want = pickSquare(state.progress, side)
    sayIn($("s-message"), "", want, `Click this square. You're looking from ${colour(side)}'s side.`)
    $("s-count").textContent = `${done % ROUND + 1} of ${ROUND}`
}

async function onSquare(square) {
    if (!want || !square) return
    const mine = turn, asked = want, ok = square === asked
    want = null
    change(p => recordSquare(p, side, asked, ok, Date.now()))
    counts()
    board.mark(asked, true)
    if (!ok) board.mark(square, false)
    sayIn($("s-message"), ok ? "good" : "bad", ok ? `Yes, ${asked}` : `That's ${square}`, !ok && `${asked} is the one marked in green.`)
    await wait(ok ? 350 : 1800)
    if (mine !== turn) return
    doneToday() % ROUND ? ask() : finish()
}

function finish() {
    turn++
    want = null
    const {right, missed} = lastRound(state.progress.log)
    sayIn($("s-message"), "", `${right} of ${ROUND} right`,
        missed.length ? `Look at these again: ${missed.join(", ")}. They'll come up more often.` : "No misses.")
    $("s-count").textContent = ""
    $("s-next").hidden = false
}

export function openSquares() {
    if (!board) {
        board = new Board($("s-board"))
        board.onSquare(onSquare)
        const on = !!state.progress.settings.edge
        $("s-edge").checked = on
        showEdge(on)
        $("s-edge").onchange = e => { saveSettings({edge: e.target.checked}); showEdge(e.target.checked) }
        $("s-next").onclick = ask
    }
    counts()
    const done = doneToday()
    if (done && done % ROUND === 0) { board.show(EMPTY, side, null, false); finish() }
    else ask()
}
