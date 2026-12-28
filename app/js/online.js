// The online version: log in, fetch this person's trainer, bring their progress up to date, then start the app (main.js).
// The app reads CHESS_ONLINE when it loads, so nothing here may import it before the login.
import config from "./online-config.js"
import {Sync} from "./sync.js"

const $ = id => document.getElementById(id)
const LAST = "chess-coach-user", CACHE = "chess-coach-trainer"
const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("too slow")), ms))])
let client, leaving = false

const must = ({data, error}) => { if (error) throw error; return data }

function show(id) {
    document.querySelector("nav").hidden = true
    for (const v of ["view-login", "view-wait"]) $(v).hidden = v !== id
}
function waiting(title, text) {
    show("view-wait")
    $("wait-title").textContent = title
    $("wait-text").textContent = text
}

// ------------------------------------------------------------ login
function login() {
    show("view-login")
    $("login-email").focus()
    $("login-form").onsubmit = async e => {
        e.preventDefault()
        $("login-go").disabled = true
        $("login-error").textContent = ""
        const {data, error} = await client.auth.signInWithPassword({email: $("login-email").value.trim(), password: $("login-password").value})
        $("login-go").disabled = false
        $("login-password").value = ""
        if (!error) return open(data.user.id)
        $("login-error").textContent = error.code === "invalid_credentials" ? "That email and password don't match. Try again."
            : error.status === 429 ? "Too many tries. Wait a few minutes, then try again." : "Couldn't log in. Check your connection and try again."
    }
}

// ------------------------------------------------------------ trainer
// The last copy is kept on the device, so it opens offline and is only downloaded again when it has changed.
async function kept(id) {
    const r = await (await caches.open(CACHE)).match("/trainer/" + id)
    return r ? r.json() : null
}
async function trainer(id) {
    const old = await kept(id).catch(() => null)
    try {
        const head = must(await within(8000, client.from("trainers").select("updated_at").maybeSingle()))
        if (!head) return null
        if (old && old.updated_at === head.updated_at) return old
        const fresh = must(await within(60000, client.from("trainers").select("username, files, updated_at").maybeSingle()))
        if (fresh) await caches.open(CACHE).then(c => c.put("/trainer/" + id, new Response(JSON.stringify(fresh)))).catch(() => {})
        return fresh
    } catch (e) {
        if (old) return old
        throw e
    }
}

// ------------------------------------------------------------ progress
const remote = id => ({
    get: async () => must(await client.from("progress").select("data, rev").maybeSingle()),
    put: async (data, rev) => {
        if (rev === null) {
            const {error} = await client.from("progress").insert({user_id: id, data, rev: 1})
            if (error && error.code !== "23505") throw error      // 23505: another device got there first
            return error ? null : 1
        }
        const rows = must(await client.from("progress").update({data, rev: rev + 1, updated_at: new Date().toISOString()}).eq("user_id", id).eq("rev", rev).select("rev"))
        return rows.length ? rows[0].rev : null
    }
})

function keepSynced(sync) {
    let timer = null, away = 0
    const now = pull => {
        clearTimeout(timer)
        timer = null
        return sync.run(pull).then(() => {
            $("sync").textContent = `Saved to your account at ${new Date().toLocaleTimeString(undefined, {hour: "2-digit", minute: "2-digit"})}.`
        }).catch(() => {
            $("sync").textContent = "Saved on this device. It'll go to your account when there's a connection."
            timer ||= setTimeout(now, 60000)
        })
    }
    addEventListener("saved", () => { clearTimeout(timer); timer = setTimeout(now, 4000) })
    addEventListener("online", () => now(true))
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) { away = Date.now(); if (timer) now() }
        else if (Date.now() - away > 30000) now(true)      // another device may have been used meanwhile
    })
    return now
}

