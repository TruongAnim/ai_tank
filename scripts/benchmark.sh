#!/usr/bin/env bash
# ====================================================================================
# Run the same pairing many times headless and report the win rate.
#
#   scripts/benchmark.sh 20                                   Arena/P1.* vs Arena/P2.*
#   scripts/benchmark.sh 20 Bots/Python/Client.py Bots/Javascript/Client.js
#
# Matches run one after another on the same port. A full match takes up to
# 150 seconds, so 20 matches can take a while - it prints progress as it goes.
# ====================================================================================
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ROUNDS="${1:-10}"
shift || true

TMPDIR_BENCH="$(mktemp -d)"
trap 'rm -rf "$TMPDIR_BENCH"' EXIT

T1_WIN=0
T2_WIN=0
DRAW=0
BAD=0
OTHER=0

echo "Running $ROUNDS matches..."
echo ""

for i in $(seq 1 "$ROUNDS"); do
	REPLAY="$TMPDIR_BENCH/match-$i.glr"

	# Reuse match.sh so the two paths cannot drift apart.
	bash scripts/match.sh --headless --replay "$REPLAY" "$@" >"$TMPDIR_BENCH/log-$i.txt" 2>&1

	if [ ! -f "$REPLAY" ]; then
		OTHER=$((OTHER + 1))
		echo "  match $i: no replay written, see $TMPDIR_BENCH/log-$i.txt"
		continue
	fi

	RESULT="$(node scripts/replay.js "$REPLAY" --field result)"
	SECONDS_PLAYED="$(node scripts/replay.js "$REPLAY" --field seconds)"

	case "$RESULT" in
		TEAM_1_WIN) T1_WIN=$((T1_WIN + 1)) ;;
		TEAM_2_WIN) T2_WIN=$((T2_WIN + 1)) ;;
		DRAW)       DRAW=$((DRAW + 1)) ;;
		BAD_DRAW)   BAD=$((BAD + 1)) ;;
		*)          OTHER=$((OTHER + 1)) ;;
	esac

	echo "  match $i: ${RESULT:-UNKNOWN} (${SECONDS_PLAYED:-?}s)"
done

echo ""
echo "==================================="
echo " TEAM_1 wins : $T1_WIN"
echo " TEAM_2 wins : $T2_WIN"
echo " draw        : $DRAW"
echo " bad draw    : $BAD"
[ "$OTHER" -gt 0 ] && echo " unresolved  : $OTHER"
echo "==================================="
