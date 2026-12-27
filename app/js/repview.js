import {Chess} from "../vendor/chess.js/chess.js"
import {Board} from "./board.js"
import {toMove, evalText} from "./puzzle.js"
import {isCard, cards, tally, grade, learn, want, wantRepeat, linesOf, needs, reply, dueCards, status} from "./rep.js"
import {sideList, countRow, markRow} from "./side.js"
import {$, el, wait, colour, state, change, saveSettings, sayIn} from "./ui.js"

const MODES = {learn: "Learn", drill: "Drill", review: "Review due", weak: "Weak spots", repeat: "Repeat known"}
let rep = null, board, turn = 0, mode = "learn", sec = ""
let run = new Map()     // Repeat known: how each move went this round (see wantRepeat)
let cur = null      // {side, nodes, i, need, missed, played}

const say = (tone, title, ...lines) => sayIn($("r-message"), tone, title, ...lines)
const pool = () => cards(rep, sec)
const buttons = (...on) => { for (const id of ["r-next", "r-show"]) $(id).hidden = !on.includes(id) }
const line = path => {
    const s = path ? path.split(" ") : []
    return s.map((m, i) => i % 2 ? m : `${i / 2 + 1}. ${m}`).join(" ")
}

export const ready = () => !!rep
export async function loadRep() {
    const r = await fetch("data/repertoire.json", {cache: "no-cache"})
    if (!r.ok) throw new Error(r.status)
    rep = await r.json()
    return rep
}
export const sectionTallies = now => Object.entries(rep.sections)
    .map(([id, name]) => ({name, t: tally(cards(rep, id), state.progress, now)})).filter(s => s.t.new + s.t.due + s.t.known)

const TITLE = {learn: "What you've learned", drill: "What you've learned", review: "What you've learned", weak: "Your weak spots", repeat: "Lines you know"}
const testing = () => mode !== "learn"       // his moves show as ? in the list, so it never gives an answer away

function lineRow(l) {
    const hide = m => m.mark && testing() && !(mode === "repeat" && m.mark === "done")
    return markRow({state: l.state, parts: l.moves.flatMap((m, i) => [i % 2 ? " " : `${i ? " " : ""}${i / 2 + 1}. `,
        hide(m) ? el("b", {className: m.mark === "missed" ? "miss" : "", title: m.mark === "missed" ? "Missed, coming back" : "", textContent: "?"})
            : m.mark === "left" ? el("span", {className: "soft", textContent: m.san}) : m.san])})
}

// The list beside the board. Repeat known: how this round is going. Otherwise: how much of the selection he has learned.
function counts() {
    const now = Date.now(), p = state.progress, round = mode === "repeat"
    const list = pool().filter(n => round ? p.cards[n.id] : mode !== "weak" || n.weak), t = tally(list, p, now)
    const markOf = n => round ? {1: "done", "-1": "missed"}[run.get(n.id)] || "left" : p.cards[n.id] ? "done" : "left"
    const done = list.filter(n => markOf(n) === "done").length, left = list.length - done
    const names = Object.entries(rep.sections), byLine = round || sec
    const lines = byLine ? linesOf(list, markOf) : []
    const text = round ? (left ? `${done} of ${list.length} moves right, ${left} left` : `All ${list.length} moves right this round`)
        : `${done.toLocaleString()} of ${list.length.toLocaleString()} moves` + (sec ? `, ${lines.filter(l => l.state === "done").length} of ${lines.length} lines` : "") +
            `. ${t.due} due for review${t.lapsed ? `, ${t.lapsed} slipped before` : ""}.`
    sideList($("r-side"), {title: TITLE[mode], done, total: list.length, text, groups: byLine
        ? names.map(([id, name]) => ({name: !sec && name, rows: lines.filter(l => l.sec === id).map(lineRow)}))
        : ["w", "b"].map(side => ({name: `As ${colour(side)}`, rows: names.filter(([id]) => id[0] === side).map(([id, name]) => {
            const own = list.filter(n => n.sec === id)
            return own.length && countRow({name, done: own.filter(n => p.cards[n.id]).length, total: own.length, onclick: () => pickSection(id)})
        }).filter(Boolean)}))})
}

