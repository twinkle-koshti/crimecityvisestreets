"""Synchronous room state for friends multiplayer.

The WebSocket layer in main.py owns all I/O; this module only manages room
membership, host rules, ready flags, reconnect grace data and validation so
it can be unit-tested without sockets.
"""

from __future__ import annotations

import secrets
import time
from dataclasses import dataclass, field

MAX_ROOM_PLAYERS = 4
ROOM_CODE_LENGTH = 6
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no O/0/I/1 confusion
ROOM_GRACE_SECONDS = 20.0
MAX_ROOMS = 500
SPAWN_POINTS = [
    [-6.0, 0.0, -6.0],
    [6.0, 0.0, -6.0],
    [-6.0, 0.0, 6.0],
    [6.0, 0.0, 6.0],
]


class RoomError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class Member:
    token: str
    player_id: str
    name: str
    ready: bool = False
    connected: bool = True
    host: bool = False
    spawn: int = 0
    disconnected_at: float | None = None

    def public(self) -> dict:
        return {
            "id": self.player_id,
            "name": self.name,
            "ready": bool(self.ready),
            "connected": bool(self.connected),
            "host": bool(self.host),
            "spawn": int(self.spawn),
        }


@dataclass
class Room:
    code: str
    phase: str = "lobby"
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    members: dict[str, Member] = field(default_factory=dict)

    def host(self) -> Member | None:
        for member in self.members.values():
            if member.host:
                return member
        return None

    def snapshot(self) -> dict:
        host = self.host()
        return {
            "code": self.code,
            "phase": self.phase,
            "max_players": MAX_ROOM_PLAYERS,
            "host_id": host.player_id if host else None,
            "players": [m.public() for m in self.members.values()],
            "spawn_points": SPAWN_POINTS,
        }

    def member_by_id(self, player_id: str) -> Member | None:
        for member in self.members.values():
            if member.player_id == player_id:
                return member
        return None

    def _transfer_host(self):
        if self.host() is not None:
            return
        candidates = sorted(self.members.values(), key=lambda m: (not m.connected, m.spawn))
        if candidates:
            candidates[0].host = True
            candidates[0].ready = False


def normalize_code(raw) -> str:
    if not isinstance(raw, str):
        raise RoomError("invalid_code", "Room code must be 6 characters.")
    code = raw.strip().upper()
    if len(code) != ROOM_CODE_LENGTH or any(ch not in ROOM_CODE_ALPHABET for ch in code):
        raise RoomError("invalid_code", "Room code must be 6 characters (letters and digits 2-9).")
    return code


