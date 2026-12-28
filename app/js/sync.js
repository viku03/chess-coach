// Keeps this device's progress and the account's the same. The device is always saved first, so being offline loses nothing.
// remote.get() -> {data, rev} | null. remote.put(data, rev) -> the new rev, or null if another device saved in between.
const sorted = x => Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

export class Sync {
    constructor({remote, read, write, merge}) {
        Object.assign(this, {remote, read, write, merge})
        this.rev = undefined        // undefined: look at the account first. null: nothing saved there yet
        this.sent = null            // what the account holds, as text
        this.busy = null
    }

    // One at a time: a call while one is running gets another turn after it.
    run(pull = false) {
        const turn = (this.busy || Promise.resolve()).catch(() => {}).then(() => this.once(pull))
        this.busy = turn
        return turn
    }

    async once(pull) {
        if (pull) this.rev = undefined
        for (let i = 0; i < 5; i++) {
            if (this.rev === undefined) {
                const got = await this.remote.get()
                if (got) {
                    const mine = this.read(), both = this.merge(mine, got.data)
                    if (!same(mine, both)) this.write(both)
                    this.sent = same(both, got.data) ? JSON.stringify(both) : null
                }
                this.rev = got ? got.rev : null
            }
            const now = this.read(), text = JSON.stringify(now)
            if (text === this.sent) return
            const rev = await this.remote.put(now, this.rev)
            if (rev !== null) { this.rev = rev; this.sent = text; return }
            this.rev = undefined
        }
        throw new Error("Another device keeps saving")
    }
}
