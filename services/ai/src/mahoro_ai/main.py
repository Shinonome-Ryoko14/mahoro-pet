from __future__ import annotations

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from . import __version__
from .character import list_characters
from .config import Settings, get_settings
from .schemas import ChatRequest, HealthResponse, MemoryFact, SearchResult
from .service import ChatService

log = logging.getLogger(__name__)


def _sse(event: object) -> str:
    # All event models are pydantic and expose model_dump_json().
    payload = event.model_dump_json(exclude_none=True)  # type: ignore[attr-defined]
    return f"data: {payload}\n\n"


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        service = ChatService(config)
        try:
            await service.ensure_knowledge()
        except Exception:
            log.exception("knowledge indexing failed at startup")
        app.state.service = service
        app.state.settings = config
        try:
            yield
        finally:
            service.close()

    app = FastAPI(
        title="Mahoro AI",
        version=__version__,
        description="Local persona RAG, memory and LLM streaming for Mahoro Pet.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "file://",
            "null",
            "mahoro://app",
        ],
        allow_origin_regex=r"^(https?://(localhost|127\.0\.0\.1)(:\d+)?|file://|null|mahoro://app)$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    def service(request: Request) -> ChatService:
        return request.app.state.service  # type: ignore[no-any-return]

    @app.get("/")
    def root() -> dict[str, str]:
        return {
            "service": config.service_name,
            "version": __version__,
            "docs": "/docs",
            "health": "/api/health",
        }

    @app.get("/api/health", response_model=HealthResponse)
    @app.get("/health", response_model=HealthResponse, include_in_schema=False)
    async def health(request: Request) -> HealthResponse:
        return await service(request).health()

    @app.get("/api/characters")
    def characters(request: Request) -> dict[str, list[str]]:
        return {"characters": list_characters(request.app.state.settings)}

    @app.get("/api/characters/{character_id}")
    def character(character_id: str, request: Request) -> dict[str, object]:
        try:
            data = service(request).character(character_id)
        except RuntimeError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        return data.model_dump()

    @app.post("/api/chat/stream")
    async def chat_stream(payload: ChatRequest, request: Request) -> StreamingResponse:
        svc = service(request)

        async def events() -> AsyncIterator[str]:
            async for event in svc.chat_stream(payload):
                yield _sse(event)

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/rag/search", response_model=list[SearchResult])
    async def rag_search(
        request: Request,
        q: str = Query(min_length=1, max_length=500),
        characterId: str | None = Query(default=None, max_length=64),
        topK: int = Query(default=6, ge=1, le=20),
    ) -> list[SearchResult]:
        return await service(request).search(q, characterId, topK)

    @app.post("/api/rag/reindex")
    async def rag_reindex(
        request: Request,
        characterId: str | None = Query(default=None, max_length=64),
    ) -> JSONResponse:
        count = await service(request).ingest_knowledge(characterId)
        return JSONResponse({"indexed": count})

    @app.delete("/api/conversation")
    def clear_conversation(
        request: Request,
        characterId: str = Query(min_length=1, max_length=64),
        sessionId: str = Query(min_length=1, max_length=128),
    ) -> dict[str, int]:
        return {"deleted": service(request).store.clear_messages(characterId, sessionId)}

    @app.get("/api/memories", response_model=list[MemoryFact])
    def memories(
        request: Request,
        characterId: str = Query(default="mahoro", max_length=64),
        sessionId: str | None = Query(default=None, max_length=128),
    ) -> list[MemoryFact]:
        return service(request).store.list_memories(characterId, sessionId)

    @app.delete("/api/memories/{memory_id}")
    def delete_memory(memory_id: int, request: Request) -> dict[str, bool]:
        return {"deleted": service(request).store.delete_memory(memory_id)}

    return app


app = create_app()


def run() -> None:
    logging.basicConfig(
        level=os.getenv("MAHORO_LOG_LEVEL", "info").upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    settings = get_settings()
    uvicorn.run(
        "mahoro_ai.main:app",
        host=settings.host,
        port=settings.port,
        reload=os.getenv("MAHORO_RELOAD") == "1",
        log_level=os.getenv("MAHORO_LOG_LEVEL", "info"),
    )


if __name__ == "__main__":
    run()
