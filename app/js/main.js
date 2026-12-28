import {save, record, merge, validate, playerOf, dotsOn} from "./store.js"
import {isDue} from "./srs.js"
import {PuzzleRun, forcing, matches, pickNext, evalText} from "./puzzle.js"
import {Board} from "./board.js"
import {$, el, wait, colour, state, change, saveSettings, sayIn} from "./ui.js"
import {loadTactics, openTactics, setOwn, summary, tacticIds, tacticsReady} from "./tacticsview.js"
import {loadEndings, openPlayout, endingsReady, endingIds} from "./playview.js"
import {loadDashboard, openDashboard, dashboardReady} from "./dashview.js"
import {sideList, countRow} from "./side.js"
import {getData} from "./data.js"
import {steps} from "./today.js"
import {openSquares} from "./squaresview.js"
import {loadRep, openRep, ready, repIds, sectionTallies} from "./repview.js"

// Another player's copy (/p/<username>/) says whose it is.
const who = globalThis.CHESS_ONLINE?.username || playerOf(location.pathname)
if (who) { document.title = `Chess Coach: ${who}`; document.querySelector("header h1").textContent = `Chess Coach: ${who}` }

let puzzles = []
let board, run = null, why = "", recorded = false, turn = 0
const filter = () => state.progress.settings.filter || {}
const checkMode = () => !!state.progress.settings.check

// ------------------------------------------------------------ puzzle screen
const say = (...a) => sayIn($("message"), ...a)
const buttons = (...on) => { for (const id of ["next", "reveal", "again"]) $(id).hidden = !on.includes(id) }

async function start(p, reason) {
    const mine = ++turn
    run = new PuzzleRun(p)
    why = reason
    recorded = reason === "again"       // a replay doesn't count
    $("context").replaceChildren()
    buttons("reveal")
    board.lock()
    say("", `${colour(p.side)} to move`,
        reason === "review" ? "You missed this one before. Find the best move." : "This is from one of your games. Find the move you missed.")
    resetChecklist()
    await board.show(p.fen, p.side, p.last_uci, false)
    if (mine === turn) ask()
}

// The checklist is help, never a gate: the board always takes a move.
function resetChecklist() {
    $("checklist").reset()
    $("found").textContent = ""
    $("checklist").hidden = !checkMode()
}

const ask = () => board.ask(run.chess.fen(), onMove)

function result(ok) {
    if (recorded) return
    recorded = true
    change(p => record(p, run.p.id, ok, Date.now()))
    counts()
}

async function onMove(uci) {
    const mine = turn, p = run.p
    const r = run.try(uci)
    if (r === "done") {
        result(!run.failed)
        await board.show(run.chess.fen(), p.side, uci)
        if (mine !== turn) return
        return finish(run.failed ? "Solved, after a miss" : "Solved", "good")
    }
    if (r === "right") {
        await board.show(run.chess.fen(), p.side, uci)
        await wait(350)
        if (mine !== turn) return
        const san = run.reply()
        await board.show(run.chess.fen(), p.side, run.last)
        if (mine !== turn) return
        say("good", "Right, keep going", `They answer ${san}. What now?`)
        resetChecklist()
        return ask()
    }
    result(false)
    const fen = run.chess.fen()
    if (r === "played") say("bad", `${p.played} is what you played`,
        p.refutation && el("p", {className: "line", textContent: `It runs into ${p.refutation} (${evalText(p.played_cp)}).`}), "Try again.")
    else if (r === "second") say("bad", `${p.second} is only second best`, `It leaves you at ${evalText(p.second_cp)}. There's something clearly better.`)
    else say("bad", "Not that one", "Try again, or show the solution.")
    await wait(650)
    if (mine !== turn) return
    await board.show(fen, p.side, run.last)
    if (mine === turn) ask()
}

