"""A small blocking WebSocket (RFC 6455) client, standard library only.

Only what this game needs: connect, send a text frame, receive text frames.
Ping/pong and close are handled transparently.
"""

import base64
import hashlib
import os
import socket
import struct

# Magic value from RFC 6455, used to verify the server handshake
_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

OPCODE_CONTINUATION = 0x0
OPCODE_TEXT = 0x1
OPCODE_BINARY = 0x2
OPCODE_CLOSE = 0x8
OPCODE_PING = 0x9
OPCODE_PONG = 0xA


class WebSocketError(Exception):
    """Handshake or protocol failure."""


class WebSocketClosed(Exception):
    """The peer closed the connection."""

    def __init__(self, code=1006, reason=""):
        Exception.__init__(self, "closed: %s / %s" % (code, reason))
        self.code = code
        self.reason = reason


class WebSocket(object):
    def __init__(self, host, port, path="/"):
        self._host = host
        self._port = int(port)
        self._path = path
        self._sock = None
        self._buffer = b""

    # ------------------------------------------------------------------
    # Connection
    # ------------------------------------------------------------------
    def connect(self, timeout=10):
        self._sock = socket.create_connection((self._host, self._port), timeout)
        self._sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        # The game runs for minutes with steady traffic, so no read timeout
        # after the handshake succeeds.
        self._sock.settimeout(None)

        key = base64.b64encode(os.urandom(16)).decode("ascii")
        request = (
            "GET %s HTTP/1.1\r\n"
            "Host: %s:%d\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            "Sec-WebSocket-Key: %s\r\n"
            "Sec-WebSocket-Version: 13\r\n"
            "\r\n" % (self._path, self._host, self._port, key)
        )
        self._sock.sendall(request.encode("ascii"))

        # Read until the end of the response headers. Anything read past that
        # point is already frame data, so it must be kept.
        while b"\r\n\r\n" not in self._buffer:
            chunk = self._sock.recv(4096)
            if not chunk:
                raise WebSocketError("server closed the connection during handshake")
            self._buffer += chunk

        head, _, rest = self._buffer.partition(b"\r\n\r\n")
        self._buffer = rest

        lines = head.decode("latin-1").split("\r\n")
        if "101" not in lines[0]:
            raise WebSocketError("bad handshake response: %s" % lines[0])

        accept = None
        for line in lines[1:]:
            name, _, value = line.partition(":")
            if name.strip().lower() == "sec-websocket-accept":
                accept = value.strip()

        digest = hashlib.sha1((key + _GUID).encode("ascii")).digest()
        expected = base64.b64encode(digest).decode("ascii")
        if accept != expected:
            raise WebSocketError("Sec-WebSocket-Accept mismatch")

    def close(self):
        if self._sock is not None:
            try:
                self._send_frame(OPCODE_CLOSE, struct.pack("!H", 1000))
            except (socket.error, OSError):
                pass
            try:
                self._sock.close()
            except (socket.error, OSError):
                pass
            self._sock = None

    # ------------------------------------------------------------------
    # Sending
    # ------------------------------------------------------------------
    def send_text(self, text):
        """Send a str as a text frame.

        The game protocol packs each byte of the payload into one character
        with a code point in 0..255, so encoding here must be UTF-8 to match
        what the Javascript server does with the same string.
        """
        self._send_frame(OPCODE_TEXT, text.encode("utf-8"))

    def _send_frame(self, opcode, payload):
        if self._sock is None:
            raise WebSocketClosed()

        header = bytearray()
        header.append(0x80 | opcode)  # FIN + opcode

        length = len(payload)
        # A client must always mask, hence the 0x80 on the length byte.
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack("!H", length)
        else:
            header.append(0x80 | 127)
            header += struct.pack("!Q", length)

        mask = os.urandom(4)
        header += mask

        masked = bytearray(payload)
        for i in range(len(masked)):
            masked[i] ^= mask[i & 3]

        self._sock.sendall(bytes(header) + bytes(masked))

    # ------------------------------------------------------------------
    # Receiving
    # ------------------------------------------------------------------
    def recv(self):
        """Block until a full application message arrives.

        Returns (opcode, payload_bytes). Fragmented messages are reassembled;
        ping/pong is answered here and never surfaces to the caller.
        """
        fragments = b""
        fragment_opcode = None

        while True:
            b0, b1 = self._read_exactly(2)
            fin = b0 & 0x80
            opcode = b0 & 0x0F
            is_masked = b1 & 0x80
            length = b1 & 0x7F

            if length == 126:
                length = struct.unpack("!H", self._read_exactly(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read_exactly(8))[0]

            mask = self._read_exactly(4) if is_masked else None
            payload = self._read_exactly(length) if length else b""

            if mask is not None:
                unmasked = bytearray(payload)
                for i in range(len(unmasked)):
                    unmasked[i] ^= mask[i & 3]
                payload = bytes(unmasked)

            if opcode == OPCODE_CLOSE:
                code = 1005
                reason = ""
                if len(payload) >= 2:
                    code = struct.unpack("!H", payload[:2])[0]
                    reason = payload[2:].decode("utf-8", "replace")
                try:
                    self._send_frame(OPCODE_CLOSE, payload[:2])
                except (socket.error, OSError, WebSocketClosed):
                    pass
                raise WebSocketClosed(code, reason)

            if opcode == OPCODE_PING:
                self._send_frame(OPCODE_PONG, payload)
                continue

            if opcode == OPCODE_PONG:
                continue

            if opcode == OPCODE_CONTINUATION:
                fragments += payload
                if fin:
                    return fragment_opcode, fragments
            else:
                if fin:
                    return opcode, payload
                fragment_opcode = opcode
                fragments = payload

    def _read_exactly(self, count):
        while len(self._buffer) < count:
            try:
                chunk = self._sock.recv(65536)
            except (socket.error, OSError) as exc:
                raise WebSocketClosed(1006, str(exc))
            if not chunk:
                raise WebSocketClosed(1006, "connection reset")
            self._buffer += chunk

        data = self._buffer[:count]
        self._buffer = self._buffer[count:]
        return data
