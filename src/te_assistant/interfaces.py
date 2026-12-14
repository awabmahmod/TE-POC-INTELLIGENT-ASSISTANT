"""Minimal contracts for swappable components (e.g. a local model vs. a hosted model for benchmarking)."""

from pathlib import Path
from typing import Protocol

from te_assistant.models import Language, Rankings, Transcript


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class SearchableStore(Protocol):
    def rank(self, query: str, query_vector: list[float], limit: int) -> Rankings: ...


class ChatModel(Protocol):
    def generate(self, system: str, user: str) -> str: ...


class Transcriber(Protocol):
    def transcribe(self, audio_path: Path) -> Transcript: ...


class Synthesizer(Protocol):
    def synthesize(self, text: str, language: Language) -> Path: ...