class RoomManager:
    def __init__(self):
        self.rooms: dict[str, Room] = {}

    def _next_code(self) -> str:
        for _ in range(200):
            code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(ROOM_CODE_LENGTH))
            if code not in self.rooms:
                return code
        raise RoomError("room_create_failed", "Could not allocate a room code, try again.")

    def _evict_old_rooms(self):
        if len(self.rooms) < MAX_ROOMS:
            return
        ordered = sorted(self.rooms.values(), key=lambda r: r.updated_at)
        for room in ordered:
            if len(self.rooms) < MAX_ROOMS:
                break
            if room.phase == "lobby" and not any(m.connected for m in room.members.values()):
                self.rooms.pop(room.code, None)

    def _free_spawn(self, room: Room) -> int:
        used = {m.spawn for m in room.members.values()}
        for idx in range(MAX_ROOM_PLAYERS):
            if idx not in used:
                return idx
        return 0

    def create_room(self, player_id: str, name: str) -> tuple[Room, Member]:
        self._evict_old_rooms()
        code = self._next_code()
        room = Room(code=code)
        member = Member(
            token=secrets.token_urlsafe(18),
            player_id=player_id,
            name=name,
            ready=False,
            connected=True,
            host=True,
            spawn=0,
        )
        room.members[member.token] = member
        self.rooms[code] = room
        return room, member

    def join_room(self, code_raw, player_id: str, name: str) -> tuple[Room, Member]:
        code = normalize_code(code_raw)
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "No room found with that code.")
        if len(room.members) >= MAX_ROOM_PLAYERS:
            raise RoomError("room_full", f"Room is full ({MAX_ROOM_PLAYERS}/{MAX_ROOM_PLAYERS}).")
        if room.phase != "lobby":
            raise RoomError("match_in_progress", "This room is already in a match.")
        member = Member(
            token=secrets.token_urlsafe(18),
            player_id=player_id,
            name=name,
            ready=False,
            connected=True,
            host=False,
            spawn=self._free_spawn(room),
        )
        room.members[member.token] = member
        room.updated_at = time.time()
        return room, member

    def reconnect_room(self, code_raw, token, player_id: str, name: str | None = None):
        code = normalize_code(code_raw)
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "That room no longer exists.")
        if not isinstance(token, str) or not token:
            raise RoomError("reconnect_failed", "Missing reconnect token.")
        member = room.members.get(token)
        if member is None:
            raise RoomError("reconnect_failed", "Reconnect token is not valid for this room.")
        old_id = member.player_id
        member.player_id = player_id
        if name:
            member.name = name
        member.connected = True
        member.disconnected_at = None
        room.updated_at = time.time()
        return room, member, old_id

    def leave_room(self, code: str, token: str):
        room = self.rooms.get(code)
        if room is None:
            return None, None
        member = room.members.pop(token, None)
        if member is None:
            return room, None
        room.updated_at = time.time()
        if member.host:
            member.host = False
            room._transfer_host()
        if not room.members:
            self.rooms.pop(code, None)
            return None, member
        return room, member

    def kick_member(self, code: str, host_token: str, target_id: str) -> tuple[Room, Member]:
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "Room not found.")
        actor = room.members.get(host_token)
        if actor is None or not actor.host:
            raise RoomError("host_only", "Only the host can kick players.")
        target = room.member_by_id(str(target_id))
        if target is None:
            raise RoomError("player_not_found", "Player is not in this room.")
        if target.token == host_token:
            raise RoomError("cannot_kick_self", "The host cannot kick themselves; use Leave Room.")
        room.members.pop(target.token, None)
        room.updated_at = time.time()
        return room, target

    def set_ready(self, code: str, token: str, ready) -> tuple[Room, Member]:
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "Room not found.")
        member = room.members.get(token)
        if member is None:
            raise RoomError("not_in_room", "You are not in this room.")
        if room.phase != "lobby":
            raise RoomError("bad_phase", "Ready state can only change in the lobby.")
        if not isinstance(ready, bool):
            raise RoomError("invalid_ready", "Ready must be true or false.")
        member.ready = ready
        room.updated_at = time.time()
        return room, member

    def start_match(self, code: str, token: str) -> Room:
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "Room not found.")
        member = room.members.get(token)
        if member is None:
            raise RoomError("not_in_room", "You are not in this room.")
        if not member.host:
            raise RoomError("host_only", "Only the host can start the match.")
        if room.phase != "lobby":
            raise RoomError("bad_phase", "Match already started.")
        if not all(m.connected for m in room.members.values()):
            raise RoomError("players_disconnected", "Wait for disconnected players to reconnect.")
        if not all(m.ready for m in room.members.values()):
            raise RoomError("players_not_ready", "All players must be ready first.")
        room.phase = "playing"
        room.updated_at = time.time()
        return room

    def reset_room(self, code: str, token: str) -> Room:
        room = self.rooms.get(code)
        if room is None:
            raise RoomError("room_not_found", "Room not found.")
        member = room.members.get(token)
        if member is None:
            raise RoomError("not_in_room", "You are not in this room.")
        if not member.host:
            raise RoomError("host_only", "Only the host can reset the room.")
        room.phase = "lobby"
        for m in room.members.values():
            m.ready = False
        room.updated_at = time.time()
        return room

    def mark_disconnected(self, code: str, token: str, now: float | None = None):
        room = self.rooms.get(code)
        if room is None:
            return None, None
        member = room.members.get(token)
        if member is None:
            return room, None
        member.connected = False
        member.disconnected_at = now if now is not None else time.time()
        member.ready = False
        room.updated_at = time.time()
        return room, member

    def expire_disconnected(self, now: float | None = None) -> list[dict]:
        """Remove members past the reconnect grace window; return room events."""
        now = now if now is not None else time.time()
        events = []
        for code in list(self.rooms.keys()):
            room = self.rooms.get(code)
            if room is None:
                continue
            changed = False
            for token, member in list(room.members.items()):
                if (
                    not member.connected
                    and member.disconnected_at is not None
                    and now - member.disconnected_at >= ROOM_GRACE_SECONDS
                ):
                    room.members.pop(token, None)
                    events.append({"kind": "member_expired", "room": room, "member": member})
                    changed = True
            if changed:
                room.updated_at = now
                room._transfer_host()
                if not room.members:
                    self.rooms.pop(code, None)
                    events.append({"kind": "room_closed", "room": room, "member": None})
                else:
                    events.append({"kind": "room_update", "room": room, "member": None})
        return events
