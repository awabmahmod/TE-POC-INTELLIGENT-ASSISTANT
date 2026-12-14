"""Plain data objects passed between pipeline stages."""

import re
from dataclasses import dataclass, field
from typing import Literal

Language = Literal["ar", "en"]

_CITATION_NUMBER = re.compile(r"\[(\d+)\]")


@dataclass(frozen=True)
class Document:
    """A unit of source text: one web page, one PDF page, one uploaded file."""

    text: str
    source: str  # URL or file name; what the user sees in citations
    title: str


@dataclass(frozen=True)
class Chunk:
    id: str
    text: str
    source: str
    title: str


@dataclass(frozen=True)
class Rankings:
    """One store's candidates for a query, ranked two ways."""

    dense: list[tuple[Chunk, float]]  # (chunk, cosine similarity), best first
    lexical: list[Chunk]  # BM25, best first


@dataclass(frozen=True)
class RetrievedChunk:
    chunk: Chunk
    score: float  # fused rank score, higher is better


@dataclass(frozen=True)
class Transcript:
    text: str
    language: Language


@dataclass(frozen=True)
class ChatTurn:
    role: Literal["user", "assistant"]
    content: str


@dataclass
class Answer:
    text: str
    language: Language
    sources: list[Chunk]  # the numbered context given to the model; [1] refers to sources[0]
    transcript: str | None = None  # set in voice mode
    audio_path: str | None = None  # set in voice mode
    timings: dict[str, float] = field(default_factory=dict)  # seconds per pipeline stage

    def cited_sources(self) -> list[tuple[int, Chunk]]:
        """(number, chunk) pairs the answer actually cites, in citation-number order."""
        cited = {int(number) for number in _CITATION_NUMBER.findall(self.text)}
        return [(n, chunk) for n, chunk in enumerate(self.sources, start=1) if n in cited]
