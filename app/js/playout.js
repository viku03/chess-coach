// Rules for playing an ending out: has he done it, or let it slip? Pure functions.
import {isDue} from "./srs.js"

const VALUE = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0}
export const HOLD_MOVES = 25        // holding a level ending this long counts as a draw
const WON = 1200, SLIP_WIN = 120, SLIP_HOLD = -200

const pieces = (chess, color) => chess.board().flat().filter(p => p && p.color === color)
const material = (chess, color) => pieces(chess, color).reduce((t, p) => t + VALUE[p.type], 0)

// After a move by either side. cp = eval from his view, streak = his moves in a row at a decisive eval, moves = moves he has made.
// -> "done" | "failed" | null
export function outcome(e, chess, cp, streak, moves) {
    const them = e.side === "w" ? "b" : "w"
    if (chess.isCheckmate()) return chess.turn() === them ? "done" : "failed"
    if (chess.isGameOver()) return e.goal === "hold" ? "done" : "failed"
    if (e.goal === "hold") return moves >= HOLD_MOVES && cp > SLIP_HOLD ? "done" : null
    if (e.mate) return null
    if (e.name) return cp >= 900 && !pieces(chess, them).some(p => p.type === "p") && material(chess, e.side) - material(chess, them) >= 5 ? "done" : null
    return streak >= 3 ? "done" : null
}

export const decisive = cp => cp >= WON
export const slipped = (e, cp) => e.goal === "win" ? cp < SLIP_WIN : cp < SLIP_HOLD

// Due first, then essentials in order, then his own games, newest first.
export function nextEnding(list, progress, now, avoid) {
    const pool = list.filter(e => e.id !== avoid)
    const due = pool.filter(e => isDue(progress.cards[e.id], now)).sort((a, b) => progress.cards[a.id].due - progress.cards[b.id].due)
    return due[0] || pool.find(e => !(e.id in progress.seen)) || null
}
