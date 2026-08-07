#!/usr/bin/env python3
# ====================================================================================
#                                  HOW TO RUN THIS
# ====================================================================================
# Call:
# "python3 Client.py -h [host] -p [port] -k [key] -l [logFilename]"
#
# If no argument given, it'll be 127.0.0.1:3011
# key is a secret string that authenticate the bot identity
# it is not required when testing
#
# Needs Python 3.6 or newer. No third party package, nothing to install.
# ====================================================================================

import os
import random
import struct
import sys

# Find the bundled PyWS package. Works when this file sits in Bots/Python, when
# PyWS is copied next to the bot, when the bot is copied into Arena, and when
# the arena runs it from an upload directory - in that last case nothing is
# nearby, so the judge points at the SDK with AI_TANK_SDK.
_HERE = os.path.dirname(os.path.abspath(__file__))
_PARENT = os.path.dirname(_HERE)
_SDK = os.environ.get("AI_TANK_SDK")
_SEARCH = [_HERE, _PARENT, os.path.join(_PARENT, "Bots", "Python")]
if _SDK:
    _SEARCH.insert(0, os.path.join(_SDK, "Bots", "Python"))

for _candidate in _SEARCH:
    if os.path.isdir(os.path.join(_candidate, "PyWS")):
        sys.path.insert(0, _candidate)
        break

from PyWS import Logger, WebSocket, WebSocketClosed  # noqa: E402


# ====================================================================================
#       THE CONSTANT. YOU'RE GONNA NEED THIS. MARK THIS FOR LATER REFERENCE
# ====================================================================================
STATE_WAITING_FOR_PLAYERS = 0
STATE_TANK_PLACEMENT = 1
STATE_ACTION = 2
STATE_SUDDEN_DEATH = 3
STATE_FINISHED = 4

TEAM_1 = 1
TEAM_2 = 2

MAP_W = 22
MAP_H = 22

BLOCK_GROUND = 0
BLOCK_WATER = 1
BLOCK_HARD_OBSTACLE = 2
BLOCK_SOFT_OBSTACLE = 3
BLOCK_BASE = 4

TANK_LIGHT = 1
TANK_MEDIUM = 2
TANK_HEAVY = 3

DIRECTION_UP = 1
DIRECTION_RIGHT = 2
DIRECTION_DOWN = 3
DIRECTION_LEFT = 4

NUMBER_OF_TANK = 4

BASE_MAIN = 1
BASE_SIDE = 2

MATCH_RESULT_NOT_FINISH = 0
MATCH_RESULT_TEAM_1_WIN = 1
MATCH_RESULT_TEAM_2_WIN = 2
MATCH_RESULT_DRAW = 3
MATCH_RESULT_BAD_DRAW = 4

POWERUP_AIRSTRIKE = 1
POWERUP_EMP = 2

# object sizes
TANK_SIZE = 1
BASE_SIZE = 2


# ====================================================================================
#                        BEHIND THE SCENE. YOU CAN SAFELY SKIP THIS
#                  Note: Don't try to modify this. It can ruin your life.
# ====================================================================================

# =============================================
# Get the host and port from argument
# =============================================
logger = Logger()

host = "127.0.0.1"
port = 3011
key = 0

_argv = sys.argv
for _i, _arg in enumerate(_argv):
    if _arg == "-h" and _i + 1 < len(_argv):
        host = _argv[_i + 1]
    elif _arg == "-p" and _i + 1 < len(_argv):
        port = int(_argv[_i + 1])
    elif _arg == "-k" and _i + 1 < len(_argv):
        key = int(_argv[_i + 1])
    elif _arg == "-l" and _i + 1 < len(_argv):
        logger.start_logfile(_argv[_i + 1])


# =============================================
# Utilities
#
# The protocol packs binary data into a string: every byte becomes one
# character whose code point is 0..255. The string then travels as a UTF-8
# text frame. Encode/decode below keep that convention so the bytes match
# what the server produces and expects.
# =============================================
def _to_chars(raw):
    return "".join(chr(b) for b in raw)