async function reveal() {
    const mine = ++turn, p = run.p
    board.lock()
    $("checklist").hidden = true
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

const ENDINGS = {
    checkmated: ["by checkmate", "by checkmate"], resigned: ["by resignation", "by resignation"], timeout: ["on time", "on time"],
    abandoned: ["they abandoned it", "you abandoned it"], repetition: "by repetition", agreed: "by agreement", stalemate: "by stalemate",
    insufficient: "not enough material", "50move": "by the 50-move rule", timevsinsufficient: "time against not enough material"
}

function ending(p) {
    const e = ENDINGS[p.how]
    const how = Array.isArray(e) ? e[p.result === "W" ? 0 : 1] : e
    return {W: "You won", D: "You drew", L: "You lost"}[p.result] + (how ? `, ${how}` : "")
}

const clock = p => {
    if (p.clock === undefined) return null
    if (p.clock_exact) return `${Math.floor(p.clock / 60)}:${String(p.clock % 60).padStart(2, "0")}`
    const m = Math.floor(p.clock / 60)
    return m ? `About ${m} min` : "Under a minute"
}

function finish(title, tone) {
    const p = run.p
    board.lock()
    $("checklist").hidden = true
    say(tone, title, el("p", {className: "line", textContent: `${p.pv} (${evalText(p.best_cp)})`}))
    const rows = [
        ["You played", `${p.played}${p.refutation ? `, then ${p.refutation}` : ""} (${evalText(p.played_cp)})`],
        ["Opening", p.opening_name.replaceAll("-", " ") || p.family_name],
        ["When", `Move ${p.move_no}, ${new Date(p.game_end * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"})}`],
        ["Clock left", clock(p)],
        ["Game", `${ending(p)} (${p.me} vs ${p.opp})`],
        p.times > 1 && ["Seen", `You went wrong in this position in ${p.times} games`]
    ]
    const dl = el("dl")
    for (const r of rows) if (r && r[1]) dl.append(el("dt", {textContent: r[0]}), el("dd", {textContent: r[1]}))
    if (p.url && p.url.startsWith("https://www.chess.com/"))
        dl.append(el("dt", {textContent: "Link"}), el("dd", {}, el("a", {href: p.url, target: "_blank", rel: "noopener", textContent: "Open the game"})))
    $("context").replaceChildren(dl)
    buttons("next", "again")
    $("next").focus({preventScroll: true})
}

function next() {
    const n = pickNext(puzzles, state.progress, filter(), Date.now(), run && run.p.id)
    if (n) return start(n.puzzle, n.why)
    turn++
    run = null
    board.lock()
    $("context").replaceChildren()
    $("checklist").hidden = true
    buttons()
    const any = puzzles.some(p => matches(p, filter()))
    say("", any ? "Nothing left here for now" : "No puzzles match", any
        ? "You've done every puzzle in this filter. Missed ones come back when they're due."
        : "Change the filters below to see more.")
}

function counts() {
    const now = Date.now(), pool = puzzles.filter(p => matches(p, filter()))
    const due = pool.filter(p => isDue(state.progress.cards[p.id], now)).length
    const fresh = pool.filter(p => !(p.id in state.progress.seen)).length
    $("filter-count").textContent = `(${fresh} new, ${due} to review)`
    const tried = l => l.filter(p => p.id in state.progress.seen).length, all = new Map(puzzles.map(p => [p.family, p.family_name]))
    const row = (key, value, name) => {
        const l = puzzles.filter(p => p[key] === value), current = filter()[key] === value
        return countRow({name, done: tried(l), total: l.length, current, onclick: () => { const f = $("f-" + key); f.value = current ? "" : value; f.dispatchEvent(new Event("change", {bubbles: true})) }})
    }
    sideList($("b-side"), {title: "Blunders tried", done: tried(pool), total: pool.length, text: `${tried(pool)} of ${pool.length}, ${due} to review.`, groups: [
        {name: "By phase", rows: [["opening", "Opening"], ["middlegame", "Middlegame"], ["late", "Late"]].map(([id, name]) => row("phase", id, name))},
        {name: "By opening", rows: [...all].sort((a, b) => b[0].localeCompare(a[0])).map(([id, name]) => row("family", id, name))}]})
}

// Ticking a box draws every move of that kind, so he can compare it with what he spotted.
function showFound(box) {
    const {name, value, checked} = box
    if (!checked) {
        board.arrows([])
        $("found").textContent = ""
    } else {
        const all = forcing(run.chess.fen())[name], moves = all && all[value]
        board.arrows(moves || [], name === "mine")
        const what = `${name === "mine" ? "Your" : "Their"} ${value}`
        $("found").textContent = !all ? "You're in check, so they can't move first. Deal with the check."
            : !moves.length ? `${what}: none.`
                : `${what} (${moves.length}): ${moves.map(m => m.hits ? `${m.san} hits the ${m.hits}` : m.san).join(", ")}.`
    }
}

let setMode = null
function setupPuzzles() {
    const fams = new Map(puzzles.map(p => [p.family, p.family_name]))
    for (const [id, name] of [...fams].sort((a, b) => b[0].localeCompare(a[0])))
        $("f-family").append(el("option", {value: id, textContent: `${name} (${puzzles.filter(p => p.family === id).length})`}))
    const f = filter()
    $("f-phase").value = f.phase || ""
    $("f-family").value = fams.has(f.family) ? f.family : ""
    $("f-side").value = f.side || ""
    $("f-missed").checked = !!f.missed
    $("filters").onchange = () => {
        saveSettings({filter: {phase: $("f-phase").value, family: $("f-family").value, side: $("f-side").value, missed: $("f-missed").checked}})
        counts()
        if (!run || !matches(run.p, filter())) next()
    }
    const mode = on => {
        saveSettings({check: on})
        $("mode-normal").setAttribute("aria-pressed", !on)
        $("mode-check").setAttribute("aria-pressed", on)
    }
    setMode = mode
    mode(checkMode())
    $("mode-normal").onclick = () => { mode(false); run && !run.done && !recorded ? start(run.p, why) : next() }
    $("mode-check").onclick = () => { mode(true); run && !run.done && !recorded ? start(run.p, why) : next() }
    $("checklist").onsubmit = e => e.preventDefault()
    $("checklist").onchange = e => showFound(e.target)
    $("next").onclick = next
    $("reveal").onclick = reveal
    $("again").onclick = () => start(run.p, "again")
}

// ------------------------------------------------------------ daily session
const PLACE = {squares: "squares", learn: "openings", review: "openings", blunders: "puzzles", middlegame: "middlegame", endgame: "endgame"}
const NAME = {squares: "squares", learn: "learn moves", review: "review moves", blunders: "blunder check", middlegame: "middlegame", endgame: "endgame"}
let ids = null, goMode = null, inSession = null      // inSession: the step he's on

function plan() {
    ids ||= {openings: ready() ? repIds() : new Set(), blunders: new Set(puzzles.map(p => p.id)),
        middlegame: tacticsReady() ? tacticIds("middlegame") : new Set(), endgame: new Set([...(tacticsReady() ? tacticIds("endgame") : []), ...endingIds()])}
    return steps(state.progress, ids, Date.now())
}

function go(id) {
    inSession = id
    goMode = id
    const hash = "#" + PLACE[id]
    if (location.hash === hash) route()
    else location.hash = hash
}

function showToday() {
    const list = plan(), next = list.find(s => !s.complete), started = list.some(s => s.done)
    $("today-title").textContent = next ? "Today's session" : "Done for today"
    $("today-lead").textContent = next ? "About 45 minutes across all three phases. Stop any time and carry on later."
        : "Every step is finished. Now play one slow game, and find your first mistake before you turn on an engine."
    $("steps").replaceChildren(...list.map(s => el("li", {}, el("a", {href: "#" + PLACE[s.id], className: s.complete ? "done" : "", onclick: e => { e.preventDefault(); go(s.id) }},
        el("span", {textContent: s.label}),
        el("div", {className: "bar"}, el("i", {style: `width:${s.goal ? Math.min(100, 100 * s.done / s.goal) : 100}%`})),
        el("span", {textContent: s.goal ? `${s.done} / ${s.goal}` : "None due"})))))
    $("today-go").hidden = !next
    $("today-go").textContent = started ? "Carry on" : "Start"
    $("today-go").onclick = () => go(next.id)
    showProgress()
}

// The strip under the header while a session step is open.
function showSession(view) {
    const at = view === "playout" ? "endgame" : view       // play-outs count towards the endgame step
    if (view === "today" || (inSession && PLACE[inSession] !== at)) inSession = null
    $("session").hidden = !inSession
    if (!inSession) return
    const list = plan(), s = list.find(x => x.id === inSession), next = list.find(x => !x.complete)
    $("session-text").textContent = s.complete ? `Today: ${NAME[s.id]} done` : `Today: ${NAME[s.id]}, ${s.done} of ${s.goal}`
    const link = $("session-next")
    link.textContent = !s.complete ? "Back to today" : next ? `Next: ${NAME[next.id]}` : "All done, see today"
    link.href = s.complete && next ? "#" + PLACE[next.id] : "#today"
    link.onclick = e => { if (s.complete && next) { e.preventDefault(); go(next.id) } }
}

// ------------------------------------------------------------ progress screen
function showProgress() {
    const now = Date.now(), log = state.progress.log
    const isPuzzle = new Set(puzzles.map(p => p.id))
    const tries = log.filter(e => isPuzzle.has(e[1])), moves = log.filter(e => e[1][0] === "r")
    const rate = l => l.length ? Math.round(100 * l.filter(e => e[2]).length / l.length) + "%" : "–"
    const day = t => new Date(t).toDateString()
    const days = new Set(log.map(e => day(e[0])))
    let streak = 0
    const d = new Date()
    if (!days.has(day(d))) d.setDate(d.getDate() - 1)      // today still counts as open
    while (days.has(day(d))) { streak++; d.setDate(d.getDate() - 1) }
    const items = [
        ["My blunders tried", `${puzzles.filter(p => p.id in state.progress.seen).length} / ${puzzles.length}`],
        ["Solved first try", rate(tries)],
        ["Blunders to review", puzzles.filter(p => isDue(state.progress.cards[p.id], now)).length],
        ["Opening moves right", rate(moves)],
        ["Day streak", streak]
    ]
    $("stats").replaceChildren(...items.map(([k, v]) => el("div", {}, el("dt", {textContent: k}), el("dd", {textContent: v}))))
    if (tacticsReady()) $("levels").replaceChildren(...["middlegame", "endgame"].map(summary).map(s => el("p", {},
        el("strong", {textContent: s.tried ? `${s.name} level ${s.level}` : `${s.name}: not started`}),
        s.tried ? `, ${s.tried} puzzle${s.tried > 1 ? "s" : ""} tried. ` : "",
        s.weak.length ? `Weakest: ${s.weak.map(([n, t]) => `${n} ${t.right}/${t.tried}`).join(", ")}.` : "")))
    if (!ready()) return $("sections").replaceChildren(el("p", {textContent: "The repertoire isn't loaded."}))
    $("sections").replaceChildren(...sectionTallies(now).map(({name, t}) => {
        const all = t.new + t.due + t.known, pct = n => `width:${100 * n / all}%`
        return el("div", {className: "sec"}, el("span", {textContent: name}),
            el("div", {className: "bar"}, el("i", {style: pct(t.known)}), el("i", {style: pct(t.due)})),
            el("span", {className: "soft", textContent: `${t.known} known, ${t.due} due of ${all}`}))
    }))
}

$("dots").checked = dotsOn(state.progress.settings)
$("dots").onchange = e => saveSettings({dots: e.target.checked})

$("export").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state.progress)], {type: "application/json"}))
    const d = new Date()
    const name = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-")
    el("a", {href: url, download: `chess-coach-progress-${name}.json`}).click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
}
$("import").onclick = () => $("import-file").click()
$("import-file").onchange = async e => {
    const file = e.target.files[0]
    e.target.value = ""
    if (!file) return
    try {
        const before = state.progress.log.length
        state.progress = merge(state.progress, validate(JSON.parse(await file.text())))
        save(state.progress)
        showToday()
        $("import-result").textContent = `Imported. ${state.progress.log.length - before} new attempts added.`
    } catch (err) {
        $("import-result").textContent = err instanceof SyntaxError ? "That file isn't valid JSON." : err.message
    }
}

