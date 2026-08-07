#!/usr/bin/env bash
# ====================================================================================
# Bring the whole website up: backend, relay and the Vue dev server.
#
#   scripts/web.sh           against your Firebase project, if web/backend/.env
#                            points at a service account
#   scripts/web.sh --local   ignore Firebase: data lives in memory and you sign
#                            in as a local developer, nothing touches Firestore
#
# Ctrl-C stops everything.
# ====================================================================================
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

LOCAL=0
[ "${1:-}" = "--local" ] && LOCAL=1

for dir in web/backend web/frontend; do
	if [ ! -d "$dir/node_modules" ]; then
		echo "Installing dependencies in $dir"
		(cd "$dir" && npm install --silent) || exit 1
	fi
done

BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
	[ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null
	[ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null
}
trap cleanup EXIT INT TERM

if [ "$LOCAL" -eq 1 ]; then
	echo "Local mode: in-memory data, no Firebase."
	# An empty value beats web/backend/.env, because config.js only falls back
	# to the file for keys that are absent from the environment.
	export FIREBASE_SERVICE_ACCOUNT=""
fi

(cd web/backend && npm start) &
BACKEND_PID=$!

# Wait for the API before starting the frontend, so the first health check the
# app makes actually gets an answer.
for _ in $(seq 1 40); do
	curl -sf http://127.0.0.1:8080/api/health >/dev/null 2>&1 && break
	sleep 0.5
done

if ! curl -sf http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
	echo ""
	echo "The backend did not come up. Its output is above."
	exit 1
fi

(cd web/frontend && npm run dev) &
FRONTEND_PID=$!

sleep 2
echo ""
echo "==============================================="
echo "  Website   http://127.0.0.1:5173"
echo "  API       http://127.0.0.1:8080/api/health"
echo "==============================================="
echo ""
echo "Ctrl-C to stop."

wait
