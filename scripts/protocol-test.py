#!/usr/bin/env python3
"""Regression test: malformed packets must never kill the game server.

Every case below either crashed the server or corrupted a match before the
input validation in Game.OnCommand was added. Bots are written by other people
and an honest bot with an off-by-one produces exactly these packets.

    python3 scripts/protocol-test.py
"""

import os
import struct
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Bots", "Python"))
from PyWS import WebSocket, WebSocketClosed  # noqa: E402

PORT = 3199
KEY_TEAM_1 = 30
KEY_TEAM_2 = 11

COMMAND_PING = 0
COMMAND_SEND_KEY = 1
COMMAND_CONTROL_PLACE = 10
COMMAND_CONTROL_UPDATE = 11
COMMAND_CONTROL_USE_POWERUP = 16

TANK_MEDIUM = 2


def u8(value):
    return chr(value & 0xFF)


def f32(value):
    return "".join(chr(b) for b in struct.pack("<f", value))


def connect_as(key):
    ws = WebSocket("127.0.0.1", PORT)
    ws.connect()
    ws.send_text(u8(COMMAND_SEND_KEY) + u8(key))
    time.sleep(0.3)
    return ws


def server_alive(process):
    return process.poll() is None


def main():
    server = subprocess.Popen(
        ["node", os.path.join(ROOT, "Server", "Server.js"),
         "-h", "127.0.0.1", "-p", str(PORT),
         "-k", str(KEY_TEAM_1), str(KEY_TEAM_2),
         "-t", "600000"],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        universal_newlines=True)
    time.sleep(1.2)

    if not server_alive(server):
        print("FAIL: server did not start")
        print(server.stdout.read())
        return 1

    cases = [
        ("tank id out of range",
         u8(COMMAND_CONTROL_UPDATE) + u8(99) + u8(1) + u8(1) + u8(1)),
        ("tank id just past the end",
         u8(COMMAND_CONTROL_UPDATE) + u8(4) + u8(1) + u8(1) + u8(1)),
        ("unknown tank type",
         u8(COMMAND_CONTROL_PLACE) + u8(77) + u8(3) + u8(3)),
        ("strike at NaN",
         u8(COMMAND_CONTROL_USE_POWERUP) + u8(1) + f32(float("nan")) + f32(float("nan"))),
        ("truncated command",
         u8(COMMAND_CONTROL_UPDATE) + u8(0)),
        ("unknown command id",
         u8(200) + u8(1) + u8(2)),
        ("empty packet", ""),
        ("garbage", "".join(u8(b) for b in [255, 254, 253, 200, 7, 99])),
    ]

    failures = []
    try:
        player = connect_as(KEY_TEAM_1)

        for name, packet in cases:
            try:
                player.send_text(packet)
                time.sleep(0.25)
            except (WebSocketClosed, OSError):
                pass

            if not server_alive(server):
                failures.append(name)
                print("  FAIL  %s -> server died" % name)
                break
            print("  ok    %s" % name)

        # The server must still be usable after all that abuse.
        if server_alive(server):
            try:
                fresh = connect_as(KEY_TEAM_2)
                fresh.send_text(u8(COMMAND_CONTROL_PLACE) + u8(TANK_MEDIUM) + u8(17) + u8(8))
                time.sleep(0.4)
                if server_alive(server):
                    print("  ok    server still accepts a valid player afterwards")
                else:
                    failures.append("server unusable afterwards")
                    print("  FAIL  server died on a valid packet afterwards")
                fresh.close()
            except Exception as exc:
                failures.append("reconnect failed: %s" % exc)
                print("  FAIL  could not use the server afterwards: %s" % exc)

        player.close()
    finally:
        if server_alive(server):
            server.terminate()
        try:
            output = server.stdout.read()
        except Exception:
            output = ""

    print("")
    if failures:
        print("FAILED: %d case(s) -> %s" % (len(failures), ", ".join(failures)))
        print("--- server output ---")
        print(output)
        return 1

    print("All %d cases passed. Server survived every malformed packet." % len(cases))
    return 0


if __name__ == "__main__":
    sys.exit(main())