def _to_bytes(string, offset, count):
    return bytes(ord(string[offset + i]) & 0xFF for i in range(count))


def EncodeInt8(number):
    return chr(int(number) & 0xFF)


def EncodeUInt8(number):
    return chr(int(number) & 0xFF)


def EncodeInt16(number):
    return _to_chars(struct.pack("<h", int(number)))


def EncodeUInt16(number):
    return _to_chars(struct.pack("<H", int(number) & 0xFFFF))


def EncodeFloat32(number):
    return _to_chars(struct.pack("<f", float(number)))


def DecodeInt8(string, offset):
    value = ord(string[offset]) & 0xFF
    return value - 256 if value > 127 else value


def DecodeUInt8(string, offset):
    return ord(string[offset]) & 0xFF


def DecodeInt16(string, offset):
    return struct.unpack("<h", _to_bytes(string, offset, 2))[0]


def DecodeUInt16(string, offset):
    return struct.unpack("<H", _to_bytes(string, offset, 2))[0]


def DecodeFloat32(string, offset):
    return struct.unpack("<f", _to_bytes(string, offset, 4))[0]


def PacketToString(data):
    return " ".join(str(ord(c)) for c in data)


# =============================================
# Game objects
# =============================================
class Obstacle(object):
    def __init__(self):
        self.m_id = 0
        self.m_x = 0
        self.m_y = 0
        self.m_HP = 0
        self.m_destructible = True


class Base(object):
    def __init__(self):
        self.m_id = 0
        self.m_team = 0
        self.m_type = 0
        self.m_HP = 0
        self.m_x = 0
        self.m_y = 0


class Tank(object):
    def __init__(self):
        self.m_id = 0
        self.m_x = 0
        self.m_y = 0
        self.m_team = TEAM_1
        self.m_type = TANK_LIGHT
        self.m_HP = 0
        self.m_direction = DIRECTION_UP
        self.m_speed = 0
        self.m_rateOfFire = 0
        self.m_coolDown = 0
        self.m_damage = 0
        self.m_disabled = 0


class Bullet(object):
    def __init__(self):
        self.m_id = 0
        self.m_x = 0
        self.m_y = 0
        self.m_team = TEAM_1
        self.m_type = TANK_MEDIUM
        self.m_direction = DIRECTION_UP
        self.m_speed = 0
        self.m_damage = 0
        self.m_live = False


class Strike(object):
    def __init__(self):
        self.m_id = 0
        self.m_x = 0
        self.m_y = 0
        self.m_team = TEAM_1
        self.m_type = POWERUP_AIRSTRIKE
        self.m_countDown = 0
        self.m_live = False


class PowerUp(object):
    def __init__(self):
        self.m_id = 0
        self.m_active = 0
        self.m_type = 0
        self.m_x = 0
        self.m_y = 0


g_team = -1
g_state = STATE_WAITING_FOR_PLAYERS
g_map = [0] * (MAP_W * MAP_H)
g_obstacles = {}
g_hardObstacles = []
g_tanks = {TEAM_1: {}, TEAM_2: {}}
g_bullets = {TEAM_1: {}, TEAM_2: {}}
g_bases = {TEAM_1: {}, TEAM_2: {}}
g_powerUps = {}
g_strikes = {TEAM_1: {}, TEAM_2: {}}

g_matchResult = MATCH_RESULT_NOT_FINISH
g_inventory = {TEAM_1: [], TEAM_2: []}

g_timeLeft = 0


# =============================================
# Protocol - Sending and updating
# =============================================
SOCKET_IDLE = 0
SOCKET_CONNECTING = 1
SOCKET_CONNECTED = 2

COMMAND_PING = 0
COMMAND_SEND_KEY = 1
COMMAND_SEND_TEAM = 2
COMMAND_UPDATE_STATE = 3
COMMAND_UPDATE_MAP = 4
COMMAND_UPDATE_TANK = 5
COMMAND_UPDATE_BULLET = 6
COMMAND_UPDATE_OBSTACLE = 7
COMMAND_UPDATE_BASE = 8
COMMAND_REQUEST_CONTROL = 9
COMMAND_CONTROL_PLACE = 10
COMMAND_CONTROL_UPDATE = 11
COMMAND_UPDATE_POWERUP = 12
COMMAND_MATCH_RESULT = 13
COMMAND_UPDATE_INVENTORY = 14
COMMAND_UPDATE_TIME = 15
COMMAND_CONTROL_USE_POWERUP = 16
COMMAND_UPDATE_STRIKE = 17

