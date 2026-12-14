"""A chunk store that can rank chunks two ways: by meaning (vectors) and by exact words (BM25)."""

import uuid
from pathlib import Path

import chromadb
from rank_bm25 import BM25Okapi

from te_assistant.interfaces import Embedder
from te_assistant.language import tokenize
from te_assistant.models import Chunk, Rankings

_WRITE_BATCH = 1000
_COSINE = {"hnsw": {"space": "cosine"}}


class HybridStore:
    def __init__(self, collection: chromadb.Collection, embedder: Embedder) -> None:
        self._collection = collection
        self._embedder = embedder
        self._chunks: list[Chunk] = []
        self._bm25: BM25Okapi | None = None
        self._load_existing_chunks()

    @classmethod
    def persistent(cls, directory: Path, name: str, embedder: Embedder) -> "HybridStore":
        client = chromadb.PersistentClient(path=str(directory))
        return cls(client.get_or_create_collection(name, configuration=_COSINE), embedder)

    @classmethod
    def in_memory(cls, embedder: Embedder) -> "HybridStore":
        """A throwaway store, e.g. for one chat session's uploaded files."""
        collection = chromadb.EphemeralClient().create_collection(f"session-{uuid.uuid4().hex}", configuration=_COSINE)
        return cls(collection, embedder)

    def __len__(self) -> int:
        return len(self._chunks)

    def add(self, chunks: list[Chunk]) -> None:
        for start in range(0, len(chunks), _WRITE_BATCH):
            batch = chunks[start:start + _WRITE_BATCH]
            self._collection.upsert(
                ids=[chunk.id for chunk in batch],
                documents=[chunk.text for chunk in batch],
                embeddings=self._embedder.embed([chunk.text for chunk in batch]),
                metadatas=[{"source": chunk.source, "title": chunk.title} for chunk in batch],
            )
        self._load_existing_chunks()

    def rank(self, query: str, query_vector: list[float], limit: int) -> Rankings:
        if not self._chunks:
            return Rankings(dense=[], lexical=[])
        return Rankings(dense=self._dense(query_vector, limit), lexical=self._lexical(query, limit))

    def _dense(self, query_vector: list[float], limit: int) -> list[tuple[Chunk, float]]:
        result = self._collection.query(query_embeddings=[query_vector], n_results=min(limit, len(self._chunks)))
        rows = zip(result["ids"][0], result["documents"][0], result["metadatas"][0], result["distances"][0])
        return [
            (Chunk(id=id_, text=text, source=meta["source"], title=meta["title"]), 1.0 - distance)
            for id_, text, meta, distance in rows
        ]

    def _lexical(self, query: str, limit: int) -> list[Chunk]:
        scores = self._bm25.get_scores(tokenize(query))
        best = sorted(range(len(scores)), key=scores.__getitem__, reverse=True)[:limit]
        return [self._chunks[i] for i in best if scores[i] > 0]

    def _load_existing_chunks(self) -> None:
        stored = self._collection.get(include=["documents", "metadatas"])
        self._chunks = [
            Chunk(id=id_, text=text, source=meta["source"], title=meta["title"])
            for id_, text, meta in zip(stored["ids"], stored["documents"], stored["metadatas"])
        ]
        self._bm25 = BM25Okapi([tokenize(chunk.text) for chunk in self._chunks]) if self._chunks else None
