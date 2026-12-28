// "My games": how his real games are going. Everything comes from data/dashboard.json, so update.sh refreshes it.
import {$, el} from "./ui.js"
import {getData} from "./data.js"
import {columns, lines} from "./charts.js"

let d = null, drawn = false, period = "recent"

export async function loadDashboard() {
    d = await getData("dashboard")
}
export const dashboardReady = () => !!d

const whole = v => Math.round(v).toLocaleString()
const one = v => v.toFixed(1)
const signed = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1)
const day = t => new Date(t).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"})
const local = s => +new Date(s + "T12:00")
const monthName = (m, o = {month: "short"}) => new Date(m + "-15T12:00").toLocaleDateString(undefined, o)
const per = (a, b) => b ? a / b : 0
const FIRST = ["1–5", "6–10", "11–15", "16–20", "21–25", "26–30", "31–35", "36–40", "41+"]
const CLOCK = ["<1", "1–2", "2–3", "3–4", "4–5", "5–6", "6–7", "7–8", "8–9", "9+"]
const title = s => s[0].toUpperCase() + s.slice(1)
const MIN_MONTH = 10        // a month with fewer games is left out of the chart (it's still in the table)

// The figures at the top.
export function tiles(d) {
    const tc = d.tc || "rapid", rapid = d.rating[tc] || [], peak = rapid.length ? rapid.reduce((a, b) => b[1] > a[1] ? b : a) : null
    const score = side => d.lines.recent.find(l => l.side === side && l.name.startsWith("All games"))
    const ms = d.months.filter(m => m.games >= MIN_MONTH), first = ms[0], last = ms.at(-1)
    const line = l => l ? [`${Math.round(l.score)}%`, `${l.n} games, ${signed(l.vs)} vs expected`] : ["–", "Not enough games"]
    return [
        [`${title(tc)} rating`, rapid.length ? whole(rapid.at(-1)[1]) : "–", peak ? `Best day ended on ${whole(peak[1])}` : "No rated games"],
        [`Score as White, last ${d.recent_days} days`, ...line(score("w"))],
        [`Score as Black, last ${d.recent_days} days`, ...line(score("b"))],
        last ? [`Blunders per game, ${monthName(last.month)}`, one(per(last.blunders, last.games)), first === last ? `${last.games} games` : `${one(per(first.blunders, first.games))} in ${monthName(first.month)}`] : null
    ].filter(Boolean)
}

function results() {
    const ls = d.lines[period], top = Math.max(30, ...ls.map(l => Math.abs(l.vs)))
    const row = l => el("tr", {className: l.name.startsWith("All games") ? "all" : ""}, el("th", {scope: "row", textContent: l.name}), el("td", {textContent: l.n}), el("td", {textContent: Math.round(l.score) + "%"}),
        el("td", {className: "vs"}, el("div", {className: "gauge"}, el("i", {className: l.vs < 0 ? "under" : "over", style: `width:${50 * Math.abs(l.vs) / top}%`})), el("span", {textContent: signed(l.vs)})))
    const part = side => {
        const own = ls.filter(l => l.side === side), [all, rest] = [own.filter(l => l.name.startsWith("All games")), own.filter(l => !l.name.startsWith("All games"))]
        return [...all, ...rest.sort((a, b) => a.vs - b.vs)].map(row)
    }
    $("d-lines").replaceChildren(el("thead", {}, el("tr", {}, ...["Line", "Games", "Score", "Against expected"].map(h => el("th", {scope: "col", textContent: h})))),
        el("tbody", {}, ...part("w")), el("tbody", {}, ...part("b")))
    for (const b of document.querySelectorAll("#d-period button")) b.setAttribute("aria-pressed", b.value === period)
}