socket = None
socketStatus = SOCKET_IDLE

# OnPlaceTankRequest must not run in the middle of parsing a packet: the same
# packet also carries the map and the initial full sync. It is deferred to the
# end of the packet, which is what the Javascript bot's setTimeout achieves.
_placementPending = False


def Send(data):
    if socketStatus == SOCKET_CONNECTED and data:
        socket.send_text(data)


def OnMessage(data):
    global g_team, g_state, g_timeLeft, _placementPending

    readOffset = 0
    while True:
        command = DecodeUInt8(data, readOffset)
        readOffset += 1

        if command == COMMAND_SEND_TEAM:
            g_team = DecodeUInt8(data, readOffset)
            readOffset += 1
        elif command == COMMAND_UPDATE_STATE:
            state = DecodeUInt8(data, readOffset)
            readOffset += 1

            if g_state == STATE_WAITING_FOR_PLAYERS and state == STATE_TANK_PLACEMENT:
                g_state = state
                _placementPending = True
            else:
                g_state = state
        elif command == COMMAND_UPDATE_MAP:
            del g_hardObstacles[:]
            for i in range(MAP_W):
                for j in range(MAP_H):
                    block = DecodeUInt8(data, readOffset)
                    readOffset += 1
                    g_map[j * MAP_W + i] = block

                    if block == BLOCK_HARD_OBSTACLE:
                        temp = Obstacle()
                        temp.m_id = -1
                        temp.m_x = i
                        temp.m_y = j
                        temp.m_HP = 9999
                        temp.m_destructible = False
                        g_hardObstacles.append(temp)
        elif command == COMMAND_UPDATE_TIME:
            g_timeLeft = DecodeInt16(data, readOffset)
            readOffset += 2
        elif command == COMMAND_UPDATE_OBSTACLE:
            readOffset += ProcessUpdateObstacleCommand(data, readOffset)
        elif command == COMMAND_UPDATE_TANK:
            readOffset += ProcessUpdateTankCommand(data, readOffset)
        elif command == COMMAND_UPDATE_BULLET:
            readOffset += ProcessUpdateBulletCommand(data, readOffset)
        elif command == COMMAND_UPDATE_BASE:
            readOffset += ProcessUpdateBaseCommand(data, readOffset)
        elif command == COMMAND_MATCH_RESULT:
            readOffset += ProcessMatchResultCommand(data, readOffset)
        elif command == COMMAND_UPDATE_POWERUP:
            readOffset += ProcessUpdatePowerUpCommand(data, readOffset)
        elif command == COMMAND_UPDATE_STRIKE:
            readOffset += ProcessUpdateStrikeCommand(data, readOffset)
        elif command == COMMAND_UPDATE_INVENTORY:
            readOffset += ProcessUpdateInventoryCommand(data, readOffset)
        elif command == COMMAND_REQUEST_CONTROL:
            Update()
        else:
            readOffset += 1
            logger.print("Invalid command id: %s" % command)

        if readOffset >= len(data):
            break

    if _placementPending:
        _placementPending = False
        OnPlaceTankRequest()


def SendKey():
    if socketStatus == SOCKET_CONNECTED:
        packet = EncodeUInt8(COMMAND_SEND_KEY) + EncodeInt8(key)
        Send(packet)


def ProcessUpdateObstacleCommand(data, originalOffset):
    offset = originalOffset
    obstacle_id = DecodeUInt8(data, offset); offset += 1
    x = DecodeUInt8(data, offset); offset += 1
    y = DecodeUInt8(data, offset); offset += 1
    HP = DecodeUInt8(data, offset); offset += 1

    obstacle = g_obstacles.get(obstacle_id)
    if obstacle is None:
        obstacle = Obstacle()
        g_obstacles[obstacle_id] = obstacle
    obstacle.m_id = obstacle_id
    obstacle.m_x = x
    obstacle.m_y = y
    obstacle.m_HP = HP

    if obstacle.m_HP <= 0:
        g_map[y * MAP_W + x] = BLOCK_GROUND

    return offset - originalOffset


