// Stockfish in a web worker. Used only for the app's own practice endings: there is deliberately no way to give it any other position.
const FILE = "vendor/stockfish/stockfish-18-lite-single.js"

// The last score line and the best move out of one search's output, from the side to move's view.
export function parse(lines) {
    let cp = 0, uci = null
    for (const l of lines) {
        const s = / score (cp|mate) (-?\d+)\b(?! (?:lower|upper)bound)/.exec(l)
        if (s) cp = s[1] === "cp" ? +s[2] : +s[2] > 0 ? 10000 - +s[2] : -10000 - +s[2]
        const b = /^bestmove (\S+)/.exec(l)
        if (b) uci = b[1] === "(none)" ? null : b[1]
    }
    return {cp, uci}
}

export class Engine {
    constructor() {
        this.w = new Worker(FILE)
        this.lines = []
        this.waiting = null
        this.queue = Promise.resolve()
        this.w.onmessage = e => {
            const l = String(e.data)
            this.lines.push(l)
            if (this.waiting && l.startsWith(this.waiting.until)) {
                const {resolve} = this.waiting
                this.waiting = null
                resolve(this.lines)
            }
        }
        this.w.onerror = e => this.waiting && this.waiting.reject(new Error(e.message || "engine failed to load"))
        this.ready = this.run(["uci"], "uciok").then(() => this.run(["setoption name Hash value 32", "isready"], "readyok"))
    }

    run(cmds, until) {
        const job = this.queue.then(() => new Promise((resolve, reject) => {
            this.lines = []
            this.waiting = {until, resolve, reject}
            cmds.forEach(c => this.w.postMessage(c))
        }))
        this.queue = job.catch(() => {})
        return job
    }

    async search(fen, moves, ms = 500) {
        return parse(await this.run([`position fen ${fen}${moves.length ? " moves " + moves.join(" ") : ""}`, `go movetime ${ms}`], "bestmove"))
    }
}