export function openDashboard() {
    if (drawn) return
    drawn = true
    $("d-asof").textContent = `${d.games.toLocaleString()} games up to ${day(d.last_game * 1000)}. ${globalThis.CHESS_ONLINE ? "" : location.hostname.endsWith(".github.io") ? "New ones are added once a month." : "Run ./update.sh to add newer ones."}`
    $("d-tiles").replaceChildren(...tiles(d).map(([k, v, note]) => el("div", {}, el("dt", {textContent: k}), el("dd", {}, el("strong", {textContent: v}), el("span", {className: "soft", textContent: note})))))
    const tcs = Object.keys(d.rating).filter(k => d.rating[k].length)
    const series = tcs.map(k => ({name: title(k), points: d.rating[k].map(([t, r]) => [local(t), r])}))
    const ends = {}
    for (const [k, ps] of Object.entries(d.rating)) for (const [t, r] of ps) (ends[t.slice(0, 7)] ||= {})[k] = r
    lines($("d-rating"), {label: "Rating over time", series, fmt: whole, date: day, tableHead: ["Month", ...tcs.map(k => `${title(k)} at the end`)],
        tableRows: Object.keys(ends).sort().map(m => [monthName(m, {month: "long", year: "numeric"}), ...tcs.map(k => ends[m][k] ? whole(ends[m][k]) : "–")])})
    for (const b of document.querySelectorAll("#d-period button")) b.onclick = () => { period = b.value; results() }
    results()

    const ms = d.months.filter(m => m.games >= MIN_MONTH)
    $("d-months-note").textContent = `From the ${d.analysed} rated ${d.tc || "rapid"} games Stockfish has checked. Months with fewer than ${MIN_MONTH} games are only in the table.`
    columns($("d-months"), {label: "Blunders per game by month", fmt: one, bars: ms.map((m, i) => ({label: monthName(m.month), value: per(m.blunders, m.games), mark: true,
        tip: [`${monthName(m.month, {month: "long", year: "numeric"})}, ${m.games} games`, [["", one(per(m.blunders, m.games)), "blunders per game"], ["", one(per(m.mistakes, m.games)), "mistakes per game"]]]})),
        tableHead: ["Month", "Games", "Blunders per game", "Mistakes per game"], tableRows: d.months.map(m => [monthName(m.month, {month: "long", year: "numeric"}), m.games, one(per(m.blunders, m.games)), one(per(m.mistakes, m.games))])})

    const early = d.first[0] + d.first[1] + d.first[2], max = Math.max(...d.first)
    $("d-first-note").textContent = `In ${early} of ${d.losses} losses (${Math.round(100 * early / d.losses)}%) your first blunder came by move 15. ${d.no_blunder} losses had no single blunder.`
    columns($("d-first"), {label: "Move number of the first blunder in losses", fmt: whole, bars: d.first.map((n, i) => ({label: FIRST[i], value: n, mark: n === max, tip: [`Moves ${FIRST[i]}`, [["", n, n === 1 ? "loss" : "losses"]]]})),
        tableHead: ["Moves", "Losses"], tableRows: d.first.map((n, i) => [FIRST[i], n])})

    const rate = d.clock.map(([b, m]) => 100 * per(b, m)), high = Math.max(...rate)
    const sum = (from, to) => d.clock.slice(from, to).reduce((a, c) => [a[0] + c[0], a[1] + c[1]], [0, 0])
    const low = sum(0, 5), rest = sum(5, 10)
    $("d-clock-note").textContent = `${one(100 * per(...low))} per 100 moves with under 5 minutes left, ${one(100 * per(...rest))} with more.${d.exact_clock ? "" : " Clocks are only known to the minute until you run the update."}`
    columns($("d-clock"), {label: "Blunders per 100 moves by minutes left", fmt: one, bars: d.clock.map(([b, m], i) => ({label: CLOCK[i], value: rate[i], mark: rate[i] === high,
        tip: [`${CLOCK[i]} minutes left`, [["", one(rate[i]), "blunders per 100 moves"], ["", whole(b), `blunders in ${whole(m)} moves`]]]})),
        tableHead: ["Minutes left", "Blunders", "Moves", "Per 100 moves"], tableRows: d.clock.map(([b, m], i) => [CLOCK[i], b, whole(m), one(rate[i])])})

    const PHASE = {opening: "Opening, to move 15", middlegame: "Middlegame, 16–30", late: "Move 31 on"}
    const ps = Object.entries(d.phases), pr = ps.map(([, [b, m]]) => 100 * per(b, m))
    columns($("d-phases"), {label: "Blunders per 100 moves by phase", fmt: one, bars: ps.map(([k, [b, m]], i) => ({label: {opening: "Opening", middlegame: "Middlegame", late: "Move 31+"}[k], value: pr[i], mark: true,
        tip: [PHASE[k], [["", one(pr[i]), "blunders per 100 moves"], ["", whole(b), `blunders in ${whole(m)} moves`]]]})),
        tableHead: ["Phase", "Blunders", "Moves", "Per 100 moves"], tableRows: ps.map(([k, [b, m]], i) => [PHASE[k], b, whole(m), one(pr[i])])})
}