def ProcessUpdateTankCommand(data, originalOffset):
    offset = originalOffset
    tank_id = DecodeUInt8(data, offset); offset += 1
    team = DecodeUInt8(data, offset); offset += 1
    tank_type = DecodeUInt8(data, offset); offset += 1
    HP = DecodeUInt16(data, offset); offset += 2
    direction = DecodeUInt8(data, offset); offset += 1
    speed = DecodeFloat32(data, offset); offset += 4
    ROF = DecodeUInt8(data, offset); offset += 1
    cooldown = DecodeUInt8(data, offset); offset += 1
    damage = DecodeUInt8(data, offset); offset += 1
    disabled = DecodeUInt8(data, offset); offset += 1
    x = DecodeFloat32(data, offset); offset += 4
    y = DecodeFloat32(data, offset); offset += 4

    tank = g_tanks[team].get(tank_id)
    if tank is None:
        tank = Tank()
        g_tanks[team][tank_id] = tank
    tank.m_id = tank_id
    tank.m_team = team
    tank.m_type = tank_type
    tank.m_HP = HP
    tank.m_direction = direction
    tank.m_speed = speed
    tank.m_rateOfFire = ROF
    tank.m_coolDown = cooldown
    tank.m_damage = damage
    tank.m_disabled = disabled
    tank.m_x = x
    tank.m_y = y

    return offset - originalOffset


def ProcessUpdateBulletCommand(data, originalOffset):
    offset = originalOffset
    bullet_id = DecodeUInt8(data, offset); offset += 1
    live = DecodeUInt8(data, offset); offset += 1
    team = DecodeUInt8(data, offset); offset += 1
    bullet_type = DecodeUInt8(data, offset); offset += 1
    direction = DecodeUInt8(data, offset); offset += 1
    speed = DecodeFloat32(data, offset); offset += 4
    damage = DecodeUInt8(data, offset); offset += 1
    DecodeUInt8(data, offset); offset += 1  # hit flag, not used
    x = DecodeFloat32(data, offset); offset += 4
    y = DecodeFloat32(data, offset); offset += 4

    bullet = g_bullets[team].get(bullet_id)
    if bullet is None:
        bullet = Bullet()
        g_bullets[team][bullet_id] = bullet
    bullet.m_id = bullet_id
    bullet.m_live = bool(live)
    bullet.m_team = team
    bullet.m_type = bullet_type
    bullet.m_direction = direction
    bullet.m_speed = speed
    bullet.m_damage = damage
    bullet.m_x = x
    bullet.m_y = y

    return offset - originalOffset


def ProcessUpdatePowerUpCommand(data, originalOffset):
    offset = originalOffset
    powerup_id = DecodeUInt8(data, offset); offset += 1
    active = DecodeUInt8(data, offset); offset += 1
    powerup_type = DecodeUInt8(data, offset); offset += 1
    x = DecodeFloat32(data, offset); offset += 4
    y = DecodeFloat32(data, offset); offset += 4

    powerup = g_powerUps.get(powerup_id)
    if powerup is None:
        powerup = PowerUp()
        g_powerUps[powerup_id] = powerup
    powerup.m_id = powerup_id
    powerup.m_active = active
    powerup.m_type = powerup_type
    powerup.m_x = x
    powerup.m_y = y

    return offset - originalOffset


def ProcessUpdateBaseCommand(data, originalOffset):
    offset = originalOffset
    base_id = DecodeUInt8(data, offset); offset += 1
    team = DecodeUInt8(data, offset); offset += 1
    base_type = DecodeUInt8(data, offset); offset += 1
    HP = DecodeUInt16(data, offset); offset += 2
    x = DecodeFloat32(data, offset); offset += 4
    y = DecodeFloat32(data, offset); offset += 4

    base = g_bases[team].get(base_id)
    if base is None:
        base = Base()
        g_bases[team][base_id] = base
    base.m_id = base_id
    base.m_team = team
    base.m_type = base_type
    base.m_HP = HP
    base.m_x = x
    base.m_y = y

    return offset - originalOffset


