// Middlegame and endgame puzzles: his level, his weak themes, and what to serve next. Pure functions.
// Level and theme stats are worked out from the attempt log, so they survive export, import and merging.
import {isDue} from "./srs.js"

const START = 1800

// First attempt at each puzzle only: repeats say little about his level.
export function firstTries(list, log) {
    const byId = new Map(list.map(p => [p.id, p])), seen = new Set(), out = []
    for (const [, id, ok] of log) {
        if (!byId.has(id) || seen.has(id)) continue
        seen.add(id)
        out.push([byId.get(id), ok])
    }
    return out
}

export function level(tries) {
    let r = START
    tries.forEach(([p, ok], i) => {
        r += (i < 20 ? 40 : 20) * (ok - 1 / (1 + 10 ** ((p.rating - r) / 400)))
    })
    return Math.round(r)
}

export function themeStats(names, tries) {
    const s = Object.fromEntries(names.map(n => [n, {tried: 0, right: 0}]))
    for (const [p, ok] of tries) for (const t of p.themes) if (s[t]) { s[t].tried++; s[t].right += ok }
    return s
}

// Miss rate, pulled towards 40% until there are enough attempts to trust it.
export const weakness = ({tried, right}) => (tried - right + 2) / (tried + 5)

// Themes with enough attempts to say something, weakest first.
export const weakest = (stats, min = 5) => Object.entries(stats).filter(([, s]) => s.tried >= min).sort((a, b) => weakness(b[1]) - weakness(a[1]))

export function pickTactic(list, names, progress, theme, now, random, avoid) {
    const pool = list.filter(p => (!theme || p.themes.includes(theme)) && p.id !== avoid)
    const due = pool.filter(p => isDue(progress.cards[p.id], now)).sort((a, b) => progress.cards[a.id].due - progress.cards[b.id].due)
    if (due.length) return {puzzle: due[0], why: "review"}
    const fresh = pool.filter(p => !(p.id in progress.seen))
    if (!fresh.length) return null
    const tries = firstTries(list, progress.log), stats = themeStats(names, tries), rating = level(tries)
    let from = fresh
    if (!theme) {       // weak themes come up more often
        const open = names.filter(n => fresh.some(p => p.themes.includes(n)))
        const w = open.map(n => weakness(stats[n]) ** 2)
        let x = random() * w.reduce((a, b) => a + b, 0), i = 0
        while (i < w.length - 1 && (x -= w[i]) >= 0) i++
        from = fresh.filter(p => p.themes.includes(open[i]))
    }
    const near = [...from].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 12)
    return {puzzle: near[Math.floor(random() * near.length)], why: "new"}
}
