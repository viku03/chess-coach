// The daily session: what to do today and how much of it is done. Worked out from the saved progress,
// so it can be stopped and picked up again at any time, on any device.
import {isDue} from "./srs.js"
import {ROUND, isSquare} from "./squares.js"

export const GOALS = {squares: ROUND, learn: 10, review: 30, blunders: 5, middlegame: 8, endgame: 5}

export const dayStart = now => new Date(now).setHours(0, 0, 0, 0)

// ids: {openings, blunders, middlegame, endgame}, each a Set of ids
export function steps(progress, ids, now) {
    const from = dayStart(now), today = progress.log.filter(e => e[0] >= from && e[0] <= now)
    const count = set => today.filter(e => set.has(e[1]) && !e[3]).length      // e[3]: extra practice
    let due = 0, backlog = 0, born = 0, unseen = 0
    for (const id of ids.openings) {
        const c = progress.cards[id]
        if (!c) { unseen++; continue }
        const isNew = c.born >= from
        if (isNew) born++
        if (isDue(c, now)) { due++; if (!isNew) backlog++ }
    }
    // With a full review pile, new moves wait.
    const learn = backlog >= GOALS.review ? born : Math.max(born, Math.min(GOALS.learn, born + unseen))
    const reviewed = count(ids.openings)
    const puzzle = (id, label) => {
        const done = count(ids[id]), left = [...ids[id]].some(x => !(x in progress.seen) || isDue(progress.cards[x], now))
        return {id, label, done, goal: left ? Math.max(done, GOALS[id]) : done}
    }
    return [
        {id: "squares", label: "Find the squares", done: today.filter(e => isSquare(e[1])).length, goal: GOALS.squares},
        {id: "learn", label: "Learn new opening moves", done: born, goal: learn},
        {id: "review", label: "Review opening moves", done: reviewed, goal: Math.max(reviewed, Math.min(GOALS.review, reviewed + due))},
        puzzle("blunders", "Blunder check on your own games"),
        puzzle("middlegame", "Middlegame puzzles"),
        puzzle("endgame", "Endgame puzzles")
    ].map(s => ({...s, goal: ["blunders", "middlegame", "endgame"].includes(s.id) && s.goal > GOALS[s.id] ? s.done : s.goal}))
        .map(s => ({...s, complete: s.done >= s.goal}))
}
