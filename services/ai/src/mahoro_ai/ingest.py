from __future__ import annotations

import argparse
import asyncio
import json

from .config import get_settings
from .service import ChatService


async def _run(args: argparse.Namespace) -> int:
    settings = get_settings()
    service = ChatService(settings)
    try:
        if args.query:
            results = await service.search(args.query, args.character, args.top_k)
            print(json.dumps([result.model_dump() for result in results], ensure_ascii=False, indent=2))
            return 0
        count = await service.ingest_knowledge(args.character)
        health = await service.health()
        print(
            f"indexed {count} chunks for {args.character}; "
            f"total chunks={health.rag_chunks}, provider={health.provider}, model={health.model}"
        )
        return 0
    finally:
        service.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest Mahoro persona knowledge into SQLite FTS5.")
    parser.add_argument("--character", default=None, help="character id (default: mahoro)")
    parser.add_argument("--query", default=None, help="search instead of ingesting")
    parser.add_argument("--top-k", type=int, default=6)
    args = parser.parse_args()
    raise SystemExit(asyncio.run(_run(args)))


if __name__ == "__main__":
    main()
