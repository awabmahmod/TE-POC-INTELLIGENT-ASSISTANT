"""Search several stores at once and merge their rankings with Reciprocal Rank Fusion (RRF)."""

from dataclasses import dataclass

from te_assistant.interfaces import Embedder, SearchableStore
from te_assistant.models import Chunk, RetrievedChunk


@dataclass(frozen=True)
class RetrievalResult:
    chunks: list[RetrievedChunk]
    best_similarity: float  # highest vector similarity seen; a cheap "is this in scope?" signal


class Retriever:
    def __init__(self, embedder: Embedder, top_k: int, candidates: int, rrf_k: int, min_similarity: float) -> None:
        self._embedder = embedder
        self._top_k = top_k
        self._candidates = candidates
        self._rrf_k = rrf_k
        self._min_similarity = min_similarity

    def retrieve(self, query: str, stores: list[SearchableStore]) -> RetrievalResult:
        query_vector = self._embedder.embed([query])[0]
        rankings = [store.rank(query, query_vector, self._candidates) for store in stores]

        # Cosine similarities are comparable across stores, so vector hits form ONE list; ranking each store
        # separately would hand even a tiny, unrelated upload store a top-ranked hit.
        dense = sorted((hit for r in rankings for hit in r.dense), key=lambda hit: hit[1], reverse=True)
        relevant_dense = [chunk for chunk, similarity in dense if similarity >= self._min_similarity]
        ranked_lists = [relevant_dense] + [r.lexical for r in rankings]
        return RetrievalResult(
            chunks=reciprocal_rank_fusion(ranked_lists, self._rrf_k)[:self._top_k],
            best_similarity=dense[0][1] if dense else 0.0,
        )


def reciprocal_rank_fusion(ranked_lists: list[list[Chunk]], k: int) -> list[RetrievedChunk]:
    """Score each chunk by sum(1 / (k + rank)) over every list it appears in; robust to different score scales."""
    scores: dict[str, float] = {}
    chunks: dict[str, Chunk] = {}
    for ranked in ranked_lists:
        for rank, chunk in enumerate(ranked, start=1):
            scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (k + rank)
            chunks[chunk.id] = chunk
    ordered = sorted(scores, key=scores.__getitem__, reverse=True)
    return [RetrievedChunk(chunk=chunks[id_], score=scores[id_]) for id_ in ordered]
