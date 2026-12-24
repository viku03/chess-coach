#!/bin/sh
# Serve the app with nginx to your phone and other devices on the same Wi-Fi.
#   ./serve-nginx.sh         start
#   ./serve-nginx.sh stop    stop
cd "$(dirname "$0")" || exit 1
mkdir -p nginx/run/tmp
if [ "$1" = "stop" ]; then
    nginx -p "$PWD/" -c nginx/nginx.conf -s stop && echo "Chess Coach nginx stopped."
    exit
fi
pid=$(cat nginx/run/nginx.pid 2>/dev/null)
if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    echo "Chess Coach is already running."
else
    nginx -p "$PWD/" -c nginx/nginx.conf || exit 1
    echo "Chess Coach is running."
fi
ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
echo "  On this Mac:          http://localhost:8766"
[ -n "$ip" ] && echo "  On your phone (same Wi-Fi): http://$ip:8766"
echo "Stop it with: ./serve-nginx.sh stop"
