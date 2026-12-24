#!/bin/sh
# Open the app from anywhere (any Wi-Fi or mobile data) through ngrok. No password:
# anyone with the link can open the app. Ctrl+C stops sharing.
cd "$(dirname "$0")" || exit 1
./serve-nginx.sh >/dev/null || exit 1
echo "Your link is the https://... address on the 'Forwarding' line. Ctrl+C stops sharing."
exec ngrok http 8766
