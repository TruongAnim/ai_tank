#!/usr/bin/env bash
# ====================================================================================
# Run one match: server + two bots, with an optional live Observer in the browser.
#
#   scripts/match.sh                          Arena/P1.* vs Arena/P2.*
#   scripts/match.sh Bots/Python/Client.py Bots/Javascript/Client.js
#   scripts/match.sh --headless a.js b.py     no browser, just print the result
#
# Options:
#   --headless        do not open the Observer
#   --port N          game server port (default 3011)
#   --web-port N      port for the static server serving the Observer (default 8765)
#   --replay FILE     where to write the replay (default Server/Replay/Last.glr)
# ====================================================================================
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT=3011
WEB_PORT=8765
REPLAY="Server/Replay/Last.glr"
HEADLESS=0
BOTS=()

while [ $# -gt 0 ]; do
	case "$1" in
		--headless) HEADLESS=1; shift ;;
		--port)     PORT="$2"; shift 2 ;;
		--web-port) WEB_PORT="$2"; shift 2 ;;
		--replay)   REPLAY="$2"; shift 2 ;;
		-h|--help)  sed -n '2,16p' "$0"; exit 0 ;;
		*)          BOTS+=("$1"); shift ;;
	esac
done

# ------------------------------------------------------------------ pick the bots
find_arena_bot() {
	# $1 is P1 or P2
	for ext in js py exe jar; do
		if [ -f "Arena/$1.$ext" ]; then echo "Arena/$1.$ext"; return 0; fi
	done
	return 1
}

if [ ${#BOTS[@]} -eq 0 ]; then
	BOT1="$(find_arena_bot P1)" || { echo "No Arena/P1.{js,py,exe,jar} found. See Arena/README.md."; exit 1; }
	BOT2="$(find_arena_bot P2)" || { echo "No Arena/P2.{js,py,exe,jar} found. See Arena/README.md."; exit 1; }
elif [ ${#BOTS[@]} -eq 2 ]; then
	BOT1="${BOTS[0]}"
	BOT2="${BOTS[1]}"
else
	echo "Give either no bot (to use the Arena folder) or exactly two."
	exit 2
fi

for b in "$BOT1" "$BOT2"; do
	[ -f "$b" ] || { echo "Bot not found: $b"; exit 1; }
done

# Build the command line for a bot, based on its extension.
bot_command() {
	local file="$1" key="$2"
	case "$file" in
		*.js)  echo "node $file -h 127.0.0.1 -p $PORT -k $key" ;;
		*.py)  echo "${PYTHON:-python3} $file -h 127.0.0.1 -p $PORT -k $key" ;;
		*.jar) echo "java -jar $file -h 127.0.0.1 -p $PORT -k $key" ;;
		*.exe) echo "$file -h 127.0.0.1 -p $PORT -k $key" ;;
		*)     echo "" ;;
	esac
}

CMD1="$(bot_command "$BOT1" 30)"
CMD2="$(bot_command "$BOT2" 11)"
[ -n "$CMD1" ] || { echo "Don't know how to run $BOT1 (want .js .py .jar .exe)"; exit 1; }
[ -n "$CMD2" ] || { echo "Don't know how to run $BOT2 (want .js .py .jar .exe)"; exit 1; }

# ------------------------------------------------------------------ clean up on exit
SERVER_PID=""
WEB_PID=""
BOT1_PID=""
BOT2_PID=""
cleanup() {
	for pid in "$BOT1_PID" "$BOT2_PID" "$SERVER_PID" "$WEB_PID"; do
		[ -n "$pid" ] && kill "$pid" 2>/dev/null
	done
}
trap cleanup EXIT INT TERM

mkdir -p "$(dirname "$REPLAY")"

echo "TEAM_1  $BOT1"
echo "TEAM_2  $BOT2"
echo "port    $PORT"
echo ""

# ------------------------------------------------------------------ game server
# The server's own connect deadline is 5s, which is right for a real judge but
# too tight here: opening the Observer first costs a few seconds, and a human
# debugging a bot needs far longer. Raise it for local runs.
node Server/Server.js -h 127.0.0.1 -p "$PORT" -k 30 11 -r "$REPLAY" -t 120000 &
SERVER_PID=$!
sleep 1

kill -0 "$SERVER_PID" 2>/dev/null || { echo "Server failed to start (port $PORT already in use?)"; exit 1; }

# ------------------------------------------------------------------ observer
if [ "$HEADLESS" -eq 0 ]; then
	# The Observer loads its scripts over http, opening the html file directly
	# from disk is blocked by the browser.
	if command -v python3 >/dev/null 2>&1; then
		python3 -m http.server "$WEB_PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
		WEB_PID=$!
		sleep 1
		URL="http://127.0.0.1:$WEB_PORT/Observer/index.html"
		echo "Observer: $URL"
		if command -v open >/dev/null 2>&1; then open "$URL"
		elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
		else echo "Open that URL yourself."
		fi
		# Give the Observer a moment to connect before the match starts.
		sleep 2
	else
		echo "python3 not found, skipping the Observer."
	fi
fi

# ------------------------------------------------------------------ bots
$CMD1 & BOT1_PID=$!
$CMD2 & BOT2_PID=$!

# The server exits by itself once the match is over and the replay is written.
wait "$SERVER_PID" 2>/dev/null
SERVER_PID=""

echo ""
if [ -f "$REPLAY" ]; then
	node scripts/replay.js "$REPLAY"
else
	echo "Match ended but no replay was written."
fi
