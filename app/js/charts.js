// Two small SVG charts (columns and lines) with hover, keyboard focus and a table of the same numbers.
import {el} from "./ui.js"

const NS = "http://www.w3.org/2000/svg"
const svg = (tag, attrs = {}, text) => {
    const n = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
    if (text !== undefined) n.textContent = text
    return n
}
const H = 220, TOP = 24, BOTTOM = 26, LEFT = 40

// Round axis steps: 0, 1, 2 or 0, 500, 1,000...
export function ticks(min, max, want = 4) {
    if (max <= min) max = min + 1
    const raw = (max - min) / want || 1, p = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw * .999)
    const out = []
    for (let v = Math.floor(min / step + 1e-9) * step; v < max + step * .999; v += step) out.push(+v.toFixed(6))
    return out
}

// Date labels [[ms, text]] between two times, at most `room` of them: months, with each January as its year, or only years.
export function monthLabels(from, to, room) {
    const a = new Date(from), b = new Date(to), first = a.getFullYear() * 12 + a.getMonth() + 1, last = b.getFullYear() * 12 + b.getMonth()
    const fits = step => Math.floor(last / step) - Math.ceil(first / step) + 1 <= Math.max(1, room)
    let step = [1, 2, 3, 6, 12].find(fits) || 24
    while (!fits(step)) step += 12
    const out = []
    for (let m = Math.ceil(first / step) * step; m <= last; m += step) {
        const d = new Date(Math.floor(m / 12), m % 12, 1)
        out.push([+d, m % 12 ? d.toLocaleDateString(undefined, {month: "short"}) : String(d.getFullYear())])
    }
    return out
}

function table(head, rows) {
    return el("details", {}, el("summary", {textContent: "Show as a table"}), el("table", {className: "numbers"},
        el("thead", {}, el("tr", {}, ...head.map(h => el("th", {textContent: h, scope: "col"})))),
        el("tbody", {}, ...rows.map(r => el("tr", {}, ...r.map(c => el("td", {textContent: c})))))))
}

// Draws now and again whenever the width changes.
function mount(box, draw, tableEl, legend) {
    const tip = el("div", {className: "tip", hidden: true}), plot = el("div", {className: "plot"})
    box.replaceChildren(...[legend, plot, tableEl].filter(Boolean))
    let w = 0
    const show = (x, title, rows) => {
        tip.replaceChildren(...rows.map(([key, value, name]) => el("div", {}, key && el("i", {className: key}), el("strong", {textContent: value}), " " + name)), el("span", {className: "soft", textContent: title}))
        tip.hidden = false
        tip.style.left = Math.max(0, Math.min(x - tip.offsetWidth / 2, w - tip.offsetWidth)) + "px"
    }
    const hide = () => { tip.hidden = true }
    const redraw = () => {
        const now = Math.round(plot.clientWidth)
        if (!now || now === w) return
        w = now
        hide()
        plot.replaceChildren(draw(w, show, hide), tip)
    }
    new ResizeObserver(redraw).observe(plot)
    redraw()
}

function frame(w, label, ys, fmt) {
    const s = svg("svg", {width: w, height: H, role: "group", "aria-label": label})
    const y = v => TOP + (H - TOP - BOTTOM) * (1 - (v - ys[0]) / (ys.at(-1) - ys[0]))
    for (const t of ys) s.append(svg("line", {x1: LEFT, x2: w, y1: y(t), y2: y(t), class: "grid"}), svg("text", {x: LEFT - 8, y: y(t) + 4, "text-anchor": "end"}, fmt(t)))
    return {s, y}
}

