// The coordinate drill: which square to ask next. Pure functions on the attempt log.
// Ids are "sq:w:e4": the side he is looking from, then the square.
export const ROUND = 20

export const isSquare = id => id.startsWith("sq:")
export const squareId = (side, square) => `sq:${side}:${square}`
const ALL = [..."abcdefgh"].flatMap(f => [..."12345678"].map(r => f + r))

// Half of each round is from White's side, half from Black's.
export const sideAt = done => done % ROUND < ROUND / 2 ? "w" : "b"

// Log only: squares are never spaced-repetition cards, and pickSquare brings the missed ones back.
export function recordSquare(p, side, square, ok, now) {
    const id = squareId(side, square)
    p.log.push([now, id, ok ? 1 : 0])
    p.seen[id] = ok ? 1 : 0
}

// Missed squares come up most, then ones not asked yet. The last few are never repeated.
export function pickSquare(progress, side, random = Math.random) {
    const recent = progress.log.filter(e => isSquare(e[1])).slice(-5).map(e => e[1].slice(-2))
    const pool = ALL.filter(s => !recent.includes(s))
        .map(s => [s, {0: 6, 1: 1}[progress.seen[squareId(side, s)]] ?? 3])
    let at = random() * pool.reduce((sum, [, w]) => sum + w, 0)
    for (const [s, w] of pool) if ((at -= w) < 0) return s
    return pool.at(-1)[0]
}

// Squares he got right the last time he was asked, from one side.
export const squaresKnown = (progress, side) => ALL.filter(s => progress.seen[squareId(side, s)] === 1).length

// The round just finished: how many were right, and which to look at again.
export function lastRound(log) {
    const l = log.filter(e => isSquare(e[1])).slice(-ROUND)
    return {right: l.filter(e => e[2]).length, missed: [...new Set(l.filter(e => !e[2]).map(e => e[1].slice(-2)))]}
}