def ProcessUpdateInventoryCommand(data, originalOffset):
    offset = originalOffset

    number1 = DecodeUInt8(data, offset); offset += 1
    inventory1 = []
    for _ in range(number1):
        inventory1.append(DecodeUInt8(data, offset))
        offset += 1

    number2 = DecodeUInt8(data, offset); offset += 1
    inventory2 = []
    for _ in range(number2):
        inventory2.append(DecodeUInt8(data, offset))
        offset += 1

    g_inventory[TEAM_1] = inventory1
    g_inventory[TEAM_2] = inventory2

    return offset - originalOffset


def ProcessUpdateStrikeCommand(data, originalOffset):
    offset = originalOffset
    strike_id = DecodeUInt8(data, offset); offset += 1
    team = DecodeUInt8(data, offset); offset += 1
    strike_type = DecodeUInt8(data, offset); offset += 1
    live = DecodeUInt8(data, offset); offset += 1
    countDown = DecodeUInt8(data, offset); offset += 1
    x = DecodeFloat32(data, offset); offset += 4
    y = DecodeFloat32(data, offset); offset += 4

    strike = g_strikes[team].get(strike_id)
    if strike is None:
        strike = Strike()
        g_strikes[team][strike_id] = strike
    strike.m_id = strike_id
    strike.m_live = bool(live)
    strike.m_team = team
    strike.m_type = strike_type
    strike.m_countDown = countDown
    strike.m_x = x
    strike.m_y = y

    return offset - originalOffset


def ProcessMatchResultCommand(data, originalOffset):
    global g_matchResult, g_state

    offset = originalOffset
    g_matchResult = DecodeUInt8(data, offset); offset += 1
    # update state for safety, server should also send a msg update state
    g_state = STATE_FINISHED

    return offset - originalOffset


class ClientCommand(object):
    def __init__(self):
        self.m_direction = 0
        self.m_move = False
        self.m_shoot = False
        self.m_dirty = False


clientCommands = [ClientCommand() for _ in range(NUMBER_OF_TANK)]

# Pending command as a string.
g_commandToBeSent = ""


####################################################################################
#                                                                                  #
#                                    GAME RULES                                    #
#                                                                                  #
####################################################################################
# - The game is played on a map of 20x20 blocks where [x,y] is referred as the     #
# block at column x and row y.                                                     #
# - Each team has 1 main base, 2 side bases and 4 tanks.                           #
# - At the beginning of a game, each player will choose 4 tanks and place them     #
# on the map (not on any bases/obstacles/tanks).                                   #
# - The game is played in real-time mode. Each player will control 4 tanks in      #
# order to defend their bases and at the same time, try to destroy their enemy's   #
# bases.                                                                           #
# - Your tank bullets or cannon shells will pass other allied tank (not friendly   #
# fire), but will damage your own bases, so watch where you firing.                #
# - A destroyed tank will allow bullet to pass through it, but still not allow     #
# other tanks to pass through.                                                     #
# - When the game starts (and after each 30 seconds), a random power-up will be    #
# spawn at 1 of 3 bridges (if there are still space) at location:                  #
# [10.5, 1.5], [10.5, 10.5], [10.5, 19.5].                                         #
# - Power-ups are friendly-fired and have area of effect (AOE) damage. All units   #
# near the struck location will be affected. Use them wisely.                      #
# - The game is over when:                                                         #
#   + The main base of 1 team is destroyed. The other team is the winner.          #
#   + If all tanks of a team are destroyed, the other team is the winner.          #
#   + After 120 seconds, if both main bases are not destroyed, the team with more  #
#   side bases remaining is the winner.                                            #
#   + If both team have the same bases remaining, the game will change to "Sudden  #
#   Death" mode. In Sudden Death mode:                                             #
#     * 2 teams will play for extra 30 seconds.                                    #
#     * All destructible obstacles are removed.                                    #
#     * If 1 team can destroy any base, they are the winner.                       #
#     * After Sudden Death mode is over, the team has more tanks remaining is the  #
#     winner.                                                                      #
#   + The time is over. If it's an active game (i.e. Some tanks and/or bases are   #
#   destroyed), the result is a DRAW. If nothing is destroyed, it's a BAD_DRAW.    #
####################################################################################

