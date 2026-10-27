from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import cast

from .schemas import EMOTIONS, GESTURES, Emotion, Gesture

CONTROL_KEYS = ("emotion", "gesture", "action", "intensity", "memory")
TAG_PATTERN = re.compile(r"<(emotion|gesture|action|intensity|memory)>([^<]*)</\1>")
LEADING_TAG = re.compile(r"^<([a-zA-Z]+)>")


@dataclass(slots=True)
class ControlParse:
    text: str = ""
    emotion: Emotion = "neutral"
    gesture: Gesture = "none"
    intensity: float = 0.6
    memory: str | None = None
    raw_tags: dict[str, str] = field(default_factory=dict)


def _normalize_intensity(raw: str | None) -> float | None:
    if raw is None:
        return None
    try:
        value = float(raw.strip())
    except ValueError:
        return None
    return max(0.0, min(1.0, value))


def _normalize(raw: str | None, allowed: list[str], fallback: str) -> str:
    value = (raw or "").strip().lower()
    return value if value in allowed else fallback


def parse_control(text: str) -> ControlParse:
    """Strip control tags and return normalized metadata. Unknown values fall back safely."""
    tags: dict[str, str] = {}

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        value = match.group(2).strip()
        tags[key] = value
        return ""

    visible = TAG_PATTERN.sub(replace, text).strip()
    gesture_raw = tags.get("gesture") or tags.get("action")
    intensity = _normalize_intensity(tags.get("intensity")) or 0.6
    memory = tags.get("memory") or None
    return ControlParse(
        text=visible,
        emotion=cast(Emotion, _normalize(tags.get("emotion"), EMOTIONS, "neutral")),
        gesture=cast(Gesture, _normalize(gesture_raw, GESTURES, "none")),
        intensity=intensity,
        memory=memory[:500] if memory else None,
        raw_tags=tags,
    )


class ControlStreamParser:
    """
    Incremental parser for leading control tags.

    The LLM is instructed to emit tags first, then the reply. Tags may be split across chunks.
    This class buffers until each tag is complete and returns only visible text deltas.
    """

    def __init__(self) -> None:
        self._buffer = ""
        self._tags: dict[str, str] = {}
        self._visible = ""

    def reset(self) -> None:
        self._buffer = ""
        self._tags = {}
        self._visible = ""

    def push(self, chunk: str) -> str:
        self._buffer += chunk

        while True:
            match = LEADING_TAG.match(self._buffer)
            if not match:
                break
            key = match.group(1)
            if key not in CONTROL_KEYS:
                break
            close = f"</{key}>"
            close_index = self._buffer.find(close, len(match.group(0)))
            if close_index == -1:
                return ""
            value = self._buffer[len(match.group(0)) : close_index].strip()
            self._tags[key] = value
            self._buffer = self._buffer[close_index + len(close) :]

        if self._buffer.startswith("<") and ">" not in self._buffer:
            return ""

        clean = parse_control(self._buffer).text
        delta = clean[len(self._visible) :] if clean.startswith(self._visible) else clean
        self._visible = clean
        return delta

    def finish(self) -> ControlParse:
        clean = parse_control(self._buffer).text
        self._visible = clean
        gesture_raw = self._tags.get("gesture") or self._tags.get("action")
        memory = self._tags.get("memory") or None
        return ControlParse(
            text=clean,
            emotion=cast(Emotion, _normalize(self._tags.get("emotion"), EMOTIONS, "neutral")),
            gesture=cast(Gesture, _normalize(gesture_raw, GESTURES, "none")),
            intensity=_normalize_intensity(self._tags.get("intensity")) or 0.6,
            memory=memory[:500] if memory else None,
            raw_tags=dict(self._tags),
        )

    @property
    def visible_text(self) -> str:
        return self._visible
