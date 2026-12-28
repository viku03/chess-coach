// The player's own files. Online they come from their account (see online.js); otherwise from data/ next to the app.
export async function getData(name) {
    const own = globalThis.CHESS_ONLINE?.files
    if (own && (own[name] || name !== "tactics")) {
        if (!own[name]) throw new Error("missing")
        return own[name]
    }
    const r = await fetch(`data/${name}.json`, {cache: "no-cache"})
    if (!r.ok) throw new Error(r.status)
    return r.json()
}