// ------------------------------------------------------------ what the app knows about one of our moves
function note(n) {
    const facts = n.facts.length ? n.facts.join(", ").replace(/^./, c => c.toUpperCase()) + ". " : ""
    const best = n.engine[0]
    const why = n.why === "engine best" || best[0] === n.san ? "It's Stockfish's first choice."
        : n.why === "repertoire choice" ? `It's the line you chose. Stockfish slightly prefers ${best[0]} (${evalText(best[1])}).`
            : `Stockfish rates ${best[0]} about the same (${evalText(best[1])}), and this one does better at club level.`
    const idea = n.pv.split(/\s+/).length > 2 ? ` Expected continuation: ${n.pv}.` : ""
    return facts + why + idea
}

function table(title, rows, total, ours) {
    if (!rows.length || total < 20) return null
    const body = el("tbody")
    for (const [san, share, score] of rows)
        body.append(el("tr", {className: san === ours ? "ours" : ""}, el("th", {scope: "row", textContent: san}),
            el("td", {textContent: share + "%"}), el("td", {textContent: score + "%"})))
    return el("table", {}, el("caption", {textContent: `${title}, ${total.toLocaleString()} games`}),
        el("thead", {}, el("tr", {}, ...["Move", "Played", "Score"].map(h => el("th", {scope: "col", textContent: h})))), body)
}

function details(n, full) {
    const box = $("r-context")
    const parts = [el("h3", {textContent: `${n.san} (${evalText(n.cp)})`}), el("p", {textContent: note(n)}),
        el("p", {className: "soft small", textContent: "Note generated from the engine line and database stats."})]
    if (n.mine) {
        const [w, d, l, ms] = n.mine, t = w + d + l
        parts.push(el("p", {textContent: `You've had this position in ${t} game${t > 1 ? "s" : ""} and scored ${Math.round(100 * (w + d / 2) / t)}% ` +
            `(${w} won, ${d} drawn, ${l} lost). You played ${ms.map(m => `${m[0]} ${m[1]}×`).join(", ")}.`}))
    } else if (full) parts.push(el("p", {textContent: "You haven't had this position in your games yet."}))
    if (full) parts.push(el("div", {className: "tables"}, table("Club 1600–2200", n.club, n.club_n, n.san), table("Masters", n.mast, n.mast_n, n.san)))
    box.replaceChildren(...parts)
}

// ------------------------------------------------------------ playing a line
const show = (n, animated = true) => board.show(n.fen, cur.side, n.last, animated)

function startLine() {
    const now = Date.now(), p = state.progress
    const wantOf = n => (!sec || n.sec === sec) ? (mode === "repeat" ? wantRepeat(p.cards[n.id], run.get(n.id)) : want(mode, n, p.cards[n.id], now)) : 0
    const sides = ["w", "b"].map(s => ({side: s, nodes: rep[s], need: needs(rep[s], wantOf, mode === "repeat")})).map(x => ({...x, total: x.need(0)}))
    const total = sides[0].total + sides[1].total
    if (!total) return null
    const pick = Math.random() * total < sides[0].total ? sides[0] : sides[1]
    return {...pick, i: 0, missed: 0, asked: 0, taught: 0}
}

async function begin() {
    const mine = ++turn
    board.lock()
    $("r-context").replaceChildren()
    buttons()
    if (mode === "review") return nextReview(mine)
    cur = startLine()
    if (!cur && mode === "repeat" && [...run.values()].some(r => r > 0)) return roundDone()
    if (!cur) return empty()
    counts()
    say("", `You're ${colour(cur.side)}`, "Playing up to the part you're training…")
    await show(cur.nodes[0], false)
    advance(mine, true)
}