// ------------------------------------------------------------ start
const TRAINERS = ["openings", "middlegame", "endgame", "playout", "puzzles"]
const VIEWS = globalThis.CHESS_ONLINE?.demo ? TRAINERS : ["today", "squares", "games", ...TRAINERS]      // the demo skips the daily session
let puzzlesOpen = false

function route() {
    const want = location.hash.slice(1), view = VIEWS.includes(want) ? want : VIEWS[0]
    const section = view === "middlegame" || view === "endgame" ? "tactics" : view
    for (const v of ["today", "squares", "games", "openings", "tactics", "playout", "puzzles"]) $("view-" + v).hidden = v !== section
    for (const t of document.querySelectorAll(".endgame-tabs")) t.hidden = view === "middlegame"
    for (const a of document.querySelectorAll("nav a, .links a"))
        a.hash === "#" + view || (a.closest("nav") && a.hash === {playout: "#endgame", games: "#today", squares: "#today"}[view]) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")
    if (view === "today") showToday()
    if (view === "squares") openSquares()
    if (view === "games") {
        if (dashboardReady()) openDashboard()
        else $("d-asof").textContent = "Couldn't load your game stats. " + HELP
    }
    showSession(view)
    if (view === "openings") {
        if (ready()) openRep(goMode)
        else sayIn($("r-message"), "bad", "Couldn't load the repertoire", HELP)
    }
    if (section === "tactics") {
        if (tacticsReady()) openTactics(view)
        else sayIn($("t-message"), "bad", "Couldn't load the puzzles", HELP)
    }
    if (view === "playout") {
        if (endingsReady()) openPlayout()
        else sayIn($("e-message"), "bad", "Couldn't load the endings", HELP)
    }
    if (view === "puzzles") {
        openPuzzles()
        if (goMode === "blunders" && setMode && !checkMode()) $("mode-check").click()
    }
    goMode = null
}

