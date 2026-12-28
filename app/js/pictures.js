// The board's pictures come with the app's code: cm-chessboard would download them separately, and one dropped
// download left every board without pieces until the page was reloaded. It skips any it finds already on the page.
import PICTURES from "../vendor/cm-chessboard/pictures.js"

export function addPictures(doc) {
    for (const [id, svg] of Object.entries(PICTURES)) {
        if (doc.getElementById(id)) continue
        const box = doc.createElement("div")
        box.id = id
        box.style.transform = "scale(0)"
        box.style.position = "absolute"
        box.setAttribute("aria-hidden", "true")
        box.innerHTML = svg
        doc.body.appendChild(box)
    }
}
