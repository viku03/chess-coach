import {Chess} from "../vendor/chess.js/chess.js"
import {Board} from "./board.js"
import {Engine} from "./engine.js"
import {toMove, evalText} from "./puzzle.js"
import {record} from "./store.js"
import {isDue} from "./srs.js"
import {outcome, decisive, slipped, nextEnding, HOLD_MOVES} from "./playout.js"
import {sideList, markRow} from "./side.js"
import {$, el, colour, state, change, sayIn} from "./ui.js"

let list = [], board, engine = null, cur = null, turn = 0

export async function loadEndings() {
    const r = await fetch("data/endings.json", {cache: "no-cache"})
    if (!r.ok) throw new Error(r.status)
    const d = await r.json()
    list = [...d.essentials, ...d.own]
}
export const endingsReady = () => list.length > 0
export const endingIds = () => list.map(e => e.id)

const say = (...a) => sayIn($("e-message"), ...a)
const buttons = (...on) => { for (const id of ["e-next", "e-back", "e-on", "e-hint", "e-restart"]) $(id).hidden = !on.includes(id) }
const date = e => new Date(e.game_end * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"})
const title = e => e.name || `${date(e)}, ${e.goal}: ${e.kind.toLowerCase()}`
const task = e => e.goal === "hold" ? `Hold the draw as ${colour(e.side)}. ${HOLD_MOVES} safe moves is enough.`
    : e.mate ? `Give checkmate as ${colour(e.side)}.` : `Win this as ${colour(e.side)}.`

function counts() {
    const p = state.progress, now = Date.now()
    const clean = list.filter(e => p.seen[e.id] === 1).length
    const row = e => markRow({state: p.seen[e.id] === 1 ? "done" : e.id in p.seen ? "missed" : "left", parts: [title(e)], onclick: () => start(e), current: cur && cur.e === e})
    sideList($("e-side"), {title: "Endings", done: clean, total: list.length, text: `${clean} of ${list.length} done cleanly, ${list.filter(e => isDue(p.cards[e.id], now)).length} due for another try.`,
        groups: [{name: "Essentials", rows: list.filter(e => e.name).map(row)}, {name: "From your games", rows: list.filter(e => !e.name).map(row)}]})
    for (const o of $("e-pick").options) {
        const e = list.find(x => x.id === o.value)
        if (e) o.textContent = (p.seen[e.id] === 1 ? "✓ " : "") + title(e)
    }
}

async function start(e) {
    const mine = ++turn
    cur = {e, chess: new Chess(e.fen), moves: [], cps: [], slips: 0, warned: false, recorded: false, hinted: false}
    $("e-pick").value = e.id
    counts()
    board.lock()
    buttons()
    say("", title(e), "Loading the engine…")
    $("e-context").replaceChildren()
    await board.show(e.fen, e.side, e.last_uci, false)
    try {
        engine ||= new Engine()
        await engine.ready
    } catch {
        engine = null
        return mine === turn && say("bad", "The engine didn't load", "Reload the page to try again.")
    }
    if (mine !== turn) return
    say("", title(e), task(e), e.game_end && (e.goal === "win" ? `You were ${evalText(e.cp)} here and ${e.result === "D" ? "drew" : "lost"}.` : "It was level here and you lost."))
    ask()
}

function ask() {
    buttons("e-hint", "e-restart")
    board.ask(cur.chess.fen(), onMove)
}

function result(ok) {
    if (cur.recorded) return
    cur.recorded = true
    change(p => record(p, cur.e.id, ok, Date.now()))
    counts()
}

async function onMove(uci) {
    const mine = turn, {e, chess} = cur
    chess.move(toMove(uci))
    cur.moves.push(uci)
    buttons("e-restart")
    await board.show(chess.fen(), e.side, uci)
    if (mine !== turn) return
    const over = outcome(e, chess, 0, 0, 0)
    if (over) return finish(over)
    let r
    try { r = await engine.search(e.fen, cur.moves) } catch { return say("bad", "The engine stopped", "Reload the page to carry on.") }
    if (mine !== turn) return
    const cp = -r.cp
    cur.cps.push(cp)
    cur.reply = r.uci
    if (!cur.warned && slipped(e, cp)) {
        result(false)
        cur.slips++
        const san = chess.history().at(-1), before = cur.cps.at(-2) ?? e.cp
        say("bad", `${san} lets ${e.goal === "win" ? "the win" : "the draw"} slip`,
            `The eval ${before === undefined ? "is now" : `went from ${evalText(before)} to`} ${evalText(cp)}. The engine's answer is the red arrow.`)
        board.arrow(r.uci, false)
        return buttons("e-back", "e-on", "e-restart")
    }
    answer()
}

async function answer() {
    const mine = turn, {e, chess, cps} = cur, cp = cps.at(-1)
    const san = chess.move(toMove(cur.reply)).san
    cur.moves.push(cur.reply)
    buttons("e-restart")
    await board.show(chess.fen(), e.side, cur.reply)
    if (mine !== turn) return
    let streak = 0
    while (streak < cps.length && decisive(cps.at(-1 - streak))) streak++
    const over = outcome(e, chess, cp, streak, cps.length)
    if (over) return finish(over)
    say("", `${san}`, task(e), e.goal === "hold" ? `${cps.length} of ${HOLD_MOVES} moves held.` : null)
    ask()
}

async function takeBack() {
    const mine = ++turn
    cur.chess.undo()
    cur.moves.pop()
    cur.cps.pop()
    await board.show(cur.chess.fen(), cur.e.side, cur.moves.at(-1) || cur.e.last_uci)
    if (mine !== turn) return
    say("", "Try another move", task(cur.e))
    ask()
}

async function hint() {
    const mine = ++turn
    board.lock()
    buttons("e-restart")
    result(false)
    cur.hinted = true
    const r = await engine.search(cur.e.fen, cur.moves, 800).catch(() => null)
    if (mine !== turn) return
    if (r && r.uci) board.arrow(r.uci, true)
    ask()
}

function finish(how) {
    const {e, chess} = cur, clean = how === "done" && !cur.slips && !cur.hinted
    board.lock()
    result(clean)
    const end = chess.isCheckmate() ? "Checkmate." : chess.isStalemate() ? "Stalemate." : chess.isThreefoldRepetition() ? "Draw by repetition."
        : chess.isInsufficientMaterial() ? "Draw, not enough material left." : chess.isDraw() ? "Draw by the 50-move rule."
            : e.goal === "win" ? "The position is completely winning now, so that counts." : "You've held it long enough, so that counts."
    say(how === "done" ? "good" : "bad", how === "done" ? (clean ? "Done, cleanly" : "Done, with help") : e.goal === "win" ? "The win got away" : "That one was lost",
        end, clean ? null : "It'll come back for another try.")
    if (e.game_end) {
        const dl = el("dl")
        for (const [k, v] of [["Your game", `${date(e)}, ${e.me} vs ${e.opp}`], ["Opening", e.opening_name.replaceAll("-", " ")], ["You played", `${e.move_no}${e.side === "w" ? "." : "..."} ${e.played}`]])
            dl.append(el("dt", {textContent: k}), el("dd", {textContent: v}))
        $("e-context").replaceChildren(dl)
    }
    buttons("e-next", "e-restart")
    $("e-next").focus({preventScroll: true})
}

function next() {
    const e = nextEnding(list, state.progress, Date.now(), cur && cur.e.id)
    if (e) return start(e)
    turn++
    board.lock()
    buttons()
    say("good", "All endings played", "Pick any of them above to play it again. Missed ones come back when they're due.")
}

export function openPlayout() {
    if (board) return counts()
    board = new Board($("e-board"))
    const group = (label, es) => el("optgroup", {label}, ...es.map(e => el("option", {value: e.id, textContent: title(e)})))
    $("e-pick").append(group("Essentials", list.filter(e => e.name)), group("From your games", list.filter(e => !e.name)))
    $("e-pick").onchange = ev => start(list.find(e => e.id === ev.target.value))
    $("e-next").onclick = next
    $("e-back").onclick = takeBack
    $("e-on").onclick = () => { cur.warned = true; answer() }
    $("e-hint").onclick = hint
    $("e-restart").onclick = () => start(cur.e)
    counts()
    next()
}