function empty() {
    const t = tally(pool(), state.progress, Date.now())
    cur = null
    buttons()
    say("", "Nothing to do here right now",
        mode === "learn" ? "You've seen every move in this selection. Switch to Drill or Review due."
            : mode === "weak" ? "Your weak lines are up to date. Come back when they're due, or use Drill."
                : mode === "repeat" ? "You haven't learned any moves here yet. Start with Learn."
                : `No moves are due.${t.new ? ` ${t.new} are still new, so use Learn.` : ""}`)
}

function roundDone() {
    say("good", "Round done", "You got every move here right without help. Go again, or pick other lines.")
    $("r-next").textContent = "Go again"
    buttons("r-next")
    run = new Map()         // the finished list stays on screen until he starts the next round
    $("r-next").focus({preventScroll: true})
}

async function nextReview(mine) {
    const due = dueCards(pool(), state.progress, Date.now())
    if (!due.length) return empty()
    const n = due[0], side = rep.w.includes(n) ? "w" : "b"
    cur = {side, nodes: rep[side], i: rep[side].indexOf(n), need: null, missed: 0, asked: 0, taught: 0}
    await show(n, false)
    if (mine === turn) ask(n, mine)
}

// Move along the line until it's his turn on a move worth asking.
async function advance(mine) {
    for (;;) {
        const n = cur.nodes[cur.i]
        if (n === undefined || n === null) return endLine()
        if (isCard(n)) {
            const s = status(state.progress.cards[n.id], Date.now())
            const inSection = !sec || n.sec === sec
            const skip = !inSection || (mode === "weak" && !n.weak) || (mode === "learn" && s !== "new") || (mode === "repeat" && s === "new")
            if (!skip) {
                if (mode === "learn" || (mode === "weak" && s === "new")) return teach(n, mine)
                return ask(n, mine)
            }
            if (!(cur.need(cur.i) > 0)) return endLine()
            if (!await playOurs(n, mine, 250)) return
        } else {
            const r = n.replies && n.replies.length ? reply(n, cur.need, Math.random(), mode === "repeat") : null
            if (!r) return endLine()
            await wait(cur.asked + cur.taught ? 250 : 120)
            if (mine !== turn) return
            cur.i = r[3]
            cur.theirs = r
            const next = cur.nodes[cur.i]
            await board.show(next.fen, cur.side, r[0])
            if (mine !== turn) return
        }
    }
}

// Put our move on the board and step to the position after it.
async function playOurs(n, mine, pause) {
    const c = new Chess(n.fen)
    c.move(toMove(n.uci))
    cur.lastCard = n
    await board.show(c.fen(), cur.side, n.uci)
    await wait(pause)
    cur.i = n.next
    return mine === turn
}

const prompt = n => {
    const r = cur.theirs
    return r && n.path ? `${line(n.path)}. They play ${r[1]} in ${Math.round(r[2] * 100) || "under 1"}% of ${r[4] === "masters" ? "master" : "club"} games.` : line(n.path)
}

function teach(n, mine) {
    say("", `Play ${n.san}`, el("p", {className: "line", textContent: prompt(n)}))
    details(n, false)
    board.arrow(n.uci, true)
    buttons()
    const again = () => board.ask(n.fen, async uci => {
        if (mine !== turn) return
        if (uci !== n.uci) {
            await show(n)
            if (mine !== turn) return
            board.arrow(n.uci, true)
            return again()
        }
        change(p => learn(p, n.id, Date.now()))
        cur.taught++
        counts()
        if (await playOurs(n, mine, 300)) advance(mine)
    })
    again()
}

