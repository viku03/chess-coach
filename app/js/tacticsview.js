import {Board} from "./board.js"
import {PuzzleRun, evalText} from "./puzzle.js"
import {record} from "./store.js"
import {isDue} from "./srs.js"
import {firstTries, level, themeStats, weakest, pickTactic} from "./tactics.js"
import {sideList, countRow} from "./side.js"
import {$, el, wait, colour, state, change, saveSettings, sayIn} from "./ui.js"

const OWN_SHARE = 0.2       // middlegame: how often one of his own blunders comes up
const TITLE = {middlegame: "Middlegame", endgame: "Endgame"}
let data = null, own = [], board, phase = null, run = null, why = "", recorded = false, turn = 0, theme = {}

export async function loadTactics() {
    const r = await fetch("data/tactics.json", {cache: "no-cache"})
    if (!r.ok) throw new Error(r.status)
    data = await r.json()
}
export const tacticIds = ph => new Set(data[ph].map(p => p.id))
export const tacticsReady = () => !!data
export const setOwn = puzzles => { own = puzzles.filter(p => p.phase === "middlegame") }
export const summary = ph => {
    const tries = firstTries(data[ph], state.progress.log)
    return {name: TITLE[ph], tried: tries.length, level: level(tries), weak: weakest(themeStats(data.themes[ph], tries)).slice(0, 5)}
}

const say = (...a) => sayIn($("t-message"), ...a)
const buttons = (...on) => { for (const id of ["t-next", "t-reveal", "t-again"]) $(id).hidden = !on.includes(id) }

function counts() {
    const now = Date.now(), p = state.progress, all = data[phase], of = t => all.filter(x => !t || x.themes.includes(t))
    const tried = l => l.filter(x => x.id in p.seen).length, pool = of(theme[phase]), s = summary(phase)
    $("t-counts").textContent = `Your ${TITLE[phase].toLowerCase()} level: ${s.tried < 10 ? `${s.level} (still settling)` : s.level}.`
    const row = (name, t) => countRow({name, done: tried(of(t)), total: of(t).length, onclick: () => pickTheme(t), current: theme[phase] === t})
    sideList($("t-side"), {title: "Puzzles tried", done: tried(pool), total: pool.length,
        text: `${tried(pool).toLocaleString()} of ${pool.length.toLocaleString()}${theme[phase] ? ` in ${theme[phase]}` : ""}, ${pool.filter(x => isDue(p.cards[x.id], now)).length} to review.`,
        groups: [{rows: [row("All themes, mixed", ""), ...data.themes[phase].map(t => row(t, t))]}]})
}

function pickTheme(t) {
    $("t-theme").value = theme[phase] = t
    saveSettings({theme: {...theme}})
    counts()
    next()
}

function choose() {
    const now = Date.now(), p = state.progress, avoid = run && run.p.id
    if (phase === "middlegame" && !theme[phase] && Math.random() < OWN_SHARE) {
        const fresh = own.filter(x => x.id !== avoid && !(x.id in p.seen)).sort((a, b) => b.game_end - a.game_end)
        if (fresh.length) return {puzzle: fresh[0], why: "own"}
    }
    return pickTactic(data[phase], data.themes[phase], p, theme[phase], now, Math.random, avoid)
}

async function start(p, reason) {
    const mine = ++turn
    run = new PuzzleRun(p)
    why = reason
    recorded = reason === "again"
    $("t-context").replaceChildren()
    buttons("t-reveal")
    board.lock()
    say("", `${colour(p.side)} to move`, reason === "review" ? "You missed this one before." : reason === "own" ? "This one is from your own game. Find the move you missed." : "Find the best move.")
    await board.show(p.fen, p.side, p.last_uci, false)
    if (mine === turn) ask()
}

const ask = () => board.ask(run.chess.fen(), onMove)

function result(ok) {
    if (recorded) return
    recorded = true
    change(p => record(p, run.p.id, ok, Date.now()))
    counts()
}

async function onMove(uci) {
    const mine = turn, p = run.p, r = run.try(uci)
    if (r === "done") {
        result(!run.failed)
        await board.show(run.chess.fen(), p.side, uci)
        if (mine === turn) finish(run.failed ? "Solved, after a miss" : "Solved", "good")
        return
    }
    if (r === "right") {
        await board.show(run.chess.fen(), p.side, uci)
        await wait(350)
        if (mine !== turn) return
        const san = run.reply()
        await board.show(run.chess.fen(), p.side, run.last)
        if (mine !== turn) return
        say("good", "Right, keep going", `They answer ${san}. What now?`)
        return ask()
    }
    result(false)
    say("bad", r === "played" ? "That's what you played in the game" : "Not that one", "Try again, or show the solution.")
    await wait(650)
    if (mine !== turn) return
    await board.show(run.chess.fen(), p.side, run.last)
    if (mine === turn) ask()
}

async function reveal() {
    const mine = ++turn, p = run.p
    board.lock()
    result(false)
    buttons()
    while (run.i < p.solution.length) {
        run.reply()
        await board.show(run.chess.fen(), p.side, run.last)
        await wait(600)
        if (mine !== turn) return
    }
    finish("Solution", "")
}

function finish(title, tone) {
    const p = run.p
    board.lock()
    say(tone, title, el("p", {className: "line", textContent: p.solution_san.join(" ")}))
    const rows = p.themes
        ? [["Themes", p.themes.join(", ")], ["Rating", p.rating], ["Source", p.url ? el("a", {href: p.url, target: "_blank", rel: "noopener", textContent: "Lichess game"}) : "Lichess"]]
        : [["You played", `${p.played} (${evalText(p.played_cp)})`], ["Best", evalText(p.best_cp)], ["Opening", p.opening_name.replaceAll("-", " ") || p.family_name], ["Move", p.move_no]]
    const dl = el("dl")
    for (const [k, v] of rows) dl.append(el("dt", {textContent: k}), el("dd", {}, typeof v === "number" ? String(v) : v))
    $("t-context").replaceChildren(dl)
    buttons("t-next", "t-again")
    $("t-next").focus({preventScroll: true})
}

function next() {
    const n = choose()
    if (n) return start(n.puzzle, n.why)
    turn++
    run = null
    board.lock()
    $("t-context").replaceChildren()
    buttons()
    say("", "Nothing left here for now", "You've done every puzzle in this theme. Missed ones come back when they're due.")
}

export function openTactics(ph) {
    if (!board) {
        board = new Board($("t-board"))
        theme = {...state.progress.settings.theme}
        $("t-next").onclick = next
        $("t-reveal").onclick = reveal
        $("t-again").onclick = () => start(run.p, "again")
        $("t-theme").onchange = e => pickTheme(e.target.value)
    }
    if (phase === ph) return counts()
    phase = ph
    if (!data.themes[ph].includes(theme[ph])) theme[ph] = ""
    $("t-theme").replaceChildren(el("option", {value: "", textContent: "Mixed, weak themes more often"}), ...data.themes[ph].map(t => el("option", {value: t, textContent: t})))
    $("t-theme").value = theme[ph]
    counts()
    next()
}
