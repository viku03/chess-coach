// One attempt at a puzzle. Pure logic on top of chess.js.
import {Chess} from "../vendor/chess.js/chess.js"

export const toMove = u => ({from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4]})

export class PuzzleRun {
    constructor(p) {
        this.p = p
        this.chess = new Chess(p.fen)
        this.i = 0              // index into p.solution; even = his move
        this.failed = false
        this.done = false
        this.last = p.last_uci || null
    }

    // -> "done" | "right" | "played" (his game move) | "second" | "wrong" | "illegal"
    try(uci) {
        const before = this.chess.fen()
        let mv
        try { mv = this.chess.move(toMove(uci)) } catch { return "illegal" }
        const want = this.p.solution[this.i]
        if (uci === want || this.chess.isCheckmate()) {
            this.last = uci
            this.i += 1
            if (this.i >= this.p.solution.length || this.chess.isCheckmate()) {
                this.done = true
                return "done"
            }
            return "right"
        }
        this.chess.load(before)
        this.failed = true
        if (this.i === 0 && uci === this.p.played_uci) return "played"
        if (this.i === 0 && mv.san === this.p.second) return "second"
        return "wrong"
    }

    reply() {
        const uci = this.p.solution[this.i]
        const mv = this.chess.move(toMove(uci))
        this.i += 1
        this.last = uci
        return mv.san
    }
}

const VALUE = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 100}
const NAME = {p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king"}

// A threat: a quiet move that safely puts a piece where it attacks something undefended or worth more.
function threat(chess, m) {
    const us = m.color, them = us === "w" ? "b" : "w", piece = m.promotion || m.piece
    const targets = (c, from) => c.board().flat().filter(q => q && q.color === them && q.type !== "k" && c.attackers(q.square, us).includes(from))
        .map(q => ({...q, loose: !c.attackers(q.square, them).length}))
    const before = targets(chess, m.from).map(q => q.square)
    const after = new Chess(chess.fen())
    after.move({from: m.from, to: m.to, promotion: m.promotion})
    const takers = after.attackers(m.to, them)
    if (takers.length && (!after.attackers(m.to, us).length || takers.some(s => VALUE[after.get(s).type] < VALUE[piece]))) return null
    const hit = targets(after, m.to).filter(q => !before.includes(q.square) && (q.loose || VALUE[q.type] > VALUE[piece]))
        .sort((a, b) => VALUE[b.type] - VALUE[a.type])[0]
    return hit ? `${NAME[hit.type]} on ${hit.square}` : null
}

// Everything the blunder check asks for, as [{san, from, to, hits}], for both sides of a position.
// `theirs` is null when he is in check: there is no version of the position where they could move first.
export function forcing(fen) {
    const list = f => {
        const c = new Chess(f), out = {checks: [], captures: [], threats: []}, seen = new Set()
        for (const m of c.moves({verbose: true})) {
            if (m.promotion && m.promotion !== "q") continue
            const e = {san: m.san, from: m.from, to: m.to}
            const check = /[+#]/.test(m.san)
            if (check) out.checks.push(e)
            if (m.captured) out.captures.push(e)
            if (check || m.captured || seen.has(m.san)) continue
            seen.add(m.san)
            const hits = threat(c, m)
            if (hits) out.threats.push({...e, hits})
        }
        return out
    }
    let theirs = null
    if (!new Chess(fen).inCheck()) {
        const f = fen.split(" ")
        f[1] = f[1] === "w" ? "b" : "w"
        f[3] = "-"
        theirs = list(f.join(" "))
    }
    return {mine: list(fen), theirs}
}

export function matches(p, f) {
    return (!f.phase || p.phase === f.phase) && (!f.family || p.family === f.family) &&
        (!f.side || p.side === f.side) && (!f.missed || p.missed_win)
}

// Due reviews first (oldest due first), then unseen puzzles, newest game first.
export function pickNext(puzzles, progress, filter, now, avoid) {
    const pool = puzzles.filter(p => matches(p, filter) && p.id !== avoid)
    const due = pool.filter(p => progress.cards[p.id] && progress.cards[p.id].due <= now)
        .sort((a, b) => progress.cards[a.id].due - progress.cards[b.id].due)
    if (due.length) return {puzzle: due[0], why: "review"}
    const fresh = pool.filter(p => !(p.id in progress.seen)).sort((a, b) => b.game_end - a.game_end)
    return fresh.length ? {puzzle: fresh[0], why: "new"} : null
}

export const evalText = cp => {
    if (Math.abs(cp) > 9000) {
        const n = 10000 - Math.abs(cp)
        return n === 0 ? "checkmate" : cp > 0 ? `you mate in ${n}` : `you get mated in ${n}`
    }
    return (cp > 0 ? "+" : cp < 0 ? "−" : "") + (Math.abs(cp) / 100).toFixed(1)
}
