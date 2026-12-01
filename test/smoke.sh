#!/usr/bin/env bash
# test/smoke.sh
# Smoke test: start a local static server, verify all pages respond, kill server.
# Usage: bash test/smoke.sh
# Requires: python3, curl

PORT=8765
BASE="http://localhost:${PORT}"

# Start server
python3 -m http.server $PORT --directory "$(dirname "$0")/.." > /dev/null 2>&1 &
SERVER_PID=$!
echo "Started server PID $SERVER_PID on port $PORT"
sleep 1

FAIL=0

check() {
  local url="$1"
  local expect="$2"
  local body
  body=$(curl -s --max-time 5 "$url")
  if echo "$body" | grep -q "$expect"; then
    echo "PASS: $url"
  else
    echo "FAIL: $url (expected to find: $expect)"
    FAIL=1
  fi
}

# index.html
check "$BASE/" "<!DOCTYPE html"

# Page JSON files
for page in 100 101 200 300 400 500 900; do
  check "$BASE/pages/${page}.json" '"page"'
done

# Kill server
kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null
echo "Server stopped."

if [ $FAIL -eq 0 ]; then
  echo "All smoke tests passed."
  exit 0
else
  echo "Some smoke tests FAILED."
  exit 1
fi
