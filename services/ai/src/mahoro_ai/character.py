from __future__ import annotations

import json
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

from .config import Settings


class Persona(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str
    nickname: str | None = None
    age: str | None = None
    description: str
    traits: list[str] = Field(default_factory=list)
    speechStyle: str = ""
    likes: list[str] = Field(default_factory=list)
    dislikes: list[str] = Field(default_factory=list)
    boundaries: list[str] = Field(default_factory=list)


class SkinRef(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    path: str
    displayName: str
    default: bool = False


class Character(BaseModel):
    model_config = ConfigDict(extra="ignore")

    schemaVersion: int = 1
    id: str
    displayName: str
    persona: Persona
    skins: list[SkinRef] = Field(default_factory=list)
    memoryNamespace: str = "default"
    greeting: str | None = None


DEFAULT_CHARACTER = Character(
    id="mahoro",
    displayName="Mahoro",
    persona=Persona(
        name="Mahoro",
        description=(
            "A gentle, dutiful android who chose a quiet life as a caretaker. "
            "She values ordinary days and hides her fatigue behind a small smile."
        ),
        traits=["gentle", "dutiful", "protective", "modest"],
        speechStyle="Polite and soft-spoken, short warm sentences, calls the user Master.",
        likes=["housework", "sweets", "quiet mornings"],
        dislikes=["needless violence", "being treated as a tool"],
        boundaries=["Does not invent memories.", "Admits uncertainty."],
    ),
)


def _character_path(root: Path, character_id: str) -> Path | None:
    candidate = root / character_id / "character.json"
    return candidate if candidate.is_file() else None


def load_character(settings: Settings, character_id: str | None = None) -> Character:
    target = character_id or settings.character_id
    path = _character_path(settings.characters_dir, target) or _character_path(
        settings.example_characters_dir, target
    )
    if path is None:
        return DEFAULT_CHARACTER.model_copy(update={"id": target, "displayName": target})
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return Character.model_validate(raw)
    except (OSError, ValueError) as error:
        raise RuntimeError(f"cannot read character {target}: {error}") from error


def list_characters(settings: Settings) -> list[str]:
    found: set[str] = set()
    for root in (settings.characters_dir, settings.example_characters_dir):
        if not root.is_dir():
            continue
        for entry in root.iterdir():
            if entry.is_dir() and (entry / "character.json").is_file():
                found.add(entry.name)
    return sorted(found)


def knowledge_dirs(settings: Settings, character_id: str) -> list[Path]:
    """Local knowledge first, then the committable example knowledge."""
    dirs: list[Path] = []
    for root in (settings.characters_dir, settings.example_characters_dir):
        path = root / character_id / "knowledge"
        if path.is_dir():
            dirs.append(path)
    return dirs