// bars: [{label, value, tip: [title, rows], mark}]; only marked bars carry their number
export function columns(box, {label, bars, fmt, axis = fmt, tableHead, tableRows}) {
    mount(box, (w, show, hide) => {
        const {s, y} = frame(w, label, ticks(0, Math.max(...bars.map(b => b.value))), axis)
        const band = (w - LEFT) / bars.length, bw = Math.min(24, band - 2), base = y(0)
        const skip = Math.ceil(Math.max(...bars.map(b => b.label.length)) * 7.5 / band)
        bars.forEach((b, i) => {
            const cx = LEFT + band * (i + .5), top = y(b.value), r = Math.min(4, base - top), x = cx - bw / 2
            const g = svg("g", {tabindex: 0, role: "img", "aria-label": `${b.label}: ${b.tip[1].map(t => t[1] + " " + t[2]).join(", ")}`, class: "col"})
            g.append(svg("rect", {x: cx - band / 2, y: TOP, width: band, height: base - TOP, class: "hit"}),
                svg("path", {d: `M${x},${base}V${top + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${base}z`, class: "bar-1"}))
            if (b.mark) g.append(svg("text", {x: cx, y: top - 7, "text-anchor": "middle", class: "value"}, fmt(b.value)))
            for (const t of ["pointerenter", "focus"]) g.addEventListener(t, () => show(cx, ...b.tip))
            for (const t of ["pointerleave", "blur"]) g.addEventListener(t, hide)
            s.append(g)
            if (i % skip === 0) s.append(svg("text", {x: cx, y: H - 8, "text-anchor": "middle"}, b.label))
        })
        return s
    }, table(tableHead, tableRows))
}

// series: [{name, points: [[ms, value]]}], at most two. The crosshair snaps to the nearest day in any series.
export function lines(box, {label, series, fmt, date, tableHead, tableRows}) {
    const all = series.flatMap(s => s.points), xs = [...new Set(all.map(p => p[0]))].sort((a, b) => a - b)
    const legend = el("p", {className: "legend"}, ...series.map((s, i) => el("span", {}, el("i", {className: "key-" + (i + 1)}), s.name)))
    const at = (s, t) => s.points.filter(p => p[0] <= t).at(-1)
    mount(box, (w, show, hide) => {
        const vs = all.map(p => p[1]), {s, y} = frame(w, label, ticks(Math.min(...vs), Math.max(...vs)), fmt)
        const R = w - 46, x = t => LEFT + (R - LEFT) * (t - xs[0]) / (xs.at(-1) - xs[0] || 1)
        for (const [t, text] of monthLabels(xs[0], xs.at(-1), Math.floor((R - LEFT) / 44))) s.append(svg("text", {x: x(t), y: H - 8, "text-anchor": "middle"}, text))
        const cross = svg("line", {y1: TOP, y2: H - BOTTOM, class: "cross", visibility: "hidden"})
        s.append(cross)
        series.forEach((l, i) => {
            const end = l.points.at(-1)
            s.append(svg("path", {d: "M" + l.points.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("L"), class: "line-" + (i + 1)}),
                svg("circle", {cx: x(end[0]), cy: y(end[1]), r: 5, class: "dot-" + (i + 1)}),
                svg("text", {x: x(end[0]) + 9, y: y(end[1]) + 4, class: "value"}, fmt(end[1])))
        })
        let i = xs.length - 1
        const point = k => {
            i = Math.max(0, Math.min(xs.length - 1, k))
            cross.setAttribute("x1", x(xs[i])); cross.setAttribute("x2", x(xs[i])); cross.setAttribute("visibility", "visible")
            show(x(xs[i]), date(xs[i]), series.map((l, n) => [l, n, at(l, xs[i])]).filter(a => a[2]).map(([l, n, p]) => ["key-" + (n + 1), fmt(p[1]), l.name]))
        }
        const off = () => { cross.setAttribute("visibility", "hidden"); hide() }
        const hit = svg("rect", {x: LEFT, y: 0, width: w - LEFT, height: H, class: "hit", tabindex: 0, role: "img", "aria-label": label + ". Use the left and right arrow keys to read values."})
        hit.addEventListener("pointermove", e => {
            const px = e.clientX - s.getBoundingClientRect().left
            point(xs.reduce((best, t, k) => Math.abs(x(t) - px) < Math.abs(x(xs[best]) - px) ? k : best, 0))
        })
        hit.addEventListener("keydown", e => { const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (d) { e.preventDefault(); point(i + d) } })
        hit.addEventListener("focus", () => point(i))
        for (const t of ["pointerleave", "blur"]) hit.addEventListener(t, off)
        s.append(hit)
        return s
    }, table(tableHead, tableRows), legend)
}
