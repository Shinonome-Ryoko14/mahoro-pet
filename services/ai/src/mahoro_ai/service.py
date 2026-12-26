from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from typing import cast

from .character import Character, knowledge_dirs, list_characters, load_character
from .config import Settings
from .control import ControlStreamParser, parse_control
from .embeddings import EmbeddingProvider, build_embedding
from .prompt import build_messages
from .providers import build_provider
from .providers.base import LLMProvider, ProviderError
from .providers.mock import MockProvider
from .rag_chunker import KnowledgeChunk, load_knowledge_dir
from .schemas import (
    ChatMessage,
    ChatRequest,
    DeltaEvent,
    DoneEvent,
    ErrorEvent,
    HealthResponse,
    MetaEvent,
    Role,
    SceneContext,
    SearchResult,
)
from .store import Store

log = logging.getLogger(__name__)

StreamEvent = MetaEvent | DeltaEvent | DoneEvent | ErrorEvent


class ChatService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.store = Store(settings.database_path)
        self.embedder: EmbeddingProvider = build_embedding(settings)
        self.provider: LLMProvider = build_provider(settings)
        self._characters: dict[str, Character] = {}

    def character(self, character_id: str) -> Character:
        if character_id not in self._characters:
            self._characters[character_id] = load_character(self.settings, character_id)
        return self._characters[character_id]

    async def ingest_knowledge(self, character_id: str | None = None) -> int:
        target = character_id or self.settings.character_id
        character = self.character(target)
        chunks: list[KnowledgeChunk] = []
        seen: set[str] = set()
        for directory in knowledge_dirs(self.settings, target):
            for chunk in load_knowledge_dir(
                directory,
                size=self.settings.rag_chunk_size,
                overlap=self.settings.rag_chunk_overlap,
            ):
                if chunk.chunk_id not in seen:
                    seen.add(chunk.chunk_id)
                    chunks.append(chunk)

        persona_text = (
            f"Character: {character.displayName}\n"
            f"Name: {character.persona.name}\n"
            f"Description: {character.persona.description}\n"
            f"Traits: {', '.join(character.persona.traits)}\n"
            f"Speech style: {character.persona.speechStyle}\n"
            f"Likes: {', '.join(character.persona.likes)}\n"
            f"Dislikes: {', '.join(character.persona.dislikes)}\n"
            f"Boundaries: {'; '.join(character.persona.boundaries)}"
        )
        persona_chunk = KnowledgeChunk(
            chunk_id=f"persona-{target}",
            text=persona_text,
            title=f"{character.displayName} character card",
            source="character.json",
            metadata={"kind": "persona"},
        )
        if persona_chunk.chunk_id not in seen:
            chunks.insert(0, persona_chunk)

        count = await self.store.replace_character_chunks(target, chunks, self.embedder)
        log.info("indexed %s chunks for %s", count, target)
        return count

    async def ensure_knowledge(self) -> None:
        if self.store.count_chunks(self.settings.character_id) == 0:
            await self.ingest_knowledge(self.settings.character_id)

    async def health(self) -> HealthResponse:
        return HealthResponse(
            status="ok",
            service=self.settings.service_name,
            provider=self.provider.name,
            model=self.provider.model,
            mock=self.provider.is_mock,
            characters=list_characters(self.settings),
            rag_chunks=self.store.count_chunks(),
            memory_facts=self.store.count_memories(),
        )

    async def search(self, query: str, character_id: str | None, top_k: int) -> list[SearchResult]:
        target = character_id or self.settings.character_id
        return await self.store.search(query, target, self.embedder, top_k=top_k)

    async def _provider_stream(
        self, messages: list[dict[str, str]]
    ) -> AsyncIterator[str | None]:
        provider = self.provider
        emitted = False
        try:
            async for chunk in provider.stream_chat(
                messages,
                temperature=self.settings.llm_temperature,
                max_tokens=self.settings.llm_max_tokens,
            ):
                emitted = True
                yield chunk
        except ProviderError as error:
            if emitted or provider.is_mock or not self.settings.llm_fallback_to_mock:
                raise
            log.warning("provider %s failed (%s); falling back to mock", provider.name, error)
            yield None  # per-request fallback marker, never shared across streams
            fallback = MockProvider(self.settings.mock_delay_ms)
            async for chunk in fallback.stream_chat(
                messages,
                temperature=self.settings.llm_temperature,
                max_tokens=self.settings.llm_max_tokens,
            ):
                yield chunk

    async def chat_stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        turn_id = uuid.uuid4().hex[:12]
        character = self.character(request.characterId)
        history = request.history
        if not history:
            history = [
                ChatMessage(role=cast(Role, message["role"]), content=message["content"])
                for message in self.store.recent_messages(
                    request.characterId, request.sessionId, self.settings.history_turn_limit * 2
                )
            ]

        references = await self.store.search(
            request.message,
            request.characterId,
            self.embedder,
            top_k=self.settings.rag_top_k,
        )
        references = [item for item in references if item.score >= self.settings.rag_min_score]
        memories = [
            memory.text
            for memory in self.store.recent_memories(
                request.characterId, request.sessionId, limit=8
            )
        ]
        scene = request.scene or SceneContext()
        if request.skinId:
            scene = scene.model_copy(update={"skinId": request.skinId})
        messages = build_messages(
            character,
            references,
            memories,
            history,
            request.message,
            scene,
            self.settings,
        )
        citations = list(dict.fromkeys(f"{item.source}: {item.title}" for item in references))

        fallback = False

        parser = ControlStreamParser()
        raw = ""
        visible_text = ""
        meta_sent = False
        control_emotion = "neutral"
        control_gesture = "none"
        control_intensity = 0.6

        try:
            async for chunk in self._provider_stream(messages):
                if chunk is None:
                    fallback = True
                    continue
                raw += chunk
                visible = parser.push(chunk)
                if not meta_sent:
                    control = parse_control(raw)
                    has_emotion = bool(control.raw_tags.get("emotion"))
                    has_gesture = bool(
                        control.raw_tags.get("gesture") or control.raw_tags.get("action")
                    )
                    has_intensity = bool(control.raw_tags.get("intensity"))
                    if visible or (has_emotion and has_gesture and has_intensity):
                        control_emotion = control.emotion
                        control_gesture = control.gesture
                        control_intensity = control.intensity
                        meta_sent = True
                        yield MetaEvent(
                            emotion=control_emotion,
                            gesture=control_gesture,
                            intensity=control_intensity,
                            turnId=turn_id,
                            fallback=fallback,
                            citations=citations,
                        )
                if visible:
                    visible_text += visible
                    yield DeltaEvent(text=visible)

            control = parser.finish()
            if not meta_sent:
                control_emotion = control.emotion
                control_gesture = control.gesture
                control_intensity = control.intensity
                yield MetaEvent(
                    emotion=control_emotion,
                    gesture=control_gesture,
                    intensity=control_intensity,
                    turnId=turn_id,
                    fallback=fallback,
                    citations=citations,
                )
            reply = (control.text or visible_text).strip() or "……"
            self.store.save_turn(
                request.characterId, request.sessionId, request.message, reply, control.memory
            )
            yield DoneEvent(
                text=reply,
                emotion=control.emotion,
                gesture=control.gesture,
                intensity=control.intensity,
            )
        except ProviderError as error:
            log.warning("chat provider error: %s", error)
            yield ErrorEvent(message=str(error), code="provider_error")
        except Exception as error:
            log.exception("chat failed")
            yield ErrorEvent(message=f"internal error: {error}", code="internal_error")

    def close(self) -> None:
        self.store.close()
