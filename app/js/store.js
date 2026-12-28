// Progress in localStorage, with export/import. Each device keeps its own copy.
import {review} from "./srs.js"

// Another player's copy is served at /p/<username>/ and keeps its own progress.
export const playerOf = path => (/\/p\/([a-z0-9_-]+)\//i.exec(path || "") || [])[1]?.toLowerCase() || ""
const PLAYER = playerOf(globalThis.location?.pathname)
const USER = globalThis.CHESS_ONLINE?.id          // online: one copy per account (online.js)
export const KEY = "chess-coach-progress" + (USER ? ":" + USER : PLAYER ? ":" + PLAYER : "")
export const empty = () => ({app: "chess-coach", v: 1, cards: {}, seen: {}, log: [], settings: {}})

// Dots on the squares a piece can go to: off unless switched on.
export const dotsOn = settings => settings.dots === true

// cards: spaced-repetition state. seen: {id: 1 solved first try | 0 failed} from the latest attempt.
// log: [time, id, ok] for every attempt, used for accuracy and streaks.
export function record(p, id, ok, now, alwaysCard = false) {
    p.log.push([now, id, ok ? 1 : 0])
    p.seen[id] = ok ? 1 : 0
    if (alwaysCard || p.cards[id] || !ok) p.cards[id] = review(p.cards[id], ok, now)
}

export function validate(x) {
    const obj = o => o && typeof o === "object" && !Array.isArray(o)
    if (!obj(x) || x.app !== "chess-coach" || x.v !== 1 || !obj(x.cards) || !obj(x.seen) || !Array.isArray(x.log))
        throw new Error("This isn't a Chess Coach progress file.")
    return x
}

// Merge two devices: every attempt from both, and for each card the state reviewed most recently.
export function merge(a, b) {
    const out = {...empty(), settings: {...b.settings, ...a.settings}}
    const log = new Map()
    for (const e of [...a.log, ...b.log]) log.set(e[0] + "|" + e[1], e)
    out.log = [...log.values()].sort((x, y) => x[0] - y[0])
    for (const [, id, ok] of out.log) out.seen[id] = ok
    out.cards = {...a.cards}
    for (const [id, c] of Object.entries(b.cards))
        if (!out.cards[id] || (c.last || 0) > (out.cards[id].last || 0)) out.cards[id] = c
    return out
}

export function load() {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    try {
        return {...empty(), ...validate(JSON.parse(raw))}
    } catch (e) {
        localStorage.setItem(KEY + "-damaged-" + Date.now(), raw)   // never throw progress away silently
        return empty()
    }
}

export const save = p => {
    localStorage.setItem(KEY, JSON.stringify(p))
    globalThis.dispatchEvent?.(new Event("saved"))
}
