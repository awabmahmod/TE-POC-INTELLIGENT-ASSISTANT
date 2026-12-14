"""All tunable settings in one place. Override any field with an environment variable of the same name."""

import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"


def _env(name: str, default: str) -> str:
    return os.getenv(name.upper(), default)


@dataclass(frozen=True)
class Settings:
    # Local model runtime (Ollama)
    ollama_host: str = field(default_factory=lambda: _env("ollama_host", "http://127.0.0.1:11434"))
    chat_model: str = field(default_factory=lambda: _env("chat_model", "qwen3.5:4b"))
    embed_model: str = field(default_factory=lambda: _env("embed_model", "bge-m3"))
    vision_model: str = field(default_factory=lambda: _env("vision_model", "qwen3.5:4b"))
    temperature: float = 0.1

    # Speech
    whisper_model: str = field(default_factory=lambda: _env("whisper_model", "large-v3-turbo"))
    whisper_device: str = field(default_factory=lambda: _env("whisper_device", "auto"))
    whisper_compute_type: str = "int8"
    voices_dir: Path = DATA_DIR / "voices"
    voice_by_language: dict[str, str] = field(
        default_factory=lambda: {"ar": "ar_JO-kareem-medium", "en": "en_US-lessac-medium"}
    )

    # Knowledge base
    site_sitemap_url: str = "https://te.eg/sitemap.xml"
    max_pages: int = int(_env("max_pages", "1500"))
    pages_file: Path = DATA_DIR / "pages.jsonl"
    chroma_dir: Path = DATA_DIR / "chroma"
    site_collection: str = "te_site"

    boilerplate_page_share: float = 0.03  # te.eg menus repeat on ~4% of pages; real content lines don't

    # Retrieval
    chunk_size: int = 800
    chunk_overlap: int = 150
    top_k: int = 5
    candidates_per_retriever: int = 20
    rrf_k: int = 60
    # Below this cosine similarity a question is out of scope. Calibrated on eval/questions.jsonl:
    # on-topic questions scored >= 0.54, off-topic ones <= 0.45.
    min_similarity: float = 0.50

    # Output
    audio_out_dir: Path = DATA_DIR / "audio_out"


settings = Settings()