# ====================================================================================
#                                       NOTE:
# ====================================================================================
# Do not modify the code above, you won't be able to 'hack',
# all data sent to server is double checked there.
# Further more, if you cause any damage to the server or
# wrong match result, you'll be disqualified right away.
#
#
#
# That's pretty much about it. Now, let's start coding.
# ====================================================================================


# ====================================================================================
# COMMAND FUNCTIONS: THESE ARE FUNCTIONS THAT HELP YOU TO CONTROL YOUR LITTLE ARMY
# ====================================================================================

def PlaceTank(tank_type, x, y):
    """Call this inside OnPlaceTankRequest() 4 times, to pick and place your tank.

    First param is the tank you want to use: TANK_LIGHT, TANK_MEDIUM or TANK_HEAVY.
    Then the coordinate you want to place. Must be integer.
    """
    global g_commandToBeSent
    g_commandToBeSent += EncodeUInt8(COMMAND_CONTROL_PLACE)
    g_commandToBeSent += EncodeUInt8(tank_type)
    g_commandToBeSent += EncodeUInt8(int(x))
    g_commandToBeSent += EncodeUInt8(int(y))


def CommandTank(tank_id, turn, move, shoot):
    """Call this inside Update(). This function will help you control your tank.

    - First parameter is the id of your tank (0 to 3), in your creation order
      when you placed your tank.
    - Second parameter is the direction you want to turn your tank into. It can be
      DIRECTION_UP, DIRECTION_LEFT, DIRECTION_DOWN or DIRECTION_RIGHT.
      If you leave this param None, the tank will keep its current direction.
    - Third parameter: True / False, whether to move your tank forward, or stay still.
    - Fourth parameter: True / False, whether to use your tank's main cannon.
      aka. Pew pew pew! Careful about the cooldown though.

    A tank you do not command this loop simply does nothing this loop.
    """
    # Save to a list of command, and send later.
    # This is to prevent player to send duplicate command.
    # Duplicate command will overwrite the previous one. We just send one.
    if turn is not None:
        clientCommands[tank_id].m_direction = turn
    else:
        my_tank = GetMyTank(tank_id)
        clientCommands[tank_id].m_direction = my_tank.m_direction if my_tank else 0

    clientCommands[tank_id].m_move = move
    clientCommands[tank_id].m_shoot = shoot
    clientCommands[tank_id].m_dirty = True


def UseAirstrike(x, y):
    """Use the Airstrike powerup on a position. Param can be float or integer.

    WARNING: ALL POWERUP ARE FRIENDLY-FIRE ENABLED.
    YOUR TANK OR YOUR BASE CAN BE HARMED IF IT'S INSIDE THE AOE OF THE STRIKE.
    """
    global g_commandToBeSent
    if HasAirstrike():
        g_commandToBeSent += EncodeUInt8(COMMAND_CONTROL_USE_POWERUP)
        g_commandToBeSent += EncodeUInt8(POWERUP_AIRSTRIKE)
        g_commandToBeSent += EncodeFloat32(x)
        g_commandToBeSent += EncodeFloat32(y)


def UseEMP(x, y):
    """Same as UseAirstrike, but EMP instead."""
    global g_commandToBeSent
    if HasEMP():
        g_commandToBeSent += EncodeUInt8(COMMAND_CONTROL_USE_POWERUP)
        g_commandToBeSent += EncodeUInt8(POWERUP_EMP)
        g_commandToBeSent += EncodeFloat32(x)
        g_commandToBeSent += EncodeFloat32(y)


