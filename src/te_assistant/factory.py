"""Composition root: the only place that knows which concrete model backs each component."""

import ollama

from te_assistant.assistant import Assistant
from te_assistant.config import Settings
from te_assistant.generation.llm import OllamaChat, OllamaImageReader
from te_assistant.retrieval.embedder import OllamaEmbedder
from te_assistant.retrieval.retriever import Retriever
from te_assistant.retrieval.store import HybridStore
from te_assistant.speech.asr import WhisperTranscriber
from te_assistant.speech.tts import PiperSynthesizer


def create_site_store(settings: Settings) -> HybridStore:
    embedder = OllamaEmbedder(ollama.Client(host=settings.ollama_host), settings.embed_model)
    return HybridStore.persistent(settings.chroma_dir, settings.site_collection, embedder)


def create_assistant(settings: Settings) -> Assistant:
    client = ollama.Client(host=settings.ollama_host)
    embedder = OllamaEmbedder(client, settings.embed_model)
    return Assistant(
        settings=settings,
        site_store=HybridStore.persistent(settings.chroma_dir, settings.site_collection, embedder),
        retriever=Retriever(
            embedder, settings.top_k, settings.candidates_per_retriever, settings.rrf_k, settings.min_similarity
        ),
        chat_model=OllamaChat(client, settings.chat_model, settings.temperature),
        transcriber=WhisperTranscriber(settings.whisper_model, settings.whisper_device, settings.whisper_compute_type),
        synthesizer=PiperSynthesizer(settings.voices_dir, settings.voice_by_language, settings.audio_out_dir),
        read_image=OllamaImageReader(client, settings.vision_model),
        new_upload_store=lambda: HybridStore.in_memory(embedder),
    )
