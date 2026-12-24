// Shared by every screen: DOM helpers and the saved progress.
import {load, save} from "./store.js"

export const $ = id => document.getElementById(id)
export const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props)
    n.append(...kids.filter(k => k !== null && k !== undefined && k !== false))
    return n
}
export const wait = ms => new Promise(r => setTimeout(r, ms))
export const colour = s => s === "w" ? "White" : "Black"

export const state = {progress: load()}
export const saveSettings = patch => {
    state.progress = load()         // re-read first, so a second tab's progress isn't overwritten
    Object.assign(state.progress.settings, patch)
    save(state.progress)
}
export const change = fn => {
    const settings = state.progress.settings
    state.progress = {...load(), settings}
    fn(state.progress)
    save(state.progress)
    dispatchEvent(new Event("progress"))
}

export function sayIn(box, tone, title, ...lines) {
    box.replaceChildren(el("h2", {className: tone, textContent: title}),
        ...lines.filter(Boolean).map(l => typeof l === "string" ? el("p", {textContent: l}) : l))
}