function ask(n, mine) {
    let first = true
    say("", `${colour(cur.side)} to move`, el("p", {className: "line", textContent: prompt(n)}))
    buttons("r-show")
    const result = ok => {
        if (!first) return
        first = false
        cur.asked++
        if (!ok) cur.missed++
        run.set(n.id, ok ? 1 : -1)
        change(p => grade(p, n.id, ok, Date.now(), mode === "repeat"))
        counts()
    }
    const miss = async title => {
        result(false)
        const alt = n.engine.find(e => e[0] === title)
        say("bad", `Your line is ${n.san}`, title && (alt ? `${title} is playable (${evalText(alt[1])}), but it isn't your repertoire move.` : `You tried ${title}.`),
            `Play ${n.san} to carry on.`)
        details(n, true)
        buttons()
        await wait(500)
        if (mine !== turn) return
        await show(n)
        if (mine !== turn) return
        board.arrow(n.uci, true)
        listen()
    }
    const listen = () => board.ask(n.fen, async uci => {
        if (mine !== turn) return
        if (uci !== n.uci) return miss(new Chess(n.fen).move(toMove(uci)).san)
        const clean = first
        result(true)
        buttons()
        if (clean) { say("good", n.san, el("p", {className: "line", textContent: prompt(n)})); details(n, false) }
        if (!await playOurs(n, mine, 350)) return
        if (mode === "review") {
            buttons("r-next")
            $("r-next").textContent = "Next move"
            return $("r-next").focus({preventScroll: true})
        }
        advance(mine)
    })
    $("r-show").onclick = () => { board.lock(); miss(null) }
    listen()
}

function endLine() {
    const n = cur.lastCard
    const tried = cur.asked ? `${cur.asked - cur.missed} of ${cur.asked} right. ` : ""
    const idea = n && n.pv.split(/\s+/).length > 2 ? `Stockfish's idea from here: ${n.pv}.` : null
    const more = mode === "repeat" && cur.nodes[cur.i]      // the book goes on, but there's nothing left to ask there
    say(cur.missed ? "" : "good", more ? "Line done" : "Out of book", `${tried}${cur.taught ? `${cur.taught} new move${cur.taught > 1 ? "s" : ""} learned. ` : ""}${n ? `You're at ${evalText(n.cp)}.` : ""}`,
        idea && el("p", {className: "line", textContent: idea}))
    $("r-next").textContent = "Next line"
    buttons("r-next")
    $("r-next").focus({preventScroll: true})
}

// ------------------------------------------------------------ setup
let applyMode = null
const pickSection = id => { sec = $("r-section").value = id; applyMode() }
export const repIds = () => new Set(cards(rep).map(n => n.id))

// wanted: a training mode to switch to, over the whole repertoire (used by the daily session)
export function openRep(wanted) {
    if (board && !wanted) return counts()
    if (board) { mode = wanted; sec = ""; $("r-section").value = ""; return applyMode() }
    board = new Board($("r-board"))
    const s = state.progress.settings.rep || {}
    mode = MODES[s.mode] ? s.mode : "learn"
    sec = rep.sections[s.sec] ? s.sec : ""
    if (wanted) { mode = wanted; sec = "" }
    for (const [side, label] of [["w", "As White"], ["b", "As Black"]]) {
        const group = el("optgroup", {label})
        for (const [id, name] of Object.entries(rep.sections)) {
            const n = cards(rep, id).length
            if (id[0] === side && n) group.append(el("option", {value: id, textContent: `${name}: ${n} moves`}))
        }
        $("r-section").append(group)
    }
    $("r-section").value = sec
    const bs = Object.entries(MODES).map(([id, name]) => el("button", {type: "button", textContent: name, onclick: () => { mode = id; apply() }}))
    $("r-modes").replaceChildren(...bs)
    const apply = () => {
        bs.forEach((b, i) => b.setAttribute("aria-pressed", Object.keys(MODES)[i] === mode))
        saveSettings({rep: {mode, sec}})
        run = new Map()
        counts()
        begin()
    }
    applyMode = apply
    $("r-section").onchange = e => { sec = e.target.value; apply() }
    $("r-next").onclick = begin
    apply()
}
