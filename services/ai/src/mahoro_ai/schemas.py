from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EMOTIONS = [
    "neutral",
    "happy",
    "sad",
    "angry",
    "surprised",
    "shy",
    "thinking",
    "upset",
    "cry",
    "panic",
    "serious",
    "love",
    "sleepy",
]

GESTURES = [
    "none",
    "smile",
    "nod",
    "shake_head",
    "think",
    "look_around",
    "comfort",
    "wave",
    "shy",
    "surprised",
    "angry",
    "cry",
    "laugh",
]

Emotion = Literal[
    "neutral",
    "happy",
    "sad",
    "angry",
    "surprised",
    "shy",
    "thinking",
    "upset",
    "cry",
    "panic",
    "serious",
    "love",
    "sleepy",
]

Gesture = Literal[
    "none",
    "smile",
    "nod",
    "shake_head",
    "think",
    "look_around",
    "comfort",
    "wave",
    "shy",
    "surprised",
    "angry",
    "cry",
    "laugh",
]

Role = Literal["system", "user", "assistant"]


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role
    content: str
    createdAt: str | None = None


class SceneContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    time: str | None = None
    platform: str | None = None
    skinId: str | None = None


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    characterId: str = Field(min_length=1, max_length=64)
    sessionId: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    message: str = Field(min_length=1, max_length=8000)
    skinId: str | None = Field(default=None, max_length=64)
    history: list[ChatMessage] = Field(default_factory=list, max_length=50)
    scene: SceneContext | None = None


class ControlFrame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str
    emotion: Emotion = "neutral"
    gesture: Gesture = "none"
    intensity: float = Field(default=0.6, ge=0, le=1)
    memory_write: str | None = Field(default=None, max_length=500)
    need_retrieval: bool | None = None


class MetaEvent(BaseModel):
    type: Literal["meta"] = "meta"
    emotion: Emotion
    gesture: Gesture
    intensity: float
    fallback: bool = False
    turnId: str
    citations: list[str] = Field(default_factory=list)


class DeltaEvent(BaseModel):
    type: Literal["delta"] = "delta"
    text: str


class DoneEvent(BaseModel):
    type: Literal["done"] = "done"
    text: str
    emotion: Emotion
    gesture: Gesture
    intensity: float


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    message: str
    code: str | None = None


class Citation(BaseModel):
    chunk_id: str
    source: str
    title: str
    score: float
    text: str


class HealthResponse(BaseModel):
    status: str
    service: str
    provider: str
    model: str
    mock: bool
    characters: list[str]
    rag_chunks: int
    memory_facts: int


class MemoryFact(BaseModel):
    id: int
    characterId: str
    sessionId: str
    kind: str
    text: str
    createdAt: str


class SearchResult(BaseModel):
    chunkId: str
    source: str
    title: str
    text: str
    score: float