const HELP = globalThis.CHESS_ONLINE ? "It isn't in your trainer. Ask whoever built it." : "Run tools/build_app_data.py, then open the app through serve.py rather than as a file."

// Boards are created on first visit, because they need a visible container to size themselves.
function openPuzzles() {
    if (puzzlesOpen) return counts()
    if (!puzzles.length) { buttons(); return say("bad", "Couldn't load the puzzles", HELP) }
    puzzlesOpen = true
    board = new Board($("board"))
    setupPuzzles()
    counts()
    next()
}

// Nothing is built for "/" itself: ask which player's copy to open.
function welcome() {
    document.querySelector("nav").hidden = true
    $("view-welcome").hidden = false
    $("welcome-name").focus()
    $("welcome-form").onsubmit = async e => {
        e.preventDefault()
        const name = $("welcome-name").value.trim().toLowerCase(), url = `/p/${encodeURIComponent(name)}/`
        const found = playerOf(url) === name && (await fetch(url).catch(() => ({}))).ok
        if (found) location.href = url
        else $("welcome-error").textContent = `There's no trainer for ${name} yet. Check the spelling, or build it with: bash setup.sh ${name} --quick`
    }
}

async function main() {
    const get = async () => {
        puzzles = (await getData("puzzles")).puzzles
        setOwn(puzzles)
    }
    await Promise.allSettled([get(), loadRep(), loadTactics(), loadEndings(), loadDashboard()])
    if (!who && !puzzles.length && !ready() && !dashboardReady()) return welcome()
    addEventListener("hashchange", route)
    addEventListener("progress", () => showSession(location.hash.slice(1)))
    route()
}
main()
