"""Minimal WebSocket client for the AI tank bot.

Pure standard library, no pip install needed - same idea as the bundled
NodeWS folder used by the Javascript bot.
"""

from .websocket import WebSocket, WebSocketClosed, WebSocketError
from .logger import Logger

__all__ = ["WebSocket", "WebSocketClosed", "WebSocketError", "Logger"]