def SendCommand():
    """Called at the end of Update() or OnPlaceTankRequest().

    I've already called it for you, don't delete it.
    """
    global g_commandToBeSent

    for i in range(NUMBER_OF_TANK):
        if clientCommands[i].m_dirty:
            g_commandToBeSent += EncodeUInt8(COMMAND_CONTROL_UPDATE)
            g_commandToBeSent += EncodeUInt8(i)
            g_commandToBeSent += EncodeUInt8(clientCommands[i].m_direction)
            g_commandToBeSent += EncodeUInt8(1 if clientCommands[i].m_move else 0)
            g_commandToBeSent += EncodeUInt8(1 if clientCommands[i].m_shoot else 0)

            clientCommands[i].m_dirty = False

    Send(g_commandToBeSent)
    g_commandToBeSent = ""


# ====================================================================================
# HELPING FUNCTIONS: THESE ARE FUNCTIONS THAT HELP YOU RETRIEVE GAME VARIABLES
# ====================================================================================
def GetTileAt(x, y):
    """Return landscape type of the tile block on the map.

    It'll return one of: BLOCK_GROUND, BLOCK_WATER, BLOCK_HARD_OBSTACLE,
    BLOCK_SOFT_OBSTACLE, BLOCK_BASE.
    """
    return g_map[int(y) * MAP_W + int(x)]


def GetObstacleList():
    """Return the obstacle list, both destructible and non destructible.

    This does not return water type tile.
    """
    return list(g_obstacles.values()) + list(g_hardObstacles)


def GetMyTeam():
    """Return your current team, either TEAM_1 or TEAM_2.

    Obviously, your opponent is the other team.
    """
    return g_team


def GetOpponentTeam():
    return TEAM_2 if g_team == TEAM_1 else TEAM_1


def GetMyTank(tank_id):
    """Return your tank, just give the id. None if it does not exist yet."""
    return g_tanks[g_team].get(tank_id) if g_team in g_tanks else None


def GetEnemyTank(tank_id):
    """Return enemy tank, just give the id. None if it does not exist yet."""
    return g_tanks[GetOpponentTeam()].get(tank_id) if g_team in g_tanks else None


def GetPowerUpList():
    """Return active powerup list."""
    return [p for p in g_powerUps.values() if p.m_active]


def HasAirstrike():
    """Call this to see if you have the airstrike powerup."""
    return POWERUP_AIRSTRIKE in g_inventory.get(g_team, [])


def HasEMP():
    """Call this to see if you have the EMP powerup."""
    return POWERUP_EMP in g_inventory.get(g_team, [])


def GetIncomingStrike():
    """Return every strike currently in the air, yours and the enemy's."""
    incoming = []
    for team in (TEAM_1, TEAM_2):
        for strike in g_strikes[team].values():
            if strike.m_live:
                incoming.append(strike)
    return incoming


# ====================================================================================
# YOUR FUNCTIONS. YOU IMPLEMENT YOUR STUFF HERE.
# ====================================================================================
def OnPlaceTankRequest():
    # This function is called at the start of the game. You place your tank according
    # to your strategy here.
    if GetMyTeam() == TEAM_1:
        PlaceTank(TANK_LIGHT, 5, 2)
        PlaceTank(TANK_MEDIUM, 3, 8)
        PlaceTank(TANK_HEAVY, 6, 10)
        PlaceTank(TANK_LIGHT, 4, 14)
    elif GetMyTeam() == TEAM_2:
        PlaceTank(TANK_LIGHT, 16, 4)
        PlaceTank(TANK_MEDIUM, 17, 8)
        PlaceTank(TANK_HEAVY, 17, 13)
        PlaceTank(TANK_HEAVY, 16, 19)

    # Leave this here, don't remove it.
    # This command will send all of your tank command to server
    SendCommand()


