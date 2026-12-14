"""The orchestrator: question (typed or spoken) -> retrieval -> grounded answer (+ speech in voice mode)."""

import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

from te_assistant.config import Settings
from te_assistant.generation import prompts
from te_assistant.ingestion.chunker import chunk_documents
from te_assistant.ingestion.loaders import ImageReader, load_file
from te_assistant.interfaces import ChatModel, Synthesizer, Transcriber
from te_assistant.language import detect_language
from te_assistant.models import Answer, ChatTurn, Language
from te_assistant.retrieval.glossary import add_site_terms
from te_assistant.retrieval.retriever import RetrievalResult, Retriever
from te_assistant.retrieval.store import HybridStore


class Assistant:
    def __init__(
        self,
        settings: Settings,
        site_store: HybridStore,
        retriever: Retriever,
        chat_model: ChatModel,
        transcriber: Transcriber,
        synthesizer: Synthesizer,
        read_image: ImageReader,
        new_upload_store: Callable[[], HybridStore],
    ) -> None:
        self.settings = settings
        self.site_store = site_store
        self._retriever = retriever
        self._chat_model = chat_model
        self.transcriber = transcriber
        self._synthesizer = synthesizer
        self._read_image = read_image
        self.new_upload_store = new_upload_store

    def ask_text(self, question: str, history: list[ChatTurn], uploads: HybridStore | None) -> Answer:
        timings: dict[str, float] = {}
        return self._answer(question, detect_language(question), history, uploads, timings)

    def ask_voice(self, audio_path: Path, history: list[ChatTurn], uploads: HybridStore | None) -> Answer:
        """Voice mode: transcribe, answer, and speak the answer back (text is always returned too)."""
        timings: dict[str, float] = {}
        with _timed(timings, "asr"):
            transcript = self.transcriber.transcribe(audio_path)
        answer = self._answer(transcript.text, transcript.language, history, uploads, timings)
        with _timed(timings, "tts"):
            answer.audio_path = str(self._synthesizer.synthesize(answer.text, answer.language))
        answer.transcript = transcript.text
        return answer

    def search(self, query: str, uploads: HybridStore | None) -> RetrievalResult:
        return self._retriever.retrieve(add_site_terms(query), self._stores(uploads))

    def index_files(self, paths: list[Path], uploads: HybridStore) -> int:
        """Add uploaded files to the session's store; returns the number of chunks indexed."""
        documents = [doc for path in paths for doc in load_file(path, self._read_image)]
        chunks = chunk_documents(documents, self.settings.chunk_size, self.settings.chunk_overlap)
        uploads.add(chunks)
        return len(chunks)

    def _answer(
        self,
        question: str,
        language: Language,
        history: list[ChatTurn],
        uploads: HybridStore | None,
        timings: dict[str, float],
    ) -> Answer:
        previous_question = _last_user_message(history)
        with _timed(timings, "retrieve"):
            retrieval = self.search(_search_query(question, previous_question), uploads)

        if retrieval.best_similarity < self.settings.min_similarity:
            # Nothing relevant: greet back or redirect politely, with no sources so no facts can be invented.
            with _timed(timings, "generate"):
                text = self._chat_model.generate(prompts.conversation_system_prompt(language), question)
            return Answer(text=text, language=language, sources=[], timings=timings)

        with _timed(timings, "generate"):
            text = self._chat_model.generate(
                prompts.answer_system_prompt(language),
                prompts.answer_user_prompt(question, retrieval.chunks, previous_question),
            )
        sources = [item.chunk for item in retrieval.chunks]
        return Answer(text=text, language=language, sources=sources, timings=timings)

    def _stores(self, uploads: HybridStore | None) -> list[HybridStore]:
        return [self.site_store] if uploads is None else [self.site_store, uploads]


def _last_user_message(history: list[ChatTurn]) -> str | None:
    return next((turn.content for turn in reversed(history) if turn.role == "user"), None)


def _search_query(question: str, previous_question: str | None) -> str:
    """Prefix the previous question so follow-ups like "how do I activate it?" retrieve the topic "it" refers to.

    A plain concatenation beat an LLM rewrite here: the small local model's rewrites sometimes changed the question itself.
    """
    return question if previous_question is None else f"{previous_question} {question}"


@contextmanager
def _timed(timings: dict[str, float], stage: str) -> Iterator[None]:
    start = time.perf_counter()
    yield
    timings[stage] = round(time.perf_counter() - start, 2)
