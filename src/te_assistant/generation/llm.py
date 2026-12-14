"""Local language and vision models served by Ollama."""

from pathlib import Path

import ollama

_IMAGE_PROMPT = (
    "Transcribe all text in this image exactly as written, keeping Arabic and English as they appear. "
    "If the image has no text, describe its content in one short paragraph."
)


class OllamaChat:
    def __init__(self, client: ollama.Client, model: str, temperature: float) -> None:
        self._client = client
        self._model = model
        self._options = {"temperature": temperature}

    def generate(self, system: str, user: str) -> str:
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        # Qwen3.5 reasons step by step by default; a grounded lookup answer needs no visible reasoning and runs faster without.
        response = self._client.chat(model=self._model, messages=messages, options=self._options, think=False)
        return response.message.content.strip()


class OllamaImageReader:
    """Reads text out of images with a small vision-language model (an OCR step for uploads)."""

    def __init__(self, client: ollama.Client, model: str) -> None:
        self._client = client
        self._model = model

    def __call__(self, image_path: Path) -> str:
        message = {"role": "user", "content": _IMAGE_PROMPT, "images": [str(image_path)]}
        # Reading text off an image needs no reasoning step, so thinking is off as in OllamaChat.
        response = self._client.chat(model=self._model, messages=[message], options={"temperature": 0}, think=False)
        return response.message.content.strip()
