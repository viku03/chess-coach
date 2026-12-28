#!/usr/bin/env python3
"""Put the board's pictures (pieces, highlights, arrows) into one script:  .venv/bin/python tools/build_pictures.py

cm-chessboard downloads them separately and never retries, so one dropped download on a phone left every board empty.
Run it again if the files in app/vendor/cm-chessboard/assets/ change; tests/app.test.mjs checks they still match.
"""
import json, os
BOARD = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "vendor", "cm-chessboard")
PICTURES = {"cm-chessboard-sprite": "pieces/staunty.svg", "cm-chessboard-markers": "extensions/markers/markers.svg",
            "cm-chessboard-arrows": "extensions/arrows/arrows.svg"}

def main():
    out = {}
    for name, f in PICTURES.items():
        with open(os.path.join(BOARD, "assets", f), encoding="utf-8") as h: out[name] = h.read()
    with open(os.path.join(BOARD, "pictures.js"), "w", encoding="utf-8") as h:
        h.write("// Made by tools/build_pictures.py from the files in assets/, which hold their licences.\n"
                f"export default {json.dumps(out, indent=1, ensure_ascii=False)}\n")

if __name__ == "__main__": main()
