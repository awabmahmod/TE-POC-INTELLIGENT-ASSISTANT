"""Text embeddings from a local Ollama model (bge-m3: multilingual, strong on Arabic)."""

import ollama

_BATCH_SIZE = 32


class OllamaEmbedder:
    def __init__(self, client: ollama.Client, model: str) -> None:
        self._client = client
        self._model = model

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), _BATCH_SIZE):
            batch = texts[start:start + _BATCH_SIZE]
            vectors.extend(self._client.embed(model=self._model, input=batch).embeddings)
        return vectors