// ------------------------------------------------------------ account
function account(sync, KEY, id) {
    $("account").hidden = false
    $("progress-note").textContent = "Progress is saved on this device and in your account, so it follows you to your other devices. You can also export a copy, or import one from the version on your computer."
    $("password-form").onsubmit = async e => {
        e.preventDefault()
        const {error} = await client.auth.updateUser({password: $("password-new").value, current_password: $("password-old").value})
        $("password-result").textContent = !error ? "Your password is changed."
            : error.code === "weak_password" ? "Use at least 10 characters." : error.code === "same_password" ? "That's already your password."
                : /current.?password/i.test(error.code + error.message) ? "Your current password isn't right." : "Couldn't change it. Check your connection and try again."
        if (!error) e.target.reset()
    }
    $("logout").onclick = async () => {
        let safe = true
        try { await within(10000, sync.run()) } catch { safe = false }
        if (!safe && !confirm("Your latest progress hasn't reached your account yet. Log out anyway? It stays on this device for when you log back in.")) return
        leaving = true
        await client.auth.signOut({scope: "local"})
        localStorage.removeItem(LAST)
        if (safe) localStorage.removeItem(KEY)
        await caches.delete(CACHE).catch(() => {})
        location.reload()
    }
}

// ------------------------------------------------------------ demo
// ?demo: a small made-up trainer anyone can try. No account, nothing sent anywhere, and it starts fresh every time.
async function demo() {
    waiting("Opening the demo", "")
    try {
        const r = await fetch("demo.json")
        if (!r.ok) throw new Error(r.status)
        globalThis.CHESS_ONLINE = {id: "demo", demo: true, username: "demo", files: await r.json()}
    } catch { return waiting("Couldn't open the demo", "Check your connection, then reload the page.") }
    localStorage.removeItem((await import("./store.js")).KEY)
    show("")
    $("demo-bar").hidden = false
    document.querySelector("nav").hidden = false
    document.querySelector('nav a[href="#today"]').remove()
    await import("./main.js")
}

// ------------------------------------------------------------ start
async function open(id) {
    waiting("Opening your trainer", "")
    let t
    try { t = await trainer(id) } catch { return waiting("Couldn't open your trainer", "Check your connection, then reload the page.") }
    if (!t) {
        waiting("Your trainer isn't ready yet", "You're logged in, but it hasn't been built. Try again later.")
        $("wait-logout").hidden = false
        $("wait-logout").onclick = async () => { leaving = true; await client.auth.signOut({scope: "local"}); location.reload() }
        return
    }
    localStorage.setItem(LAST, id)
    globalThis.CHESS_ONLINE = {id, username: t.username, files: t.files}
    const {load, save, merge, validate, KEY} = await import("./store.js")
    let ui = null
    const sync = new Sync({remote: remote(id), read: load, merge: (a, b) => merge(a, validate(b)), write: p => {
        localStorage.setItem(KEY, JSON.stringify(p))
        if (ui) { ui.state.progress = load(); dispatchEvent(new Event("progress")) }
    }})
    account(sync, KEY, id)
    const now = keepSynced(sync)
    await within(6000, now()).catch(() => {})       // slow connection: open anyway, it carries on behind
    ui = await import("./ui.js")
    ui.state.progress = load()
    show("")
    document.querySelector("nav").hidden = false
    await import("./main.js")
}

async function boot() {
    if (new URLSearchParams(location.search).has("demo")) return demo()
    waiting("Opening your trainer", "")
    client = globalThis.supabase.createClient(config.url, config.key, {auth: {detectSessionInUrl: false}})
    client.auth.onAuthStateChange(event => { if (event === "SIGNED_OUT" && !leaving && globalThis.CHESS_ONLINE) location.reload() })
    const last = localStorage.getItem(LAST)
    if (last && !navigator.onLine) return open(last)
    try {
        const {data, error} = await within(8000, client.auth.getSession())
        if (data.session) return open(data.session.user.id)
        if (error && error.name === "AuthRetryableFetchError" && last) return open(last)
    } catch { if (last) return open(last) }
    login()
}
boot()
