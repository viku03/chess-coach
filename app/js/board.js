// Thin wrapper around cm-chessboard: legal moves only, promotion, last-move and answer highlights.
import {Chessboard, COLOR, INPUT_EVENT_TYPE, POINTER_EVENTS} from "../vendor/cm-chessboard/src/Chessboard.js"
import {Markers, MARKER_TYPE} from "../vendor/cm-chessboard/src/extensions/markers/Markers.js"
import {Arrows, ARROW_TYPE} from "../vendor/cm-chessboard/src/extensions/arrows/Arrows.js"
import {PromotionDialog} from "../vendor/cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js"
import {Chess} from "../vendor/chess.js/chess.js"
import {state} from "./ui.js"
import {dotsOn} from "./store.js"
import {addPictures} from "./pictures.js"

const RIGHT = {class: "marker-right", slice: "markerSquare"}, WRONG = {class: "marker-wrong", slice: "markerSquare"}
const still = matchMedia("(prefers-reduced-motion: reduce)")

export class Board {
    constructor(el) {
        addPictures(document)
        this.b = new Chessboard(el, {
            assetsUrl: "./vendor/cm-chessboard/assets/",
            style: {cssClass: "coach", pieces: {file: "pieces/staunty.svg"}, animationDuration: still.matches ? 0 : 200},
            extensions: [{class: Markers, props: {autoMarkers: null}}, {class: Arrows}, {class: PromotionDialog}]
        })
    }

    async show(fen, side, last, animated = true) {
        this.b.removeMarkers()
        this.b.removeArrows()
        const color = side === "w" ? COLOR.white : COLOR.black
        if (this.b.getOrientation() !== color) await this.b.setOrientation(color, false)
        await this.b.setPosition(fen, animated)
        if (last) for (const sq of [last.slice(0, 2), last.slice(2, 4)]) this.b.addMarker(MARKER_TYPE.square, sq)
    }

    arrow(uci, good) {
        this.b.addArrow(good ? ARROW_TYPE.success : ARROW_TYPE.danger, uci.slice(0, 2), uci.slice(2, 4))
    }

    // Replace all arrows with one set, e.g. every check for one side.
    arrows(moves, good) {
        this.b.removeArrows()
        for (const m of moves) this.arrow(m.from + m.to, good)
    }

    // Show where the picked-up piece can go, or with the dots switched off, only which piece it is.
    hints(square, moves) {
        this.clearHints()
        if (dotsOn(state.progress.settings)) this.b.addLegalMovesMarkers(moves)
        else if (moves.length) this.b.addMarker(MARKER_TYPE.frame, square)
    }

    clearHints() {
        this.b.removeLegalMovesMarkers()
        this.b.removeMarkers(MARKER_TYPE.frame)
    }

    lock() {
        if (this.b.isMoveInputEnabled()) this.b.disableMoveInput()
        this.clearHints()
    }

    // Coordinate drill: report every square clicked, and mark one as right or wrong.
    onSquare(fn) {
        this.b.enableSquareSelect(POINTER_EVENTS.pointerdown, ev => fn(ev.square))
    }

    mark(square, good) {
        this.b.addMarker(good ? RIGHT : WRONG, square)
    }

    // Wait for one legal move from the side to move in `fen`, then lock and call onMove(uci).
    ask(fen, onMove) {
        this.lock()
        const chess = new Chess(fen)
        let chosen = null
        const finish = uci => { this.lock(); onMove(uci) }
        this.b.enableMoveInput(ev => {
            if (ev.type === INPUT_EVENT_TYPE.moveInputStarted) {
                const ms = chess.moves({square: ev.squareFrom, verbose: true})
                this.hints(ev.squareFrom, ms)
                return ms.length > 0
            }
            if (ev.type === INPUT_EVENT_TYPE.validateMoveInput) {
                const ms = chess.moves({square: ev.squareFrom, verbose: true}).filter(m => m.to === ev.squareTo)
                chosen = ms.length ? ms : null
                return !!chosen
            }
            if (ev.type === INPUT_EVENT_TYPE.moveInputCanceled) this.clearHints()
            if (ev.type === INPUT_EVENT_TYPE.moveInputFinished) {
                this.clearHints()
                if (!chosen) return
                const [m] = chosen
                chosen = null
                if (!m.promotion) return setTimeout(() => finish(m.from + m.to))
                this.b.showPromotionDialog(m.to, m.color, r => {
                    if (r.piece) finish(m.from + m.to + r.piece[1])
                    else this.b.setPosition(fen, false)
                })
            }
        }, chess.turn() === "w" ? COLOR.white : COLOR.black)
    }
}
