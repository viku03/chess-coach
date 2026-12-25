// Repertoire logic: which lines to play, and how cards are graded. Pure functions.
import {review, isDue} from "./srs.js"

export const isCard = n => n.san !== undefined
export const cards = (rep, sec) => ["w", "b"].flatMap(s => rep[s].filter(n => isCard(n) && (!sec || n.sec === sec)))

export const status = (card, now) => !card ? "new" : isDue(card, now) ? "due" : "known"

export function tally(list, progress, now) {
    const t = {new: 0, due: 0, known: 0, lapsed: 0}
    for (const n of list) {
        const c = progress.cards[n.id]
        t[status(c, now)]++
        if (c && c.lapses) t.lapsed++
    }
    return t
}

// Grade a move. Getting a card right before it is due proves little, so the schedule stays as it is.
// extra: free practice. Unless the move was due, the attempt is marked so it doesn't count towards today's reviews.
export function grade(p, id, ok, now, extra = false) {
    p.log.push(extra && !isDue(p.cards[id], now) ? [now, id, ok ? 1 : 0, 1] : [now, id, ok ? 1 : 0])
    if (!ok || !p.cards[id] || isDue(p.cards[id], now)) p.cards[id] = review(p.cards[id], ok, now)
}

// Seeing a move in Learn puts it in the queue to be tested straight away.
export function learn(p, id, now) {
    if (!p.cards[id]) p.cards[id] = {ef: 2.5, ivl: 0, reps: 0, lapses: 0, due: now, last: now, born: now}
}

// Repeat mode: every learned move, over and over. Moves he tends to miss come up most, and
// run (id -> right in a row since he opened the mode, -1 after a miss) moves on from the ones he's just got right.
export function wantRepeat(card, run = 0) {
    if (!card) return 0
    const shaky = 1 + (card.lapses || 0) + 10 * Math.max(0, 2.5 - (card.ef ?? 2.5))
    return shaky * (run < 0 ? 4 : 1 / (1 + run) ** 2)
}

// How much each card wants training, per mode. 0 = no reason to go there.
export function want(mode, n, card, now) {
    const s = status(card, now)
    if (mode === "learn") return s === "new" ? (n.weak ? 2 : 1) : 0      // his weak lines first
    if (mode === "weak") return n.weak && s !== "known" ? 1 : 0
    return s === "due" ? 8 + 4 * (card.lapses || 0) : s === "new" ? 2 : 0.3       // drill
}

// For every position: how much is wanted from here on, weighted by how often opponents go there.
// even: ignore how often, so rare lines come up as much as common ones.
export function needs(nodes, wantOf, even = false) {
    const memo = new Map(), open = new Set()
    const go = i => {
        if (i === null || i === undefined || open.has(i)) return 0
        if (memo.has(i)) return memo.get(i)
        open.add(i)
        const n = nodes[i]
        const v = isCard(n) ? wantOf(n) + go(n.next) : (n.replies || []).reduce((t, r) => t + (even ? 1 : r[2]) * go(r[3]), 0)
        open.delete(i)
        memo.set(i, v)
        return v
    }
    return go
}

// The opponent's reply: club frequency times how much training waits behind it.
export function reply(node, need, random, even = false) {
    const w = node.replies.map(r => (even ? 1 : r[2]) * need(r[3]))
    const total = w.reduce((a, b) => a + b, 0)
    if (!total) return null
    let x = random * total
    for (let i = 0; i < w.length; i++) if ((x -= w[i]) < 0) return node.replies[i]
    return node.replies[w.findLastIndex(v => v > 0)]
}

export const dueCards = (list, progress, now) => list.filter(n => isDue(progress.cards[n.id], now))
    .sort((a, b) => progress.cards[a.id].due - progress.cards[b.id].due)
