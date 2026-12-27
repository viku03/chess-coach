// The counter beside every board: a headline, a bar, and what's behind it (lines, openings, themes or endings).
import {el} from "./ui.js"

const MARK = {done: ["✓", "done"], missed: ["↻", "to try again"], left: ["", "still to do"]}
const num = n => n.toLocaleString()

// groups: [{name, rows}], made with countRow or markRow
export function sideList(box, {title, done, total, text, groups}) {
    const old = box.querySelector(".side-rows"), top = old ? old.scrollTop : 0
    const focus = [...box.querySelectorAll("button")].indexOf(document.activeElement)
    const full = groups.filter(g => g.rows.length)
    box.hidden = !total
    box.replaceChildren(el("h3", {textContent: title}), el("p", {textContent: text}),
        el("div", {className: "bar"}, el("i", {style: `width:${total ? 100 * done / total : 0}%`})),
        el("div", {className: "side-rows", tabIndex: 0}, ...full.flatMap(g => [g.name && el("h4", {textContent: g.name}), el("ul", {}, ...g.rows)].filter(Boolean))))
    box.querySelector(".side-rows").scrollTop = top
    if (focus >= 0) box.querySelectorAll("button")[focus]?.focus({preventScroll: true})
}

const item = (className, inside, onclick, current) => el("li", {className},
    onclick ? el("button", {type: "button", onclick, ariaCurrent: current ? "true" : null}, ...inside) : el("div", {}, ...inside))

// "Forks   12 / 150" with its own small bar
export const countRow = ({name, done, total, onclick, current}) => item("count" + (done === total ? " done" : ""), [
    el("span", {textContent: name}), el("span", {className: "n", textContent: `${num(done)} / ${num(total)}`}),
    el("div", {className: "bar"}, el("i", {style: `width:${total ? 100 * done / total : 0}%`}))], onclick, current)

// A tick, a "try again" sign or nothing, then the text
export const markRow = ({state, parts, onclick, current}) => item(state,
    [el("span", {className: "mark", role: "img", ariaLabel: MARK[state][1], textContent: MARK[state][0]}), el("span", {}, ...parts)], onclick, current)
