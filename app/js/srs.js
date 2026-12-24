// Spaced repetition (SM-2 style, pass/fail). Pure functions: no storage, no DOM.
export const DAY = 86400000
const RELEARN = 10 * 60000   // a failed card comes back after 10 minutes

export function review(card, ok, now) {
    const c = card ? {...card} : {ef: 2.5, ivl: 0, reps: 0, lapses: 0}
    if (ok) {
        c.reps += 1
        c.ivl = c.reps === 1 ? 1 : c.reps === 2 ? 3 : Math.round(c.ivl * c.ef)
        c.ef = Math.min(2.8, c.ef + 0.05)
        c.due = now + c.ivl * DAY
    } else {
        if (c.reps > 0) c.lapses += 1
        c.reps = 0
        c.ivl = 0
        c.ef = Math.max(1.3, c.ef - 0.2)
        c.due = now + RELEARN
    }
    c.last = now
    return c
}

export const isDue = (card, now) => !!card && card.due !== undefined && card.due <= now