def Update():
    # =========================================================================
    # Do nothing if the match is ended
    # You should keep this. Removing it probably won't affect much, but just keep it.
    # =========================================================================
    if g_state == STATE_FINISHED:
        if ((g_matchResult == MATCH_RESULT_TEAM_1_WIN and GetMyTeam() == TEAM_1)
                or (g_matchResult == MATCH_RESULT_TEAM_2_WIN and GetMyTeam() == TEAM_2)):
            logger.print("I WON. I WON. I'M THE BEST!!!")
        elif ((g_matchResult == MATCH_RESULT_TEAM_2_WIN and GetMyTeam() == TEAM_1)
                or (g_matchResult == MATCH_RESULT_TEAM_1_WIN and GetMyTeam() == TEAM_2)):
            logger.print("DAMN, I LOST. THAT GUY WAS JUST LUCKY!!!")
        else:
            logger.print("DRAW.. BORING!")
        return

    # =========================================================================
    # Check if there will be any airstrike or EMP.
    # GetIncomingStrike() returns strikes called by your team AND the enemy team.
    # =========================================================================
    for strike in GetIncomingStrike():
        x = strike.m_x
        y = strike.m_y
        count = strike.m_countDown  # Delay (in server loop) before it lands.
        strike_type = strike.m_type

        if strike_type == POWERUP_AIRSTRIKE:
            # You may want to move your tank away if the strike is on top of it.
            pass
        elif strike_type == POWERUP_EMP:
            # Run... RUN!!!!
            pass

    # =========================================================================
    # Get power up list on the map. You may want to move your tank there and
    # secure it before your enemy does. You get coordinates and type from it.
    # =========================================================================
    for powerup in GetPowerUpList():
        x = powerup.m_x
        y = powerup.m_y
        if powerup.m_type == POWERUP_AIRSTRIKE:
            # You may want to move your tank to this position to secure it.
            pass
        elif powerup.m_type == POWERUP_EMP:
            pass

    # =========================================================================
    # This is an example on how you command your tanks.
    # In this example, I go through all of my "still intact" tanks, and give
    # them random commands.
    # =========================================================================
    for i in range(NUMBER_OF_TANK):
        tank = GetMyTank(i)
        # Don't waste effort if tank was dead
        if tank is None or tank.m_HP == 0:
            continue

        # Run randomly and fire as soon as cooldown finishes.
        # You may want a more ... intelligent algorithm here.
        if random.random() > 0.9:
            direction = random.randint(1, 4)
            # Turn into the direction, keep moving, and firing like there is no tomorrow
            CommandTank(i, direction, True, True)
        else:
            # Keep the old direction, keep on moving and firing.
            CommandTank(i, None, True, True)

    # =========================================================================
    # This is an example on how you use your power up if you acquire one.
    # If you have airstrike or EMP, you may use them anytime.
    # I just give a primitive example here: I strike the first enemy tank, as
    # soon as I acquire a power up.
    # =========================================================================
    if HasAirstrike():
        for i in range(NUMBER_OF_TANK):
            enemy = GetEnemyTank(i)
            if enemy is not None and enemy.m_HP > 0:
                UseAirstrike(enemy.m_x, enemy.m_y)  # BAM!!!
                break

    if HasEMP():
        for i in range(NUMBER_OF_TANK):
            enemy = GetEnemyTank(i)
            if enemy is not None and enemy.m_HP > 0:
                UseEMP(enemy.m_x, enemy.m_y)
                break

    # Leave this here, don't remove it.
    # This command will send all of your tank command to server
    SendCommand()


# ====================================================================================
#                        BEHIND THE SCENE. YOU CAN SAFELY SKIP THIS
# ====================================================================================
def main():
    global socket, socketStatus

    socket = WebSocket(host, port)
    socketStatus = SOCKET_CONNECTING
    try:
        socket.connect()
    except Exception as exc:
        socketStatus = SOCKET_IDLE
        logger.print("Socket error: %s" % exc)
        return 1

    logger.print("Socket connected")
    socketStatus = SOCKET_CONNECTED
    SendKey()

    try:
        while True:
            opcode, payload = socket.recv()
            if opcode == 0x1:
                OnMessage(payload.decode("utf-8"))
    except WebSocketClosed as exc:
        socketStatus = SOCKET_IDLE
        logger.print("Socket closed: %s" % exc)
    except KeyboardInterrupt:
        pass
    finally:
        socket.close()
        logger.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
